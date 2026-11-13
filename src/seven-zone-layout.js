// Shared authoring / server contract. Park coordinates are metres, Y-up.
// Visible models are authored by tools/build-seven-zones.py, never by this file.
const point = (x, y, z) => ({ x, y, z });
// Radial underside surface, relative to the sky island's declared origin Y.
export const SKY_UNDERSIDE_PROFILE = Object.freeze([[0,-43],[12,-38],[30,-31],[59,-18],[83,-7],[95,-.5]].map(Object.freeze));
const definitions = {
  sky: { name: '坠月天域', origin: point(0, 72, -410), radius: 95, size: [190, 190], entry: point(0, 72, -318), style: 'floating-gothic', hostName: '银铃领航员' },
  ocean: { name: '沉冠海国', origin: point(530, -42, -10), radius: 72, size: [144, 144], entry: point(478, -42, -16), style: 'sunken-kingdom', hostName: '沉冠司书' },
  underground: { name: '灰烬深城', origin: point(-520, -42, -30), size: [260, 250], entry: point(-405, -42, 0), style: 'basalt-cavern', hostName: '余烬守灯人' },
  forest: { name: '噬影密林', origin: point(-520, 0, -440), size: [260, 250], entry: point(-405, 0, -420), style: 'ancient-root', hostName: '苔角巡林员' },
  academy: { name: '黑月学院', origin: point(530, 0, -480), size: [280, 300], entry: point(430, 0, -350), style: 'scholastic-gothic', hostName: '黑月教务长' },
  ancient: { name: '灯尽古都', origin: point(1030, 0, -40), size: [260, 250], entry: point(910, 0, 20), style: 'old-water-town', hostName: '纸灯巡夜使' },
  anime: { name: '结界之都', origin: point(1030, 0, -450), size: [260, 250], entry: point(910, 0, -390), style: 'liminal-city', hostName: '结界站务员' },
};

// V2 programs are different structural types, not a palette swap of one hall.
const programs = {
  sky: ['lunar-observatory','pointed-airship-hangar','open-air-dock','signal-tower','broken-cloister'],
  ocean: ['peripteral-temple','eroded-rotunda','coral-vault','tidal-pump','sunken-colonnade'],
  underground: ['winding-headframe','barrel-mine-hall','sawtooth-forge','ore-loading-house','pipe-gallery'],
  forest: ['hollow-mother-tree','mushroom-hermitage','root-grotto','hollow-watch-tree','seed-conservatory'],
  academy: ['castle-court','buttressed-library','arched-greenhouse','astronomy-tower','cloister-school'],
  ancient: ['open-opera-stage','curved-eave-teahouse','covered-water-market','bell-pavilion','ancestral-hall'],
  anime: ['stepped-office-tower','station-concourse','split-level-arcade','service-highrise','barrier-substation'],
  trial: ['folded-mirror-vault','prism-gallery','split-mirror-court','lens-observatory','reflection-chapel'],
  expedition: ['broken-keep','open-siege-court','collapsed-bastion','ruined-watchtower','archaeology-shelter'],
};

