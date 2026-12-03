// Built-in machines are authored sandbox assemblies. The ledger below reads
// contacts, tool state and body positions, and never runs a tool or moves a body.
(() => {
  const DESKTOP = Object.freeze({width:1200, height:580});
  const PHONE = Object.freeze({width:620, height:794});
  const TAU = 2 * Math.PI;

  const machines = {
    'cinder-foundry': {
      title:'Cinder Foundry', subtitle:'ORE HANDLING / FURNACE IGNITION',
      color:'#ffb964', light:'#ffe7ba', dark:'#361c14', seal:'FURNACE FIRED',
      stages:[
        ['ramp','Feed ramp'], ['dominos','Domino drive'], ['transfer','Transfer ore'],
        ['seesaw','Tip deck'], ['conveyor','Belt drive'], ['chute','Return chute'],
        ['trigger','Firing gate'], ['cannon','Ore shot'], ['charge','First charge'],
        ['blast','Blast gallery']
      ],
      build:cinderFoundry
    },
    'orbital-bloom': {
      title:'Orbital Bloom', subtitle:'PRISM INLET / CONSTELLATION ARRAY',
      color:'#cda6ff', light:'#e9e7ff', dark:'#221840', seal:'CONSTELLATION LIT',
      stages:[
        ['funnel','Prism inlet'], ['rail','Approach rail'], ['portal','Twin portals'],
        ['trampoline','Springboard'], ['tripwire','Light gate'], ['wheel','Pinwheel'],
        ['magnet','Magnetic bend'], ['chute','Launch chute'], ['ignition','Ignition'], ['fireworks','Constellation']
      ],
      build:orbitalBloom
    },
    'tidal-lock': {
      title:'Tidal Lock', subtitle:'PEARL RACE / LUNAR VENTS',
      color:'#5ff4cd', light:'#cdfdec', dark:'#102f37', seal:'TIDE RELEASED',
      stages:[
        ['ramp','Head race'], ['pendulum','Bell weight'], ['pearl','Pearl release'],
        ['sluice','Upper sluice'], ['spillway','Spillway'], ['conveyor','Lock belt'],
        ['funnel','Intake funnel'], ['gravity','Lunar switch'], ['basket','Pearl basket'],
        ['tide','Tidal vents']
      ],
      build:tidalLock
    }
  };

  function rail(a, d, name, x1, y1, x2, y2, thick = 9, friction = 0.22) {
    const width = Math.hypot(x2 - x1, y2 - y1);
    return a.add(a.Bodies.rectangle((x1 + x2) / 2, (y1 + y2) / 2, width, thick, {
      isStatic:true, angle:Math.atan2(y2 - y1, x2 - x1), friction, restitution:0.04,
      label:name, render:{type:'example-fixture', color:d.color, fill:d.color + '37', width, height:thick}
    }));
  }

  function marble(a, d, name, x, y, radius, density, frictionAir = 0.002) {
    return a.add(a.Bodies.circle(x, y, radius, {
      label:name, density, friction:0.14, frictionAir, restitution:0.06,
      render:{type:'ball', radius, color:d.light}
    }));
  }

  function marker(x, y, test, body, limit, extra) {
    return {x,y,test,body,limit,extra,reached:false};
  }

  function cinderFoundry(a, d, phone) {
    const x = phone ? 0 : 230;
    const y = phone ? 70 : 0;
    const lead = marble(a,d,'feed ore',x + 77, y + 109, 16, 0.022);
    rail(a,d,'feed ramp',x + 55,y + 134,x + 216,y + 198);
    rail(a,d,'domino deck',x + 207,y + 198,x + 392,y + 198);
    const row = Array.from({length:7}, (_,i) => a.domino(x + 222 + i * 22,y + 166,i));
    const last = row[6];
    const ore = marble(a,d,'transfer ore',x + 384,y + 183,10,0.0025);
    const tip = a.seesaw(x + 373, y + 244);
    const belt = a.belt(x + 492, y + 296, 130, 1);
    rail(a,d,'right catch',x + 597,y + 250,x + 597,y + 376);
    const chute = rail(a,d,'return chute',x + 597,y + 344,x + 476,y + 407);
    rail(a,d,'catch bin',x + 565,y + 445,x + 408,y + 445);
    const cannon = a.cannon(x + 390,y + 455,-1);
    const firing = a.tripwire(x + 504,y + 360,x + 504,y + 410,-1,{kind:'cannon',body:cannon});
    const first = a.bomb(x + 230,y + 466,342);
    const second = a.bomb(x + 129,y + 466,379);
    const third = a.bomb(x + 26,y + 466,416);
    a.tripwire(x + 244,y + 352,x + 244,y + 419,-1,{kind:'bomb',body:first});
    rail(a,d,'furnace floor',x + 1,y + 490,x + 261,y + 490,14);
    rail(a,d,'tower scaffold',x + 61,y + 437,x + 200,y + 437);
    const tower = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 4; col++) {
        tower.push(a.add(a.Bodies.rectangle(x + 83 + col * 29 + row % 2 * 10,y + 420 - row * 22,28,21,{
          density:0.0012,friction:0.65,restitution:0.08,
          render:{type:'jenga',color:row % 2 ? '#ffd393' : '#cb6b48'}
        })));
      }
    }
    return [
      marker(x+148,y+116,'x>',lead,x+142), marker(x+294,y+216,'contact',ore,last),
      marker(x+411,y+143,'y>',ore,y+207), marker(x+375,y+287,'angle>',tip,0.18),
      marker(x+513,y+267,'contact',ore,belt), marker(x+509,y+392,'contact',ore,chute),
      marker(x+525,y+433,'wire',firing), marker(x+313,y+431,'shot',firing,x+278),
      marker(x+217,y+492,'gone',first), marker(x+112,y+275,'blast',third,y+287,{second,tower})
    ];
  }

  function orbitalBloom(a, d, phone) {
    const x = phone ? 0 : 90;
    const dx = phone ? 0 : 485;
    const dy = phone ? 246 : -2;
    const pearl = marble(a,d,'prism marble',x + 91,100,10,0.004);
    const funnel = a.funnel(x + 127,140);
    const approach = rail(a,d,'approach rail',x + 79,191,x + 382,284);
    const entry = a.portal(x + 389,273);
    const exit = a.portal(dx + 169,dy + 299);
    const spring = a.trampoline(dx + 218,dy + 382,139);
    const light = a.tripwire(dx + 264,dy + 230,dx + 264,dy + 369,-1);
    const wheel = a.pinwheel(dx + 328,dy + 279);
    const magnet = a.magnet(dx + 441,dy + 238, false);
    const gutter = rail(a,d,'launch chute',dx + 300,dy + 331,dx + 508,dy + 402);
    // Catch high rebounds that miss the return chute before they re-enter the light gates.
    rail(a,d,'return hood',dx + 100,dy + 165,dx + 218,dy + 165);
    const rackX = phone ? 510 : 1073, rackY = phone ? 322 : 427;
    rail(a,d,'launch rack',rackX-80,rackY+32,rackX+80,rackY+32,12);
    const ignition = a.tripwire(dx + 278,dy + 285,dx + 278,dy + 321,-1,
      {kind:'fireworks',x:rackX,y:rackY,shots:a.fireworkRack(rackX,rackY)});
    return [
      marker(x+155,89,'y>',pearl,173), marker(x+225,257,'contact',pearl,approach),
      marker(x+390,317,'portal',pearl,exit,entry), marker(dx+219,dy+405,'contact',pearl,spring),
      marker(dx+260,dy+206,'wire',light), marker(dx+353,dy+226,'contact',pearl,wheel),
      marker(dx+454,dy+199,'magnet',pearl,magnet,146), marker(dx+350,dy+388,'contact',pearl,gutter),
      marker(dx+247,dy+(phone ? 87 : 150),'wire',ignition), marker(rackX,rackY+54,'fireworks',ignition)
    ];
  }

  function tidalLock(a, d, phone) {
    const x = phone ? 0 : 205;
    const y = phone ? 75 : 0;
    const current = marble(a,d,'headwater',x+70,y+105,17,0.029);
    rail(a,d,'head race',x+50,y+131,x+250,y+196);
    const weight = a.wrecking(x+260,y+91,x+260,y+169);
    const pearl = marble(a,d,'lock pearl',x+308,y+171,12,0.0027);
    rail(a,d,'pearl berth',x+285,y+189,x+319,y+189);
    const upper = rail(a,d,'upper sluice',x+325,y+219,x+542,y+272);
    rail(a,d,'spillway wall',x+576,y+257,x+576,y+363);
    const spill = rail(a,d,'spillway',x+576,y+311,x+424,y+352);
    rail(a,d,'headwater sump',x+235,y+292,x+293,y+292);
    rail(a,d,'sump stop',x+293,y+266,x+293,y+295);
    const belt = a.belt(x+334,y+377,176,-1);
    const funnel = a.funnel(x+208,y+427);
    const moon = a.tripwire(x+175,y+470,x+241,y+470,1,{kind:'gravity',planet:'Moon'});
    const basket = a.basket(x+208,y+510);
    const balloons = [], gates = [];
    for (let lane = 0; lane < 3; lane++) {
      const bx = phone ? 312 + lane * 111 : 842 + lane * 111;
      const roof = phone ? 652 : 405;
      gates.push(a.hatch(bx,roof,true));
      rail(a,d,'vent divider',bx-55,roof-11,bx-55,roof+113);
      for (let row = 0; row < 3; row++) {
        balloons.push(a.balloon(bx-32+row*32,roof+24+row%2*8,['#68fbc3','#9ddcff','#ffe58c'][lane]));
      }
    }
    const bx = phone ? 534 : 1064;
    rail(a,d,'vent divider',bx+55,phone?641:394,bx+55,phone?765:518);
    const vent = a.tripwire(x+178,y+485,x+238,y+485,1,{kind:'hatch',bodies:gates});
    return [
      marker(x+130,y+109,'x>',current,x+135), marker(x+261,y+69,'contact',current,weight),
      marker(x+309,y+148,'x>',pearl,x+326), marker(x+416,y+217,'contact',pearl,upper),
      marker(x+496,y+330,'contact',pearl,spill), marker(x+345,y+405,'contact',pearl,belt),
      marker(x+189,y+398,'contact',pearl,funnel[0]), marker(x+117,y+479,'wire',moon),
      marker(x+205,y+543,'catch',pearl,basket,vent), marker(phone?435:924,phone?603:318,'rise',balloons,phone?548:310)
    ];
  }

  function build(id, a, phone) {
    const design = machines[id];
    a.gravity(id === 'orbital-bloom' ? 'Mars' : 'Earth', id === 'orbital-bloom' ? 0.378 : 1);
    return {version:2,id,phone,clock:0,milestones:[],ledger:design.build(a,design,phone)};
  }

  function contacts(machine, pairs) {
    for (const witness of machine.ledger) {
      if (witness.test !== 'contact' || witness.reached) continue;
      for (const pair of pairs) {
        const a = pair.bodyA.parent, b = pair.bodyB.parent;
        if ((a === witness.body && b === witness.limit) || (b === witness.body && a === witness.limit)) {
          witness.reached = true;
          break;
        }
      }
    }
  }

  function observed(w, view) {
    const {body,limit,extra} = w;
    switch (w.test) {
      case 'contact': return w.reached;
      case 'catch': return extra.fired && view.has(limit) && view.has(body) &&
        body.position.y > limit.position.y - 15 && Math.abs(body.position.x - limit.position.x) < 33;
      case 'x>': return view.has(body) && body.position.x > limit;
      case 'y>': return view.has(body) && body.position.y > limit;
      case 'angle>': return view.has(body) && Math.abs(body.angle) > limit;
      case 'portal': return body.lastPortalExit === limit && view.has(body);
      case 'wire': return body.fired === true || body.cooldowns.size > 0;
      case 'magnet': return body.velocity.x < -1 && view.has(body) && view.has(limit) && Math.hypot(body.position.x-limit.position.x,body.position.y-limit.position.y) < extra;
      case 'shot': return body.output?.shot?.position.x < limit;
      case 'gone': return body.detonated === true;
      case 'blast': {
        if (!body.detonated || !extra.second.detonated) return false;
        let scattered = 0;
        for (const brick of extra.tower) if (brick.position.y < limit || Math.abs(brick.angle) > 0.8) scattered++;
        return scattered >= 6;
      }
      case 'fireworks':
        if (!body.fired || !body.output?.shots) return false;
        for (const shot of body.output.shots) if (!shot.fireworkBurst) return false;
        return true;
      case 'rise':
        for (const balloon of body) if (balloon.position.y >= limit || !view.has(balloon)) return false;
        return true;
      default: return false;
    }
  }

  function tick(machine, view, delta) {
    if (machine.milestones.length === machine.ledger.length) return;
    machine.clock += delta;
    for (const witness of machine.ledger) if (!witness.reached && observed(witness, view)) witness.reached = true;
    if (machine.ledger[machine.milestones.length].reached) {
      machine.milestones.push(Math.round(machine.clock * 1000 / 60));
    }
  }

  function progress(machine) {
    if (!machine) return null;
    const {stages} = machines[machine.id];
    const next = machine.milestones.length;
    return {
      id:machine.id, elapsedMs:Math.round(machine.clock * 1000 / 60),
      active:stages[next]?.[0] ?? null, finale:next === stages.length,
      milestones:machine.milestones.map((ms,i) => ({id:stages[i][0],label:stages[i][1],ms}))
    };
  }

  function validWitness(witness) {
    if (!Number.isFinite(witness?.x) || !Number.isFinite(witness?.y) ||
        typeof witness.reached !== 'boolean' || !witness.body) return false;
    const {test,body,limit,extra} = witness;
    const isBody = value => value?.type === 'body';
    switch (test) {
      case 'x>':
      case 'y>':
      case 'angle>': return isBody(body) && Number.isFinite(limit);
      case 'contact':
      case 'magnet': return isBody(body) && isBody(limit);
      case 'portal': return isBody(body) && Number.isFinite(limit?.x) && Number.isFinite(limit?.y);
      case 'wire': return body.cooldowns instanceof Map;
      case 'shot': return body.cooldowns instanceof Map && Number.isFinite(limit);
      case 'gone': return isBody(body) && body.isBomb;
      case 'blast': return isBody(body) && body.isBomb && Number.isFinite(limit) &&
        isBody(extra?.second) && Array.isArray(extra?.tower) && extra.tower.every(isBody);
      case 'fireworks': return body.cooldowns instanceof Map;
      case 'catch': return isBody(body) && isBody(limit) && extra?.cooldowns instanceof Map;
      case 'rise': return Array.isArray(body) && body.length > 0 && body.every(isBody) && Number.isFinite(limit);
      default: return false;
    }
  }

  function valid(machine) {
    const design = machine && Object.hasOwn(machines, machine.id) && machines[machine.id];
    return Boolean(design && machine.version === 2 && typeof machine.phone === 'boolean' &&
      Number.isFinite(machine.clock) && machine.clock >= 0 &&
      Array.isArray(machine.ledger) && machine.ledger.length === design.stages.length &&
      machine.ledger.every(validWitness) &&
      Array.isArray(machine.milestones) && machine.milestones.length <= design.stages.length &&
      machine.milestones.every((ms,i,all) => Number.isFinite(ms) && ms >= 0 && (i === 0 || ms > all[i - 1])));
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
    const nodes = machine.ledger.map(({x,y}, i) => ({
      x, y, text:design.stages[i][1], number:String(i + 1)
    }));
    return {paint,nodes,dim:design.color + '67',
      counts:Array.from({length:nodes.length}, (_, n) => n + ' / ' + nodes.length)};
  }

  function backdrop(g, art) {
    g.drawImage(art.paint, 0, 0);
  }

  function labels(g, machine, art) {
    const design = machines[machine.id];
    const completed = machine.milestones.length;
    const done = completed === art.nodes.length;
    g.save();
    g.font = machine.phone ? '700 15px system-ui' : '700 13px system-ui';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    for (let i = 0; i < art.nodes.length; i++) {
      const node = art.nodes[i];
      const active = i === completed;
      const width = Math.max(77, node.text.length * (machine.phone ? 7.8 : 7) + 28);
      roundedRect(g, node.x - width / 2, node.y - 10, width, 20, 5);
      g.fillStyle = active ? design.color : '#111622ef';
      g.fill();
      g.strokeStyle = i <= completed ? design.color : art.dim;
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = active ? '#171720' : i < completed ? design.light : '#bbc2d0';
      g.fillText(node.text, node.x + 8, node.y, width - 24);
      g.fillText(node.number, node.x - width / 2 + 11, node.y);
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
