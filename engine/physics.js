/* Sandbox tool coordinates are pixels and velocities are pixels per 60 Hz
 * tick. Only the backend boundary uses metres, seconds and Rapier handles. */
globalThis.ChaosPhysics = (() => {
  const FIXED_DT = 1 / 60;
  const STEP_MS = 1000 / 60;
  const MIN_STEP_MS = STEP_MS / 10;
  const STEP_MS_SQUARED = STEP_MS * STEP_MS;
  const MAX_STEPS = 4;
  const SCALE = 50;
  const SPEED_SCALE = 60 / SCALE;
  const FORCE_SCALE = 1e6 / SCALE;
  const TOP_SPEED = 180;
  const FORCE_SPEED = 72;
  const CCD_SPEED = 18;
  const CROWD_SIZE = 500;
  const SMALL_CCD_PX = 24;
  const SOFT_CCD_METRES = 0.06;
  const TAU = 2 * Math.PI;
  const DEFAULT_GROUPS = 0x0001ffff;
  const machineActuators = new Set(['cam', 'elevator', 'piston', 'pinwheel', 'hatch']);
  const pending = new Set();
  const records = new WeakMap();
  const joints = new WeakMap();
  const Common = { _nextId: 0 };
  let rapier, readBodyMotion;

  function initialize(runtime, readMotion) {
    if (rapier) return;
    rapier = runtime;
    readBodyMotion = readMotion;
    for (const engine of pending) initializeEngine(engine);
    pending.clear();
  }

  const Vector = {
    add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
    sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
    magnitude: a => Math.hypot(a.x, a.y),
    rotate(a, angle) {
      const cos = Math.cos(angle), sin = Math.sin(angle);
      return { x: a.x * cos - a.y * sin, y: a.x * sin + a.y * cos };
    }
  };

  const Bounds = {
    contains: (bounds, p) => p.x >= bounds.min.x && p.x <= bounds.max.x &&
      p.y >= bounds.min.y && p.y <= bounds.max.y
  };

  const Detector = {
    canCollide(a, b) {
      if (a.group && a.group === b.group) return a.group > 0;
      return (a.mask & b.category) !== 0 && (b.mask & a.category) !== 0;
    }
  };

  const Events = {
    on(source, names, callback) {
      const listeners = source.listeners ??= Object.create(null);
      for (const name of names.split(/\s+/)) (listeners[name] ??= []).push(callback);
    }
  };

  function emitTopology(world, name, object) {
    const callbacks = world.listeners?.[name];
    if (!callbacks) return;
    const event = { source: world, name, object };
    for (let i = 0; i < callbacks.length; i++) callbacks[i](event);
  }

  function emit(engine, name, pairs = null) {
    const callbacks = engine.listeners[name];
    if (!callbacks) return;
    const event = engine.event;
    event.name = name;
    event.timestamp = engine.timing.timestamp;
    event.delta = engine.timing.lastDelta;
    event.pairs = pairs;
    for (let i = 0; i < callbacks.length; i++) callbacks[i](event);
  }

  function cross(o, a, b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  }

  function hull(points) {
    const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
    const lower = [], upper = [];
    for (const p of sorted) {
      while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
      lower.push(p);
    }
    for (let i = sorted.length - 1; i >= 0; i--) {
      const p = sorted[i];
      while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
      upper.push(p);
    }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }

  function polygonInfo(points) {
    let area = 0, x = 0, y = 0, inertia = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const weight = a.x * b.y - a.y * b.x;
      area += weight;
      x += (a.x + b.x) * weight;
      y += (a.y + b.y) * weight;
      inertia += weight * (a.x * a.x + a.x * b.x + b.x * b.x + a.y * a.y + a.y * b.y + b.y * b.y);
    }
    return { area: Math.abs(area) / 2, x: area ? x / (area * 3) : 0,
      y: area ? y / (area * 3) : 0, inertia: area ? Math.abs(inertia / (area * 6)) : 0 };
  }

  function boxPoints(w, h) {
    return [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 },
      { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
  }

  function localPoints(shape) {
    if (shape.kind === 'box') return boxPoints(shape.width, shape.height);
    if (shape.kind === 'circle') {
      return Array.from({ length: 12 }, (_, i) => ({
        x: Math.cos(TAU * i / 12) * shape.radius, y: Math.sin(TAU * i / 12) * shape.radius
      }));
    }
    return shape.points;
  }

  function shapeInfo(shape) {
    if (shape.kind === 'circle') return { area: Math.PI * shape.radius ** 2, inertia: shape.radius ** 2 / 2 };
    if (shape.kind === 'box') return {
      area: shape.width * shape.height, inertia: (shape.width ** 2 + shape.height ** 2) / 12
    };
    return polygonInfo(shape.points);
  }

  function setMassValues(body, mass, inertia) {
    body.mass = body.isStatic ? Infinity : mass;
    body.inverseMass = body.isStatic ? 0 : 1 / mass;
    body.inertia = body.isStatic ? Infinity : inertia;
    body.inverseInertia = body.isStatic || !Number.isFinite(inertia) ? 0 : 1 / inertia;
  }

  function createBody(x, y, shape, options) {
    const { area, inertia } = shapeInfo(shape);
    const density = options.density ?? 0.001;
    const mass = options.mass ?? area * density;
    const body = {
      id: Common._nextId++, type: 'body', label: 'Body',
      isStatic: false, isSleeping: false, isSensor: false, angle: 0,
      angularVelocity: 0, speed: 0, angularSpeed: 0, sleepThreshold: 60,
      restitution: 0, friction: 0.1, frictionStatic: 0.5, frictionAir: 0.01,
      ...options,
      position: { x, y }, positionPrev: { x, y }, anglePrev: options.angle ?? 0,
      velocity: { x: 0, y: 0 }, force: { x: 0, y: 0 }, torque: 0,
      collisionFilter: { category: 1, mask: 0xffffffff, group: 0, ...options.collisionFilter },
      render: { visible: true, ...options.render }, plugin: { ...options.plugin },
      physicsShape: shape, circleRadius: shape.kind === 'circle' ? shape.radius : 0,
      area, density, axes: [], bounds: { min: { x, y }, max: { x, y } }
    };
    body.parent = body;
    body.parts = [body];
    setMassValues(body, mass, options.inertia ?? mass * inertia * 4);
    buildGeometry(body);
    updateGeometry(body);
    return body;
  }

  // The runtime metadata is intentionally outside the version 1 save graph.
  function metadata(body) {
    let record = records.get(body);
    if (!record) {
      record = { body, engine: null, rigid: null, colliders: [], local: null, slot: -1,
        preVX: 0, preVY: 0, ccd: false, x: NaN, y: NaN, angle: NaN, css: null };
      records.set(body, record);
    }
    return record;
  }

  function inferShape(body) {
    if (body.physicsShape) return body.physicsShape;
    if (body.circleRadius > 0) {
      return body.physicsShape = { kind: 'circle', radius: body.circleRadius };
    }
    const points = body.vertices.map(vertex => Vector.rotate(Vector.sub(vertex, body.position), -body.angle));
    return body.physicsShape = { kind: 'polygon', points: hull(points) };
  }

  function buildGeometry(body) {
    const record = metadata(body);
    record.local = localPoints(inferShape(body));
    record.vertices = record.local.map((_, index) => ({ x: 0, y: 0, index, body, isInternal: false }));
    if (body.circleRadius && body.parts.length === 1) {
      record.vertexX = NaN;
      Object.defineProperty(body, 'vertices', { enumerable: true, configurable: true, get: circleVertices });
    } else {
      Object.defineProperty(body, 'vertices', {
        enumerable: true, configurable: true, writable: true, value: record.vertices
      });
    }
    record.x = NaN;
    if (body.parts.length > 1) {
      record.parts = [];
      for (let i = 1; i < body.parts.length; i++) {
        const part = body.parts[i];
        const local = Vector.rotate(Vector.sub(part.position, body.position), -body.angle);
        record.parts.push({ body: part, x: local.x, y: local.y, angle: part.angle - body.angle });
        part.parent = body;
        buildGeometry(part);
      }
    }
    return record;
  }

  function circleVertices() {
    const record = records.get(this);
    const { x, y } = this.position;
    const angle = this.angle;
    if (x !== record.vertexX || y !== record.vertexY || angle !== record.vertexAngle) {
      record.vertexX = x;
      record.vertexY = y;
      record.vertexAngle = angle;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      for (let i = 0; i < record.local.length; i++) {
        const point = record.local[i], vertex = record.vertices[i];
        vertex.x = x + point.x * cos - point.y * sin;
        vertex.y = y + point.x * sin + point.y * cos;
      }
    }
    return record.vertices;
  }

  function updateGeometry(body, record = metadata(body)) {
    const { x, y } = body.position;
    const angle = body.angle;
    if (x === record.x && y === record.y && angle === record.angle) return;
    record.x = x;
    record.y = y;
    record.angle = angle;
    if (body.circleRadius && !record.parts) {
      const r = body.circleRadius;
      body.bounds.min.x = x - r; body.bounds.min.y = y - r;
      body.bounds.max.x = x + r; body.bounds.max.y = y + r;
      return;
    }
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
    for (let i = 0; i < record.local.length; i++) {
      const point = record.local[i], vertex = record.vertices[i];
      const px = vertex.x = x + point.x * cos - point.y * sin;
      const py = vertex.y = y + point.x * sin + point.y * cos;
      lx = Math.min(lx, px);
      ly = Math.min(ly, py);
      hx = Math.max(hx, px);
      hy = Math.max(hy, py);
    }
    if (body.circleRadius) {
      lx = x - body.circleRadius; ly = y - body.circleRadius;
      hx = x + body.circleRadius; hy = y + body.circleRadius;
    }
    if (record.parts) {
      for (let i = 0; i < record.parts.length; i++) {
        const part = record.parts[i];
        part.body.position.x = x + part.x * cos - part.y * sin;
        part.body.position.y = y + part.x * sin + part.y * cos;
        part.body.angle = angle + part.angle;
        updateGeometry(part.body);
      }
    }
    body.bounds.min.x = lx; body.bounds.min.y = ly;
    body.bounds.max.x = hx; body.bounds.max.y = hy;
  }

  const Bodies = {
    circle(x, y, radius, options = {}) {
      return createBody(x, y, { kind: 'circle', radius }, options);
    },
    rectangle(x, y, width, height, options = {}) {
      const radius = Math.min(Number(options.chamfer?.radius) || 0, width / 2, height / 2);
      if (radius > 0) {
        const points = [];
        for (let i = 0; i < 4; i++) {
          const cx = (i === 0 || i === 3 ? 1 : -1) * (width / 2 - radius);
          const cy = (i < 2 ? 1 : -1) * (height / 2 - radius);
          for (let j = 0; j <= 3; j++) {
            const a = i * Math.PI / 2 + j * Math.PI / 6;
            points.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
          }
        }
        return createBody(x, y, { kind: 'polygon', points: hull(points) }, options);
      }
      return createBody(x, y, { kind: 'box', width, height }, options);
    },
    fromVertices(x, y, vertexSets, options = {}) {
      const points = hull(Array.isArray(vertexSets[0]) ? vertexSets[0] : vertexSets);
      if (points.length < 3) throw new Error('A polygon requires at least three non-collinear vertices');
      const center = polygonInfo(points);
      return createBody(x, y, { kind: 'polygon', points: points.map(p => Vector.sub(p, center)) }, options);
    },
    polygon(x, y, sides, radius, options = {}) {
      if (sides < 3) return Bodies.circle(x, y, radius, options);
      const points = Array.from({ length: sides }, (_, i) => {
        const angle = TAU * (i + 0.5) / sides;
        return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
      });
      return createBody(x, y, { kind: 'polygon', points }, options);
    }
  };

  function setVelocity(body, x, y, wake = true) {
    const speed = Math.sqrt(x * x + y * y);
    if (speed > TOP_SPEED) {
      x *= TOP_SPEED / speed;
      y *= TOP_SPEED / speed;
    }
    body.velocity.x = x;
    body.velocity.y = y;
    body.speed = Math.min(speed, TOP_SPEED);
    body.positionPrev.x = body.position.x - x;
    body.positionPrev.y = body.position.y - y;
    const record = metadata(body);
    const engine = record.engine;
    wake = wake && (x !== 0 || y !== 0);
    if (record.rigid) {
      engine.rawVector.x = x * SPEED_SCALE;
      engine.rawVector.y = y * SPEED_SCALE;
      engine.backend.bodies.raw.rbSetLinvel(record.rigid.handle, engine.rawVector, wake);
    }
    if (wake && !body.isStatic && (x !== 0 || y !== 0)) body.isSleeping = false;
    collectRender(record);
  }

  function setSpin(body, spin, wake = true) {
    body.angularVelocity = spin;
    body.angularSpeed = Math.abs(spin);
    body.anglePrev = body.angle - spin;
    const record = metadata(body);
    const rigid = record.rigid;
    if (rigid) rigid.setAngvel(spin * 60, wake);
    if (wake && !body.isStatic && spin !== 0) body.isSleeping = false;
    collectRender(record);
  }

  function updateMass(record) {
    if (!record.rigid || record.body.isStatic) return;
    const body = record.body;
    record.rigid.setAdditionalMassProperties(body.mass, { x: 0, y: 0 },
      Number.isFinite(body.inertia) ? body.inertia / (SCALE * SCALE) : 0, true);
    record.rigid.recomputeMassPropertiesFromColliders();
    record.rigid.lockRotations(!Number.isFinite(body.inertia), true);
  }

  function scaleShape(shape, sx, sy, angle) {
    if (sx === sy && shape.kind === 'circle') {
      return { kind: 'circle', radius: shape.radius * sx };
    }
    if ((sx === sy || angle === 0) && shape.kind === 'box') {
      return { kind: 'box', width: shape.width * sx, height: shape.height * sy };
    }
    return { kind: 'polygon', points: localPoints(shape).map(point => {
      const p = Vector.rotate(point, angle);
      p.x *= sx;
      p.y *= sy;
      return Vector.rotate(p, -angle);
    }) };
  }

  const Body = {
    markRenderHit(body, time, strength) {
      const record = records.get(body);
      record.hitTime = time;
      record.hitStrength = strength;
    },
    trail(body) { return records.get(body).trail; },
    _nextNonCollidingGroupId: -1,
    _nextCollidingGroupId: 1,
    nextGroup(nonColliding = false) {
      return nonColliding ? Body._nextNonCollidingGroupId-- : Body._nextCollidingGroupId++;
    },
    create(options) {
      const parts = options.parts;
      if (!parts?.length) throw new Error('Compound body requires parts');
      let x = 0, y = 0, total = 0;
      for (const part of parts) {
        const mass = Number.isFinite(part.mass) ? part.mass : part.area * part.density;
        total += mass;
        x += part.position.x * mass;
        y += part.position.y * mass;
      }
      x /= total;
      y /= total;
      const points = hull(parts.flatMap(part => part.vertices.map(p => ({ x: p.x - x, y: p.y - y }))));
      const body = createBody(x, y, { kind: 'polygon', points }, { ...options, parts: undefined });
      let area = 0, inertia = 0;
      for (const part of parts) {
        const mass = Number.isFinite(part.mass) ? part.mass : part.area * part.density;
        area += part.area;
        inertia += (Number.isFinite(part.inertia) ? part.inertia : 4 * mass * shapeInfo(part.physicsShape).inertia)
          + mass * ((part.position.x - x) ** 2 + (part.position.y - y) ** 2);
      }
      body.area = area;
      body.density = total / area;
      body.parts = [body, ...parts];
      setMassValues(body, total, inertia);
      buildGeometry(body);
      updateGeometry(body);
      return body;
    },
    setVelocity(body, value) { setVelocity(body, value.x, value.y); },
    setAngularVelocity(body, value) { setSpin(body, value); },
    setRenderColor(body, color) {
      body.render.color = color;
      collectRender(metadata(body));
    },
    setPosition(body, position, updateVelocity = false, stepScale = 1) {
      const dx = position.x - body.position.x, dy = position.y - body.position.y;
      if (dx === 0 && dy === 0) return;
      body.position.x = position.x;
      body.position.y = position.y;
      body.positionPrev.x += dx;
      body.positionPrev.y += dy;
      const record = metadata(body);
      if (record.rigid) {
        record.engine.unsynced.add(record);
        const raw = record.engine.backend.bodies.raw;
        const handle = record.rigid.handle;
        if (record.kinematic && updateVelocity) raw.rbSetNextKinematicTranslation(handle, position.x / SCALE, position.y / SCALE);
        else raw.rbSetTranslation(handle, position.x / SCALE, position.y / SCALE, updateVelocity);
      }
      if (updateVelocity) setVelocity(body, dx / stepScale, dy / stepScale);
      updateGeometry(body, record);
      collectRender(record);
    },
    translate(body, translation, updateVelocity = false, stepScale = 1) {
      Body.setPosition(body, Vector.add(body.position, translation), updateVelocity, stepScale);
    },
    setAngle(body, angle, updateVelocity = false) {
      const delta = angle - body.angle;
      if (delta === 0) return;
      body.angle = angle;
      body.anglePrev += delta;
      const record = metadata(body);
      if (record.rigid) {
        record.engine.unsynced.add(record);
        if (record.kinematic && updateVelocity) record.rigid.setNextKinematicRotation(angle);
        else record.rigid.setRotation(angle, updateVelocity);
      }
      if (updateVelocity) setSpin(body, delta);
      updateGeometry(body, record);
      collectRender(record);
    },
    setStatic(body, isStatic) {
      if (body.isStatic === isStatic) return;
      const record = metadata(body);
      if (isStatic) {
        body._original = { mass: body.mass, inertia: body.inertia, density: body.density };
        setVelocity(body, 0, 0, false);
        setSpin(body, 0, false);
        body.force.x = 0;
        body.force.y = 0;
        body.torque = 0;
      }
      body.isStatic = isStatic;
      body.isSleeping = false;
      const original = body._original;
      const shape = inferShape(body);
      const mass = original?.mass ?? body.area * body.density;
      setMassValues(body, mass, original?.inertia ?? 4 * mass * shapeInfo(shape).inertia);
      if (record.rigid) {
        record.rigid.setBodyType(isStatic ? rapier.RigidBodyType.Fixed : rapier.RigidBodyType.Dynamic, true);
        updateMass(record);
      }
      if (!isStatic) delete body._original;
      collectRender(record);
    },
    setMass(body, mass) {
      setMassValues(body, mass, body.inertia * (mass / body.mass));
      body.density = mass / body.area;
      updateMass(metadata(body));
    },
    setDensity(body, density) { Body.setMass(body, density * body.area); },
    setInertia(body, inertia) {
      setMassValues(body, body.mass, inertia);
      updateMass(metadata(body));
    },
    applyForce(body, position, force) {
      Body.applyForceXY(body, position, force.x, force.y);
    },
    applyForceXY(body, position, x, y) {
      if (body.isStatic) return;
      const scale = metadata(body).engine?.forceScale ?? 1;
      const fx = x * scale, fy = y * scale;
      body.force.x += fx;
      body.force.y += fy;
      body.torque += (position.x - body.position.x) * fy - (position.y - body.position.y) * fx;
    },
    scale(body, sx, sy) {
      const record = metadata(body);
      const oldArea = body.area;
      const oldInertia = shapeInfo(inferShape(body)).inertia;
      if (record.parts) {
        for (const part of record.parts) {
          const dx = part.body.position.x - body.position.x;
          const dy = part.body.position.y - body.position.y;
          part.body.position.x = body.position.x + dx * sx;
          part.body.position.y = body.position.y + dy * sy;
          Body.scale(part.body, sx, sy);
        }
      }
      const shape = body.physicsShape = scaleShape(body.physicsShape, sx, sy, body.angle);
      body.circleRadius = shape.kind === 'circle' ? shape.radius : 0;
      body.area *= Math.abs(sx * sy);
      setMassValues(body, body.area * body.density, body.inertia * body.area / oldArea *
        shapeInfo(shape).inertia / Math.max(0.0001, oldInertia));
      buildGeometry(body);
      if (record.rigid) {
        record.engine.unsynced.add(record);
        detachColliders(record);
        attachColliders(record);
        updateMass(record);
      }
      updateGeometry(body, record);
      collectRender(record);
    }
  };

  const Sleeping = {
    set(body, value) {
      if (body.isStatic || body.isSleeping === value) return;
      const record = metadata(body);
      body.isSleeping = value;
      if (value) {
        setVelocity(body, 0, 0, false);
        setSpin(body, 0, false);
        if (record.rigid) record.rigid.sleep();
      } else if (record.rigid) record.rigid.wakeUp();
      collectRender(record);
    }
  };

  function toLocal(point, body, angle) {
    return body ? Vector.rotate(point, -angle) : point;
  }

  const Constraint = {
    create(options) {
      const bodyA = options.bodyA ?? null, bodyB = options.bodyB ?? null;
      const pointA = { x: 0, y: 0, ...options.pointA }, pointB = { x: 0, y: 0, ...options.pointB };
      const link = { id: Common._nextId++, type: 'constraint', label: 'Constraint',
        stiffness: 1, damping: 0, ...options, bodyA, bodyB, pointA, pointB,
        angleA: bodyA?.angle ?? 0, angleB: bodyB?.angle ?? 0,
        render: { visible: true, ...options.render }, physicsLocalAnchors: true };
      link.length ??= Vector.magnitude(Vector.sub(Constraint.pointAWorld(link), Constraint.pointBWorld(link)));
      return link;
    },
    pointAWorld(link) {
      return link.bodyA ? Vector.add(link.bodyA.position, Vector.rotate(link.pointA, link.bodyA.angle)) : link.pointA;
    },
    pointBWorld(link) {
      return link.bodyB ? Vector.add(link.bodyB.position, Vector.rotate(link.pointB, link.bodyB.angle)) : link.pointB;
    }
  };

  function composite() {
    return { type: 'composite', bodies: [], constraints: [], composites: [],
      bodyIds: new Map(), constraintIds: new Map(), live: new Set(),
      bodyList: null, constraintList: null, version: 0, engine: null };
  }

  const Composite = {
    create: composite,
    add(container, value) {
      if (Array.isArray(value)) {
        for (const item of value) Composite.add(container, item);
      } else if (value.type === 'body' && !container.live.has(value)) {
        container.bodies.push(value);
        container.live.add(value);
        container.bodyIds.set(value.id, value);
        container.bodyList = null;
        container.version++;
        if (container.engine?.ready) attachBody(container.engine, value);
        emitTopology(container, 'afterAdd', value);
      } else if (value.type === 'constraint' && !container.constraintIds.has(value.id)) {
        if (!value.physicsLocalAnchors) {
          value.pointA = toLocal(value.pointA ?? { x: 0, y: 0 }, value.bodyA, value.angleA || 0);
          value.pointB = toLocal(value.pointB ?? { x: 0, y: 0 }, value.bodyB, value.angleB || 0);
          value.physicsLocalAnchors = true;
        }
        container.constraints.push(value);
        container.constraintIds.set(value.id, value);
        container.constraintList = null;
        container.version++;
        emitTopology(container, 'afterAdd', value);
      } else if (value.type === 'composite' && !container.composites.includes(value)) {
        container.composites.push(value);
        Composite.add(container, Composite.allBodies(value));
        Composite.add(container, Composite.allConstraints(value));
      }
      return container;
    },
    remove(container, value) {
      if (Array.isArray(value)) {
        for (const item of value) Composite.remove(container, item);
      } else if (value?.type === 'body' && container.live.delete(value)) {
        container.bodies.splice(container.bodies.indexOf(value), 1);
        container.bodyIds.delete(value.id);
        container.bodyList = null;
        container.version++;
        if (container.engine?.ready) detachBody(container.engine, value);
        emitTopology(container, 'afterRemove', value);
      } else if (value?.type === 'constraint' && container.constraintIds.get(value.id) === value) {
        container.constraints.splice(container.constraints.indexOf(value), 1);
        container.constraintIds.delete(value.id);
        container.constraintList = null;
        container.version++;
        removeNativeJoint(joints.get(value));
        joints.delete(value);
        emitTopology(container, 'afterRemove', value);
      } else if (value?.type === 'composite') {
        const index = container.composites.indexOf(value);
        if (index < 0) return container;
        container.composites.splice(index, 1);
        Composite.remove(container, Composite.allConstraints(value));
        Composite.remove(container, Composite.allBodies(value));
      }
      return container;
    },
    allBodies(container) { return container.bodyList ??= container.bodies.slice(); },
    allConstraints(container) { return container.constraintList ??= container.constraints.slice(); },
    bodySet(container) { return container.live; },
    get(container, id, kind) {
      return (kind === 'body' ? container.bodyIds : container.constraintIds).get(Number(id)) ?? null;
    },
    clear(container, keepStatic) {
      for (let i = container.constraints.length - 1; i >= 0; i--) Composite.remove(container, container.constraints[i]);
      for (let i = container.bodies.length - 1; i >= 0; i--) {
        if (!keepStatic || !container.bodies[i].isStatic) Composite.remove(container, container.bodies[i]);
      }
      container.composites.length = 0;
      return container;
    }
  };

  const within = (value, min, max) => Math.max(min, Math.min(max, value));

  function containsPart(part, point) {
    if (!Bounds.contains(part.bounds, point)) return false;
    const dx = point.x - part.position.x, dy = point.y - part.position.y;
    if (part.circleRadius) return dx * dx + dy * dy <= part.circleRadius ** 2;
    const vertices = part.vertices;
    for (let i = 0; i < vertices.length; i++) {
      if (cross(vertices[i], vertices[(i + 1) % vertices.length], point) < -0.00001) return false;
    }
    return true;
  }

  function addRegionBody(engine, record) {
    if (record.query === engine.querySerial) return;
    record.query = engine.querySerial;
    const body = record.body, bounds = body.bounds;
    if (bounds.max.x >= engine.queryMinX && bounds.min.x <= engine.queryMaxX &&
        bounds.max.y >= engine.queryMinY && bounds.min.y <= engine.queryMaxY) {
      engine.queryHits.push(body);
    }
  }

  function bodyOrder(a, b) { return records.get(a).order - records.get(b).order; }

  const Query = {
    // The result is scratch storage until the next region query on this world.
    region(world, minX, minY, maxX, maxY) {
      const engine = world.engine;
      if (!engine?.ready) return Composite.allBodies(world);
      const { backend, queryCenter, queryHalfSize, queryHits } = engine;
      engine.querySerial++;
      engine.queryMinX = minX; engine.queryMaxX = maxX;
      engine.queryMinY = minY; engine.queryMaxY = maxY;
      queryHits.length = 0;
      queryCenter.x = (maxX + minX) / (2 * SCALE);
      queryCenter.y = (maxY + minY) / (2 * SCALE);
      queryHalfSize.x = (maxX - minX + 0.2) / (2 * SCALE);
      queryHalfSize.y = (maxY - minY + 0.2) / (2 * SCALE);
      backend.broadPhase.raw.collidersWithAabbIntersectingAabb(backend.narrowPhase.raw, backend.bodies.raw,
        backend.colliders.raw, queryCenter, queryHalfSize, engine.onRegionHit);
      // New/resized/teleported bodies can be queried before the next tick updates
      // the native tree. Confirm current JS bounds for both sources.
      for (const record of engine.unsynced) addRegionBody(engine, record);
      return queryHits;
    },
    nearby(world, point, radius) {
      const hits = Query.region(world, point.x - radius, point.y - radius, point.x + radius, point.y + radius);
      return world.engine?.ready ? hits.sort(bodyOrder) : hits;
    },
    point(bodies, point) {
      const hits = [];
      for (const body of bodies) {
        const first = body.parts.length === 1 ? 0 : 1;
        for (let i = first; i < body.parts.length; i++) {
          if (containsPart(body.parts[i], point)) {
            hits.push(body);
            break;
          }
        }
      }
      return hits;
    },
    collides(body, bodies) {
      const contacts = [];
      const own = metadata(body).colliders;
      if (!own.length) return contacts;
      for (const other of bodies) {
        if (other === body ||
            body.bounds.min.x > other.bounds.max.x + 0.15 || body.bounds.max.x < other.bounds.min.x - 0.15 ||
            body.bounds.min.y > other.bounds.max.y + 0.15 || body.bounds.max.y < other.bounds.min.y - 0.15) continue;
        const candidates = metadata(other).colliders;
        for (const a of own) {
          for (const b of candidates) {
            const pa = a.part.position, pb = b.part.position;
            const contact = a.collider.shape.contactShape({ x: pa.x / SCALE, y: pa.y / SCALE }, a.part.angle,
              b.collider.shape, { x: pb.x / SCALE, y: pb.y / SCALE }, b.part.angle, 0.003);
            if (!contact) continue;
            contacts.push({ bodyA: a.part, bodyB: b.part, parentA: body, parentB: other,
              normal: contact.normal2, depth: -contact.distance * SCALE,
              point: { x: (contact.point1.x + contact.point2.x) * SCALE / 2,
                y: (contact.point1.y + contact.point2.y) * SCALE / 2 } });
          }
        }
      }
      return contacts;
    }
  };

  function instances(capacity) {
    return { capacity, count: 0,
      x: new Float32Array(capacity), y: new Float32Array(capacity), angle: new Float32Array(capacity),
      vx: new Float32Array(capacity), vy: new Float32Array(capacity), spin: new Float32Array(capacity),
      sizeX: new Float32Array(capacity), sizeY: new Float32Array(capacity),
      halfX: new Float32Array(capacity), halfY: new Float32Array(capacity),
      shape: new Uint8Array(capacity), color: new Uint32Array(capacity),
      flags: new Uint8Array(capacity) };
  }

  function collectRender(record) {
    if (record.slot < 0) return;
    const { body, slot, engine } = record;
    const target = engine.renderBodies;
    target.x[slot] = body.position.x; target.y[slot] = body.position.y;
    target.angle[slot] = body.angle;
    target.vx[slot] = body.velocity.x; target.vy[slot] = body.velocity.y;
    target.spin[slot] = body.angularVelocity;
    target.flags[slot] = (body.isStatic ? 1 : 0) | (body.isSleeping ? 2 : 0) | (body.isSensor ? 4 : 0);
    const css = body.render.color || '#00ff41';
    if (record.css !== css) {
      record.css = css;
      const colors = globalThis.ChaosParticles;
      target.color[slot] = colors ? colors.rgba[colors.colorIndex(css)] : 0x00ff41ff;
    }
  }

  function collectShape(record) {
    const { body, slot, engine } = record;
    const shape = inferShape(body);
    const target = engine.renderBodies;
    target.shape[slot] = body.parts.length > 1 ? 4 : shape.kind === 'circle' ? 1 : shape.kind === 'box' ? 2 : 3;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of record.local) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
    target.sizeX[slot] = maxX - minX;
    target.sizeY[slot] = maxY - minY;
    target.halfX[slot] = (maxX - minX) * 0.5;
    target.halfY[slot] = (maxY - minY) * 0.5;
    record.ccdSize = Math.min(target.sizeX[slot], target.sizeY[slot]);
    record.ccdThreshold = Math.min(CCD_SPEED, record.ccdSize * 0.85);
    record.crowdForceLimit = Math.min(FORCE_SPEED,
      Math.max(7, record.ccdSize * 0.75) + Math.max(0, record.ccdSize - 16) * 4);
    record.crowdImpulse = record.ccdSize <= 16 && body.parts.length === 1 &&
      (body.render.type === 'ball' || body.isFragment);
  }

  function reserveInstances(engine) {
    const old = engine.renderBodies;
    if (old.count < old.capacity) return;
    const next = instances(old.capacity * 2);
    for (const key in old) if (ArrayBuffer.isView(old[key])) next[key].set(old[key]);
    next.count = old.count;
    engine.renderBodies = next;
  }

  function colliderDesc(part) {
    const shape = inferShape(part);
    if (shape.kind === 'circle') return rapier.ColliderDesc.ball(shape.radius / SCALE);
    if (shape.kind === 'box') return rapier.ColliderDesc.cuboid(shape.width / (2 * SCALE), shape.height / (2 * SCALE));
    const positions = new Float32Array(shape.points.length * 2);
    for (let i = 0; i < shape.points.length; i++) {
      positions[i * 2] = shape.points[i].x / SCALE;
      positions[i * 2 + 1] = shape.points[i].y / SCALE;
    }
    return rapier.ColliderDesc.convexHull(positions);
  }

  function addCollider(record, part, x, y, angle) {
    const desc = colliderDesc(part)
      .setTranslation(x / SCALE, y / SCALE).setRotation(angle).setDensity(0)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Max)
      .setFrictionCombineRule(rapier.CoefficientCombineRule.Min);
    const collider = record.engine.backend.createCollider(desc, record.rigid);
    const entry = { record, part, collider };
    record.colliders.push(entry);
    record.engine.colliderEntries.set(collider.handle, entry);
  }

  function attachColliders(record) {
    if (record.parts) {
      for (const part of record.parts) addCollider(record, part.body, part.x, part.y, part.angle);
    } else addCollider(record, record.body, 0, 0, 0);
    record.groups = -1;
    record.friction = NaN;
    record.restitution = NaN;
    record.isSensor = undefined;
    record.contactEvents = undefined;
    collectShape(record);
    synchronizeConfig(record);
  }

  function detachColliders(record) {
    const engine = record.engine;
    for (const entry of record.colliders) {
      engine.colliderEntries.delete(entry.collider.handle);
      engine.backend.removeCollider(entry.collider, true);
    }
    record.colliders.length = 0;
  }

  function attachBody(engine, body) {
    const record = metadata(body);
    if (record.rigid) throw new Error('Body already has a physics world');
    if (!record.local) buildGeometry(body);
    reserveInstances(engine);
    record.engine = engine;
    record.slot = engine.renderBodies.count++;
    record.order = engine.nextBodyOrder++;
    record.query = 0;
    record.css = null;
    engine.unsynced.add(record);
    engine.renderRecords.push(record);
    reservePairs(engine, engine.renderRecords.length * 8);

    record.machineTiming = Boolean(body.render.machineUnits);
    record.kinematic = body.isStatic && record.machineTiming &&
      machineActuators.has(body.render.machineShape?.kind ?? body.label);
    const type = record.kinematic ? rapier.RigidBodyType.KinematicPositionBased
      : body.isStatic ? rapier.RigidBodyType.Fixed : rapier.RigidBodyType.Dynamic;
    const desc = new rapier.RigidBodyDesc(type)
      .setTranslation(body.position.x / SCALE, body.position.y / SCALE)
      .setRotation(body.angle)
      .setLinvel(body.velocity.x * SPEED_SCALE, body.velocity.y * SPEED_SCALE)
      .setAngvel(body.angularVelocity * 60)
      .setGravityScale(record.machineTiming ? 0 : 1)
      .setCanSleep(engine.enableSleeping).setSleeping(body.isSleeping);
    record.trail ??= { x: new Float32Array(12), y: new Float32Array(12), head: 11, length: 0 };
    record.trail.length = 0;
    record.rigid = engine.backend.createRigidBody(desc);
    record.ccd = false;
    record.softCcd = false;
    record.air = NaN;
    attachColliders(record);
    updateMass(record);
    if (body.isSleeping) record.rigid.sleep();
    updateGeometry(body);
    collectRender(record);
  }

  function detachBody(engine, body) {
    const record = metadata(body);
    for (let i = engine.world.constraints.length - 1; i >= 0; i--) {
      const link = engine.world.constraints[i];
      if (link.bodyA === body || link.bodyB === body) Composite.remove(engine.world, link);
    }
    detachColliders(record);
    engine.unsynced.delete(record);
    engine.backend.removeRigidBody(record.rigid);
    record.rigid = null;
    record.engine = null;
    const index = record.slot;
    const last = engine.renderRecords.pop();
    engine.renderBodies.count--;
    if (last !== record) {
      engine.renderRecords[index] = last;
      last.slot = index;
      last.css = null;
      collectShape(last);
      collectRender(last);
    }
    record.slot = -1;
  }

  function interactionGroups(filter) {
    // Signed legacy groups are evaluated by the hook. Its broader bit mask
    // lets a positive group override categories as version 1 saves expect.
    if (filter.group > 0) return 0xffffffff;
    if (filter.category === 1 && filter.mask === 0xffffffff) return DEFAULT_GROUPS;
    return ((filter.category & 0xffff) << 16 | filter.mask & 0xffff) >>> 0;
  }

  function synchronizeConfig(record) {
    const { body, rigid } = record;
    if (body.frictionAir !== record.air) {
      record.air = body.frictionAir;
      const damping = record.machineTiming ? 0 : Math.max(0, body.frictionAir) * 60 / Math.max(0.01, 1 - body.frictionAir);
      rigid.setLinearDamping(damping);
      rigid.setAngularDamping(damping);
    }
    const sample = Boolean(record.engine.sampleContacts) && !body.isSensor;
    if (record.sampleContact !== sample || record.contactEvents === undefined) {
      record.sampleContact = sample;
      const basic = body.render.type === 'ball' || (body.render.type === 'block' && body.isFragment);
      // Plain crowd contacts share a visual/audio budget. Tools, intact blocks,
      // and lessons always get the contact transitions needed for gameplay.
      const contactEvents = !sample || !basic || (Math.imul(body.id ^ (body.id >>> 4), 0x9e3779b1) >>> 29) === 0;
      for (let i = 0; i < record.colliders.length; i++) {
        record.colliders[i].collider.setActiveEvents(contactEvents ? rapier.ActiveEvents.COLLISION_EVENTS : 0);
      }
      record.contactEvents = contactEvents;
    }
    const groups = interactionGroups(body.collisionFilter);
    const custom = Boolean(body.collisionFilter.group);
    if (record.groups === groups && record.custom === custom && record.friction === body.friction &&
        record.restitution === body.restitution && record.isSensor === body.isSensor) return;
    record.groups = groups;
    record.custom = custom;
    record.friction = body.friction;
    record.restitution = body.restitution;
    record.isSensor = body.isSensor;
    const hooks = custom ? rapier.ActiveHooks.FILTER_CONTACT_PAIRS | rapier.ActiveHooks.FILTER_INTERSECTION_PAIRS : 0;
    // Match the authored conveyor and rotor transfer speeds in metre units.
    const friction = Math.max(0, body.friction) * (record.machineTiming ? 1.5 : 1);
    for (let i = 0; i < record.colliders.length; i++) {
      const collider = record.colliders[i].collider;
      collider.setCollisionGroups(groups);
      collider.setActiveHooks(hooks);
      collider.setSensor(body.isSensor);
      collider.setFriction(friction);
      collider.setRestitution(within(body.restitution, 0, 1.2));
    }
    collectRender(record);
  }

  function reservePairs(engine, count) {
    const target = engine.pairCapacity;
    if (target >= count) return;
    engine.pairCapacity = Math.max(count, target * 2);
    for (let i = target; i < engine.pairCapacity; i++) {
      const point = { x: 0, y: 0 };
      engine.freePairs.push({ bodyA: null, bodyB: null, isSensor: false, impactSpeed: 0,
        collision: { supports: [point], supportCount: 1 } });
    }
  }

  function recyclePairs(engine) {
    const starts = engine.starts;
    for (let i = 0; i < starts.length; i++) {
      const pair = starts[i];
      pair.bodyA = pair.bodyB = null;
      engine.freePairs.push(pair);
    }
    starts.length = 0;
  }

  function queueCollision(engine, first, second, started) {
    if (!started) return;
    const a = engine.colliderEntries.get(first), b = engine.colliderEntries.get(second);
    if (!a || !b) return;
    const pair = engine.freePairs.pop();
    if (!pair) {
      engine.droppedContacts++;
      return;
    }
    pair.bodyA = a.record.body; pair.bodyB = b.record.body;
    pair.isSensor = pair.bodyA.isSensor || pair.bodyB.isSensor;
    const dx = a.record.preVX - b.record.preVX, dy = a.record.preVY - b.record.preVY;
    pair.impactSpeed = Math.sqrt(dx * dx + dy * dy);
    updateContactPoint(pair, a.part, b.part);
    engine.starts.push(pair);
  }

  function updateContactPoint(pair, a, b) {
    const point = pair.collision.supports[0];
    const minX = Math.max(a.bounds.min.x, b.bounds.min.x), maxX = Math.min(a.bounds.max.x, b.bounds.max.x);
    const minY = Math.max(a.bounds.min.y, b.bounds.min.y), maxY = Math.min(a.bounds.max.y, b.bounds.max.y);
    point.x = (minX + maxX) * 0.5;
    point.y = (minY + maxY) * 0.5;
  }

  function removeNativeJoint(state) {
    if (!state?.joint) return;
    if (state.joint.isValid()) state.engine.backend.removeImpulseJoint(state.joint, true);
    state.joint = null;
  }

  function updateJoint(engine, link, stepScale) {
    const a = link.bodyA ? records.get(link.bodyA) : null;
    const b = link.bodyB ? records.get(link.bodyB) : null;
    if ((link.bodyA && !a?.rigid) || (link.bodyB && !b?.rigid) || (!a && !b)) return;
    let state = joints.get(link);
    if (!state) {
      state = { engine, joint: null, mode: 0 };
      joints.set(link, state);
    }
    const mode = link.stiffness <= 0 ? 0 : link.length === 0 ? 1 : 2;
    if (mode !== state.mode) {
      removeNativeJoint(state);
      state.mode = mode;
      if (mode === 1) {
        const data = rapier.JointData.revolute(
          { x: link.pointA.x / SCALE, y: link.pointA.y / SCALE },
          { x: link.pointB.x / SCALE, y: link.pointB.y / SCALE });
        state.joint = engine.backend.createImpulseJoint(data, a?.rigid ?? engine.anchor, b?.rigid ?? engine.anchor, true);
        state.joint.setContactsEnabled(false);
      }
    }
    if (mode === 2) applySpring(link, a?.body, b?.body, stepScale);
  }

  // Adjustable distance constraints use scalar impulses. This preserves their
  // rest length, damping, and off-center torque while Winch can reel every tick.
  function applySpring(link, a, b, stepScale) {
    const wa = a?.inverseMass ?? 0, wb = b?.inverseMass ?? 0;
    if (!wa && !wb) return;
    const ia = a?.inverseInertia ?? 0, ib = b?.inverseInertia ?? 0;
    const ca = Math.cos(a?.angle ?? 0), sa = Math.sin(a?.angle ?? 0);
    const cb = Math.cos(b?.angle ?? 0), sb = Math.sin(b?.angle ?? 0);
    const ax = ca * link.pointA.x - sa * link.pointA.y, ay = sa * link.pointA.x + ca * link.pointA.y;
    const bx = cb * link.pointB.x - sb * link.pointB.y, by = sb * link.pointB.x + cb * link.pointB.y;
    const dx = (b?.position.x ?? 0) + bx - (a?.position.x ?? 0) - ax;
    const dy = (b?.position.y ?? 0) + by - (a?.position.y ?? 0) - ay;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 0.0001) return;
    const nx = dx / length, ny = dy / length;
    const extension = length - link.length;
    const ra = ax * ny - ay * nx, rb = bx * ny - by * nx;
    const va = (a?.velocity.x ?? 0) * nx + (a?.velocity.y ?? 0) * ny + (a?.angularVelocity ?? 0) * ra;
    const vb = (b?.velocity.x ?? 0) * nx + (b?.velocity.y ?? 0) * ny + (b?.angularVelocity ?? 0) * rb;
    const stiffness = Math.min(0.72, link.stiffness * 2.5);
    const damping = Math.min(0.82, Math.max(link.damping * (stiffness ? 2 : 4), Math.sqrt(stiffness) * 0.55));
    const stepDamping = stepScale === 1 ? damping : 1 - Math.pow(1 - damping, stepScale);
    const correction = within(extension * stiffness * stepScale + (vb - va) * stepDamping,
      -28 * stepScale, 28 * stepScale);
    if (Math.abs(correction) < 0.006 * stepScale) return;
    const impulse = correction / (wa + wb + ra * ra * ia + rb * rb * ib);
    if (wa) {
      setVelocity(a, a.velocity.x + nx * impulse * wa, a.velocity.y + ny * impulse * wa);
      if (ra) setSpin(a, a.angularVelocity + ra * impulse * ia);
    }
    if (wb) {
      setVelocity(b, b.velocity.x - nx * impulse * wb, b.velocity.y - ny * impulse * wb);
      if (rb) setSpin(b, b.angularVelocity - rb * impulse * ib);
    }
  }

  function configureStep(engine, record, gravityX, gravityY, forceDelta, stepScale) {
    const { body, rigid } = record;
    synchronizeConfig(record);
    record.preVX = body.velocity.x;
    record.preVY = body.velocity.y;
    if (body.isStatic) return;

    const raw = engine.backend.bodies.raw;
    const handle = rigid.handle;
    let fx = body.force.x, fy = body.force.y;
    const torque = body.torque;
    const moves = !body.isSleeping || fx || fy;
    // The smallest pieces can otherwise gain several body widths of speed
    // from a single blast. Keep force-driven motion local enough for
    // discrete contacts in crowds and keep commanded launches intact.
    const forceLimit = engine.crowded ? record.crowdForceLimit : FORCE_SPEED;
    const limit = Math.max(forceLimit, body.speed);
    let retention = 1;
    if (moves) {
      if (record.machineTiming) {
        retention = 1 - body.frictionAir;
        if (stepScale !== 1) retention = Math.pow(Math.max(0, retention), stepScale);
        record.preVX *= retention;
        record.preVY *= retention;
      }
      // Velocities and speed limits stay in pixels per 60 Hz tick. Only
      // the change in velocity from acceleration depends on this step's dt.
      record.preVX += gravityX + fx * body.inverseMass * forceDelta;
      record.preVY += gravityY + fy * body.inverseMass * forceDelta;
      const speedSquared = record.preVX * record.preVX + record.preVY * record.preVY;
      if (speedSquared > limit * limit) {
        const ratio = limit / Math.sqrt(speedSquared);
        record.preVX *= ratio;
        record.preVY *= ratio;
        fx = (record.preVX - body.velocity.x - gravityX) * body.mass / forceDelta;
        fy = (record.preVY - body.velocity.y - gravityY) * body.mass / forceDelta;
      }
    }
    // Workbench actuators use the end-of-tick velocity for travel. Integrate
    // their forces once before Rapier resolves contacts and joints.
    if (record.machineTiming && moves) {
      setVelocity(body, record.preVX, record.preVY, Boolean(fx || fy));
      const spin = body.angularVelocity * retention + torque * body.inverseInertia * forceDelta;
      if (spin !== body.angularVelocity) setSpin(body, spin, Boolean(torque));
      body.force.x = body.force.y = body.torque = 0;
      fx = fy = 0;
    }
    if (record.hadForce) {
      raw.rbResetForces(handle, false);
      raw.rbResetTorques(handle, false);
    }
    if (engine.crowded && record.crowdImpulse && !record.machineTiming && !torque && (fx || fy)) {
      // The crowd solver integrates one interval. Apply its linear impulse
      // up front instead of setting and clearing a persistent WASM force.
      engine.rawVector.x = (record.preVX - gravityX) * SPEED_SCALE;
      engine.rawVector.y = (record.preVY - gravityY) * SPEED_SCALE;
      raw.rbSetLinvel(handle, engine.rawVector, body.isSleeping);
      body.force.x = body.force.y = 0;
      fx = fy = 0;
    }
    record.hadForce = !record.machineTiming && (fx !== 0 || fy !== 0 || torque !== 0);
    if (record.hadForce) {
      engine.rawVector.x = fx * FORCE_SCALE;
      engine.rawVector.y = fy * FORCE_SCALE;
      raw.rbAddForce(handle, engine.rawVector, true);
      if (torque) raw.rbAddTorque(handle, torque * FORCE_SCALE / SCALE, true);
      body.force.x = body.force.y = body.torque = 0;
    }
    const speed = Math.max(Math.abs(record.preVX), Math.abs(record.preVY));
    const fast = speed > record.ccdThreshold;
    const hard = Boolean(body.isBullet) || fast && (!engine.crowded || record.machineTiming ||
      body.speed > Math.max(40, record.ccdSize * 2 + 10));
    if (hard !== record.ccd) {
      record.ccd = hard;
      raw.rbEnableCcd(handle, hard);
    }
    const soft = engine.crowded && !hard && speed > 12 && record.ccdSize < SMALL_CCD_PX;
    if (soft !== record.softCcd) {
      record.softCcd = soft;
      raw.rbSetSoftCcdPrediction(handle, soft ? SOFT_CCD_METRES : 0);
    }
  }

  function readMotion(engine, record) {
    const { body, rigid } = record;
    if (body.isStatic) return;
    const sleeping = rigid.isSleeping();
    if (sleeping && body.isSleeping) return;
    const motion = engine.motion;
    readBodyMotion(engine.backend.bodies.raw, rigid.handle, motion);
    body.isSleeping = sleeping;
    body.positionPrev.x = body.position.x;
    body.positionPrev.y = body.position.y;
    body.anglePrev = body.angle;
    const x = motion[0] * SCALE, y = motion[1] * SCALE;
    // Preserve exact quiet coordinates across a float32 round trip.
    if (Math.abs(body.position.x - x) > 0.00002) body.position.x = x;
    if (Math.abs(body.position.y - y) > 0.00002) body.position.y = y;
    const angle = motion[4] + Math.round((body.angle - motion[4]) / TAU) * TAU;
    if (Math.abs(angle - body.angle) > 0.000001) body.angle = angle;
    const vx = Math.abs(body.velocity.x - motion[2] / SPEED_SCALE) < 0.000001 ? body.velocity.x : motion[2] / SPEED_SCALE;
    const vy = Math.abs(body.velocity.y - motion[3] / SPEED_SCALE) < 0.000001 ? body.velocity.y : motion[3] / SPEED_SCALE;
    const spin = motion[5] / 60;
    if (Math.abs(spin - body.angularVelocity) > 0.000001) body.angularVelocity = spin;
    body.angularSpeed = Math.abs(body.angularVelocity);
    const speed = Math.sqrt(vx * vx + vy * vy);
    if (speed > TOP_SPEED) {
      setVelocity(body, vx, vy, false);
    } else {
      body.velocity.x = vx;
      body.velocity.y = vy;
      body.speed = speed;
    }
    updateGeometry(body, record);
    collectRender(record);
  }

  function freeBackend(engine) {
    engine.rawVector.free();
    engine.rawGravity.free();
    engine.queryCenter.free();
    engine.queryHalfSize.free();
    engine.queue.free();
    engine.backend.free();
    engine.ready = false;
  }

  function initializeEngine(engine) {
    const backend = engine.backend = new rapier.World({ x: 0, y: 0 });
    backend.timestep = FIXED_DT;
    backend.maxCcdSubsteps = 2;
    engine.queue = new rapier.EventQueue(true);
    engine.anchor = backend.createRigidBody(rapier.RigidBodyDesc.fixed());
    engine.rawVector = rapier.VectorOps.intoRaw({ x: 0, y: 0 });
    engine.rawGravity = rapier.VectorOps.intoRaw({ x: 0, y: 0 });
    engine.queryCenter = rapier.VectorOps.intoRaw({ x: 0, y: 0 });
    engine.queryHalfSize = rapier.VectorOps.intoRaw({ x: 0, y: 0 });
    engine.onRegionHit = handle => {
      const entry = engine.colliderEntries.get(handle);
      if (entry) addRegionBody(engine, entry.record);
      return true;
    };
    const collisionAllowed = (a, b) => {
      const first = engine.colliderEntries.get(a)?.record.body;
      const second = engine.colliderEntries.get(b)?.record.body;
      return first && second && Detector.canCollide(first.collisionFilter, second.collisionFilter);
    };
    engine.hooks = {
      filterContactPair: (a, b) => collisionAllowed(a, b) ? rapier.SolverFlags.COMPUTE_IMPULSE : null,
      filterIntersectionPair: collisionAllowed
    };
    engine.onCollision = (a, b, started) => queueCollision(engine, a, b, started);
    engine.ready = true;
    for (const body of engine.world.bodies) attachBody(engine, body);
  }

  function step(engine, delta) {
    const backend = engine.backend;
    engine.timing.timestamp += delta;
    engine.timing.lastDelta = delta;
    const stepScale = delta / STEP_MS;
    const forceDelta = STEP_MS_SQUARED * stepScale;
    emit(engine, 'beforeUpdate');
    emit(engine, 'beforeSolve');

    const { renderRecords, gravity, rawGravity, hooks } = engine;
    engine.crowded = renderRecords.length >= CROWD_SIZE && engine.enableSleeping;
    engine.sampleContacts = engine.crowded && engine.crowdContactEffects && !engine.needsAllContacts?.();
    const links = engine.world.constraints;
    for (let i = 0; i < links.length; i++) updateJoint(engine, links[i], stepScale);
    const gx = gravity.x * gravity.scale, gy = gravity.y * gravity.scale;
    const gravityX = gx * forceDelta, gravityY = gy * forceDelta;
    for (let i = 0; i < renderRecords.length; i++) {
      configureStep(engine, renderRecords[i], gravityX, gravityY, forceDelta, stepScale);
    }

    rawGravity.x = gx * FORCE_SCALE;
    rawGravity.y = gy * FORCE_SCALE;
    const iterations = engine.crowded ? 1 : engine.positionIterations;
    if (engine.solverIterations !== iterations) {
      engine.solverIterations = iterations;
      backend.numSolverIterations = iterations;
      backend.maxCcdSubsteps = engine.crowded ? 1 : 2;
    }
    backend.physicsPipeline.raw.stepWithEvents(rawGravity, backend.integrationParameters.raw,
      backend.islands.raw, backend.broadPhase.raw, backend.narrowPhase.raw, backend.bodies.raw,
      backend.colliders.raw, backend.impulseJoints.raw, backend.multibodyJoints.raw,
      backend.ccdSolver.raw, engine.queue.raw, hooks, hooks.filterContactPair, hooks.filterIntersectionPair);
    engine.unsynced.clear();

    for (let i = 0; i < renderRecords.length; i++) readMotion(engine, renderRecords[i]);
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (link.stiffness === 0 && link.damping > 0) applySpring(link, link.bodyA, link.bodyB, stepScale);
    }
    engine.queue.drainCollisionEvents(engine.onCollision);
    if (engine.starts.length) emit(engine, 'collisionStart', engine.starts);
    recyclePairs(engine);
    emit(engine, 'afterUpdate');
    engine.stepCount++;
  }

  const Engine = {
    create(options = {}) {
      const world = composite();
      const engine = {
        world, gravity: { x: 0, y: 1, scale: 0.001 },
        timing: { timestamp: 0, lastDelta: 0, timeScale: 1 },
        enableSleeping: true, positionIterations: 4, velocityIterations: 4, ...options,
        ready: false, accumulator: 0, stepCount: 0, forceScale: 1,
        listeners: Object.create(null), event: { source: null, name: '', timestamp: 0, delta: 0, pairs: null },
        freePairs: [], starts: [],
        pairCapacity: 0, droppedContacts: 0, colliderEntries: new Map(),
        renderRecords: [], renderBodies: instances(256), motion: new Float64Array(6),
        nextBodyOrder: 0, unsynced: new Set(), querySerial: 0, queryHits: []
      };
      world.engine = engine;
      engine.event.source = engine;
      reservePairs(engine, 128);
      if (rapier) initializeEngine(engine);
      else pending.add(engine);
      return engine;
    },
    update(engine, elapsed = STEP_MS) {
      if (!engine.ready || !(elapsed > 0) || !Number.isFinite(elapsed)) return 0;
      const timeScale = engine.timing.timeScale;
      const scaledElapsed = elapsed * timeScale;
      if (!(scaledElapsed > 0)) return 0;
      if (timeScale < 1 && scaledElapsed < STEP_MS) {
        const delta = Math.max(MIN_STEP_MS, scaledElapsed);
        engine.backend.timestep = delta / 1000;
        try {
          step(engine, delta);
        } finally {
          engine.backend.timestep = FIXED_DT;
        }
        return 1;
      }
      engine.accumulator += Math.min(scaledElapsed, STEP_MS * MAX_STEPS);
      let count = 0;
      while (engine.accumulator + 0.000001 >= STEP_MS && count < MAX_STEPS) {
        engine.accumulator -= STEP_MS;
        step(engine, STEP_MS);
        count++;
      }
      return count;
    },
    clear(engine, freshBackend = false) {
      engine.accumulator = 0;
      if (!engine.ready) return;
      engine.queue.clear();
      recyclePairs(engine);
      if (freshBackend && engine.world.bodies.length === 0) {
        // Authored runs start with the same Rapier handles and broad-phase
        // insertion order even after playing a different scene in this tab.
        freeBackend(engine);
        engine.nextBodyOrder = 0;
        engine.solverIterations = undefined;
        initializeEngine(engine);
      }
    },
    renderState(engine) { return engine.renderBodies; },
    dispose(engine) {
      if (!engine.ready) {
        pending.delete(engine);
        return;
      }
      Composite.clear(engine.world);
      Engine.clear(engine);
      freeBackend(engine);
    }
  };

  return { Engine, Bodies, Body, Composite, Constraint, Vector, Bounds, Detector, Events, Query, Sleeping, Common,
    STEP_MS, MIN_STEP_MS, MAX_STEPS, CROWD_SIZE, initialize };
})();