function makeZone(id, d) {
  const { origin: o } = d, p = (x, z, y = 0) => point(o.x + x, o.y + y, o.z + z);
  const compact = id === 'ocean', factor = compact ? .68 : 1;
  const b = (key, x, z, width, depth, height, kind) => ({ id: `${id}:${key}`, name: key, kind, position: p(x * factor, z * factor), width: width * factor, depth: depth * factor, height, doorWidth: compact ? 4.8 : 5.4, doorHeight: 5.5, wall: .65 });
  const buildings = [
    b('landmark', 0, -32, id === 'academy' ? 46 : 32, 25, id === 'sky' ? 20 : id === 'academy' ? 23 : 17, 'landmark'),
    b('west-hall', -47, 24, 22, 19, 9, 'hall'),
    b('east-hall', 46, 26, 22, 18, 10, 'hall'),
    b('archive', -48, -38, 20, 19, 11, id === 'academy' ? 'library' : 'hall'),
    b('workshop', 51, -39, 20, 19, 9, id === 'academy' ? 'greenhouse' : 'hall'),
  ];
  buildings.forEach((house,index)=>{ house.architecture=programs[id][index]; house.round=/observatory|rotunda|peripteral-temple|mother-tree|hermitage|watch-tree|pavilion|astronomy-tower|seed-conservatory/.test(house.architecture); house.open=/open-|headframe|colonnade|split-mirror-court/.test(house.architecture); house.roofHeight=house.round?Math.min(12,house.height*.6):/highrise|office|substation|station|mirror|prism/.test(house.architecture)?2.5:/barrel|gallery|greenhouse|vault/.test(house.architecture)?house.width*.32:6; });
  const placements={sky:[[0,-32],[-45,12],[42,28],[-47,-38],[51,-39]],ocean:[[0,-21.76],[-36,19],[34,21],[-28,-19],[36,-35]],forest:[[0,-26],[-44,24],[42,23],[-46,-42],[49,-44]],academy:[[-7,-35],[-47,25],[50,26],[-48,-38],[51,-39]],ancient:[[-14,-30],[-48,23],[46,26],[-46,-44],[50,-43]],anime:[[-4,-35],[-50,24],[46,26],[-48,-38],[51,-39]],trial:[[0,-25],[-40,20],[46,26],[-48,-38],[51,-39]],expedition:[[0,-30],[-47,24],[46,26],[-48,-38],[51,-39]]};
  if(placements[id])buildings.forEach((house,i)=>house.position=p(...placements[id][i]));
  if(id==='ocean')buildings.forEach((house,i)=>house.position=p(...[[0,-21.76],[-31.96,16.32],[31.28,17.68],[-32.64,-25.84],[34.68,-26.52]][i]));
  if(id==='ocean'){buildings[1].wallSegments=64;buildings[1].position.x-=1.2;}
  if(id==='ancient')buildings[4].position=p(49,-37);
  if(id==='anime') [46,12,18,38,8].forEach((height,i)=>buildings[i].height=height);
  if(id==='sky') [13,9,6,15,8].forEach((height,i)=>buildings[i].height=height);
  if(id==='forest') [21,5,7,16,7].forEach((height,i)=>buildings[i].height=height);
  if(id==='underground') [22,10,13,8,11].forEach((height,i)=>buildings[i].height=height);
  if(id==='anime'){
    for(const [row,z,count,start,step]of[['north',45.5,11,-104,20],['south',78.5,10,-100,22]])for(let i=0;i<count;i++){
      const x=start+i*step;if(row==='north'&&Math.abs(x)<10)continue;
      buildings.push({id:`anime:street-${row}-${i}`,name:`street-${row}-${i}`,kind:'street-module',architecture:['transit-shop','repair-shop','street-apartment'][i%3],position:p(x,z),width:row==='north'?16:18,depth:12,height:9+(i%4)*2.5,doorWidth:3.5,doorHeight:4.2,wall:.38,roofHeight:1.1,round:false,open:false});
    }
    for(const [i,x]of[-102,0,100].entries())buildings.push({id:`anime:background-${i}`,name:'distant-block',kind:'street-module',architecture:'distant-service-tower',position:p(x,-109),width:22,depth:18,height:34+i*8,doorWidth:4.8,doorHeight:5,wall:.5,roofHeight:2,round:false,open:false});
  }
  const paths = [
    { id: `${id}:arrival`, name: '迎客主路', width: 8, points: [d.entry, p(0, 61 * factor), p(0, 17 * factor), p(0, -17 * factor)] },
    { id: `${id}:west-loop`, name: '西侧探索环路', width: 6, points: [[0, 53], [-47, 53], [-68, 44], [-68, -42], [-28, -75], [0, -75], [0, -50]].map(([x, z]) => p(x * factor, z * factor)) },
    { id: `${id}:east-loop`, name: '东侧项目环路', width: 6, points: [[0, 53], [46, 53], [70, 44], [70, -45], [29, -76], [0, -75]].map(([x, z]) => p(x * factor, z * factor)) },
  ];
  if (id === 'ocean') paths[0].points = [d.entry, p(-12, -6), p(0, 0), p(0, -12)];
  if(id==='anime'){
    paths[0].points=[d.entry,p(-110,60),p(0,61),p(0,17),p(0,-17)];
    paths[1].points=[[0,61],[-104,61],[-117,61],[-118,30],[-118,-68],[-25,-78],[0,-78],[0,-58]].map(a=>p(...a));
    paths[2].points=[[0,61],[112,61],[112,90],[-117,90],[-117,61],[112,61],[115,17],[115,-68],[28,-78],[0,-78]].map(a=>p(...a));
    paths.push({id:'anime:service-lane',name:'街屋后巷',width:3.4,points:[p(-118,38),p(0,38),p(115,38)]});
  }
  if(id==='forest')for(const route of paths){
    const source=route.points,result=[source[0]];
    // Rounded, irregular dirt routes keep the original circulation topology.
    for(let i=1;i<source.length-1;i++){
      const a=source[i-1],b=source[i],c=source[i+1];
      const before=point(b.x+(a.x-b.x)*.16,o.y,b.z+(a.z-b.z)*.16),after=point(b.x+(c.x-b.x)*.16,o.y,b.z+(c.z-b.z)*.16);
      result.push(before);for(let j=1;j<=8;j++){const t=j/8;result.push(point((1-t)**2*before.x+2*(1-t)*t*b.x+t*t*after.x,o.y,(1-t)**2*before.z+2*(1-t)*t*b.z+t*t*after.z));}
    }
    result.push(source.at(-1));route.points=result;route.width=route.width===8?6.4:5.4;
  }
  // Connect each real doorway to the nearest of the three continuous routes.
  const circulation=paths.slice();
  for (const house of buildings) {
    const door = point(house.position.x, o.y, house.position.z + house.depth / 2 + .1);
    const exit = point(door.x, o.y, door.z + 2);
    let nearest, distance = Infinity;
    for (const route of circulation) for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1], b = route.points[i], dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((exit.x - a.x) * dx + (exit.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const q = point(a.x + dx * t, o.y, a.z + dz * t), d = Math.hypot(exit.x - q.x, exit.z - q.z);
      if(q.z<exit.z-.01)continue; // A front-door approach must not turn back through a curved side wall.
      if (d < distance) { distance = d; nearest = q; }
    }
    paths.push({ id: `${house.id}:approach`, width: 4.5, points: [door, exit, nearest] });
  }
  const activitySpots = [
    { id: `${id}:a`, name: '入口活动场', position: p(-29 * factor, 66 * factor), radius: 7 },
    { id: `${id}:b`, name: '东侧互动场', position: p(43 * factor, -4 * factor), radius: 7 },
    { id: `${id}:c`, name: '远端探索场', position: p(28 * factor, -78 * factor), radius: 7 },
  ];
  if (id === 'academy') activitySpots[2] = { id: 'academy:field-entry', name: '飞行赛场入口', position: p(40, -52), radius: 8 };
  const host = { id: `zone-host-${id}`, name: d.hostName, position: point(d.entry.x + (id === 'sky' ? -3 : 0), o.y, d.entry.z - 4) };
  const bounds = { minX: o.x - d.size[0] / 2, maxX: o.x + d.size[0] / 2, minZ: o.z - d.size[1] / 2, maxZ: o.z + d.size[1] / 2 };
  const legacyLandmarkFeatures = id === 'sky' ? [
    ...[-1, 1].map(side => ({ kind: 'sky-spire', position: p(side*13.2,-26.25), radius: 2.8, height: 32 })),
    ...[-1, 1].map(side => ({ kind: 'flying-buttress', position: p(side*19,-25), radius: .85, height: 9 })),
    ...[-1, 1].map(side => ({ kind: 'floating-stone', position: p(side*82,20,8), radius: 6, height: 10 })),
    ...[-30,-20].map(x => ({ kind: 'broken-bridge', position: p(x,20,8), width: 6, depth: 5, height: .65 })),
  ] : id === 'academy' ? [
    { kind: 'academy-spire', position: p(0,-39), radius: 3.7, height: 42 },
    ...[-1,1].map(side => ({ kind: 'academy-spire', position: p(side*20,-27.5), radius: 2.6, height: 35 })),
  ] : id === 'forest' ? [{ kind: 'living-tree', position: p(0,-38.25), radius: 4.8, height: 33 }] : [];
  return { id, ...d, artVersion:2, floor: o.y, bounds, spawn: { ...d.entry }, gate: { id: `zone-gate-${id}`, position: { ...d.entry }, width: 9, height: 11,rotationY:['ocean','ancient','anime'].includes(id)?-Math.PI/2:id==='forest'?Math.PI/2:0 }, host, buildings, paths, activitySpots, landmarkFeatures:[], ceiling: id === 'underground' ? o.y + 36 : null, flightCeiling: o.y + 30, glb: `assets/park/zones/${id}.glb` };
}

