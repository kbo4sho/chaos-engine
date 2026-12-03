// Built-in machines are authored sandbox assemblies. The ledger below reads
// contacts, tool state and body positions, and never runs a tool or moves a body.
(() => {
  const DESKTOP = Object.freeze({width:1500, height:1120});
  const WORKSHOP = Object.freeze({width:1440, height:1260});
  const COMPACT_WORKSHOP = Object.freeze({width:960, height:1260});
  const PHONE = Object.freeze({width:960, height:1310});
  const LEGACY_DESKTOP = Object.freeze({width:1200, height:580});
  const LEGACY_PHONE = Object.freeze({width:620, height:794});
  const TAU = 2 * Math.PI;

  const machines = {
    'cinder-foundry': {
      title:'Cinder Foundry', subtitle:'IRONWORKS AND CASTING',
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
      title:'Orbital Bloom', subtitle:'PINBALL OBSERVATORY',
      color:'#cda6ff', light:'#e9e7ff', dark:'#221840', seal:'CONSTELLATION LIT',
      stages:[
        ['funnel','Prism inlet'], ['rail','Approach rail'], ['portal','Twin portals'],
        ['trampoline','Springboard'], ['tripwire','Light gate'], ['wheel','Pinwheel'],
        ['magnet','Magnetic bend'], ['chute','Launch chute'], ['ignition','Ignition'], ['fireworks','Constellation']
      ],
      build:orbitalBloom
    },
    'tidal-lock': {
      title:'Tidal Lock', subtitle:'LUNAR HYDROELECTRIC WORKS',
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
      label:name, render:{type:'example-fixture',color:d.color,fill:d.color+'37',width,height:thick,
        tile:name === 'observatory glazing' || name === 'dam abutment' || name === 'refractory apron'}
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

  // Version 3 saves carry their complete assembly. Only their receipt labels are needed here.
  const legacyMegaReceipts = [
    ['split','Open both hoppers'],
    ['west-shower','West avalanche'], ['east-shower','East avalanche'],
    ['west-upper','West upper tier'], ['east-upper','East upper tier'],
    ['west-lower','West lower tier'], ['east-lower','East lower tier'],
    ['merge','Two-key interlock'], ['dispatch','Dispatch hatch']
  ];

  const priorMegaStages = Object.fromEntries(Object.entries(machines).map(([id,design]) =>
    [id, legacyMegaReceipts.concat(design.stages)]));

  const bespokeStages = {
    "cinder-foundry": [
      ["press", "Press stroke"], ["billet", "Freight billet"], ["lift", "Freight elevator"], ["top", "Upper limit shoe"],
      ["hammer", "Wrecking ball"], ["tip", "Tip deck"], ["belt", "Foundry conveyor"], ["first", "Domino ignition"],
      ["row-1", "Upper turnaround"], ["row-2", "Lower turnaround"], ["row-3", "Upper return shaft"], ["row-4", "Lower return shaft"],
      ["smelter", "Smelter door"], ["west-forge", "West forge"], ["east-forge", "East forge"], ["pour", "Pour collector"],
      ["shot-a", "Upper cannon"], ["shot-b", "Lower cannon"], ["blast", "Furnace collapse"]
    ],
    "orbital-bloom": [
      ["updraft", "Updraft"], ["cup", "Catapult"], ["array-a", "Periapsis portal"], ["array-b", "Apogee portal"],
      ["repeller", "Repelling field"], ["attractor", "Attracting field"], ["array-c", "Prism portal"], ["spring", "Spring field"],
      ["crown", "Alignment crown"], ["violet", "Violet arm"], ["blue", "Blue arm"], ["galaxy", "Spinning galaxy"],
      ["west-gate", "West star gate"], ["east-gate", "East star gate"], ["focus", "Focus crystal"], ["wave-1", "Aurora I"],
      ["wave-2", "Aurora II"], ["wave-3", "Aurora III"], ["fireworks", "Aurora IV"]
    ],
    "tidal-lock": [
      ["head", "Headwater"], ["counter", "Counterweight"], ["cable", "Zipline shuttle"], ["cam", "Cam housing"],
      ["kicker", "Shuttle flipper"], ["belt", "Head race"], ["split", "Paired sluices"], ["west-wheel", "West turbine"],
      ["east-wheel", "East turbine"], ["west-flow", "West tailrace"], ["east-flow", "East tailrace"], ["gravity", "Lunar switch"],
      ["gate-1", "West floodgate"], ["vent-1", "West ascent"], ["gate-2", "Middle floodgate"], ["vent-2", "Middle ascent"],
      ["gate-3", "East floodgate"], ["tide", "Lunar tide"]
    ]
  };

  function stageList(id, version) {
    return version === 2 ? machines[id].stages : version === 3 ? priorMegaStages[id] : bespokeStages[id];
  }

  function compactDomino(a, d, x, floor, height, index,dir) {
    const width = height * 0.19;
    const body = a.add(a.Bodies.rectangle(x, floor - 4 - height / 2, width, height, {
      label:'domino-run', density:0.0035, restitution:0.06, friction:0.82,angle:dir*0.065,
      render:{type:'domino', width, height, color:index % 3 ? d.color : d.light}
    }));
    body.isDominoRun = true;
    body.material = 'wood';
    return body;
  }

  function cinderFoundry(a, d, width) {
    const x = value => value + (width - 960) / 2;
    const beam = (name, x1, y1, x2, y2, thick, friction) =>
      rail(a,d,name,x(x1),y1,x(x2),y2,thick,friction);
    const ore = (name, px, y, radius, density) => marble(a,d,name,x(px),y,radius,density);
    const piston = a.piston(x(112),203,-1,62);
    const billet = ore('freight billet',111,94,16,0.006);
    a.switch(piston.body,{kind:'piston',tool:piston},billet);
    beam('feed column',77,132,77,246,11);
    beam('press runway',82,233,380,325,12);
    const lift = a.elevator(x(423),338,207);
    a.switch(lift.body,{kind:'elevator',tool:lift},billet);
    beam('freight backstop',470,184,470,351,9);
    const strikingPlate = a.receiver('overhead pressure shoe',x(430),181,100,12);
    const ram = a.piston(x(508),207,1,61);
    a.switch(strikingPlate,{kind:'piston',tool:ram},billet);
    const hammer = a.wrecking(x(576),97,x(576),214);
    hammer.label = 'wrecking hammer';
    const ingot = ore('hammer striker',628,214,16,0.0032);
    beam('hammer toe',613,234,641,234,8);

    const west = a.seesaw(x(690),281);
    beam('tilt bearing',622,300,655,300,9);
    beam('tilt bearing',725,300,758,300,9);
    const east = a.belt(x(754),350,288,1,0,21);
    beam('tip deck catch',559,325,623,349,9);
    beam('tip deck hood',568,247,568,335,10);
    const bus = a.receiver('belt terminal pressure plate',x(796),324,20,45);
    const upperPunch = a.cannon(x(924),426,-1);
    const lowerPunch = a.cannon(x(924),650,-1);
    beam('ore recovery wall',952,331,952,495,12);
    beam('ore recovery basin',878,495,952,495,12);
    a.switch(bus,{kind:'cannon',body:upperPunch,twin:lowerPunch},ingot);
    const turns = [];
    let first;
    for (let row = 0; row < 4; row++) {
      const floor = 422 + row * 112;
      const dir = row % 2 ? 1 : -1;
      const start = dir > 0 ? 573 : 813;
      const end = dir > 0 ? 813 : 573;
      const deck = beam('gantry deck',557,floor,829,floor,9,0.84);
      for (let i = 0; i < 25; i++) {
        const tile = compactDomino(a,d,x(start + dir * (i * 10)),floor,i === 0 && row % 2 === 0 ? 44 : 30,i,dir);
        if (i === 0 && row === 0) first = tile;
        if (i === 24 && row === 1) tile.collisionFilter.category = 0x1000;
      }
      const ball = ore('gantry turn ' + (row+1),end + dir*15,floor-13,9,0.0028);
      turns.push(ball);
      if (row % 2 === 0) {
        beam('gantry turnaround',end+dir*69,floor+29,end+dir*22,floor+84,10);
        beam('gantry heel',end+dir*69,floor-11,end+dir*69,floor+38,10);
        const transfer = a.belt(x(end+dir*28),floor+97,42,-dir,0,3.4);
        transfer.conveyorCargo = ball.label;
      }
      if (row === 1) {
        ball.collisionFilter.category = ball.collisionFilter.mask = deck.collisionFilter.category = 0x1000;
        const runner = beam('upper return runner',816,555,916,646,11);
        const outside = beam('upper return shaft',955,597,955,803,9);
        const inside = beam('upper return shaft',900,655,900,776,8);
        for (const guide of [runner,outside,inside]) guide.collisionFilter.mask = guide.collisionFilter.category = 0x1000;
      }
    }

    const hopper = a.hatch(x(771),888,false,1,167);
    hopper.label = 'smelter hopper door';
    beam('smelter chamber',683,769,683,892,12);
    beam('smelter chamber',859,785,859,892,12);
    const hatchWire = a.tripwire(x(803),778,x(955),778,1,{kind:'hatch',bodies:[hopper],cargo:['gantry turn 2','gantry turn 4'],quorum:2});
    const tray = beam('upper return pocket',809,811,955,811,11);
    tray.collisionFilter.category = tray.collisionFilter.mask = 0x1000;
    const light = {...d,light:'#ff975d'};
    for (let row = 0; row < 11; row++) {
      for (let col = 0; col < 16; col++) {
        const label = col < 8 ? 'west molten shot' : 'east molten shot';
        const px = 696 + col*9.4 + (col >= 8 ? 12 : 0);
        marble(a,(row+col)%3 ? light : d,label,x(px+row%2),876-row*9.5,4.4,0.004);
      }
    }
    beam('smelter divider',771,778,771,916,7);
    beam('forge dividing ridge',746,965,773,938,9);
    beam('forge dividing ridge',773,938,800,965,9);
    const leftBaffle = beam('west forge baffle',619,956,756,1046,10);
    const rightBaffle = beam('east forge baffle',912,948,791,1066,10);
    beam('west pour chute',640,1030,694,1092,10);
    beam('east pour chute',900,1034,856,1095,10);
    beam('pour cup wall',642,1071,650,1146,9);
    beam('pour cup wall',881,1084,881,1146,9);
    beam('pour cup floor',647,1146,882,1146,12);
    const receiver = a.receiver('pour collector',x(766),1094,274,57);
    const cannonA = a.cannon(x(695),1135,-1);
    const cannonB = a.cannon(x(889),1211,-1);
    const firingLane = 0x2000;
    for (const gun of [cannonA,cannonB]) gun.projectileFilter = {category:firingLane,mask:firingLane};
    a.switch(receiver,{kind:'cannon',body:cannonA,twin:cannonB,minimumEach:6},['west molten shot','east molten shot'],24);
    const charges = [];
    // The two shot lanes meet at opposite ends of the same fuse train.
    for (let i = 0; i < 12; i++) {
      const charge = a.bomb(x(211+i*35),1127 + (i%2)*32,360 + 21*i);
      charges.push(charge);
    }
    const shotA = a.receiver('upper proof plate',x(537),1061,16,112);
    const shotB = a.receiver('lower proof plate',x(587),1160,20,110);
    for (const plate of [shotA,shotB]) plate.collisionFilter.category = plate.collisionFilter.mask = firingLane;
    const bunker = beam('firing lane foundation',20,1249,942,1249,12);
    bunker.collisionFilter.category = bunker.collisionFilter.mask = firingLane;
    const backstop = beam('firing lane backstop',31,875,31,1260,12);
    backstop.collisionFilter.category = backstop.collisionFilter.mask = firingLane;
    a.switch(shotA,{kind:'bomb',body:charges[9]},cannonA);
    a.switch(shotB,{kind:'bomb',body:charges[11]},cannonB);
    beam('furnace foundation',145,1121,626,1121,14,0.8);
    const tower = [];
    const courses = [7,9,10,11,12,8,13,13,8,12,11,10,9,7];
    for (let col = 0; col < courses.length; col++) {
      for (let row = 0; row < courses[col]; row++) {
        const gap = col < 5 ? -24 : col > 8 ? 24 : 0;
        const px = x(256 + col*20 + gap);
        const py = 1106 - row*16;
        const brick = a.add(a.Bodies.rectangle(px,py,18.9,15.8,{
          density:0.0014,friction:0.75,restitution:0.04,label:'furnace brick',
          render:{type:'jenga',color:(row+col)%3 ? '#c16c4f' : '#f8b783'}
        }));
        tower.push({body:brick,x:px,y:py});
      }
    }
    // Refractory courses retain the loose blast debris in the furnace basin.
    for (const side of [0,1]) {
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 10-row; col++) {
          const px = side ? 631 + col*7.6 : 147 - col*7.6;
          const py = 1220 - row*12;
          beam('refractory apron',px-3.6,py,px+3.6,py,11);
        }
      }
    }
    const M = (px,y,...rest) => marker(x(px),y,...rest);
    return [
      M(110,188,'fired',piston.body),M(287,252,'x>',billet,x(275)),M(422,338,'fired',lift.body),
      M(430,182,'fired',strikingPlate),M(576,198,'contact',hammer,ingot),
      M(696,290,'contact',ingot,west),M(829,331,'contact',ingot,east),
      M(813,388,'angle>',first,0.3),
      M(573,398,'y>',turns[0],442),M(573,622,'y>',turns[2],666),
      M(813,510,'y>',turns[1],574),M(813,735,'y>',turns[3],778),
      M(771,888,'wire',hatchWire),M(642,986,'mass-contact',leftBaffle,'west molten shot',16),
      M(877,990,'mass-contact',rightBaffle,'east molten shot',16),
      M(776,1140,'fired',receiver),M(537,1061,'fired',shotA),M(587,1124,'fired',shotB),
      M(390,1006,'collapse',charges,65,tower)
    ];
  }

  function orbitalBloom(a,d,width) {
    const x = value => value + (width-960)/2;
    const guide = (name,x1,y1,x2,y2,thick=9) => rail(a,d,name,x(x1),y1,x(x2),y2,thick);
    const fan = a.fan(x(155),365,185,0.0048);
    const probe = marble(a,d,'guide star',x(152),319,11,0.0045);
    const lens = a.receiver('updraft crown',x(156),220,96,14);
    guide('updraft wall',101,204,101,356);
    guide('updraft wall',210,204,210,347);
    const cat = a.catapult(x(220),331,1);
    a.switch(lens,{kind:'catapult',tool:cat},probe);
    cat.body.collisionFilter.mask = 0xf7ff;
    const payload = [];
    for (let row=0; row<4; row++) {
      for (let col=0; col<7; col++) {
        const probe = marble(a,d,'launch star',x(274+col*9),306-row*9,4.2,0.0035);
        probe.collisionFilter.category = 0x0400;
        probe.collisionFilter.mask = 0xf7ff;
        probe.examplePortals = new Set();
        payload.push(probe);
      }
    }
    guide('launch cradle',263,312,337,312,7);
    guide('launch cradle',338,282,338,320,8);
    const [,lensOut] = a.portalPair(x(388),224,x(716),124,44,'A');
    const [,mirrorOut] = a.portalPair(x(801),129,x(742),337,45,'B');
    const [,prismOut] = a.portalPair(x(847),451,x(489),419,53,'C');
    guide('spectrometer hood',704,90,881,98);
    guide('spectrometer rim',879,96,877,217);
    const attractor = a.magnet(x(902),455,true,'launch star');
    const repeller = a.magnet(x(689),322,false,'launch star');
    for (const magnet of [attractor,repeller]) magnet.collisionFilter.mask = 0xf7ff;
    guide('field guard',922,307,922,538).collisionFilter.mask = 0xf7ff;
    guide('field exit',882,463,795,545).collisionFilter.mask = 0xf7ff;
    const spring = a.trampoline(x(492),508,162);
    const crown = a.receiver('array crown',x(488),459,164,19);
    const left = {...d,light:'#efbfff'};
    const right = {...d,light:'#a3dcff'};

    // Unloaded flywheels wait until the observatory receives its alignment pulse.
    const leftDeck = a.belt(x(316),408,112,-1,0,0);
    const rightDeck = a.belt(x(648),408,112,1,0,0);
    a.switch(crown,{kind:'belt',body:leftDeck,twin:rightDeck,strength:0.24,via:prismOut,ascending:true},'launch star',2);
    guide('alignment collimator',395,263,395,495,8);
    guide('alignment collimator',578,262,578,495,8);
    const starWings = [[],[]];
    for (let wing=0; wing<2; wing++) {
      const tint = wing ? right : left, inner = wing ? 598 : 366;
      const direction = wing ? 1 : -1;
      guide('star reservoir headwall',inner-direction*9,329,inner-direction*9,404,8);
      guide('spill reflector',inner+direction*176,473,inner+direction*125,527,10);
      for (let row=0; row<8; row++) {
        for (let col=0; col<11; col++) {
          const star = marble(a,(row+col)%3 ? tint : d,'galaxy star '+wing,x(inner+direction*col*8.8),397-row*8.7,4.05,0.0033);
          starWings[wing].push(star);
          star.collisionFilter.category = 0x0800;
          star.collisionFilter.mask = 0xfbff;
        }
      }
    }

    const wheels = [];
    for (let tier=0; tier<4; tier++) {
      const spacing = tier % 2 ? 78 : 86;
      const count = tier % 2 ? 9 : 10;
      for (let i=0; i<count; i++) {
        const px = 480 + (i-(count-1)/2)*spacing;
        const py = 620+tier*116-Math.abs(i-(count-1)/2)* (tier < 2 ? 19 : -3);
        const tint = i < (count-1)/2 ? '#d797fc' : i > (count-1)/2 ? '#93cfff' : '#f1ddff';
        wheels.push(a.pinwheel(x(px),py,tier === 3 ? 0.47 : 0.60,tint));
      }
    }
    guide('galaxy outer ring',90,524,43,758,12);
    guide('galaxy outer ring',870,524,917,758,12);
    guide('galaxy outer ring',43,758,38,992,11);
    guide('galaxy outer ring',917,758,922,992,11);
    const west = guide('west star gate',12,936,416,1109,14);
    const east = guide('east star gate',948,936,544,1109,14);
    guide('focus floor',373,1195,588,1195,13);
    guide('left focus wall',374,1088,374,1195,9);
    guide('right focus wall',587,1088,587,1195,9);
    const focus = a.receiver('focus crystal',x(480),1038,780,142);
    const fireworks = [];
    for (let i=0; i<4; i++) {
      const bx = x(i<2 ? 142 + i*180 : 638 + (i-2)*180);
      const y = i===0 || i===3 ? 1184 : 1216;
      guide('aurora launcher sill',bx-x(0)-77,y+30,bx-x(0)+77,y+30,14);
      fireworks.push(...a.fireworkRack(bx,y));
    }
    a.switch(focus,{kind:'fireworks',shots:fireworks,spacing:2100,waveHold:850,minimumEach:4},['galaxy star 0','galaxy star 1'],24);
    // The two crescent retaining rims use small replaceable glass segments.
    for (let sector=0; sector<2; sector++) {
      for (let i=0;i<110;i++) {
        const theta = i*0.011 + 0.28;
        const px = (sector ? 929 : 31) + (sector ? -1 : 1)*(1-Math.cos(theta))*172;
        const py = 552+i*4.1;
        const next = (sector ? 929 : 31) + (sector ? -1 : 1)*(1-Math.cos(theta+0.011))*172;
        guide('observatory glazing',px,py,next,py+4.1,4.3).collisionFilter.mask = 0xf7ff;
      }
    }

    const M = (px,y,...rest) => marker(x(px),y,...rest);
    return [
      M(155,292,'y<',probe,295),M(156,220,'fired',lens),M(388,224,'portal-count',payload,lensOut,2),
      M(801,129,'portal-count',payload,mirrorOut,2),M(736,366,'near',payload,repeller,132),
      M(855,369,'near',payload,attractor,125),M(847,451,'portal-count',payload,prismOut,2),
      M(492,508,'mass-contact',spring,'launch star',2),M(488,459,'fired',crown),
      M(267,518,'fall-count',starWings[0],520,20),
      M(700,518,'fall-count',starWings[1],520,20),
      M(486,774,'spin',wheels,9),M(375,1012,'mass-contact',west,'galaxy star 0',8),
      M(584,1012,'mass-contact',east,'galaxy star 1',8),M(480,1038,'fired',focus),
      M(142,1184,'bursts',fireworks.slice(0,5),5),M(322,1216,'bursts',fireworks.slice(0,10),10),
      M(638,1216,'bursts',fireworks.slice(0,15),15),M(818,1184,'bursts',fireworks,20)
    ];
  }

  function tidalLock(a,d,width) {
    const x = value => value + (width-960)/2;
    const deck = (name,x1,y1,x2,y2,thick,friction) => rail(a,d,name,x(x1),y1,x(x2),y2,thick,friction);
    const pearl = (name,px,y,radius,density) => marble(a,d,name,x(px),y,radius,density);
    const head = pearl('headwater weight',94,112,24,0.030);
    const counter = pearl('pulley float',205,232,18,0.003);
    a.pulley(head,counter,x(146),67);
    deck('headrace guide',48,161,48,316,15);
    deck('headrace guide',140,197,140,299,13);
    deck('counterweight rail',171,137,171,283,11);
    deck('counterweight rail',237,115,237,266,11);
    const drum = a.receiver('counterweight crown',x(206),102,63,12);
    const shuttle = pearl('lock shuttle',284,172,15,0.014);
    deck('shuttle cradle',264,192,303,192,8,0.8);
    a.switch(drum,{kind:'zipline',body:shuttle,end:{x:x(758),y:323}},counter);
    const cam = a.cam(x(872),418,false);
    const bumper = a.receiver('turbine call plate',x(788),348,81,59);
    a.switch(bumper,{kind:'cam',body:cam},shuttle);
    const rack = a.flipper(x(777),429,'right');
    a.switch(rack.body,{kind:'flipper',tool:rack},shuttle);
    deck('switchback backstop',907,297,907,447,13);
    deck('switchback lip',907,447,811,478,12);
    const feed = a.belt(x(665),489,303,-1,-0.06,8);

    // Two parallel channels spill over separate wheels into the same tailrace.
    const flumes = [];
    for (let lane=0; lane<2; lane++) {
      const cx = lane ? 741 : 433;
      const colors = {color:lane ? '#80c7fb':'#53e6ce',light:lane ? '#b4e7ff':'#9ffbe8'};
      const direction = lane ? 1 : -1;
      const sill = a.belt(x(cx),602,155,direction,0,0);
      flumes.push(sill);
      deck('sluice headwall',cx-direction*78,480,cx-direction*78,602,9);
      for (let row=0; row<10; row++) {
        for (let col=0; col<11; col++) {
          marble(a,(row+col)%6 ? colors : d,'flood pearl '+lane,x(cx+(col-5)*8.5),591-row*8.5,3.95,0.0041);
        }
      }
      deck('spill lip',cx-149,678,cx-66,717,11);
      deck('spill lip',cx+144,688,cx+47,719,11);
      deck('terrace splashback',cx-127,612,cx-127,671,12);
      deck('terrace splashback',cx+123,617,cx+123,669,12);
    }
    const wheelA = a.pinwheel(x(340),648,0.94,'#6defc9');
    const wheelB = a.pinwheel(x(830),641,0.98,'#8bd7ff');
    const cross = a.receiver('powerhouse trip plate',x(533),474,30,66);
    a.switch(cross,{kind:'belt',body:flumes[0],twin:flumes[1],strength:0.34},shuttle);
    const west = a.belt(x(367),763,306,1,0.018,2.2);
    const east = a.belt(x(791),781,267,-1,-0.018,2.0);
    deck('west terrace wall',208,584,208,772,12);
    deck('east terrace wall',930,601,930,792,12);
    deck('east spillway',698,794,620,882,12);
    deck('west spillway',501,776,552,879,12);
    deck('tailrace sidewall',458,815,474,947,12);
    deck('tailrace sidewall',704,821,671,947,12);
    const sluice = deck('tailrace mixing bed',466,947,680,947,14);

    // Three adjacent caissons exchange pilot floats as their roofs open.
    const balloons = [], signals = [];
    for (let bay=0; bay<3; bay++) {
      const cx = [156,431,750][bay];
      const roof = [1061,1087,1109][bay];
      const hatch = a.hatch(x(cx),roof,true,bay===1 ? -1 : 1,242);
      hatch.label = 'floodgate '+(bay+1);
      if (bay === 0) a.switch(sluice,{kind:'gravity',planet:'Moon',floodgate:hatch,minimumEach:5},['flood pearl 0','flood pearl 1'],22);
      deck('caisson pilaster',cx-122,roof-58,cx-122,1229,12);
      deck('caisson pilaster',cx+122,roof-48,cx+122,1229,12);
      const light = ['#77f8d5','#94d4ff','#ffe0a5'][bay];
      const bank = [];
      for (let row=0; row<3; row++) {
        for (let col=0; col<10; col++) {
          const balloon = a.balloon(x(cx-99+22*col),roof+23+row*29,light,9.6);
          balloon.label = 'caisson float '+bay;
          bank.push(balloon);
          if (row === 2 && col % 3 === 0) {
            const bead = marble(a,d,'caisson pearl',x(cx-99+22*col),roof+110,4.6,0.00055);
            a.rope(balloon,bead);
          }
        }
      }
      balloons.push(bank);
      if (bay > 0) {
        const cx = [156,431][bay-1], y = [1061,1087][bay-1]-70;
        signals.push(a.tripwire(x(cx-135),y,x(cx+135),y,-1,{kind:'hatch',bodies:[hatch],cargo:'caisson float '+(bay-1),quorum:8}));
      } else signals.push(hatch);
    }
    // Stone courses form the stepped faces of the two dam abutments.
    for (let side=0; side<2; side++) {
      for (let row=0; row<12; row++) {
        for (let col=0; col<15-row; col++) {
          const px = side ? 935-col*10.5 : 25+col*10.5;
          const py = 993+row*11.1;
          deck('dam abutment',px-5.1,py,px+5.1,py,10.5);
        }
      }
    }
    const M = (px,y,...rest) => marker(x(px),y,...rest);
    return [
      M(94,186,'y>',head,158),M(206,102,'fired',drum),M(480,227,'x>',shuttle,x(480)),
      M(801,375,'fired',bumper),M(762,433,'fired',rack.body),M(655,464,'contact',shuttle,feed),
      M(536,475,'fired',cross),M(446,661,'mass-contact',wheelA,'flood pearl 0',10),
      M(749,660,'mass-contact',wheelB,'flood pearl 1',10),
      M(379,757,'mass-contact',west,'flood pearl 0',5),M(792,782,'mass-contact',east,'flood pearl 1',12),
      M(587,947,'fired',sluice),M(156,1061,'opened',signals[0]),M(156,982,'rise-count',balloons[0],995,20),
      M(431,1087,'wire',signals[1]),M(431,1008,'rise-count',balloons[1],1021,20),
      M(750,1109,'wire',signals[2]),M(750,1027,'rise-count',balloons[2],1040,24)
    ];
  }

  function build(id, a, phone) {
    const design = machines[id];
    const {width} = viewport(phone);
    a.gravity(id === 'orbital-bloom' ? 'Mars' : 'Earth', id === 'orbital-bloom' ? 0.378 : 1);
    const ledger = design.build(a,design,width);
    for (const witness of ledger) {
      if (witness.test === 'mass-contact') a.observeContacts(witness.body, witness.limit, witness.extra);
    }
    return {version:4,id,phone,clock:0,milestones:[],ledger};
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
      case 'fired': return body.exampleSwitch?.fired === true;
      case 'y<': return view.has(body) && body.position.y < limit;
      case 'mass-contact': return body.exampleContactCounts.get(limit).seen.size >= extra;
      case 'portal-count': {
        let arrivals = 0;
        for (const star of body) if (star.examplePortals?.has(limit) && ++arrivals >= extra) return true;
        return false;
      }
      case 'near':
        for (const star of body) if (Math.hypot(star.position.x-limit.position.x,star.position.y-limit.position.y) < extra) return true;
        return false;
      case 'spin': {
        let moving = 0;
        for (const wheel of body) if (Math.abs(wheel.angularVelocity) > 0.022 && ++moving >= limit) return true;
        return false;
      }
      case 'bursts': {
        let fired = 0;
        for (const rocket of body) if (rocket.fireworkBurst && ++fired >= limit) return true;
        return false;
      }
      case 'fall-count': {
        let falling = 0;
        for (const star of body) if (view.has(star) && star.position.y > limit && ++falling >= extra) return true;
        return false;
      }
      case 'rise-count': {
        let rising = 0;
        for (const balloon of body) if (view.has(balloon) && balloon.position.y < limit && ++rising >= extra) return true;
        return false;
      }
      case 'collapse': {
        for (const charge of body) if (!charge.detonated) return false;
        let scattered = 0;
        for (const brick of extra) {
          if ((Math.abs(brick.body.angle) > 0.7 ||
              Math.hypot(brick.body.position.x-brick.x,brick.body.position.y-brick.y) > 42) &&
              ++scattered >= limit) return true;
        }
        return false;
      }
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

  function witnesses(machine) {
    return stageList(machine.id,machine.version).filter((_,i) => machine.ledger[i].reached)
      .map(([id]) => id);
  }

  function validWitness(witness) {
    if (!Number.isFinite(witness?.x) || !Number.isFinite(witness?.y) ||
        typeof witness.reached !== 'boolean' || !witness.body) return false;
    const {test,body,limit,extra} = witness;
    const isBody = value => value?.type === 'body';
    const bodies = value => Array.isArray(value) && value.length > 0 && value.every(isBody);
    switch (test) {
      case 'fired': return isBody(body) && body.exampleSwitch?.seen instanceof Set;
      case 'mass-contact': return isBody(body) && typeof limit === 'string' && Number.isInteger(extra) &&
        body.exampleContactCounts?.get(limit)?.seen instanceof Set;
      case 'portal-count': return bodies(body) && Number.isFinite(limit?.x) && Number.isFinite(limit?.y) && Number.isInteger(extra);
      case 'near': return bodies(body) && isBody(limit) && Number.isFinite(extra);
      case 'spin':
      case 'bursts': return bodies(body) && Number.isInteger(limit);
      case 'fall-count':
      case 'rise-count': return bodies(body) && Number.isFinite(limit) && Number.isInteger(extra);
      case 'collapse': return bodies(body) && Number.isInteger(limit) && Array.isArray(extra) &&
        extra.every(brick => isBody(brick.body) && Number.isFinite(brick.x) && Number.isFinite(brick.y));
      case 'y<':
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
    return Boolean(design && [2,3,4].includes(machine.version) && typeof machine.phone === 'boolean' &&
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

  function paintWorkshop(g, machine, design, width) {
    const offset = (width - 960) / 2;
    g.save();
    g.translate(offset,0);
    const note = (text,x,y) => {
      g.fillStyle = design.color + 'ab';
      g.font = 'bold 19px monospace';
      g.fillText(text,x,y);
    };
    const path = (points,color,lineWidth = 1.5) => {
      g.strokeStyle = color;
      g.lineWidth = lineWidth;
      g.beginPath();
      g.moveTo(points[0][0],points[0][1]);
      for (const [x,y] of points) g.lineTo(x,y);
      g.stroke();
    };

    if (machine.id === 'cinder-foundry') {
      const panel = g.createLinearGradient(0,103,0,1220);
      panel.addColorStop(0,'#80452835');
      panel.addColorStop(1,'#2e101c95');
      g.fillStyle = panel;
      g.fillRect(40,102,895,1127);
      for (const x of [48,132,388,573,829,928]) {
        path([[x,106],[x,1226]],'#edaf6443',4);
        path([[x+9,106],[x+9,1226]],'#f49d5e16');
        for (let y=124;y<1210;y+=31) {
          g.fillStyle = '#ffad673c';
          g.fillRect(x+2,y,4,4);
        }
      }
      for (let y=423;y<=759;y+=112) {
        path([[73,y+15],[890,y+15]],'#ec8a4666',2);
        for (let x=155;x<830;x+=47) path([[x,y+15],[x+23,y+33],[x+47,y+15]],'#e99a4830');
      }
      for (const x of [194,233,534,572]) {
        path([[x,1197],[x,951],[x+18,918],[x+36,951],[x+36,1197]],'#f795503c',3);
      }
      note('FREIGHT DECK',86,104);
      note('STRIKER GANTRY',365,366);
      note('BLAST FURNACE',205,904);
      note('SMELTER',687,758);
    } else if (machine.id === 'orbital-bloom') {
      const glow = g.createRadialGradient(480,615,85,480,615,525);
      glow.addColorStop(0,'#393c874b');
      glow.addColorStop(1,'#130f2d23');
      g.fillStyle = glow;
      g.fillRect(28,96,904,1135);
      for (let i=0;i<158;i++) {
        const x = 31+(i*197.32)%898, y = 98+(i*91.37)%1107;
        g.fillStyle = i%11 ? '#a39af658' : '#eddeff9b';
        g.fillRect(x,y,i%11 ? 1.5 : 3,i%11 ? 1.5 : 3);
      }
      for (let i=0;i<5;i++) {
        g.strokeStyle = i%2 ? '#9abaff43' : '#d996ff33';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(480,725,184+i*58,99+i*49,i%2 ? -0.19 : 0.19,0,TAU);
        g.stroke();
      }
      path([[480,505],[480,1161]],'#bba4ff47');
      path([[66,723],[891,723]],'#bba4ff3b');
      note('UPDRAFT',102,391);
      note('FIELD LAB',729,257);
      note('LENS ARRAY',408,532);
      note('AURORA',432,1219);
    } else {
      const water = g.createLinearGradient(0,98,0,1240);
      water.addColorStop(0,'#11888727');
      water.addColorStop(0.5,'#11536c55');
      water.addColorStop(1,'#17415393');
      g.fillStyle = water;
      g.fillRect(31,99,897,1144);
      for (const [x,y,span] of [[45,285,362],[285,513,570],[206,778,705],[30,1038,887]]) {
        path([[x,y-22],[x,y],[x+span,y],[x+span,y+34]],'#61e8d968',4);
        for (let offset=7;offset<span;offset+=27) {
          path([[x+offset,y-7],[x+offset,y+8]],'#a4e8e651');
        }
      }
      for (let y=1100;y<=1220;y+=22) {
        g.beginPath();
        g.moveTo(40,y);
        g.bezierCurveTo(328,y+23,636,y-21,923,y);
        g.strokeStyle = '#5eead43b';
        g.stroke();
      }
      note('HEADRACE',254,131);
      note('GOVERNOR',780,287);
      note('TURBINES',531,655);
      note('LUNAR CAISSONS',53,1016);
    }
    g.restore();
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
    if (machine.version === 4) {
      paintWorkshop(g,machine,design,width);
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
    g.font = machine.version >= 3 ? '750 42px system-ui' : '700 32px system-ui';
    g.fillText(design.title, 32, 48);
    g.fillStyle = design.color;
    g.font = machine.version >= 3 ? '700 22px monospace' : '13px monospace';
    g.fillText(design.subtitle, 34, 69);
    const stages = stageList(machine.id, machine.version);
    const nodes = machine.ledger.map(({x,y}, i) => ({
      x, y, text:stages[i][1], number:String(i + 1)
    }));
    return {paint,nodes,dim:design.color + '67',width,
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

    g.restore();
  }

  function labels(g, machine, art) {
    const design = machines[machine.id];
    if (machine.version >= 3) {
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

  function viewport(phone, version = 4) {
    if (version === 2) return phone ? LEGACY_PHONE : LEGACY_DESKTOP;
    if (version === 3) return phone ? PHONE : DESKTOP;
    return phone ? COMPACT_WORKSHOP : WORKSHOP;
  }

  globalThis.ChaosRubeMachines = Object.freeze({
    ids:Object.freeze(Object.keys(machines)), build, tick, contacts, valid, progress, witnesses, prepare, backdrop, labels,
    viewport
  });
})();
