// Each station earns its output from a native mechanism. The signal wires
// carry that output to the next station, where an independent load is staged.
(() => {
  const DESKTOP = Object.freeze({width:1200, height:580});
  const PHONE = Object.freeze({width:620, height:794});
  const OPENING = 48;
  const RELAY = 26;
  const TAU = 2 * Math.PI;

  const machines = {
    'cinder-foundry': {
      title:'Cinder Foundry', subtitle:'FROM ONE SPARK TO A FULL FURNACE',
      color:'#ffb964', light:'#ffe7ba', dark:'#361c14', seal:'FURNACE FIRED',
      stages:['ramp','dominos','seesaw','conveyor','piston','elevator','wrecking','hatch','cannon','blast'],
      desktop:[[125,157],[354,157],[584,157],[814,157],[1048,157],[1048,393],[814,393],[584,393],[371,393],[148,393]],
      phone:[[106,139],[302,139],[507,139],[507,315],[304,315],[106,315],[106,494],[304,494],[507,494],[302,677]]
    },
    'orbital-bloom': {
      title:'Orbital Bloom', subtitle:'SEND A SIGNAL AROUND THE NIGHT SKY',
      color:'#cda6ff', light:'#e9e7ff', dark:'#221840', seal:'CONSTELLATION LIT',
      stages:['funnel','fan','orbit','portal','magnet','tripwire','wheel','trampoline','catapult','fireworks'],
      desktop:[[131,381],[159,172],[379,140],[606,125],[841,144],[1064,184],[1034,398],[796,426],[563,415],[337,394]],
      phone:[[104,314],[104,137],[304,131],[509,144],[513,317],[513,498],[512,677],[309,680],[106,671],[309,356]]
    },
    'tidal-lock': {
      title:'Tidal Lock', subtitle:'RAISE THE WATERLINE ONE LOCK AT A TIME',
      color:'#5ff4cd', light:'#cdfdec', dark:'#102f37', seal:'TIDE RELEASED',
      stages:['cam','parachute','spring','flipper','pulley','rail','zipline','winch','basket','tide'],
      desktop:[[130,163],[130,394],[357,394],[357,163],[581,163],[581,394],[797,394],[797,163],[1024,164],[1048,384]],
      phone:[[109,127],[109,330],[109,498],[304,498],[304,313],[304,136],[500,137],[500,314],[502,499],[306,681]]
    }
  };

  function point(s, x, y) {
    return {x:s.x + x, y:s.y + y};
  }

  function park(a, body) {
    a.Body.setStatic(body, true);
    body.exampleParked = true;
    return body;
  }

  function release(a, body, vx = 0, vy = 0) {
    a.Body.setStatic(body, false);
    delete body.exampleParked;
    if (vx || vy) a.Body.setVelocity(body, {x:vx, y:vy});
  }

  function load(a, s, x, y, options = {}) {
    const r = options.radius ?? 12;
    return park(a, a.add(a.Bodies.circle(s.x + x, s.y + y, r, {
      density:options.density ?? 0.003,
      friction:options.friction ?? 0.16, frictionAir:0.002, restitution:options.bounce ?? 0.08,
      render:{type:'ball', radius:r, color:options.color ?? s.light}
    })));
  }

  function fixture(a, s, x, y, width, height = 10, angle = 0) {
    return a.add(a.Bodies.rectangle(s.x + x, s.y + y, width, height, {
      isStatic:true, angle, friction:0.75,
      render:{type:'example-fixture', color:s.color, fill:s.color + '25', width, height}
    }));
  }

  function stock(a, s, tool, x, y) {
    return a.spawn(tool, s.x + x, s.y + y);
  }

  function loadMany(a, bodies) {
    for (const body of bodies) release(a, body);
  }

  const stations = {
    ramp: {
      label:'Gravity ramp', output:'Ramp exit',
      build(a, s) {
        s.ramp = a.ramp(point(s, 0, 30), -1);
        const top = Math.min(...s.ramp.vertices.map(v => v.y));
        s.cargo = load(a, s, -22, top - s.y - 30, {radius:14});
        fixture(a, s, 65, 69, 84);
      },
      start(a, s) { release(a, s.cargo); },
      step(a, s) { return s.cargo.position.x > s.x + 52 && s.cargo.position.y > s.y + 13; }
    },
    dominos: {
      label:'Domino run', output:'Last domino down',
      build(a, s) {
        fixture(a, s, 0, 51, 176);
        s.striker = load(a, s, -98, -6, {radius:10, density:0.029});
        s.row = [];
        for (let i = 0; i < 7; i++) {
          s.row.push(park(a, a.domino(point(s, -67 + i * 20, 19), i)));
        }
        s.last = s.row[s.row.length - 1];
      },
      start(a, s) {
        loadMany(a, s.row);
        release(a, s.striker, 6.4);
      },
      step(a, s) { return s.last.angle > 0.64; }
    },
    seesaw: {
      label:'Counterweight', output:'Lever tipped',
      build(a, s) {
        s.lever = a.seesaw(point(s, 0, 26));
        s.cargo = load(a, s, -46, -57, {radius:15, density:0.008});
        fixture(a, s, -55, 62, 46);
      },
      start(a, s) { release(a, s.cargo); },
      step(a, s) { return s.lever.angle < -0.32; }
    },
    conveyor: {
      label:'Conveyor', output:'Belt delivery',
      build(a, s) {
        s.belt = stock(a, s, 'conveyor-right', 0, 28);
        s.cargo = load(a, s, -37, 7, {radius:11, density:0.0007, friction:0.002});
        fixture(a, s, 73, 61, 66);
      },
      start(a, s) { release(a, s.cargo); },
      step(a, s) { return s.cargo.position.x > s.x + 48; }
    },
    piston: {
      label:'Piston press', output:'Piston pushed steel',
      build(a, s) {
        s.piston = a.piston(point(s, -68, 3));
        s.cargo = load(a, s, -40, 10, {radius:13, density:0.006, friction:0.05});
        fixture(a, s, 13, 29, 145);
      },
      start(a, s) {
        release(a, s.cargo);
        a.extend(s.piston);
      },
      step(a, s) { return s.cargo.position.x > s.x + 44; }
    },
    elevator: {
      label:'Freight elevator', output:'Load raised',
      build(a, s) {
        s.lift = a.elevator(point(s, 0, 52), s.y - 60);
        s.cargo = load(a, s, 0, 31, {radius:13});
      },
      start(a, s) {
        release(a, s.cargo);
        a.raise(s.lift);
      },
      step(a, s) { return s.cargo.position.y < s.y - 54 && s.lift.body.position.y < s.y - 41; }
    },
    wrecking: {
      label:'Wrecking swing', output:'Pendulum struck',
      build(a, s) {
        s.bob = park(a, a.wrecking(point(s, -9, -77), point(s, -79, -15)));
        s.cargo = load(a, s, 24, 33, {radius:12, density:0.0015});
        fixture(a, s, 52, 54, 92);
      },
      start(a, s) { loadMany(a, [s.bob, s.cargo]); },
      step(a, s) { return s.cargo.position.x > s.x + 54; }
    },
    hatch: {
      label:'Drop hatch', output:'Hatch drop',
      build(a, s) {
        s.hatch = a.hatch(point(s, 0, 8));
        s.cargo = load(a, s, 27, -8, {radius:11});
        fixture(a, s, 24, 74, 106);
      },
      start(a, s) {
        release(a, s.cargo);
        a.open(s.hatch);
      },
      step(a, s) { return s.hatch.body.hatchOpen && s.cargo.position.y > s.y + 47; }
    },
    cannon: {
      label:'Ignition shot', output:'Cannon struck plate',
      build(a, s) {
        s.cannon = a.cannon(point(s, -50, 29));
        s.witness = fixture(a, s, 82, -28, 14, 112);
      },
      start(a, s) { s.cargo = a.fire(s.cannon).ball; },
      step(a, s) { return s.contacted === true; }
    },
    blast: {
      label:'Blast gallery', output:'Three charges · tower down',
      build(a, s) {
        s.bombs = [-108, 0, 108].map(x => park(a, stock(a, s, 'bomb', x, 39)));
        // Outside a direct A-to-C hop. Only these fuses use the physics clock.
        s.bombs[1].exampleFuse = 15;
        s.bombs[2].exampleFuse = 18;
        s.bombs.forEach((bomb, i) => { bomb.exampleBlastSeed = 342 + i * 37; });
        fixture(a, s, 0, 67, 254, 14);
        s.tower = [];
        for (let tier = 0; tier < 5; tier++) {
          for (let i = 0; i < 4; i++) {
            const x = (tier % 2 ? 17 : 0) + (i - 1.5) * 34;
            const body = a.Bodies.rectangle(s.x + x, s.y + 16 - 19 * tier, 32, 17, {
              density:0.001, friction:0.7,
              render:{type:'jenga', color:tier % 2 ? '#ffd393' : '#cb6b48'}
            });
            s.tower.push(park(a, a.add(body)));
          }
        }
      },
      start(a, s) {
        loadMany(a, s.tower);
        a.blast(s.bombs[0]);
      },
      step(a, s) {
        if (a.has(s.bombs[2])) return false;
        if (!s.burst) {
          s.burst = true;
          for (const bomb of s.bombs) a.burst(bomb.position, s.color, '#fff1ac', 42, 1.3, true);
        }
        let scattered = 0;
        for (const body of s.tower) if (Math.abs(body.position.x - s.x) > 92 || body.position.y < s.y - 109) scattered++;
        return scattered >= 6;
      }
    },
    funnel: {
      label:'Prism chute', output:'Funnel cleared',
      build(a, s) {
        a.funnel(point(s, 0, 7));
        s.cargo = load(a, s, -27, -66, {radius:9});
        fixture(a, s, 0, 75, 65);
      },
      start(a, s) { release(a, s.cargo, 0.8); },
      step(a, s) { return s.cargo.position.y > s.y + 54 && Math.abs(s.cargo.position.x - s.x) < 26; }
    },
    fan: {
      label:'Updraft', output:'Updraft touched crown',
      build(a, s) {
        s.fan = stock(a, s, 'fan', 0, 54);
        s.fan.fanRange = 145;
        s.cargo = load(a, s, 0, 20, {radius:11, density:0.0007});
        s.witness = fixture(a, s, 0, -50, 76);
      },
      start(a, s) { release(a, s.cargo); },
      step(a, s) { return s.contacted === true; }
    },
    orbit: {
      label:'Orbital sling', output:'Three-quarter orbit',
      build(a, s) {
        s.center = point(s, 0, 0);
        s.cargo = load(a, s, 0, -44, {radius:10});
        a.add(a.Bodies.circle(s.x, s.y, 12, {
          isStatic:true, render:{type:'ball', radius:12, color:'#9878ee'}
        }));
      },
      start(a, s) {
        release(a, s.cargo);
        a.orbit(s.cargo, s.center, 44);
      },
      step(a, s) {
        if (s.cargo.position.y > s.y + 24) s.passedSouth = true;
        return s.passedSouth && s.cargo.position.x < s.x - 26 && s.cargo.position.y < s.y - 15;
      }
    },
    portal: {
      label:'Twin portals', output:'Portal exit',
      build(a, s) {
        a.portal(point(s, -39, 6));
        a.portal(point(s, 49, -22));
        s.cargo = load(a, s, -47, -60, {radius:10});
        fixture(a, s, 52, 57, 66);
      },
      start(a, s) { release(a, s.cargo, 0.35, 1.7); },
      step(a, s) {
        return s.cargo.position.x > s.x + 30 && s.cargo.position.y > s.y - 3;
      }
    },
    magnet: {
      label:'Polarity trap', output:'Magnetic docking',
      build(a, s) {
        s.witness = stock(a, s, 'magnet', 38, 5);
        s.cargo = load(a, s, -74, 5, {radius:11, density:0.0009});
        fixture(a, s, -23, 22, 134);
      },
      start(a, s) { release(a, s.cargo); },
      step(a, s) { return s.contacted === true; }
    },
    tripwire: {
      label:'Light gate', output:'Tripwire kicked',
      build(a, s) {
        s.wire = a.tripwire(point(s, -50, 17), point(s, 50, 17), -1);
        s.cargo = load(a, s, 0, -57, {radius:12});
      },
      start(a, s) { release(a, s.cargo, 0, 1.1); },
      step(a, s) { return s.wire.cooldowns.has(s.cargo.id) && s.cargo.velocity.y < -8; }
    },
    wheel: {
      label:'Pinwheel', output:'Rotor spun',
      build(a, s) {
        s.rotor = park(a, a.pinwheel(point(s, 0, 10)));
        s.cargo = load(a, s, 43, -62, {radius:16, density:0.024});
      },
      start(a, s) { loadMany(a, [s.cargo, s.rotor]); },
      step(a, s) { return s.rotor.angle > 0.43; }
    },
    trampoline: {
      label:'Springboard', output:'Rebound above ring',
      build(a, s) {
        stock(a, s, 'trampoline', 0, 55);
        s.cargo = load(a, s, -5, -40, {radius:12});
      },
      start(a, s) { release(a, s.cargo, 0.65, 0.8); },
      step(a, s) { return s.cargo.position.y < s.y - 56 && s.cargo.velocity.y < -6; }
    },
    catapult: {
      label:'Sky catapult', output:'Catapult lofted',
      build(a, s) {
        s.arm = a.catapult(point(s, -76, 29));
        const {x,y} = a.catapultCup(s.arm);
        s.cargo = load(a, s, x - s.x, y - s.y - 10);
      },
      start(a, s) {
        release(a, s.cargo);
        a.cast(s.arm);
      },
      step(a, s) { return s.cargo.position.y < s.y - 38 && s.cargo.position.x > s.x + 54; }
    },
    fireworks: {
      label:'Rocket volley', output:'Five rockets · sky lit',
      build(a, s) {
        const colors = ['#ffc766','#ff85d9','#e5dcff','#9abaff','#75f2ed'];
        s.rockets = colors.map((color, i) => {
          const body = a.rocket(point(s, (i - 2) * 31, 38 + Math.abs(i - 2) * 6), color);
          a.Body.setAngle(body, (i - 2) * 0.145);
          return park(a, body);
        });
      },
      start(a, s) { s.fired = 0; },
      step(a, s, elapsed) {
        for (let i = 0; i < s.rockets.length; i++) {
          const rocket = s.rockets[i];
          const ring = Math.abs(i - 2);
          if (rocket.isStatic && elapsed >= 1 + ring * 12) release(a, rocket, (i - 2) * 0.55, -2.6);
          if (rocket.position.y < s.y - 96 - (2 - ring) * 19 && (s.fired & (1 << i)) === 0) {
            s.fired |= 1 << i;
            a.burst(rocket.position, rocket.render.color, '#fff1ff', 116, 1.75);
            a.remove(rocket);
          }
        }
        return s.fired === 31;
      }
    },
    cam: {
      label:'Eccentric cam', output:'Cam lifted follower',
      build(a, s) {
        s.cam = a.cam(point(s, 0, 24));
        s.cargo = load(a, s, 0, s.cam.position.y - s.y - s.cam.render.radius - 10.4, {radius:10});
        fixture(a, s, -17, -11, 7, 79);
        fixture(a, s, 17, -11, 7, 79);
        s.beginY = s.cargo.position.y;
      },
      start(a, s) {
        release(a, s.cargo);
        s.cam.camRunning = true;
      },
      step(a, s) {
        if (s.cargo.position.y > s.beginY - 19) return false;
        s.cam.camRunning = false;
        return true;
      }
    },
    parachute: {
      label:'Parachute', output:'Canopy delivery',
      build(a, s) {
        s.cargo = load(a, s, 0, -43, {radius:11});
        a.parachute(s.cargo);
        s.witness = fixture(a, s, 0, 67, 86);
      },
      start(a, s) { release(a, s.cargo); },
      step(a, s) { return s.contacted === true; }
    },
    spring: {
      label:'Tension spring', output:'Spring retracted',
      build(a, s) {
        s.anchor = load(a, s, -57, -12, {radius:8, color:s.color});
        s.cargo = load(a, s, 53, -12, {radius:14});
        a.spring(s.anchor, s.cargo);
      },
      start(a, s) { release(a, s.cargo); },
      step(a, s) { return s.cargo.position.x < s.x + 14 && s.cargo.velocity.x < 0; }
    },
    flipper: {
      label:'Pinball gate', output:'Flipper lifted pearl',
      build(a, s) {
        s.flipper = a.flipper(point(s, -34, 27));
        s.cargo = load(a, s, 18, 5, {radius:10, density:0.0009});
      },
      start(a, s) {
        release(a, s.cargo);
        a.flip(s.flipper);
      },
      step(a, s) { return s.cargo.position.y < s.y - 21 && s.cargo.velocity.y < -2; }
    },
    pulley: {
      label:'Pulley lock', output:'Counterweight rose',
      build(a, s) {
        s.weight = load(a, s, -38, 10, {radius:16, density:0.016});
        s.cargo = load(a, s, 38, 40, {radius:11, density:0.002});
        a.pulley(s.weight, s.cargo, point(s, 0, -56));
        fixture(a, s, -35, 72, 50);
      },
      start(a, s) { loadMany(a, [s.weight, s.cargo]); },
      step(a, s) { return s.cargo.position.y < s.y + 17 && s.weight.position.y > s.y + 36; }
    },
    rail: {
      label:'Inclined rail', output:'Rail terminus',
      build(a, s) {
        s.cargo = load(a, s, -66, -35);
        s.end = point(s, 69, 39);
        a.rail(s.cargo, s.end);
      },
      start(a, s) { release(a, s.cargo, 1.9, 1.05); },
      step(a, s) { return s.cargo.position.x > s.end.x - 11; }
    },
    zipline: {
      label:'Cable shuttle', output:'Zipline arrived',
      build(a, s) {
        s.cargo = load(a, s, 66, -46, {radius:14});
        s.end = point(s, -70, 37);
        s.cableStart = point(s, 66, -46);
        fixture(a, s, -60, 68, 63);
      },
      start(a, s) {
        release(a, s.cargo);
        a.zipline(s.cargo, s.end);
      },
      step(a, s) { return !s.cargo.isZiplining && s.cargo.position.x < s.end.x + 8; }
    },
    winch: {
      label:'Recovery winch', output:'Winch hauled load',
      build(a, s) {
        s.cargo = load(a, s, 0, 59, {radius:14, density:0.006});
        s.winch = a.winch(s.cargo, point(s, 0, -66));
      },
      start(a, s) {
        release(a, s.cargo);
        s.winch.targetLength = s.winch.minLength;
        s.winch.direction = -1;
        s.winch.arrivedTarget = null;
      },
      step(a, s) { return s.winch.constraint.length <= s.winch.minLength + 5 && s.cargo.position.y < s.y - 12; }
    },
    basket: {
      label:'Pearl receiver', output:'Three pearls caught',
      build(a, s) {
        s.basket = a.basket(point(s, 0, 36));
        s.pearls = [-25,0,25].map((x, i) => load(a, s, x, -59 + i * 9, {radius:9}));
      },
      start(a, s) { loadMany(a, s.pearls); },
      step(a, s) {
        for (const pearl of s.pearls) {
          if (Math.abs(pearl.position.x - s.x) > 42 || pearl.position.y < s.y + 39 || pearl.speed > 1.5) return false;
        }
        return true;
      }
    },
    tide: {
      label:'Three tidal vents', output:'Lunar tide · all vents open',
      build(a, s) {
        const colors = ['#60ffbb','#ace7ff','#ffe194'];
        s.balloons = [];
        for (let column = 0; column < 3; column++) {
          const x = (column - 1) * 62;
          fixture(a, s, x, 69, 53, 13);
          for (let row = 0; row < 3; row++) {
            const body = stock(a, s, 'balloon', x, 46 - row * 42);
            const scale = 14 / body.render.radius;
            a.Body.scale(body, scale, scale);
            body.render.radius = 14;
            a.Body.setDensity(body, 0.00078);
            a.Body.setRenderColor(body, colors[column]);
            s.balloons.push(park(a, body));
          }
        }
      },
      start(a, s) {
        a.gravity('Moon', 0.166);
        s.vented = 0;
      },
      step(a, s, elapsed) {
        for (let i = 0; i < s.balloons.length; i++) {
          const balloon = s.balloons[i];
          const row = i % 3;
          const col = Math.floor(i / 3);
          if (balloon.isStatic && elapsed >= 1 + (2 - row) * 13 + col * 5) release(a, balloon, (col - 1) * 0.35);
        }
        for (let column = 0; column < 3; column++) {
          const tail = s.balloons[column * 3];
          if (tail.position.y > s.y - 60 || (s.vented & (1 << column))) continue;
          s.vented |= 1 << column;
          a.burst(tail.position, tail.render.color, '#e0fffa', 68, 1.55);
        }
        return s.vented === 7;
      }
    }
  };

  function build(id, a, phone) {
    const design = machines[id];
    const machine = {id, phone, clock:0, wakeAt:OPENING, activeSince:-1, milestones:[], stations:[]};
    const layout = phone ? design.phone : design.desktop;
    a.gravity(id === 'orbital-bloom' ? 'Mars' : 'Earth', id === 'orbital-bloom' ? 0.378 : 1);
    for (let i = 0; i < design.stages.length; i++) {
      const [x,y] = layout[i];
      const station = {x,y,color:design.color,light:design.light};
      a.beginStation(i);
      stations[design.stages[i]].build(a, station);
      a.endStation(i);
      machine.stations.push(station);
    }
    return machine;
  }

  function tick(machine, a, delta) {
    const design = machines[machine.id];
    const index = machine.milestones.length;
    if (index === design.stages.length) return;
    machine.clock += delta;
    if (machine.clock < machine.wakeAt) return;
    const stage = stations[design.stages[index]];
    const station = machine.stations[index];
    if (machine.activeSince === -1) {
      machine.activeSince = machine.clock;
      a.beginStation(index);
      stage.start(a, station);
      a.endStation(index);
      a.note(index);
      return;
    }
    if (!stage.step(a, station, machine.clock - machine.activeSince)) return;
    machine.milestones.push(Math.round(machine.clock * 1000 / 60));
    machine.activeSince = -1;
    machine.wakeAt = machine.clock + RELAY;
    if (index === design.stages.length - 1) a.finish(station, design.color);
  }

  function contacts(machine, pairs) {
    if (machine.activeSince === -1) return;
    const station = machine.stations[machine.milestones.length];
    if (!station?.witness || station.contacted) return;
    const {cargo, witness} = station;
    for (const {bodyA, bodyB} of pairs) {
      if ((bodyA === cargo && bodyB === witness) || (bodyB === cargo && bodyA === witness)) {
        station.contacted = true;
        return;
      }
    }
  }

  function progress(machine) {
    if (!machine) return null;
    const keys = machines[machine.id].stages;
    return {
      id:machine.id,
      elapsedMs:Math.round(machine.clock * 1000 / 60),
      active:machine.activeSince === -1 ? null : keys[machine.milestones.length],
      finale:machine.milestones.length === keys.length,
      milestones:machine.milestones.map((ms, i) => ({id:keys[i], label:stations[keys[i]].output, ms}))
    };
  }

  function valid(machine) {
    if (machine === null) return true;
    const design = machine && Object.hasOwn(machines, machine.id) && machines[machine.id];
    return Boolean(design && typeof machine.phone === 'boolean' &&
      Number.isFinite(machine.clock) && Number.isFinite(machine.wakeAt) && Number.isFinite(machine.activeSince) &&
      Array.isArray(machine.stations) && machine.stations.length === design.stages.length &&
      machine.stations.every(station => Number.isFinite(station?.x) && Number.isFinite(station?.y)) &&
      Array.isArray(machine.milestones) && machine.milestones.length <= design.stages.length &&
      machine.milestones.every((ms, i, all) => Number.isFinite(ms) && ms >= 0 && (i === 0 || ms > all[i - 1])));
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  }

  function prepare(machine, createCanvas) {
    const design = machines[machine.id];
    const {width,height} = machine.phone ? PHONE : DESKTOP;
    const paint = createCanvas();
    paint.width = width;
    paint.height = height;
    const g = paint.getContext('2d');
    const wash = g.createLinearGradient(0, 0, width, height);
    wash.addColorStop(0, design.dark + '74');
    wash.addColorStop(0.62, '#0b101a20');
    wash.addColorStop(1, design.dark + 'a0');
    g.fillStyle = wash;
    g.fillRect(0,0,width,height);
    g.lineWidth = 1;
    g.strokeStyle = design.color + '48';
    roundedRect(g, 13, 12, width - 26, height - 25, 10);
    g.stroke();

    g.strokeStyle = design.color + '18';
    g.fillStyle = design.color + '35';
    if (machine.id === 'cinder-foundry') {
      for (let x = 26; x < width - 34; x += 14) {
        g.beginPath();
        g.moveTo(x, height - 30);
        g.lineTo(x + 8, height - 42);
        g.stroke();
      }
      for (let x = 32; x < width - 30; x += 26) g.fillRect(x, 74, 3, 3);
    } else if (machine.id === 'orbital-bloom') {
      g.beginPath();
      g.ellipse(width * 0.51, height * 0.52, width * 0.42, height * 0.37, -0.04, 0, TAU);
      g.stroke();
      for (let i = 0; i < 84; i++) {
        const x = 30 + (i * 197.32) % (width - 60);
        const y = 78 + (i * 91.37) % (height - 115);
        g.fillRect(x, y, i % 9 === 0 ? 3 : 1.2, i % 9 === 0 ? 3 : 1.2);
      }
    } else {
      for (let y = 90; y < height - 20; y += 28) {
        g.fillRect(23, y, y % 56 === 34 ? 14 : 6, 1);
        g.fillRect(width - 36, y, y % 56 === 34 ? 14 : 6, 1);
      }
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        const y = height - 34 - i * 14;
        g.moveTo(30,y);
        g.bezierCurveTo(width * 0.32,y - 15,width * 0.64,y + 16,width - 30,y);
        g.stroke();
      }
    }

    g.textAlign = 'left';
    g.fillStyle = design.light;
    g.font = '700 32px system-ui';
    g.fillText(design.title, 32, 48);
    g.fillStyle = design.color;
    g.font = '13px monospace';
    g.fillText(design.subtitle, 34, 69);
    const nodes = machine.stations.map(({x,y}, i) => ({
      x, y:Math.min(y + (machine.phone ? 85 : 86), height - 27),
      text:stations[design.stages[i]].label, number:String(i + 1)
    }));
    // Signal strands sit behind the equipment and leave the label faces clear.
    const links = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const from = nodes[i], to = nodes[i + 1];
      const bend = (from.x + to.x) / 2;
      links.push({from,to,bend});
      strand(g, links[i], design.color + '43', 1.5);
    }
    for (const station of machine.stations) {
      if (!station.cableStart) continue;
      g.strokeStyle = design.color + '69';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(station.cableStart.x, station.cableStart.y);
      g.lineTo(station.end.x, station.end.y);
      g.stroke();
    }
    return {paint,nodes,links, wire:design.color + 'a8', dim:design.color + '55',
      counts:Array.from({length:nodes.length}, (_, n) => n + ' / ' + nodes.length)};
  }

  function strand(g, link, color, width) {
    const {from,to,bend} = link;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(from.x,from.y);
    g.bezierCurveTo(bend,from.y,bend,to.y,to.x,to.y);
    g.stroke();
  }

  function backdrop(g, machine, art) {
    const design = machines[machine.id];
    const completed = machine.milestones.length;
    g.drawImage(art.paint, 0, 0);
    const connected = Math.min(completed, art.links.length);
    for (let i = 0; i < connected; i++) strand(g, art.links[i], art.wire, 2);
    const link = art.links[completed - 1];
    if (link && machine.activeSince === -1) {
      const t = 1 - Math.max(0, machine.wakeAt - machine.clock) / RELAY;
      const {from,to,bend} = link;
      const u = 1 - t;
      g.fillStyle = design.light;
      g.beginPath();
      g.arc(u*u*u*from.x + 3*u*t*bend + t*t*t*to.x,
        u*u*(1 + 2*t)*from.y + t*t*(3 - 2*t)*to.y, 4, 0, TAU);
      g.fill();
    }
  }

  function labels(g, machine, art) {
    const design = machines[machine.id];
    const completed = machine.milestones.length;
    const active = machine.activeSince === -1 ? -1 : completed;
    const done = completed === art.nodes.length;
    g.save();
    g.font = machine.phone ? '600 19px system-ui' : '600 13px system-ui';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    for (let i = 0; i < art.nodes.length; i++) {
      const node = art.nodes[i];
      const isActive = i === active;
      const lit = isActive || i < completed;
      const width = machine.phone ? 174 : 155;
      roundedRect(g, node.x - width / 2, node.y - 12, width, 24, 5);
      g.fillStyle = isActive ? design.color : '#111622f2';
      g.fill();
      g.strokeStyle = lit ? design.color : art.dim;
      g.lineWidth = isActive ? 2 : 1;
      g.stroke();
      g.fillStyle = isActive ? '#171720' : lit ? design.light : '#bbc2d0';
      g.fillText(node.text, node.x + 10, node.y, width - 34);
      g.fillStyle = isActive ? '#301d34' : design.color;
      g.fillText(node.number, node.x - width / 2 + 14, node.y);
    }
    g.textAlign = 'right';
    g.fillStyle = done ? design.light : design.color;
    g.font = done ? '700 18px system-ui' : '15px monospace';
    const viewport = machine.phone ? PHONE : DESKTOP;
    g.fillText(done ? design.seal : art.counts[completed], viewport.width - 33, 46);
    g.restore();
  }

  globalThis.ChaosRubeMachines = Object.freeze({
    ids:Object.freeze(Object.keys(machines)), build, tick, contacts, valid, progress, prepare, backdrop, labels,
    viewport:phone => phone ? PHONE : DESKTOP
  });
})();