export const ZONES = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([id, value]) => [id, makeZone(id, value)])));
export const ACADEMY_FIELD = Object.freeze({ id: 'academy-flight-field', x: 570, z: -560, center: point(570, 0, -560), width: 96, depth: 60, flightMin: 3, flightMax: 22, goals: [-1, 1].flatMap(side => [-10, 0, 10].map((dz, i) => point(570 + side * 42, [10, 14, 18][i], -560 + dz))), goalRadius: 3, entrance: point(570, 0, -524) });
function makePool(id, definition) {
  const zone = makeZone(id, definition);
  zone.activitySpots = [[-34, 30], [32, -10], [-20, -48], [0, -65]].map(([x, z], index) => ({ id: `${id}:objective-${index}`, name: index === 3 ? '终点宝匣' : `第${index + 1}枚封印`, position: point(zone.origin.x + x, zone.floor, zone.origin.z + z), radius: 4 }));
  return { ...zone, parent: 'anime' };
}
export const ZONE_POOLS = Object.freeze({
  trial: makePool('trial', { name: '镜廊试炼场', origin: point(-520, 0, -800), size: [180, 180], entry: point(-520, 0, -720), style: 'mirror-sanctum', hostName: '镜廊看守' }),
  expedition: makePool('expedition', { name: '荒垣远征场', origin: point(530, 0, -850), size: [200, 200], entry: point(530, 0, -760), style: 'ruined-bastion', hostName: '荒垣向导' }),
});
export const COMMON_PORTALS = Object.freeze(Object.keys(ZONES).map((id, index) => ({ id: `hub-${id}`, zoneId: id, name: ZONES[id].name, position: point(index < 3 ? -25 : index < 6 ? 25 : 38, 0, index < 6 ? [76, 87, 98][index % 3] : 87), width:6.4,height:7.7,depth:.8,segments:18,sideLampOffset:3.9 })));
export const COMMON_STATION = Object.freeze({ x:-3,z:-119,width:26,depth:4.5,roofY:5,ridgeY:7,columnsX:[-14,-3,8],columnZ:-120.7 });
export const COMMON_COLLIDERS = Object.freeze((()=>{
  const boxes=[];
  for(const portal of COMMON_PORTALS){
    const p=portal.position,w=portal.width,h=portal.height,d=portal.depth;
    for(const side of [-1,1]){
      const x=p.x+side*(w/2+.25);
      boxes.push({id:`${portal.id}:pier-${side}`,minX:x-.25,maxX:x+.25,minZ:p.z-d/2,maxZ:p.z+d/2,minY:0,maxY:h*.55});
      for(const [j,y]of[.15,h*.53].entries())boxes.push({id:`${portal.id}:capital-${side}-${j}`,minX:x-.4,maxX:x+.4,minZ:p.z-(d+.25)/2,maxZ:p.z+(d+.25)/2,minY:y-.13,maxY:y+.13});
      const lampX=p.x+side*portal.sideLampOffset;
      boxes.push({id:`${portal.id}:lamp-${side}`,minX:lampX-.4,maxX:lampX+.4,minZ:p.z-.4,maxZ:p.z+.4,minY:0,maxY:3.2});
    }
    const curve=(t,width,height)=>({x:p.x-width/2*Math.cos(Math.PI*t),y:height*.55+height*.45*Math.sin(Math.PI*t)**.82});
    for(let i=0;i<portal.segments;i++){
      const corners=[curve(i/portal.segments,w,h),curve((i+1)/portal.segments,w,h),curve(i/portal.segments,w+1,h+.7),curve((i+1)/portal.segments,w+1,h+.7)];
      boxes.push({id:`${portal.id}:arch-roof-${i}`,minX:Math.min(...corners.map(q=>q.x))-.02,maxX:Math.max(...corners.map(q=>q.x))+.02,minZ:p.z-d/2-.02,maxZ:p.z+d/2+.02,minY:Math.min(...corners.map(q=>q.y))-.02,maxY:Math.max(...corners.map(q=>q.y))+.02});
    }
  }
  const s=COMMON_STATION,half=s.depth/2,steps=18;
  const top=z=>s.ridgeY-(s.ridgeY-s.roofY)*Math.abs(z-s.z)/half;
  for(let i=0;i<steps;i++){
    const z0=s.z-half+s.depth*i/steps,z1=s.z-half+s.depth*(i+1)/steps;
    boxes.push({id:`public-station:roof-${i}`,minX:s.x-s.width/2,maxX:s.x+s.width/2,minZ:z0,maxZ:z1,minY:Math.min(top(z0),top(z1))-.04,maxY:Math.max(top(z0),top(z1))+.04});
  }
  for(const side of[-1,1])boxes.push({id:`public-station:eave-${side}`,minX:s.x-12.35,maxX:s.x+12.35,minZ:s.z+side*1.25-.31,maxZ:s.z+side*1.25+.31,minY:4.59,maxY:5.09});
  boxes.push({id:'public-station:ridge',minX:s.x-13.36,maxX:s.x+13.36,minZ:s.z-.16,maxZ:s.z+.16,minY:6.94,maxY:7.26});
  for(const x of s.columnsX)boxes.push({id:`public-station:column-${x}`,minX:x-.18,maxX:x+.18,minZ:s.columnZ-.18,maxZ:s.columnZ+.18,minY:0,maxY:s.roofY});
  return boxes.map(Object.freeze);
})());

