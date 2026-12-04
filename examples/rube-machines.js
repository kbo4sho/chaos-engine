// Built-in machines are authored sandbox assemblies. The ledger below reads
// contacts, tool state and body positions, and never runs a tool or moves a body.
(() => {
  const WIDE_WORKSHOP = Object.freeze({width:1920, height:920});
  const V4_DESKTOP = Object.freeze({width:1440, height:1260});
  const PHONE_WORKSHOP = Object.freeze({width:960, height:1260});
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
    return version === 2 ? machines[id].stages : bespokeStages[id];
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
    const wide = width === WIDE_WORKSHOP.width;
    const beam = (name, x1, y1, x2, y2, thick, friction) => rail(a,d,name,x1,y1,x2,y2,thick,friction);
    const ore = (name, px, y, radius, density) => marble(a,d,name,px,y,radius,density);
    const piston = a.piston(112,203,-1,62);
    const billet = ore('freight billet',111,94,16,0.006);
    a.switch(piston.body,{kind:'piston',tool:piston},billet);
    beam('feed column',77,132,77,246,11);
    beam('press runway',82,233,380,325,12);
    const lift = a.elevator(423,338,207);
    a.switch(lift.body,{kind:'elevator',tool:lift},billet);
    beam('freight backstop',470,184,470,351,9);
    const strikingPlate = a.receiver('overhead pressure shoe',430,181,100,12);
    const ram = a.piston(508,207,1,61);
    a.switch(strikingPlate,{kind:'piston',tool:ram},billet);
    const hammer = a.wrecking(576,97,576,214);
    hammer.label = 'wrecking hammer';
    const ingot = ore('hammer striker',628,214,16,0.0032);
    beam('hammer toe',613,234,641,234,8);

    const west = a.seesaw(690,281);
    beam('tilt bearing',622,300,655,300,9);
    beam('tilt bearing',725,300,758,300,9);
    const east = a.belt(754,350,288,1,0,21);
    beam('tip deck catch',559,325,623,349,9);
    beam('tip deck hood',568,247,568,335,10);
    const bus = a.receiver('belt terminal pressure plate',796,324,20,45);
    const upperPunch = a.cannon(wide ? 1834 : 924,wide ? 334 : 426,-1);
    const lowerPunch = a.cannon(wide ? 1834 : 924,wide ? 558 : 650,-1);
    beam('ore recovery wall',952,331,952,495,12);
    beam('ore recovery basin',878,495,952,495,12);
    a.switch(bus,{kind:'cannon',body:upperPunch,twin:lowerPunch},ingot);
    const gantryX = px => px + (wide ? 910 : 0);
    const gantryY = py => py - (wide ? 92 : 0);
    const gantry = (name,x1,y1,x2,y2,thick,friction) =>
      rail(a,d,name,gantryX(x1),gantryY(y1),gantryX(x2),gantryY(y2),thick,friction);
    const westEnd = 573;
    const tiles = 25;
    const turns = [];
    let first;
    for (let row = 0; row < 4; row++) {
      const floor = 422 + row * 112;
      const dir = row % 2 ? 1 : -1;
      const start = dir > 0 ? westEnd : 813;
      const end = dir > 0 ? 813 : westEnd;
      const deck = gantry('gantry deck',westEnd-16,floor,829,floor,9,0.84);
      for (let i = 0; i < tiles; i++) {
        const tile = compactDomino(a,d,gantryX(start + dir * (i * 10)),gantryY(floor),i === 0 && row % 2 === 0 ? 44 : 30,i,dir);
        if (i === 0 && row === 0) first = tile;
        if (i === tiles-1 && row === 1) tile.collisionFilter.category = 0x1000;
      }
      const ball = marble(a,d,'gantry turn ' + (row+1),gantryX(end + dir*15),gantryY(floor-13),9,0.0028);
      turns.push(ball);
      if (row % 2 === 0) {
        gantry('gantry turnaround',end+dir*69,floor+29,end+dir*22,floor+84,10);
        gantry('gantry heel',end+dir*69,floor-11,end+dir*69,floor+38,10);
        const transfer = a.belt(gantryX(end+dir*28),gantryY(floor+97),42,-dir,0,3.4);
        transfer.conveyorCargo = ball.label;
      }
      if (row === 1) {
        ball.collisionFilter.category = ball.collisionFilter.mask = deck.collisionFilter.category = 0x1000;
        const runner = gantry('upper return runner',816,555,916,646,11);
        const outside = gantry('upper return shaft',955,597,955,803,9);
        const inside = gantry('upper return shaft',900,655,900,776,8);
        for (const guide of [runner,outside,inside]) guide.collisionFilter.mask = guide.collisionFilter.category = 0x1000;
      }
    }

    if (wide) {
      // The same billet crosses a second pressure plate and launches the
      // adjacent switchback; it uses its own collision lane.
      const galleryLane = 0x4000;
      const galleryX = px => gantryX(px) - 432;
      const galleryRail = (name,x1,y1,x2,y2,thick,friction) => {
        const body = rail(a,d,name,galleryX(x1),gantryY(y1),galleryX(x2),gantryY(y2),thick,friction);
        body.collisionFilter.category = body.collisionFilter.mask = galleryLane;
        return body;
      };
      const plate = a.receiver('gallery pressure plate',818,324,20,45);
      const upper = a.cannon(galleryX(924),gantryY(426),-1);
      const lower = a.cannon(galleryX(924),gantryY(650),-1);
      for (const gun of [upper,lower]) gun.projectileFilter = {category:galleryLane,mask:galleryLane};
      a.switch(plate,{kind:'cannon',body:upper,twin:lower},ingot);
      for (let row = 0; row < 4; row++) {
        const floor = 422 + row * 112;
        const dir = row % 2 ? 1 : -1;
        const start = dir > 0 ? 573 : 813;
        galleryRail('gallery deck',549,floor,841,floor,9,0.84);
        for (let i = 0; i < 25; i++) {
          const tile = compactDomino(a,d,galleryX(start+dir*i*10),gantryY(floor),i === 0 && dir < 0 ? 44 : 30,i,dir);
          tile.collisionFilter.category = tile.collisionFilter.mask = galleryLane;
        }
        if (dir < 0) {
          const ball = marble(a,d,'gallery turn',galleryX(558),gantryY(floor-13),9,0.0028);
          ball.collisionFilter.category = ball.collisionFilter.mask = galleryLane;
          galleryRail('gallery turnaround',504,floor+29,551,floor+84,10);
          galleryRail('gallery heel',504,floor-11,504,floor+38,10);
          const transfer = a.belt(galleryX(545),gantryY(floor+97),42,1,0,3.4);
          transfer.collisionFilter.category = transfer.collisionFilter.mask = galleryLane;
          transfer.conveyorCargo = ball.label;
        }
      }
      galleryRail('gallery catch',505,828,927,828,12,0.65);
    }

    const furnaceX = px => px + (wide ? 222 : 0);
    const furnaceY = py => py - (wide ? 350 : 0);
    const furnace = (name,x1,y1,x2,y2,thick,friction) =>
      rail(a,d,name,furnaceX(x1),furnaceY(y1),furnaceX(x2),furnaceY(y2),thick,friction);
    const hopper = a.hatch(furnaceX(771),furnaceY(888),false,1,167);
    hopper.label = 'smelter hopper door';
    furnace('smelter chamber',683,wide ? 728 : 769,683,892,12);
    furnace('smelter chamber',859,wide ? 728 : 785,859,892,12);
    const hatchWire = a.tripwire(gantryX(803),gantryY(778),gantryX(955),gantryY(778),1,
      {kind:'hatch',bodies:[hopper],cargo:['gantry turn 2','gantry turn 4'],quorum:2});
    const tray = gantry('upper return pocket',809,811,955,811,11);
    tray.collisionFilter.category = tray.collisionFilter.mask = 0x1000;
    const light = {...d,light:'#ff975d'};
    for (let row = 0; row < (wide ? 21 : 11); row++) {
      for (let col = 0; col < 16; col++) {
        const label = col < 8 ? 'west molten shot' : 'east molten shot';
        const px = 696 + col*9.4 + (col >= 8 ? 12 : 0);
        marble(a,(row+col)%3 ? light : d,label,furnaceX(px+row%2),furnaceY(876-row*(wide ? 6.9 : 9.5)),wide ? 3.25 : 4.4,0.004);
      }
    }
    furnace('smelter divider',771,wide ? 729 : 778,771,916,7);
    furnace('forge dividing ridge',746,965,773,938,9);
    furnace('forge dividing ridge',773,938,800,965,9);
    if (wide) {
      // Steel trusses carry the elevated zigzag run and close each end bay.
      for (let bay = 0; bay < 6; bay++) {
        const x0 = 1175 + bay * 115;
        for (let tier = 0; tier < 4; tier++) {
          const y0 = 346 + tier * 112;
          rail(a,d,'gallery brace',x0,y0,x0+56,y0+24,5).collisionFilter.mask = 0;
          rail(a,d,'gallery brace',x0+56,y0+24,x0+112,y0,5).collisionFilter.mask = 0;
        }
      }
    }
    const leftBaffle = furnace('west forge baffle',619,956,756,1046,10);
    const rightBaffle = furnace('east forge baffle',912,948,791,1066,10);
    furnace('west pour chute',640,1030,694,1092,10);
    furnace('east pour chute',900,1034,856,1095,10);
    furnace('pour cup wall',642,1071,650,1146,9);
    furnace('pour cup wall',881,1084,881,1146,9);
    furnace('pour cup floor',647,1146,882,1146,12);
    const receiver = a.receiver('pour collector',furnaceX(766),furnaceY(1094),274,57);
    const cannonA = a.cannon(furnaceX(695),furnaceY(1135),-1);
    const cannonB = a.cannon(furnaceX(889),furnaceY(1211),-1);
    const firingLane = 0x2000;
    for (const gun of [cannonA,cannonB]) gun.projectileFilter = {category:firingLane,mask:firingLane};
    a.switch(receiver,{kind:'cannon',body:cannonA,twin:cannonB,minimumEach:6},['west molten shot','east molten shot'],24);
    const charges = [];
    // The two shot lanes meet at opposite ends of the same fuse train.
    for (let i = 0; i < 12; i++) {
      const charge = a.bomb(furnaceX(211+i*35),furnaceY(1127 + (i%2)*32),360 + 21*i);
      charges.push(charge);
    }
    const shotA = a.receiver('upper proof plate',furnaceX(537),furnaceY(1061),16,112);
    const shotB = a.receiver('lower proof plate',furnaceX(587),furnaceY(1160),20,110);
    for (const plate of [shotA,shotB]) plate.collisionFilter.category = plate.collisionFilter.mask = firingLane;
    const bunker = furnace('firing lane foundation',20,1249,942,1249,12);
    bunker.collisionFilter.category = bunker.collisionFilter.mask = firingLane;
    const backstop = furnace('firing lane backstop',31,875,31,1260,12);
    backstop.collisionFilter.category = backstop.collisionFilter.mask = firingLane;
    a.switch(shotA,{kind:'bomb',body:charges[9]},cannonA);
    a.switch(shotB,{kind:'bomb',body:charges[11]},cannonB);
    furnace('furnace foundation',145,1121,626,1121,14,0.8);
    const tower = [];
    const brickAt = (px,py,course) => {
      const x = furnaceX(px), y = furnaceY(py);
      const body = a.add(a.Bodies.rectangle(x,y,18.9,15.8,{
        density:0.0014,friction:0.75,restitution:0.04,label:'furnace brick',
        render:{type:'jenga',color:course % 3 ? '#c16c4f' : '#f8b783'}
      }));
      tower.push({body,x,y});
    };
    if (wide) {
      // Staggered courses tie the masonry together until the charges fire.
      for (let bay = 0; bay < 3; bay++) {
        const center = 224 + bay*148;
        for (let row = 0; row < (bay === 1 ? 17 : 15); row++) {
          const columns = row < 7 ? 6 : row < 12 ? 5 : 3;
          const stagger = (row % 2 ? 5 : -5) + (columns % 2 ? 5 : 0);
          for (let col = 0; col < columns; col++) {
            brickAt(center+(col-(columns-1)/2)*20+stagger,1106-row*16,row+col+bay);
          }
        }
      }
    } else {
      const courses = [7,9,10,11,12,8,13,13,8,12,11,10,9,7];
      for (let col = 0; col < courses.length; col++) {
        for (let row = 0; row < courses[col]; row++) {
          const gap = col < 5 ? -24 : col > 8 ? 24 : 0;
          brickAt(256+col*20+gap,1106-row*16,row+col);
        }
      }
    }
    // Refractory courses retain the loose blast debris in the furnace basin.
    for (const side of [0,1]) {
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 10-row; col++) {
          const px = side ? 631 + col*7.6 : 147 - col*7.6;
          const py = 1220 - row*12;
          furnace('refractory apron',px-3.6,py,px+3.6,py,11);
        }
      }
    }
    const M = (px,y,...rest) => marker(px,y,...rest);
    const G = (px,y,...rest) => marker(gantryX(px),gantryY(y),...rest);
    const F = (px,y,...rest) => marker(furnaceX(px),furnaceY(y),...rest);
    return [
      M(110,188,'fired',piston.body),M(287,252,'x>',billet,275),M(422,338,'fired',lift.body),
      M(430,182,'fired',strikingPlate),M(576,198,'contact',hammer,ingot),
      M(696,290,'contact',ingot,west),M(829,331,'contact',ingot,east),
      G(813,388,'angle>',first,0.3),
      G(westEnd,398,'y>',turns[0],gantryY(442)),G(westEnd,622,'y>',turns[2],gantryY(666)),
      G(813,510,'y>',turns[1],gantryY(574)),G(813,735,'y>',turns[3],gantryY(778)),
      F(771,888,'wire',hatchWire),F(642,986,'mass-contact',leftBaffle,'west molten shot',16),
      F(877,990,'mass-contact',rightBaffle,'east molten shot',16),
      F(776,1140,'fired',receiver),F(537,1061,'fired',shotA),F(587,1124,'fired',shotB),
      F(390,1006,'collapse',charges,65,tower)
    ];
  }

  function orbitalBloom(a,d,width) {
    const wide = width === WIDE_WORKSHOP.width;
    const guide = (name,x1,y1,x2,y2,thick=9) => rail(a,d,name,x1,y1,x2,y2,thick);
    const fan = a.fan(155,365,185,0.0048);
    const probe = marble(a,d,'guide star',152,319,11,0.0045);
    const lens = a.receiver('updraft crown',156,220,96,14);
    guide('updraft wall',101,204,101,356);
    guide('updraft wall',210,204,210,347);
    const cat = a.catapult(220,331,1);
    a.switch(lens,{kind:'catapult',tool:cat},probe);
    cat.body.collisionFilter.mask = 0xf7ff;
    const payload = [];
    for (let row=0; row<4; row++) {
      for (let col=0; col<7; col++) {
        const probe = marble(a,d,'launch star',274+col*9,306-row*9,4.2,0.0035);
        probe.collisionFilter.category = 0x0400;
        probe.collisionFilter.mask = 0xf7ff;
        probe.examplePortals = new Set();
        payload.push(probe);
      }
    }
    guide('launch cradle',263,312,337,312,7);
    guide('launch cradle',338,282,338,320,8);
    const [,lensOut] = a.portalPair(388,224,716,124,44,'A');
    const [,mirrorOut] = a.portalPair(801,129,742,337,45,'B');
    const [,prismOut] = a.portalPair(847,451,489,419,53,'C');
    guide('spectrometer hood',704,90,881,98);
    guide('spectrometer rim',879,96,877,217);
    const attractor = a.magnet(902,455,true,'launch star');
    const repeller = a.magnet(689,322,false,'launch star');
    for (const magnet of [attractor,repeller]) magnet.collisionFilter.mask = 0xf7ff;
    guide('field guard',922,307,922,538).collisionFilter.mask = 0xf7ff;
    guide('field exit',882,463,795,545).collisionFilter.mask = 0xf7ff;
    const spring = a.trampoline(492,508,162);
    const crown = a.receiver('array crown',488,459,164,19);
    const left = {...d,light:'#efbfff'};
    const right = {...d,light:'#a3dcff'};

    // Unloaded flywheels wait until the observatory receives its alignment pulse.
    const deckY = wide ? 362 : 408;
    const leftDeck = a.belt(wide ? 1030 : 316,deckY,wide ? 178 : 112,-1,0,0);
    const rightDeck = a.belt(wide ? 1470 : 648,deckY,wide ? 178 : 112,1,0,0);
    a.switch(crown,{kind:'belt',body:leftDeck,twin:rightDeck,strength:0.24,via:prismOut,ascending:true},'launch star',2);
    guide('alignment collimator',395,263,395,495,8);
    guide('alignment collimator',578,262,578,495,8);
    const starWings = [[],[]];
    for (let wing=0; wing<2; wing++) {
      const tint = wing ? right : left;
      const inner = wide ? (wing ? 1393 : 1107) : (wing ? 598 : 366);
      const direction = wing ? 1 : -1;
      guide('star reservoir headwall',inner-direction*9,deckY-(wide ? 146 : 79),
        inner-direction*9,deckY-4,8);
      if (wide) {
        const outer = inner+direction*256;
        guide('spill reflector',outer,deckY+57,outer-direction*70,deckY+145,11);
      } else {
        guide('spill reflector',inner+direction*176,473,inner+direction*125,527,10);
      }
      for (let row=0; row<(wide ? 16 : 8); row++) {
        for (let col=0; col<(wide ? 19 : 11); col++) {
          const star = marble(a,(row+col)%3 ? tint : d,'galaxy star '+wing,inner+direction*col*8.8,deckY-11-row*8.7,4.05,0.0033);
          starWings[wing].push(star);
          star.collisionFilter.category = 0x0800;
          star.collisionFilter.mask = 0xfbff;
        }
      }
    }

    const wheels = [];
    for (let tier=0; tier<4; tier++) {
      const spacing = wide ? 69 : tier % 2 ? 78 : 86;
      const count = wide ? 16 + tier % 2 : tier % 2 ? 9 : 10;
      for (let i=0; i<count; i++) {
        const middle = i-(count-1)/2;
        const px = (wide ? 1250 : 480) + middle*spacing;
        const py = wide ? 460+tier*71-Math.abs(middle)*(tier < 2 ? 7 : -2)
          : 620+tier*116-Math.abs(middle)*(tier < 2 ? 19 : -3);
        const tint = i < (count-1)/2 ? '#d797fc' : i > (count-1)/2 ? '#93cfff' : '#f1ddff';
        wheels.push(a.pinwheel(px,py,tier === 3 ? 0.47 : 0.60,tint));
      }
    }
    let west, east, focus;
    if (wide) {
      guide('galaxy outer ring',760,515,650,698,12);
      guide('galaxy outer ring',1740,476,1855,700,12);
      west = guide('west star gate',650,698,1166,832,14);
      east = guide('east star gate',1855,700,1342,833,14);
      guide('focus floor',1134,893,1372,893,13);
      guide('left focus wall',1134,824,1134,893,9);
      guide('right focus wall',1372,824,1372,893,9);
      focus = a.receiver('focus crystal',1252,779,1080,155);
    } else {
      guide('galaxy outer ring',90,524,43,758,12);
      guide('galaxy outer ring',870,524,917,758,12);
      guide('galaxy outer ring',43,758,38,992,11);
      guide('galaxy outer ring',917,758,922,992,11);
      west = guide('west star gate',12,936,416,1109,14);
      east = guide('east star gate',948,936,544,1109,14);
      guide('focus floor',373,1195,588,1195,13);
      guide('left focus wall',374,1088,374,1195,9);
      guide('right focus wall',587,1088,587,1195,9);
      focus = a.receiver('focus crystal',480,1038,780,142);
    }
    const fireworks = [];
    const rackX = wide ? [168,451,956,1620] : [142,322,638,818];
    const rackY = wide ? [675,817,876,875] : [1184,1216,1216,1184];
    const rackSize = wide ? 7 : 5;
    for (let i=0; i<4; i++) {
      const bx = rackX[i], y = rackY[i], halfWidth = wide ? 112 : 77;
      guide('aurora launcher sill',bx-halfWidth,y+30,bx+halfWidth,y+30,14);
      fireworks.push(...a.fireworkRack(bx,y,rackSize));
    }
    a.switch(focus,{kind:'fireworks',shots:fireworks,spacing:2100,waveHold:850,minimumEach:4,
      ...(wide ? {rackSize} : {})},['galaxy star 0','galaxy star 1'],24);
    // The two crescent retaining rims use small replaceable glass segments.
    for (let sector=0; sector<2; sector++) {
      for (let i=0;i<110;i++) {
        const theta = i*0.011 + 0.28;
        const origin = wide ? (sector ? 1891 : 49) : (sector ? 929 : 31);
        const arc = (sector ? -1 : 1)*(wide ? 175 : 172);
        const px = origin + (1-Math.cos(theta))*arc;
        const step = wide ? 5.65 : 4.1;
        const py = (wide ? 186 : 552)+i*step;
        const next = origin + (1-Math.cos(theta+0.011))*arc;
        guide('observatory glazing',px,py,next,py+step,wide ? 6 : 4.3).collisionFilter.mask = 0xf7ff;
      }
    }

    const M = (px,y,...rest) => marker(px,y,...rest);
    return [
      M(155,292,'y<',probe,295),M(156,220,'fired',lens),M(388,224,'portal-count',payload,lensOut,2),
      M(801,129,'portal-count',payload,mirrorOut,2),M(736,366,'near',payload,repeller,132),
      M(855,369,'near',payload,attractor,125),M(847,451,'portal-count',payload,prismOut,2),
      M(492,508,'mass-contact',spring,'launch star',2),M(488,459,'fired',crown),
      M(wide ? 925 : 267,wide ? 462 : 518,'fall-count',starWings[0],wide ? 464 : 520,20),
      M(wide ? 1560 : 700,wide ? 462 : 518,'fall-count',starWings[1],wide ? 464 : 520,20),
      M(wide ? 1250 : 486,wide ? 566 : 774,'spin',wheels,9),
      M(west.position.x,west.position.y,'mass-contact',west,'galaxy star 0',8),
      M(east.position.x,east.position.y,'mass-contact',east,'galaxy star 1',8),
      M(focus.position.x,focus.position.y,'fired',focus),
      ...rackX.map((px,i) => M(px,rackY[i],'bursts',fireworks.slice(0,(i+1)*rackSize),(i+1)*rackSize))
    ];
  }

  function tidalLock(a,d,width) {
    const wide = width === WIDE_WORKSHOP.width;
    const y = value => value - (wide ? 52 : 0);
    const deck = (name,x1,y1,x2,y2,thick,friction) => rail(a,d,name,x1,y(y1),x2,y(y2),thick,friction);
    const pearl = (name,px,py,radius,density) => marble(a,d,name,px,y(py),radius,density);
    const head = pearl('headwater weight',94,112,24,0.030);
    const counter = pearl('pulley float',205,232,18,0.003);
    a.pulley(head,counter,146,y(67));
    deck('headrace guide',48,161,48,316,15);
    deck('headrace guide',140,197,140,299,13);
    deck('counterweight rail',171,137,171,283,11);
    deck('counterweight rail',237,115,237,266,11);
    const drum = a.receiver('counterweight crown',206,y(102),63,12);
    const shuttle = pearl('lock shuttle',284,172,15,0.014);
    deck('shuttle cradle',264,192,303,192,8,0.8);
    a.switch(drum,{kind:'zipline',body:shuttle,end:{x:758,y:y(323)}},counter);
    const cam = a.cam(872,y(418),false);
    const bumper = a.receiver('turbine call plate',788,y(348),81,59);
    a.switch(bumper,{kind:'cam',body:cam},shuttle);
    const rack = a.flipper(777,y(429),'right');
    a.switch(rack.body,{kind:'flipper',tool:rack},shuttle);
    deck('switchback backstop',907,297,907,447,13);
    deck('switchback lip',907,447,811,478,12);
    const feed = a.belt(665,y(489),303,-1,-0.06,8);

    // Two parallel channels spill over separate wheels into the same tailrace.
    const flumes = [];
    for (let lane=0; lane<2; lane++) {
      const cx = wide ? (lane ? 772 : 403) : (lane ? 741 : 433);
      const colors = {color:lane ? '#80c7fb':'#53e6ce',light:lane ? '#b4e7ff':'#9ffbe8'};
      const direction = lane ? 1 : -1;
      const sill = a.belt(cx,y(602),wide ? 230 : 155,direction,0,0);
      flumes.push(sill);
      deck('sluice headwall',cx-direction*(wide ? 115 : 78),480,cx-direction*(wide ? 115 : 78),602,9);
      for (let row=0; row<10; row++) {
        for (let col=0; col<(wide ? 26 : 11); col++) {
          marble(a,(row+col)%6 ? colors : d,'flood pearl '+lane,cx+(col-(wide ? 12.5 : 5))*8.5,y(591-row*8.5),3.95,0.0041);
        }
      }
      deck('spill lip',cx-149,678,cx-66,717,11);
      deck('spill lip',cx+144,688,cx+47,719,11);
      deck('terrace splashback',cx-127,612,cx-127,671,12);
      deck('terrace splashback',cx+123,617,cx+123,669,12);
    }
    const wheelA = a.pinwheel(wide ? 291 : 340,y(648),0.94,'#6defc9');
    const wheelB = a.pinwheel(wide ? 904 : 830,y(641),0.98,'#8bd7ff');
    const cross = a.receiver('powerhouse trip plate',533,y(474),30,66);
    a.switch(cross,{kind:'belt',body:flumes[0],twin:flumes[1],strength:0.34},shuttle);
    const west = a.belt(wide ? 344 : 367,y(763),wide ? 355 : 306,1,0.018,2.2);
    // Catch the desktop sluice discharge above the wheel and hand it off
    // from the inner belt edge directly onto the spillway.
    const east = a.belt(wide ? 838 : 791,y(781),wide ? 270 : 267,-1,-0.018,2.0);
    deck('west terrace wall',wide ? 181 : 208,584,wide ? 181 : 208,772,12);
    deck('east terrace wall',wide ? 965 : 930,wide ? 470 : 601,wide ? 965 : 930,792,12);
    deck('east spillway',wide ? 721 : 698,wide ? 786 : 794,620,882,12);
    deck('west spillway',501,776,552,879,12);
    deck('tailrace sidewall',458,815,474,947,12);
    deck('tailrace sidewall',704,821,671,947,12);
    // The wide basin can receive a full bank before the second arrives.
    // Sense both incoming streams above the floor where they join the bed.
    const foundation = deck(wide ? 'tailrace foundation' : 'tailrace mixing bed',466,947,680,947,14);
    const sluice = wide ? a.receiver('tailrace mixing bed',574,y(899),208,76) : foundation;

    // Three adjacent caissons exchange pilot floats as their roofs open.
    const balloons = [], signals = [];
    const bayCenters = wide ? [1118,1410,1728] : [156,431,750];
    const roofs = wide ? [599,650,701] : [1061,1087,1109];
    for (let bay=0; bay<3; bay++) {
      const cx = bayCenters[bay];
      const roof = roofs[bay];
      const hatch = a.hatch(cx,roof,true,bay===1 ? -1 : 1,242);
      hatch.label = 'floodgate '+(bay+1);
      if (bay === 0) a.switch(sluice,{kind:'gravity',planet:'Moon',floodgate:hatch,minimumEach:5},['flood pearl 0','flood pearl 1'],22);
      for (const side of [-1,1]) {
        rail(a,d,'caisson pilaster',cx+side*122,roof-58,cx+side*122,wide ? roof+149 : 1229,12);
      }
      const light = ['#77f8d5','#94d4ff','#ffe0a5'][bay];
      const bank = [];
      for (let row=0; row<(wide ? 4 : 3); row++) {
        for (let col=0; col<10; col++) {
          const balloon = a.balloon(cx-99+22*col,roof+23+row*29,light,9.6);
          balloon.label = 'caisson float '+bay;
          bank.push(balloon);
          if (wide ? col % 3 === 0 : row === 2 && col % 3 === 0) {
            const bead = marble(a,d,'caisson pearl',cx-99+22*col,roof+(wide ? 42+row*29 : 110),4.6,0.00055);
            a.rope(balloon,bead);
          }
        }
      }
      balloons.push(bank);
      if (bay > 0) {
        const previous = bayCenters[bay-1], sill = roofs[bay-1]-70;
        signals.push(a.tripwire(previous-135,sill,previous+135,sill,-1,{kind:'hatch',bodies:[hatch],cargo:'caisson float '+(bay-1),quorum:8}));
      } else signals.push(hatch);
    }
    // Stone courses form the stepped faces of the two dam abutments.
    for (let side=0; side<2; side++) {
      for (let row=0; row<12; row++) {
        for (let col=0; col<15-row; col++) {
          const px = side ? (wide ? 1900 : 935)-col*10.5 : 25+col*10.5;
          const py = (wide ? (side ? 780 : 735) : 993)+row*11.1;
          rail(a,d,'dam abutment',px-5.1,py,px+5.1,py,10.5);
        }
      }
    }
    const M = (px,py,...rest) => marker(px,y(py),...rest);
    return [
      M(94,186,'y>',head,y(158)),M(206,102,'fired',drum),M(480,227,'x>',shuttle,480),
      M(801,375,'fired',bumper),M(762,433,'fired',rack.body),M(655,464,'contact',shuttle,feed),
      M(536,475,'fired',cross),M(446,661,'mass-contact',wheelA,'flood pearl 0',10),
      M(749,660,'mass-contact',wheelB,'flood pearl 1',10),
      M(379,757,'mass-contact',west,'flood pearl 0',5),M(792,782,'mass-contact',east,'flood pearl 1',12),
      marker(sluice.position.x,sluice.position.y,'fired',sluice),marker(bayCenters[0],roofs[0],'opened',signals[0]),
      marker(bayCenters[0],roofs[0]-79,'rise-count',balloons[0],roofs[0]-66,20),
      marker(bayCenters[1],roofs[1],'wire',signals[1]),
      marker(bayCenters[1],roofs[1]-79,'rise-count',balloons[1],roofs[1]-66,20),
      marker(bayCenters[2],roofs[2],'wire',signals[2]),
      marker(bayCenters[2],roofs[2]-82,'rise-count',balloons[2],roofs[2]-69,24)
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
    return {version:4,id,phone,wide:!phone,clock:0,milestones:[],ledger};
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
        let scattered = 0;
        for (const brick of extra.tower) {
          if (brick.position.y < limit || Math.abs(brick.angle) > 0.8) scattered++;
        }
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
        isBody(extra?.second) && Array.isArray(extra?.tower) && extra.tower.every(isBody);
      case 'fireworks': return body.cooldowns instanceof Map;
      case 'catch': return isBody(body) && isBody(limit) && extra?.cooldowns instanceof Map;
      case 'rise': return Array.isArray(body) && body.length > 0 && body.every(isBody) && Number.isFinite(limit);
      default: return false;
    }
  }

  function valid(machine) {
    const design = machine && Object.hasOwn(machines, machine.id) && machines[machine.id];
    return Boolean(design && (machine.version === 2 || machine.version === 4) && typeof machine.phone === 'boolean' &&
      (machine.wide === undefined || machine.version === 4 && typeof machine.wide === 'boolean' &&
        (!machine.wide || !machine.phone)) &&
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

  function paintWideWorkshop(g, id, design) {
    const {width,height} = WIDE_WORKSHOP;
    const line = (points,color,weight = 2) => {
      g.beginPath();
      g.moveTo(points[0][0],points[0][1]);
      for (let i=1; i<points.length; i++) g.lineTo(points[i][0],points[i][1]);
      g.lineWidth = weight;
      g.strokeStyle = color;
      g.stroke();
    };
    const note = (text,x,y) => {
      g.fillStyle = design.color+'c0';
      g.font = '700 21px monospace';
      g.fillText(text,x,y);
    };
    const panel = (x,y,w,h) => {
      g.fillStyle = design.dark+'87';
      g.fillRect(x,y,w,h);
      g.strokeStyle = design.color+'30';
      g.lineWidth = 2;
      g.strokeRect(x,y,w,h);
    };
    g.save();
    line([[30,85],[width-30,85]],design.color+'45');
    if (id === 'cinder-foundry') {
      panel(38,108,916,294);
      panel(258,404,877,484);
      panel(1108,188,762,568);
      for (const x of [46,289,484,815,947,1108,1435,1869]) {
        line([[x,113],[x,888]],'#d9925c44',4);
        for (let y=119; y<887; y+=31) {
          g.fillStyle = '#f8b37a45';
          g.fillRect(x+5,y,4,4);
        }
      }
      for (const y of [208,346,458,570,682]) {
        line([[1110,y],[1870,y]],'#e98c526f',3);
      }
      for (let x=310; x<833; x+=83) {
        line([[x,807],[x,573],[x+38,514],[x+76,573],[x+76,807]],'#ee916638',3);
      }
      line([[797,328],[797,288],[1135,288],[1135,241],[1829,241],[1829,318]],'#ffa76575',3);
      line([[1851,687],[1851,761],[1160,761],[1160,516],[990,516]],'#ffa76565',3);
      note('FREIGHT DECK',99,143);
      note('BILLET TRANSFER',629,174);
      note('DOMINO RETURN GALLERIES',1188,224);
      note('SMELTER',915,463);
      note('BLAST FURNACE',308,478);
    } else if (id === 'orbital-bloom') {
      const glow = g.createRadialGradient(1250,542,75,1250,542,690);
      glow.addColorStop(0,'#6846aa5e');
      glow.addColorStop(0.72,'#322e7153');
      glow.addColorStop(1,'#14102705');
      g.fillStyle = glow;
      g.fillRect(28,89,width-56,height-111);
      for (let i=0; i<314; i++) {
        const x = 31+(i*197.32)%(width-62), y = 98+(i*91.37)%(height-131);
        g.fillStyle = i%11 ? '#a39af65a' : '#eddeffb1';
        g.fillRect(x,y,i%11 ? 1.5 : 3,i%11 ? 1.5 : 3);
      }
      for (let ring=0; ring<6; ring++) {
        g.beginPath();
        g.ellipse(1250,566,174+ring*90,68+ring*37,ring%2 ? -0.17 : 0.17,0,TAU);
        g.strokeStyle = ring%2 ? '#9abaff5b' : '#d996ff44';
        g.lineWidth = 2;
        g.stroke();
      }
      line([[109,217],[343,217],[388,224],[716,124],[801,129],[742,337],[847,451],[489,419]],'#a4a1fb5e',2);
      line([[491,463],[544,463],[544,206],[1030,206],[1030,245]],'#e4a2fb81',2);
      line([[1030,206],[1470,206],[1470,245]],'#93cdff80',2);
      note('UPDRAFT',113,382);
      note('SPECTROMETER',662,225);
      note('ALIGNMENT',432,554);
      note('VIOLET ARM',969,189);
      note('BLUE ARM',1419,189);
      note('AURORA LAUNCHERS',99,585);
    } else {
      const water = g.createLinearGradient(0,100,0,900);
      water.addColorStop(0,'#115c6630');
      water.addColorStop(1,'#164658b5');
      g.fillStyle = water;
      g.fillRect(28,90,width-56,height-112);
      for (const [x,y,span] of [[38,258,324],[246,519,685],[173,726,790]]) {
        line([[x,y-58],[x,y],[x+span,y],[x+span,y+36]],'#64d7ce71',4);
        for (let dx=7; dx<span; dx+=27) line([[x+dx,y-8],[x+dx,y+8]],'#8ce1d654');
      }
      for (let y=302; y<918; y+=21) {
        g.beginPath();
        g.moveTo(959,y);
        g.bezierCurveTo(1221,y+23,1610,y-21,1893,y);
        g.strokeStyle = '#5eead427';
        g.lineWidth = 1.5;
        g.stroke();
      }
      for (const [x,y] of [[1118,599],[1410,650],[1728,701]]) {
        panel(x-124,y-34,248,183);
        line([[x-128,y+148],[x+128,y+148],[x+128,y+158],[x-128,y+158]],'#70dad388',4);
        for (let col=x-110; col<x+116; col+=19) line([[col,y+145],[col+10,y+156]],'#97e7e37e');
      }
      line([[588,894],[959,894],[959,614],[995,614]],'#72eedb91',3);
      note('HEADRACE',70,120);
      note('CABLE GOVERNOR',491,193);
      note('TWIN TURBINES',460,619);
      note('LUNAR CAISSONS',1050,277);
    }
    g.restore();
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
    const {width,height} = viewport(machine.phone, machine.version, machine.wide === true);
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
    if (machine.wide) {
      paintWideWorkshop(g,machine.id,design);
    } else if (machine.version === 4) {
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
    const titleX = machine.wide && machine.id === 'tidal-lock' ? 250 : 32;
    g.font = machine.version === 4 ? '750 42px system-ui' : '700 32px system-ui';
    g.fillText(design.title,titleX,48);
    g.fillStyle = design.color;
    g.font = machine.version === 4 ? '700 22px monospace' : '13px monospace';
    g.fillText(design.subtitle,titleX+2,69);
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
    if (machine.version === 4) {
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
    const size = viewport(machine.phone, machine.version, machine.wide === true);
    g.fillText(done ? design.seal : art.counts[completed], size.width - 33, 46);
    g.restore();
  }

  function viewport(phone, version = 4, wide = !phone) {
    if (version === 2) return phone ? LEGACY_PHONE : LEGACY_DESKTOP;
    return phone ? PHONE_WORKSHOP : wide ? WIDE_WORKSHOP : V4_DESKTOP;
  }

  globalThis.ChaosRubeMachines = Object.freeze({
    ids:Object.freeze(Object.keys(machines)), build, tick, contacts, valid, progress, witnesses, prepare, backdrop, labels,
    viewport,
    sparkColor(id, index) { return index % 4 ? machines[id].color : machines[id].light; }
  });
})();
