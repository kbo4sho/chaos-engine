// Built-in machines are authored sandbox assemblies. The ledger below reads
// contacts, tool state and body positions, and never runs a tool or moves a body.
(() => {
  const DESKTOP = Object.freeze({width:1500, height:1120});
  const PHONE = Object.freeze({width:960, height:1310});
  const LEGACY_DESKTOP = Object.freeze({width:1200, height:580});
  const LEGACY_PHONE = Object.freeze({width:620, height:794});
  const RELAY_Y = 558;
  const TAU = 2 * Math.PI;

  const machines = {
    'cinder-foundry': {
      title:'Cinder Foundry', subtitle:'ORE HANDLING / FURNACE IGNITION',
      wings:['Ore wash','Slag sorting'], wingColors:['#ffad63','#ef7161'], bay:'Blast furnace',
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
      wings:['Violet cluster','Blue cluster'], wingColors:['#d996ff','#82beff'], bay:'Constellation rack',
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
      wings:['West reservoir','East reservoir'], wingColors:['#81f2d6','#7dc4f5'], bay:'Lunar spillway',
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

  function cinderFoundry(a, d, phone, xOffset, yOffset) {
    const x = xOffset + (phone ? 0 : 250);
    const y = yOffset + (phone ? 70 : 0);
    const lead = marble(a,d,'feed ore',x + 77, y + 26, 16, 0.022);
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
    const firing = a.tripwire(x + 504,y + 360,x + 504,y + 410,-1,{kind:'cannon',body:cannon},ore);
    const first = a.bomb(x + 230,y + 466,342);
    const second = a.bomb(x + 129,y + 466,379);
    const third = a.bomb(x + 26,y + 466,416);
    a.tripwire(x + 244,y + 352,x + 244,y + 419,-1,{kind:'bomb',body:first},cannon);
    rail(a,d,'furnace floor',x + 1,y + 490,x + 261,y + 490,14);
    rail(a,d,'tower scaffold',x + 6,y + 437,x + 200,y + 437);
    rail(a,d,'upper scaffold',x + 6,y + 377,x + 200,y + 377,7);
    rail(a,d,'left tower buttress',x + 5,y + 303,x + 5,y + 437,7);
    rail(a,d,'right tower buttress',x + 200,y + 303,x + 200,y + 437,7);
    rail(a,d,'charge rack',x - 82,y + 533,x + 274,y + 533,12);
    const charges = [second,third];
    for (let i = 0; i < 9; i++) charges.push(a.bomb(x - 61 + i*38,y + 510,500 + i*37));
    const tower = [];
    for (let row = 0; row < 10; row++) {
      for (let col = 0; col < 14; col++) {
        tower.push(a.add(a.Bodies.rectangle(x + 16 + col*13.2,y + 426 - row*12,12.6,11.4,{
          density:0.0012,friction:0.75,restitution:0.06,
          render:{type:'jenga',color:row % 2 ? '#ffd393' : '#cb6b48'}
        })));
      }
    }
    return {lead, ledger:[
      marker(x+148,y+116,'x>',lead,x+142), marker(x+294,y+216,'contact',ore,last),
      marker(x+411,y+143,'y>',ore,y+207), marker(x+375,y+287,'angle>',tip,0.18),
      marker(x+513,y+267,'contact',ore,belt), marker(x+509,y+392,'contact',ore,chute),
      marker(x+525,y+433,'wire',firing), marker(x+313,y+431,'shot',firing,x+278),
      marker(x+217,y+492,'gone',first), marker(x+112,y+275,'blast',third,y+287,{second,tower,charges,origin:{x,y}})
    ]};
  }

  function orbitalBloom(a, d, phone, xOffset, yOffset) {
    const x = xOffset + (phone ? 0 : 90);
    const dx = xOffset + (phone ? 0 : 485);
    const dy = yOffset + (phone ? 246 : -2);
    const pearl = marble(a,d,'prism marble',x + 91,yOffset + 70,10,0.004);
    const funnel = a.funnel(x + 127,yOffset + 140);
    const approach = rail(a,d,'approach rail',x + 79,yOffset + 191,x + 382,yOffset + 284);
    const entry = a.portal(x + 389,yOffset + 273);
    const exit = a.portal(dx + 169,dy + 299);
    const spring = a.trampoline(dx + 218,dy + 382,139);
    const light = a.tripwire(dx + 286,dy + 270,dx + 286,dy + 357,-1,null,pearl);
    const wheel = a.pinwheel(dx + 359,dy + 222,0.54);
    const magnet = a.magnet(dx + 448,dy + 326, false);
    rail(a,d,'failed launch sump',dx + 171,dy + 420,dx + 303,dy + 390,8);
    rail(a,d,'sump heel',dx + 171,dy + 380,dx + 171,dy + 423,7);
    rail(a,d,'sump lip',dx + 295,dy + 379,dx + 295,dy + 394,7);
    const gutter = rail(a,d,'launch chute',dx + 271,dy + 437,dx + 463,dy + 376);
    rail(a,d,'return stop',dx + 465,dy + 120,dx + 465,dy + 384);
    rail(a,d,'return guard',dx + 252,dy + 205,dx + 252,dy + 322);
    // Catch high rebounds that miss the return chute before they re-enter the light gates.
    rail(a,d,'return hood',dx + 100,dy + 165,dx + 218,dy + 165);
    const rackX = xOffset + (phone ? 510 : 1073), rackY = yOffset + (phone ? 322 : 427);
    const shots = [];
    const banks = phone
      ? [[rackX,rackY],[xOffset+608,yOffset+710],[xOffset+72,yOffset+707]]
      : [[rackX,rackY],[rackX-172,rackY+68],[rackX+172,rackY+68]];
    for (const [bankX,bankY] of banks) {
      rail(a,d,'launch rack',bankX-80,bankY+32,bankX+80,bankY+32,12);
      shots.push(...a.fireworkRack(bankX,bankY));
    }
    const ignition = a.tripwire(dx + 189,dy + 450,dx + 275,dy + 450,1,
      {kind:'fireworks',x:rackX,y:rackY,shots},pearl);
    return {lead:pearl, ledger:[
      marker(x+155,yOffset+89,'y>',pearl,yOffset+173), marker(x+225,yOffset+257,'contact',pearl,approach),
      marker(x+390,yOffset+317,'portal',pearl,exit,entry), marker(dx+219,dy+405,'contact',pearl,spring),
      marker(dx+287,dy+262,'wire',light), marker(dx+359,dy+184,'contact',pearl,wheel),
      marker(dx+452,dy+269,'magnet',pearl,magnet,146), marker(dx+350,dy+436,'contact',pearl,gutter),
      marker(dx+238,dy+473,'wire',ignition), marker(rackX,rackY+54,'fireworks',ignition)
    ]};
  }

  function tidalLock(a, d, phone, xOffset, yOffset) {
    const x = xOffset + (phone ? 0 : 205);
    const y = yOffset + (phone ? 75 : 0);
    const current = marble(a,d,'headwater',x+70,y+24,17,0.029);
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
    const moon = a.tripwire(x+175,y+470,x+241,y+470,1,{kind:'gravity',planet:'Moon'},pearl);
    const basket = a.basket(x+208,y+510);
    const balloons = [], gates = [];
    // The six closed vent glass channels sit behind the cargo deck. Their
    // bodies contact other vent hardware instead of the equipment in front.
    const ventLayer = {category:0x0080,mask:0x0080};
    const ventSolid = body => {
      Object.assign(body.collisionFilter,ventLayer);
      return body;
    };
    const roof = yOffset + (phone ? 618 : 396);
    const firstWell = phone ? 128 : 772;
    const wells = 6;
    for (let lane = 0; lane < wells; lane++) {
      const bx = firstWell + lane * 119;
      gates.push(ventSolid(a.hatch(bx,roof,true)));
      ventSolid(rail(a,d,'vent divider',bx-59,roof-150,bx-59,roof+128,7));
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          balloons.push(ventSolid(a.balloon(bx-33+col*33,roof+23+row*27,['#68fbc3','#9ddcff','#ffe58c'][lane % 3])));
        }
      }
    }
    const lastWell = firstWell + (wells-1)*119;
    ventSolid(rail(a,d,'vent divider',lastWell+59,roof-150,lastWell+59,roof+128,7));
    ventSolid(rail(a,d,'vent crown',firstWell-59,roof-150,lastWell+59,roof-150,8));
    const vent = a.tripwire(x+178,y+485,x+238,y+485,1,{kind:'hatch',bodies:gates},pearl);
    return {lead:current, ledger:[
      marker(x+130,y+109,'x>',current,x+135), marker(x+261,y+69,'contact',current,weight),
      marker(x+309,y+148,'x>',pearl,x+326), marker(x+416,y+217,'contact',pearl,upper),
      marker(x+496,y+330,'contact',pearl,spill), marker(x+345,y+405,'contact',pearl,belt),
      marker(x+189,y+398,'contact',pearl,funnel[0]), marker(x+117,y+479,'wire',moon),
      marker(x+205,y+543,'catch',pearl,basket,vent), marker((firstWell+lastWell)/2,roof-76,'rise',balloons,roof-54)
    ]};
  }

  const relayStages = [
    ['split','Open both hoppers'],
    ['west-shower','West avalanche'], ['east-shower','East avalanche'],
    ['west-upper','West upper tier'], ['east-upper','East upper tier'],
    ['west-lower','West lower tier'], ['east-lower','East lower tier'],
    ['merge','Two-key interlock'], ['dispatch','Dispatch hatch']
  ];

  const megaStages = Object.fromEntries(Object.entries(machines).map(([id,design]) =>
    [id, relayStages.concat(design.stages)]));

  function stageList(id, version) {
    return version === 2 ? machines[id].stages : megaStages[id];
  }

  function compactDomino(a, d, x, floor, height, index) {
    const width = height * 0.19;
    const body = a.add(a.Bodies.rectangle(x, floor - 4 - height / 2, width, height, {
      label:'domino-run', density:0.0035, restitution:0.06, friction:0.76,
      render:{type:'domino', width, height, color:index % 3 ? d.color : d.light}
    }));
    body.isDominoRun = true;
    body.material = 'wood';
    return body;
  }

  function dominoTier(a, d, phone, first, last, floor, name) {
    const direction = Math.sign(last - first);
    const height = phone ? 33 : 42;
    const gaps = Math.floor(Math.abs(last-first) / (phone ? 17 : 22));
    rail(a,d,name + ' deck',first - direction*43,floor,last + direction*7,floor,8,0.78);
    rail(a,d,name + ' striker ramp',first - direction*86,floor-75,first - direction*21,floor-26,7);
    const sx = first - direction*50;
    const hatchY = floor - 82;
    const gate = a.hatch(sx,hatchY,false,direction,44);
    marble(a,d,name + ' striker',sx,hatchY-20,13,0.044);
    for (let i = 0; i < gaps; i++) compactDomino(a,d,first + (last-first)*i/gaps,floor,height,i);
    const terminal = compactDomino(a,d,last,floor,height,gaps);
    terminal.label = name + ' terminal domino';
    return {gate, last:terminal};
  }

  function branch(a, d, id, width, phone, side, lock) {
    const center = width/2;
    const x = side === 1 ? v => v : v => width-v;
    const west = side === 1;
    const color = d.wingColors[west ? 0 : 1];
    const tint = {...d, color, light:color};
    const name = west ? 'west' : 'east';
    const hopperX = phone ? 150 : id === 'orbital-bloom' ? 403 : 233;
    const hopper = a.hatch(x(hopperX),173,false);
    rail(a,tint,name + ' hopper wall',x(hopperX-54),89,x(hopperX-54),174,6);
    rail(a,tint,name + ' hopper wall',x(hopperX+54),89,x(hopperX+54),174,6);
    const radius = phone ? 3.9 : 4.1;
    const rows = phone ? 7 : 9;
    const columns = phone ? 9 : 11;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        marble(a,(row + col) % 4 ? tint : d,name + ' hopper marble',
          x(hopperX + (col - (columns-1)/2)*9 + (row%2 ? 1.2 : -1.2)),160 - row*9.2,radius,0.0028);
      }
    }

    const span = phone ? 73 : 102;
    rail(a,tint,name + ' pin channel',x(hopperX-54),173,x(hopperX-span),274,7);
    rail(a,tint,name + ' pin channel',x(hopperX+54),173,x(hopperX+span),274,7);
    rail(a,tint,name + ' catch wall',x(hopperX-span),270,x(hopperX-span),336,7);
    rail(a,tint,name + ' catch wall',x(hopperX+span),270,x(hopperX+span),336,7);
    rail(a,tint,name + ' catch basin',x(hopperX-span),336,x(hopperX+span),336,9);
    const pinRows = phone ? 5 : 6;
    for (let row = 0; row < pinRows; row++) {
      const count = (phone ? 7 : 9) + row % 2;
      for (let col = 0; col < count; col++) {
        const r = row % 2 ? 3.5 : 2.8;
        a.add(a.Bodies.circle(x(hopperX + (col-(count-1)/2)*15.5),197 + row*15.6,r,{
          isStatic:true,label:'pachinko pin', restitution:0.29,
          render:{type:'ball',radius:r,color:row % 2 ? color : d.light}
        }));
      }
    }
    if (id === 'orbital-bloom') {
      a.pinwheel(x(hopperX-39),281,0.30);
      a.pinwheel(x(hopperX+39),281,0.30);
    } else if (id === 'tidal-lock') {
      rail(a,tint,name + ' diversion sill',x(hopperX-62),286,x(hopperX-24),303,6);
      rail(a,tint,name + ' diversion sill',x(hopperX+64),284,x(hopperX+22),303,6);
    } else {
      rail(a,tint,name + ' sizing baffle',x(hopperX-43),289,x(hopperX+39),302,7);
    }

    const outer = phone ? 88 : id === 'orbital-bloom' ? 236 : 118;
    const inner = center - (phone ? 112 : 124) - (west ? 0 : 16);
    const top = dominoTier(a,tint,phone,x(outer),x(inner),433,name + ' upper');
    const bottom = dominoTier(a,tint,phone,x(inner),x(outer),548,name + ' lower');
    const shower = a.tripwire(x(hopperX-span+3),316,x(hopperX+span-3),316,1,{kind:'hatch',bodies:[top.gate]});
    const upper = a.tripwire(x(inner+14),391,x(inner+14),445,1,{kind:'hatch',bodies:[bottom.gate]},top.last);
    const lower = a.tripwire(x(outer-14),504,x(outer-14),561,1,{kind:'hatch',bodies:[lock]},bottom.last);
    return {hopper, witnesses:[
      marker(x(hopperX),317,'wire',shower),
      marker(x(inner+14),427,'wire',upper),
      marker(x(outer-14),547,'wire',lower)
    ]};
  }

  function build(id, a, phone) {
    const design = machines[id];
    const {width} = viewport(phone, 3);
    const center = width/2;
    a.gravity(id === 'orbital-bloom' ? 'Mars' : 'Earth', id === 'orbital-bloom' ? 0.378 : 1);
    const {lead,ledger} = design.build(a,design,phone,phone ? 162 : 150,RELAY_Y);
    const {x:dispatchX,y:dispatchY} = lead.position;
    const dispatch = a.hatch(dispatchX,dispatchY+lead.circleRadius+7,false,1,62);
    rail(a,design,'dispatch guide',dispatchX-24,dispatchY-20,dispatchX-24,dispatchY+61,6);
    rail(a,design,'dispatch guide',dispatchX+24,dispatchY-20,dispatchX+24,dispatchY+61,6);
    const lockA = a.hatch(center,421,false,1,60);
    const lockB = a.hatch(center,512,false,-1,60);
    const left = branch(a,design,id,width,phone,1,lockA);
    const right = branch(a,design,id,width,phone,-1,lockB);
    const triggerKey = marble(a,design,'splitter key',center,118,15,0.009);
    const split = a.tripwire(center-28,159,center+28,159,1,{kind:'hatch',bodies:[left.hopper,right.hopper]},triggerKey);
    rail(a,design,'start cup',center-38,193,center+38,193,10);
    rail(a,design,'key shaft',center-27,363,center-27,626,7);
    rail(a,design,'key shaft',center+27,363,center+27,626,7);
    rail(a,design,'key receiver',center-30,626,center+30,626,9);
    const key = marble(a,design,'interlock key',center,393,14,0.012,phone && id === 'cinder-foundry' ? 0.12 : 0.002);
    const merge = a.tripwire(center-23,569,center+23,569,1,{kind:'hatch',bodies:[dispatch]},key);
    return {version:3,id,phone,clock:0,milestones:[],ledger:[
      marker(center,159,'wire',split),
      left.witnesses[0],right.witnesses[0],
      left.witnesses[1],right.witnesses[1],
      left.witnesses[2],right.witnesses[2],
      marker(center,569,'wire',merge),
      marker(lead.position.x,lead.position.y-23,'opened',dispatch),
      ...ledger
    ]};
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
      case 'opened': return body.hatchOpen && view.has(body);
      case 'wire': return body.fired === true || body.cooldowns.size > 0;
      case 'magnet': return body.velocity.x < -1 && view.has(body) && view.has(limit) && Math.hypot(body.position.x-limit.position.x,body.position.y-limit.position.y) < extra;
      case 'shot': return body.output?.shot?.position.x < limit;
      case 'gone': return body.detonated === true;
      case 'blast': {
        if (!body.detonated || !extra.second.detonated) return false;
        if (extra.charges) for (const charge of extra.charges) if (!charge.detonated) return false;
        let scattered = 0;
        for (let i = 0; i < extra.tower.length; i++) {
          const brick = extra.tower[i];
          const col = i % 14, row = Math.floor(i / 14);
          if (brick.position.y < limit || Math.abs(brick.angle) > 0.8 ||
              extra.origin && (Math.abs(brick.position.x - extra.origin.x - 16 - col*13.2) > 28 ||
                Math.abs(brick.position.y - extra.origin.y - 426 + row*12) > 36)) scattered++;
        }
        return scattered >= (extra.charges ? 65 : 6);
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
    const stages = stageList(machine.id, machine.version);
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
      case 'opened': return isBody(body) && body.isHatch;
      case 'wire': return body.cooldowns instanceof Map;
      case 'shot': return body.cooldowns instanceof Map && Number.isFinite(limit);
      case 'gone': return isBody(body) && body.isBomb;
      case 'blast': return isBody(body) && body.isBomb && Number.isFinite(limit) &&
        isBody(extra?.second) && Array.isArray(extra?.tower) && extra.tower.every(isBody) &&
        (extra.charges === undefined || Array.isArray(extra.charges) && extra.charges.every(isBody) &&
          Number.isFinite(extra.origin?.x) && Number.isFinite(extra.origin?.y));
      case 'fireworks': return body.cooldowns instanceof Map;
      case 'catch': return isBody(body) && isBody(limit) && extra?.cooldowns instanceof Map;
      case 'rise': return Array.isArray(body) && body.length > 0 && body.every(isBody) && Number.isFinite(limit);
      default: return false;
    }
  }

  function valid(machine) {
    const design = machine && Object.hasOwn(machines, machine.id) && machines[machine.id];
    return Boolean(design && [2,3].includes(machine.version) && typeof machine.phone === 'boolean' &&
      Number.isFinite(machine.clock) && machine.clock >= 0 &&
      Array.isArray(machine.ledger) && machine.ledger.length === stageList(machine.id, machine.version).length &&
      machine.ledger.every(validWitness) &&
      Array.isArray(machine.milestones) && machine.milestones.length <= machine.ledger.length &&
      machine.milestones.every((ms,i,all) => Number.isFinite(ms) && ms >= 0 && (i === 0 || ms > all[i - 1])));
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  }

  function paintMegaBay(g, machine, design, width, height) {
    const center = width/2;
    const pad = 27;
    const corridor = machine.phone ? 73 : 81;
    const wingWidth = center - pad - corridor;
    const boxes = [pad,center+corridor];
    for (let i = 0; i < 2; i++) {
      const x = boxes[i];
      const color = design.wingColors[i];
      const tint = g.createLinearGradient(x,90,x+wingWidth,568);
      tint.addColorStop(0,color + '1b');
      tint.addColorStop(1,color + '06');
      roundedRect(g,x,89,wingWidth,477,13);
      g.fillStyle = tint;
      g.fill();
      g.strokeStyle = color + '52';
      g.stroke();
      g.strokeStyle = color + '25';
      for (const y of [340,449]) {
        g.beginPath();
        g.moveTo(x+10,y);
        g.lineTo(x+wingWidth-10,y);
        g.stroke();
      }
      g.font = machine.phone ? '700 22px system-ui' : '700 24px system-ui';
      g.fillStyle = color;
      const hopperIsInner = !machine.phone && machine.id === 'orbital-bloom';
      const labelOnRight = hopperIsInner ? i === 1 : i === 0;
      g.textAlign = labelOnRight ? 'right' : 'left';
      g.fillText(design.wings[i],labelOnRight ? x+wingWidth-15 : x+15,121,machine.phone ? 130 : 230);
      g.font = 'bold 17px monospace';
      g.fillStyle = color + '99';
      g.textAlign = i ? 'right' : 'left';
      const inset = i ? x+wingWidth-15 : x+15;
      g.fillText(i ? 'UPPER TIER  ◀' : 'UPPER TIER  ▶',inset,451);
      g.fillText(i ? 'LOWER TIER  ▶' : 'LOWER TIER  ◀',inset,565);
    }

    g.textAlign = 'center';
    g.font = '700 19px monospace';
    g.fillStyle = design.color;
    g.fillText('INLET',center,103);
    g.fillText('INTERLOCK',center,354);
    g.textAlign = 'left';
    roundedRect(g,pad,615,width-pad*2,height-641,13);
    g.fillStyle = design.dark + '53';
    g.fill();
    g.strokeStyle = design.color + '54';
    g.stroke();
    g.font = '700 27px system-ui';
    g.fillStyle = design.light;
    g.fillText(design.bay,pad+17,648);

    g.strokeStyle = design.color + '2b';
    if (machine.id === 'cinder-foundry') {
      // Riveted plate and furnace louvers.
      for (let x = pad+14; x < width-pad; x+=17) {
        g.beginPath();
        g.moveTo(x,height-38);
        g.lineTo(x+8,height-52);
        g.stroke();
      }
      for (let y = 690; y < height-52; y+=34) {
        g.fillStyle = design.color + '31';
        g.fillRect(pad+11,y,5,5);
        g.fillRect(width-pad-16,y,5,5);
      }
    } else if (machine.id === 'orbital-bloom') {
      // Orbit tracks and parallax-free reference stars.
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.ellipse(width*.54,615+(height-615)*.46,width*(.18+i*.097),(height-615)*(.21+i*.061),-.13,0,TAU);
        g.stroke();
      }
      for (let i = 0; i < 122; i++) {
        const x = pad+20 + (i*197.32)%(width-pad*2-40);
        const y = 660 + (i*91.37)%(height-710);
        g.fillStyle = i%9 ? design.color + '38' : design.light + '8a';
        g.fillRect(x,y,i%9 ? 1.4 : 3,i%9 ? 1.4 : 3);
      }
    } else {
      // Depth ticks and spillway contour lines.
      for (let y = 668; y < height-30; y += 23) {
        const length = y % 46 === 24 ? 16 : 8;
        g.fillStyle = design.color + '54';
        g.fillRect(pad+7,y,length,1.4);
        g.fillRect(width-pad-7-length,y,length,1.4);
      }
      for (let i = 0; i < 6; i++) {
        const y = height - 44 - i*17;
        g.beginPath();
        g.moveTo(pad+20,y);
        g.bezierCurveTo(width*.32,y-33,width*.66,y+22,width-pad-20,y);
        g.stroke();
      }
    }
  }

  function prepare(machine, createCanvas) {
    const design = machines[machine.id];
    const {width,height} = viewport(machine.phone, machine.version);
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
    if (machine.version === 3) {
      paintMegaBay(g,machine,design,width,height);
    } else if (machine.id === 'cinder-foundry') {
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
    g.font = machine.version === 3 ? '750 39px system-ui' : '700 32px system-ui';
    g.fillText(design.title, 32, 48);
    g.fillStyle = design.color;
    g.font = machine.version === 3 ? '700 20px monospace' : '13px monospace';
    g.fillText(design.subtitle, 34, 69);
    const stages = stageList(machine.id, machine.version);
    const nodes = machine.ledger.map(({x,y}, i) => ({
      x, y, text:stages[i][1], number:String(i + 1)
    }));
    return {paint,nodes,dim:design.color + '67',width,
      lampStart:machine.phone ? 207 : machine.id === 'orbital-bloom' ? 45 : 473,
      counts:Array.from({length:nodes.length}, (_, n) => String(n+1).padStart(2,'0') + ' / ' + nodes.length)};
  }

  function backdrop(g, art) {
    g.drawImage(art.paint, 0, 0);
  }

  function megaLabels(g, machine, design, art) {
    const completed = machine.milestones.length;
    const active = art.nodes[completed];
    const right = art.width - 32;
    g.save();
    g.textAlign = 'right';
    g.fillStyle = active ? design.light : design.color;
    g.font = '750 29px system-ui';
    g.fillText(active ? active.text : design.seal,right,46);
    g.font = 'bold 20px monospace';
    g.fillStyle = design.color;
    g.fillText(active ? art.counts[completed] : art.counts[art.nodes.length-1],right,71);
    if (active) {
      g.strokeStyle = design.color;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(active.x,active.y,15,0,TAU);
      g.stroke();
      g.fillStyle = design.color;
      g.fillRect(active.x-2,active.y-2,4,4);
    }

    // The six lane lamps are independent. One wing's receipts stay visible
    // even if the other wing is waiting for cargo.
    for (let lane = 0; lane < 2; lane++) {
      const baseX = lane ? art.width-art.lampStart-139 : art.lampStart;
      const color = design.wingColors[lane];
      for (let tier = 0; tier < 3; tier++) {
        const x = baseX + tier*50;
        g.fillStyle = machine.ledger[1+lane+2*tier].reached ? color : '#223049';
        g.fillRect(x,160,39,4);
      }
    }
    g.restore();
  }

  function labels(g, machine, art) {
    const design = machines[machine.id];
    if (machine.version === 3) {
      megaLabels(g,machine,design,art);
      return;
    }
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
    const size = viewport(machine.phone, machine.version);
    g.fillText(done ? design.seal : art.counts[completed], size.width - 33, 46);
    g.restore();
  }

  function viewport(phone, version = 3) {
    if (version === 2) return phone ? LEGACY_PHONE : LEGACY_DESKTOP;
    return phone ? PHONE : DESKTOP;
  }

  globalThis.ChaosRubeMachines = Object.freeze({
    ids:Object.freeze(Object.keys(machines)), build, tick, contacts, valid, progress, prepare, backdrop, labels,
    viewport
  });
})();