// Rendered source walls and roof plates are made from these exact solids.
// AABBs enclose only each narrow solid, never the air under an entire roof.
export function getZoneBuildingParts(h) {
  const {x,y,z}=h.position,w=h.width/2,d=h.depth/2,t=h.wall,parts=[];
  const solid=(suffix,vertices,role='wall')=>{
    const bounds={minX:Math.min(...vertices.map(v=>v[0])),maxX:Math.max(...vertices.map(v=>v[0])),minY:Math.min(...vertices.map(v=>v[1])),maxY:Math.max(...vertices.map(v=>v[1])),minZ:Math.min(...vertices.map(v=>v[2])),maxZ:Math.max(...vertices.map(v=>v[2]))};
    parts.push({id:`${h.id}:${suffix}`,role,vertices,bounds});
  };
  const box=(name,x0,x1,z0,z1,y0=y,y1=y+h.height,role='wall')=>solid(name,[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],role);
  if(h.round) {
    const n=h.wallSegments||32;
    for(let i=0;i<n;i++){
      const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2,mid=(a+b)/2;
      const doorway=Math.sin(mid)>.65 && Math.abs(Math.cos(mid)*w)<h.doorWidth/2+.75;
      const q=[[x+Math.cos(a)*w,z+Math.sin(a)*d],[x+Math.cos(b)*w,z+Math.sin(b)*d],[x+Math.cos(b)*(w-t),z+Math.sin(b)*(d-t)],[x+Math.cos(a)*(w-t),z+Math.sin(a)*(d-t)]];
      solid(`${doorway?'curved-lintel':'curved-wall'}-${i}`,[...q.map(p=>[p[0],y+(doorway?h.doorHeight:0),p[1]]),...q.map(p=>[p[0],y+h.height,p[1]])]);
    }
    // Radial roof plates, preserving a genuine hollow room below.
    for(let row=0;row<6;row++)for(let i=0;i<16;i++){
      const a=i/16*Math.PI*2,b=(i+1)/16*Math.PI*2,r0=1-row/6,r1=1-(row+1)/6;
      const top=(r)=>y+h.height+h.roofHeight*Math.sqrt(Math.max(0,1-r*r));
      const q=[[x+Math.cos(a)*(w+.35)*r0,top(r0),z+Math.sin(a)*(d+.35)*r0],[x+Math.cos(b)*(w+.35)*r0,top(r0),z+Math.sin(b)*(d+.35)*r0],[x+Math.cos(b)*(w+.35)*r1,top(r1),z+Math.sin(b)*(d+.35)*r1],[x+Math.cos(a)*(w+.35)*r1,top(r1),z+Math.sin(a)*(d+.35)*r1]];
      solid(`radial-roof-${row}-${i}`,[...q.map(p=>[p[0],p[1]-.16,p[2]]),...q],'roof');
    }
  } else {
    if(!h.open) {
      box('left',x-w,x-w+t,z-d,z+d);box('right',x+w-t,x+w,z-d,z+d);box('back',x-w,x+w,z-d,z-d+t);
      const gap=h.doorWidth/2;
      box('front-left',x-w,x-gap,z+d-t,z+d);box('front-right',x+gap,x+w,z+d-t,z+d);
      box('door-lintel',x-gap,x+gap,z+d-t,z+d,y+h.doorHeight,y+h.height);
    } else for(const side of[-1,1]) for(const dz of[-d,d*.25])box(`pier-${side}-${dz}`,x+side*(w-.6)-.4,x+side*(w-.6)+.4,z+dz-.4,z+dz+.4);
    const curved=/barrel|hangar|greenhouse|grotto|gallery|vault/.test(h.architecture),flat=/office|highrise|substation|station|mirror|prism/.test(h.architecture),eave=/eave|opera|water-market|ancestral/.test(h.architecture);
    const top=(r)=>y+h.height+(flat?h.roofHeight:curved?h.roofHeight*Math.sqrt(Math.max(0,1-r*r)):eave?h.roofHeight*(1-Math.abs(r))**1.5+.8*Math.abs(r)**5:h.roofHeight*(1-Math.abs(r)));
    for(let i=0;i<18;i++){
      const a=-1+i/9,b=-1+(i+1)/9,xa=x+(w+.4)*a,xb=x+(w+.4)*b,ya=top(a),yb=top(b);
      solid(`roof-strip-${i}`,[[xa,ya-.16,z-d-.4],[xb,yb-.16,z-d-.4],[xb,yb-.16,z+d+.4],[xa,ya-.16,z+d+.4],[xa,ya,z-d-.4],[xb,yb,z-d-.4],[xb,yb,z+d+.4],[xa,ya,z+d+.4]],'roof');
    }
    if(h.kind==='street-module'&&h.height<25){const side=h.id.includes('south')?-1:1,cz=z+side*(d+1.1);box('street-awning',x-w-.2,x+w+.2,cz-1.3,cz+1.3,y+3.6,y+3.78,'metal');}
  }
  return parts;
}

export function getZoneColliders(id) {
  const zone = ZONES[id] || ZONE_POOLS[id]; if (!zone) return [];
  const boxes = [];
  for (const h of zone.buildings) boxes.push(...getZoneBuildingParts(h).map(part=>({id:part.id,...part.bounds})));
  for(const part of getZoneGateParts(zone))boxes.push({id:part.id,...part.bounds});
  for(const part of getZoneStreetFurniture(id)){
    if(part.size){const p=part.position,[w,h,d]=part.size;boxes.push({id:part.id,minX:p.x-w/2,maxX:p.x+w/2,minY:p.y-h/2,maxY:p.y+h/2,minZ:p.z-d/2,maxZ:p.z+d/2});}
    else {const p=part.points,r=part.radius;boxes.push({id:part.id,minX:Math.min(...p.map(a=>a.x))-r,maxX:Math.max(...p.map(a=>a.x))+r,minY:Math.min(...p.map(a=>a.y))-r,maxY:Math.max(...p.map(a=>a.y))+r,minZ:Math.min(...p.map(a=>a.z))-r,maxZ:Math.max(...p.map(a=>a.z))+r});}
  }
  /* The authored V1 rectangular hall envelope is kept in its archived source.
  for (const h of zone.buildings) {
    const x = h.position.x, z = h.position.z, y = h.position.y, w = h.width / 2, d = h.depth / 2, t = h.wall, gap = h.doorWidth / 2;
    const add = (suffix, minX, maxX, minZ, maxZ, minY = y, maxY = y + h.height) => boxes.push({ id: `${h.id}:${suffix}`, minX, maxX, minZ, maxZ, minY, maxY });
    add('left', x - w, x - w + t, z - d, z + d);
    add('right', x + w - t, x + w, z - d, z + d);
    add('back', x - w, x + w, z - d, z - d + t);
    add('front-left', x - w, x - gap, z + d - t, z + d);
    add('front-right', x + gap, x + w, z + d - t, z + d);
    add('door-lintel', x - gap, x + gap, z + d - t, z + d, y + h.doorHeight);
    add('roof', x - w - .6, x + w + .6, z - d - .6, z + d + .6, y + h.height, y + h.height + 12);
  } */
  for (const item of getZoneEcology(id)) {
    if(item.trunk){for(let i=1;i<item.trunk.length;i++){const a=item.trunk[i-1],b=item.trunk[i],r=Math.max(a.radius,b.radius);boxes.push({id:`${item.id}:trunk-${i}`,minX:Math.min(a.x,b.x)-r,maxX:Math.max(a.x,b.x)+r,minZ:Math.min(a.z,b.z)-r,maxZ:Math.max(a.z,b.z)+r,minY:Math.min(a.y,b.y),maxY:Math.max(a.y,b.y)});}continue;}
    const p = item.position, radius = (['forest', 'academy', 'ancient'].includes(id) ? .65 : 1.3) * item.size;
    boxes.push({ id: item.id, minX: p.x - radius, maxX: p.x + radius, minZ: p.z - radius, maxZ: p.z + radius, minY: p.y, maxY: p.y + (id === 'forest' ? 10 : 5) * item.size });
  }
  for (const [index, f] of zone.landmarkFeatures.entries()) {
    const p=f.position,w=f.width || f.radius*2,d=f.depth || f.radius*2;
    boxes.push({ id:`${id}:landmark-feature-${index}`, minX:p.x-w/2,maxX:p.x+w/2,minZ:p.z-d/2,maxZ:p.z+d/2,minY:f.kind==='floating-stone'?p.y-f.height/2:p.y,maxY:f.kind==='floating-stone'?p.y+f.height/2:p.y+f.height });
  }
  for (const vault of getZoneVaults(id)) {
    // These are the exact eight-sided source cross-sections, rather than one
    // enormous box filling the open space below an arch. Four-metre strips
    // keep the AABB envelope close to the visible tapered/curved rock beam.
    const rings = vault.points.map((p,index) => {
      const a=vault.points[Math.max(0,index-1)],b=vault.points[Math.min(vault.points.length-1,index+1)];
      const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1;
      return Array.from({length:vault.sides},(_,i)=>{const angle=i/vault.sides*Math.PI*2,s=Math.sin(angle)*vault.radius,c=Math.cos(angle)*vault.radius;return{x:p.x-dy/length*s,y:p.y+dx/length*s,z:p.z+c};});
    });
    for(let segment=0;segment<rings.length-1;segment++) {
      const a=vault.points[segment],b=vault.points[segment+1],steps=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/4);
      for(let j=0;j<steps;j++) {
        const points=[];
        for(const t of [j/steps,(j+1)/steps])for(let side=0;side<vault.sides;side++){const p=rings[segment][side],q=rings[segment+1][side];points.push({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t,z:p.z+(q.z-p.z)*t});}
        boxes.push({id:`${vault.id}:${segment}:${j}`,minX:Math.min(...points.map(p=>p.x))-.04,maxX:Math.max(...points.map(p=>p.x))+.04,minY:Math.min(...points.map(p=>p.y))-.04,maxY:Math.max(...points.map(p=>p.y))+.04,minZ:Math.min(...points.map(p=>p.z))-.04,maxZ:Math.max(...points.map(p=>p.z))+.04});
      }
    }
  }
  return boxes;
}

export function getZoneGateParts(zone){
  const {x,y,z}=zone.gate.position,out=[];
  const add=(id,cx,cy,cz,w,h,d)=>{if(zone.gate.rotationY){const angle=zone.gate.rotationY,dx=cx-x,dz=cz-z;cx=x+Math.cos(angle)*dx+Math.sin(angle)*dz;cz=z-Math.sin(angle)*dx+Math.cos(angle)*dz;[w,d]=[d,w];}out.push({id:`${zone.id}:gate:${id}`,bounds:{minX:cx-w/2,maxX:cx+w/2,minY:cy-h/2,maxY:cy+h/2,minZ:cz-d/2,maxZ:cz+d/2}});};
  for(const side of[-1,1])add(`post-${side}`,x+side*5.5,y+4,z,1.0,8,1.2);
  add('actual-crosshead',x,y+8.3,z,12,.6,1);
  return out;
}

export function getZoneStreetFurniture(id){
  if(id!=='anime')return[];
  const o=ZONES.anime.origin,out=[];
  for(let i=0;i<2;i++){
    const x=o.x-76+i*140;
    for(const side of[-1,1])out.push({id:`anime:rain-shelter-${i}:frame-${side}`,radius:.1,material:'metal',points:[point(x+side*3,o.y,o.z+68),point(x+side*3,o.y+3.3,o.z+68),point(x+side*3,o.y+3.8,o.z+65.8)]});
    out.push({id:`anime:rain-shelter-${i}:roof`,position:point(x,o.y+3.85,o.z+67),size:[7.3,.16,2.8],material:'metal'});
    out.push({id:`anime:rain-shelter-${i}:bench`,position:point(x,o.y+.55,o.z+68),size:[4.8,.12,.5],material:'wood'});
  }
  return out;
}

export function getZoneVaults(id) {
  if(id!=='underground')return[];
  const {origin:o}=ZONES.underground;
  return Array.from({length:7},(_,i)=>({id:`underground:vault-rib-${i}`,radius:5,sides:8,points:[[-122,18],[-85,32],[0,35],[85,32],[122,18]].map(([x,y])=>point(o.x+x,o.y+y,o.z-100+i*33))}));
}

// Deterministic visible ecology sites: never occupy routes, doors or task spaces.
export function getZoneEcology(id) {
  const zone = ZONES[id] || ZONE_POOLS[id]; if (!zone) return [];
  const out = [], spacing = id === 'forest' ? 17 : 24;
  const distanceToRoute = (p, path) => {
    let best = Infinity;
    for (let i = 1; i < path.points.length; i++) {
      const a = path.points[i - 1], b = path.points[i], dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t));
    }
    return best;
  };
  for (let x = zone.bounds.minX + 10; x < zone.bounds.maxX - 10; x += spacing) for (let z = zone.bounds.minZ + 10; z < zone.bounds.maxZ - 10; z += spacing) {
    const p = point(x + Math.sin(x * 2.1 + z) * 3, zone.floor, z + Math.cos(x + z * 1.8) * 3);
    if (zone.radius && Math.hypot(p.x - zone.origin.x, p.z - zone.origin.z) > zone.radius - 6) continue;
    if (zone.paths.some(path => distanceToRoute(p, path) < path.width / 2 + 5)) continue;
    if (zone.buildings.some(h => Math.abs(p.x - h.position.x) < h.width / 2 + 6 && Math.abs(p.z - h.position.z) < h.depth / 2 + 6)) continue;
    if (zone.activitySpots.some(s => Math.hypot(p.x - s.position.x, p.z - s.position.z) < s.radius + 5)) continue;
    if (Math.hypot(p.x - zone.spawn.x, p.z - zone.spawn.z) < 12 || Math.hypot(p.x - zone.host.position.x, p.z - zone.host.position.z) < 10) continue;
    if (id === 'academy' && Math.abs(p.x - ACADEMY_FIELD.x) < 54 && Math.abs(p.z - ACADEMY_FIELD.z) < 36) continue;
    const item={ id: `${id}:ecology-${out.length}`, position: p, size: .8 + (Math.sin(x + z) + 1) * .3 };
    if(id==='forest'){
      const h=(17+out.length%5*2)*item.size;
      item.trunk=[[0,0,0,1.0],[.25,h*.18,-.3,.78],[-1.5,h*.43,.8,.59],[1.5,h*.72,-.4,.35],[.2,h,1.3,.07]].map(([dx,dy,dz,r])=>({x:p.x+dx*item.size,y:p.y+dy,z:p.z+dz*item.size,radius:r*item.size}));
    }
    out.push(item);
  }
  return out;
}

export function isInZone(id, point, margin = 0) {
  const d = ZONES[id] || ZONE_POOLS[id]; if (!d) return false;
  if (d.radius) return Math.hypot(point.x - d.origin.x, point.z - d.origin.z) <= d.radius - margin;
  return point.x >= d.bounds.minX + margin && point.x <= d.bounds.maxX - margin && point.z >= d.bounds.minZ + margin && point.z <= d.bounds.maxZ - margin;
}
