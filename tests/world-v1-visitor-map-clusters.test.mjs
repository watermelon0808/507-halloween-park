import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {createVisitorMap,groupMapDestinations,visitorDestinations,REGION_GUIDE} from '../src/world-v1/visitor-map.js';
import {getRideSeatPose,getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {isMainParkPosition} from '../src/world-v1/main-park-scope.js';
import {ridePlacementTransform} from '../src/world-v1/main-park-layout.js';
import {createCoasterRoute} from '../src/world-v1/coaster-playback.js';

// A small event-capable DOM fixture exercises production construction and
// callbacks. It does not claim native browser hit-testing or visual QA.
class Element{
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag;this.children=[];this.attrs=new Map();this.dataset={};this.style={setProperty(){}};this.events=new Map();this.hidden=false;this.textContent='';}
 append(...children){for(const c of children){c.parentElement=this;this.children.push(c);}}
 replaceChildren(...children){for(const c of this.children)c.parentElement=null;this.children=[];this.append(...children);}
 setAttribute(k,v){this.attrs.set(k,String(v));if(k==='id')this.id=String(v);}
 getAttribute(k){return k==='id'?this.id??null:this.attrs.get(k)??null;}
 addEventListener(type,handler){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(handler);}
 get isConnected(){return this.ownerDocument.roots.has(this)||!!this.parentElement?.isConnected;}
 focus(){this.ownerDocument.activeElement=this;}
 querySelector(selector){return all(this).find(e=>selector[0]==='#'&&e.id===selector.slice(1))??null;}
 getBoundingClientRect(){return this.rect??{width:640,height:600};}
}
class Document{
 constructor(){this.roots=new Set();this.activeElement=null;}
 createElement(tag){return new Element(this,tag);}
 createElementNS(_ns,tag){return this.createElement(tag);}
}
const all=root=>[root,...root.children.flatMap(all)];
function key(target,value){const e={key:value,defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;}};for(let n=target;n;n=n.parentElement){n.onkeydown?.(e);for(const fn of n.events.get('keydown')??[])fn(e);if(e.stopped)break;}return e;}
function fixture(api){const doc=new Document(),svg=doc.createElement('svg'),list=doc.createElement('div'),status=doc.createElement('p');svg.id='world-map';svg.setAttribute('viewBox','-560 -970 1120 1100');for(const e of[svg,list,status])doc.roots.add(e);const travels=[],view=createVisitorMap({svg,list,status,api,onTravel:id=>travels.push(id)});view.update({position:{x:100,y:100,z:-820},yaw:.4},'sky',{expand:true});return{doc,svg,list,status,travels,view};}

test('screen-space groups preserve every same-position/floor destination and leave nonoverlapping final hit areas',()=>{
 const input=[{id:'sky',name:'天空入口',position:{x:100,y:100,z:-820}},{id:'room:sky',name:'飞行大厅',position:{x:100,y:100,z:-814}},{id:'upper',name:'楼上',position:{x:100,y:130,z:-814}},{id:'nearby',name:'近邻',position:{x:142,y:100,z:-814}},{id:'far',name:'远处',position:{x:350,y:-38,z:-90}}],copy=structuredClone(input);
 for(const scale of[.75,1.8,3.5]){const groups=groupMapDestinations(input,{unitsPerPixel:scale}),sky=groups.find(g=>g.destinations.some(d=>d.id==='sky'));assert.ok(['sky','room:sky','upper'].every(id=>sky.destinations.some(d=>d.id===id)));assert.deepEqual(groups.flatMap(g=>g.destinations.map(d=>d.id)).sort(),input.map(d=>d.id).sort());for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++)assert.ok(Math.hypot(groups[i].x-groups[j].x,groups[i].z-groups[j].z)>43*scale);}
 assert.deepEqual(input,copy,'Catalog input remains immutable');
});

test('actual local catalog sky and room:sky have independent production choice buttons; opening a cluster does not travel',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1'});t.after(()=>app.close());const api=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json()),items=visitorDestinations(api);
 const sky=items.find(d=>d.id==='sky'),room=items.find(d=>d.id==='room:sky');assert.ok(sky&&room);assert.equal(sky.position.x,100);assert.equal(sky.position.z,-820);assert.equal(room.position.x,100);assert.equal(room.position.z,-814);
 const f=fixture(api),marker=all(f.svg).find(e=>e.getAttribute('data-destinations')?.split(' ').includes('sky'));assert.ok(marker);assert.ok(marker.getAttribute('data-destinations').split(' ').includes('room:sky'));marker.onclick();assert.deepEqual(f.travels,[]);
 const picker=all(f.list).find(e=>e.className==='map-place-picker');assert.equal(picker.hidden,false);assert.equal(marker.getAttribute('aria-expanded'),'true');const optionButtons=all(picker).filter(e=>e.dataset.destination);assert.equal(optionButtons.length,marker.getAttribute('data-destinations').split(' ').length);
 for(const id of['sky','room:sky']){const option=optionButtons.find(e=>e.dataset.destination===id);assert.ok(option);assert.ok(option.getAttribute('aria-label').includes('高度'));option.onclick();}
 assert.deepEqual(f.travels,['sky','room:sky']);assert.equal(f.svg.getAttribute('role'),'group');assert.equal(all(f.svg).find(e=>e.id==='map-player').getAttribute('pointer-events'),'none');assert.equal(all(f.list).filter(e=>e.tagName==='details').length,Object.keys(REGION_GUIDE).length);assert.ok(f.status.textContent.includes('坠月天域'));
 // Every real catalog target is reachable by the original categorized list.
 const categorized=all(f.list).filter(e=>e.parentElement?.tagName==='details'&&e.dataset.destination);assert.deepEqual(categorized.map(e=>e.dataset.destination).sort(),items.filter(d=>d.position).map(d=>d.id).sort());
 t.diagnostic(JSON.stringify({scope:'Real local HTTP world catalog + production map DOM/event fixture; root performs actual browser pointer/keyboard QA.',destinations:items.length,clusterOptions:optionButtons.map(e=>e.dataset.destination)}));
});

test('Enter/Space expand, Escape collapses without closing the map and restores marker focus; list and single marker retain onTravel',()=>{
 const world={regions:[{id:'common',nativeOrigin:[0,0,4],markers:[{role:'arrival',game:[0,4,0]}]},{id:'sky',nativeOrigin:[100,820,100],markers:[{role:'arrival',game:[100,100,-820]}]}],park:{destinations:[]},indoorDestinations:[{id:'room:sky',regionId:'sky',name:'飞行大厅',position:{x:100,y:100,z:-814},brief:'室内飞行挑战'}]},f=fixture({world,rideDefs:{}});
 const cluster=all(f.svg).find(e=>e.getAttribute('data-destinations')?.includes('room:sky')),picker=all(f.list).find(e=>e.className==='map-place-picker');
 for(const k of['Enter',' ']){cluster.focus();assert.equal(key(cluster,k).defaultPrevented,true);assert.equal(picker.hidden,false);assert.ok(f.doc.activeElement.dataset.destination);assert.deepEqual(f.travels,[]);const escaped=key(f.doc.activeElement,'Escape');assert.equal(escaped.defaultPrevented,true);assert.equal(escaped.stopped,true);assert.equal(picker.hidden,true);assert.equal(cluster.getAttribute('aria-expanded'),'false');assert.equal(f.doc.activeElement,cluster);}
 assert.equal(key(cluster,'Escape').defaultPrevented,false,'With picker closed, Escape remains available to the containing map dialog');
 const single=all(f.svg).find(e=>e.getAttribute('data-destination')==='common');key(single,'Enter');assert.deepEqual(f.travels,['common']);
 const skyList=all(f.list).find(e=>e.parentElement?.tagName==='details'&&e.dataset.destination==='sky');skyList.onclick();assert.deepEqual(f.travels,['common','sky']);assert.ok(all(picker).find(e=>e.tagName==='small')?.textContent.includes('米高度'));
});

test('an expanded place survives viewport regrouping and Escape focuses its new connected map marker',()=>{
 const world={regions:[{id:'common',nativeOrigin:[0,0,4],markers:[{role:'arrival',game:[0,4,0]}]},{id:'sky',nativeOrigin:[100,820,100],markers:[{role:'arrival',game:[100,100,-820]}]}],indoorDestinations:[{id:'room:sky',regionId:'sky',name:'飞行大厅',position:{x:100,y:100,z:-814}}]},f=fixture({world,rideDefs:{}}),old=all(f.svg).find(e=>e.getAttribute('data-destinations')?.includes('room:sky'));old.onclick();const selected=f.doc.activeElement.dataset.destination;f.svg.rect={width:280,height:420};f.view.update({position:{x:100,y:100,z:-820}},'sky');const picker=all(f.list).find(e=>e.className==='map-place-picker'),current=all(f.svg).find(e=>e.getAttribute('aria-expanded')==='true');assert.equal(picker.hidden,false);assert.ok(current?.isConnected);assert.notEqual(current,old);assert.equal(f.doc.activeElement.dataset.destination,selected);assert.equal(key(f.doc.activeElement,'Escape').defaultPrevented,true);assert.equal(f.doc.activeElement,current);assert.deepEqual(f.travels,[]);
});

test('main-park map frames the physical park and lists only open destinations',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main'});
 t.after(()=>app.close());
 const api=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json());
 api.world.parkMarket={...api.world.parkMarket,ridePrices:{coaster:8}};
 const f=fixture(api),mapNodes=all(f.svg),player=mapNodes.find(e=>e.id==='map-player');
 assert.equal(f.svg.getAttribute('aria-label'),'主院区游园地图');
 assert.ok(Number(f.svg.getAttribute('viewBox').split(' ')[2])<600);
 assert.ok(mapNodes.some(e=>e.getAttribute('clip-path')==='url(#world-map-open-area)'));
 assert.deepEqual(all(f.list).filter(e=>e.tagName==='details').map(e=>e.dataset.region),['arrival','avenue','lake']);
 assert.ok(visitorDestinations(api).every(d=>d.regionId==='common'));
 assert.ok(f.svg.querySelector('#map-lake-promenade').getAttribute('points').endsWith('10,-321'));
 assert.ok(f.svg.querySelector('#map-wheel-promenade').getAttribute('points').startsWith('8,-339'));
 assert.equal(player.getAttribute('visibility'),'hidden');
 f.view.update({position:{x:0,y:4,z:68},yaw:0},'common');
 assert.equal(player.getAttribute('visibility'),'visible');
 assert.ok(f.status.textContent.includes('入园广场'));
 assert.equal(all(f.list).find(e=>e.dataset.destination==='ride:carousel').parentElement.dataset.region,'arrival');
 const ferris=all(f.list).find(e=>e.dataset.destination==='ride:ferris');
 assert.equal(ferris.parentElement.dataset.region,'lake');
 assert.ok(ferris.children.some(child=>child.textContent.includes('东北岸')));
 const coaster=all(f.list).find(e=>e.dataset.destination==='ride:coaster');
 assert.equal(coaster.parentElement.dataset.region,'avenue');
 const boss=all(f.list).find(e=>e.dataset.destination==='park:boss-court');
 assert.equal(boss.parentElement,f.list);
 assert.ok(boss.getAttribute('aria-label').includes('BOSS'));
 assert.ok(coaster.children.some(child=>child.textContent.includes('8 乐园币/次')));
 coaster.onclick();
 assert.deepEqual(f.travels,['ride:coaster']);
});

test('compacted main park keeps relocated models, boarding points and grounded routes aligned',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main'});
 t.after(()=>app.close());
 const api=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json());
 const original=JSON.parse(readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url),'utf8')).rides;
 const environment={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces};
 for(const [id,x,z] of [['carousel',-27,-4.208],['pirate',-86.968,-40.404],['ferris',86.25,-428.65]]){
  const ride=api.rideDefs[id],old=original[id],entrance=ride.boarding.entrance;
  assert.ok(Math.hypot(entrance.x-x,entrance.z-z)<.01,id);
  assert.ok(isMainParkPosition(entrance),id);
  const {x:dx,y:dy,z:dz,scale}=ridePlacementTransform(api.world.parkScope.rideOffsets[id]);
  const source=old.seats[0].samples.at(-1),fitted=ride.seats[0].samples.at(-1);
  const hip={x:source.position.x*scale+dx,y:source.position.y*scale+dy,z:source.position.z*scale+dz};
  for(const key of ['position','eye','foot']){
   for(const axis of ['x','y','z']){
    const expected=hip[axis]+(source[key][axis]-source.position[axis]);
    assert.ok(Math.abs(expected-fitted[key][axis])<1e-6,`${id} ${key} ${axis}`);
   }
  }
  const npc=api.npcs.find(n=>n.id===`ride:${id}`);
  assert.ok(Math.hypot(npc.position.x-entrance.x,npc.position.z-entrance.z)<1,id);
  assert.ok(Math.abs(getWorldSurface(entrance,environment).height-entrance.y)<.14,id);
 }
 const stop={x:0,y:4.015,z:68};
 const route=[[0,12],...api.world.mainParkPaths.westWalks.welcome.map(([x,,z])=>[x,z])];
 let current=stop;
 for(const [x,z] of route){
  const count=Math.ceil(Math.hypot(x-current.x,z-current.z)/.4),start=current;
  for(let i=1;i<=count;i++){
   const target={x:start.x+(x-start.x)*i/count,y:current.y,z:start.z+(z-start.z)*i/count};
   current=resolveWorldStep(current,target,environment).position;
   assert.ok(Math.hypot(current.x-target.x,current.z-target.z)<.05);
  }
 }
 assert.equal(api.world.parkScope.bounds.maxX-api.world.parkScope.bounds.minX,403);
 assert.equal(isMainParkPosition({x:270,y:4,z:-225}),false);
 const originalDrop=JSON.parse(readFileSync(new URL('../assets/world-v1/rides/drop.layout.json',import.meta.url),'utf8')).rides.drop;
 const drop=api.rideDefs.drop;
 assert.deepEqual(drop.position,{x:-108,y:4,z:-95});
 assert.equal(drop.boarding.entrance.x,-108);
 assert.equal(drop.boarding.entrance.z,-79.64);
 assert.equal(getWorldSurface(drop.boarding.entrance,environment).height,drop.boarding.entrance.y);
 const transform=ridePlacementTransform(api.world.parkScope.rideOffsets.drop);
 const rest=originalDrop.seats[0].samples[0];
 const installedDrop=drop.path.includes('/ride-scale-v5/')
   ? {...originalDrop,...JSON.parse(readFileSync(new URL('../assets/world-v1/ride-scale-v5/drop.layout.json',import.meta.url),'utf8')).rides.drop}
   : originalDrop;
 for(const time of [0,2,7,15,23,30]){
  const previous=getRideSeatPose(installedDrop,0,time);
  const current=getRideSeatPose(drop,0,time);
  for(const anchor of ['eye','foot']){
   for(const axis of ['x','y','z']){
    const travel=previous[anchor][axis]-rest[anchor][axis];
    const expected=(rest.position[axis]+travel)*transform.scale+transform[axis]+rest[anchor][axis]-rest.position[axis];
    assert.ok(Math.abs(current[anchor][axis]-expected)<1e-6);
   }
  }
 }
});

test('the main street reaches the central court and the coaster approach in both lighting phases',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main'});
 t.after(()=>app.close());
 const api=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json());
 const boss=api.world.park.destinations.find(d=>d.id==='park:boss-court');
 assert.ok(api.assets.some(asset=>asset.id==='main-park-paths'));
 assert.equal(api.world.mainParkPaths.lights.filter(l=>l.id.startsWith('main-path:')).length,9);
 assert.equal(api.world.mainParkPaths.lights.filter(l=>l.id.startsWith('moon-walk-lantern')).length,12);
 assert.ok(api.worldColliders.some(c=>c.id==='main-path:rest-3:bench'),'the remaining lakeside rest area has collision');
 assert.ok(!api.worldColliders.some(c=>c.id==='main-path:rest-1:bench'),'the old bench may not occupy the new shop lot');
 const street=api.walkSurfaces.find(s=>s.id==='Entry promenade');
 const edges=street.gameVertices.map(([x])=>x);
 assert.equal(Math.max(...edges)-Math.min(...edges),11);
 assert.ok(!api.walkSurfaces.some(s=>s.id==='Recessed shop approach'),'retired shop aprons have no walk surface');
 const boardwalk=api.world.mainParkPaths.lakePromenade.map(([x,,z])=>[x,z]);
 const wheelWalk=api.world.mainParkPaths.wheelPromenade.map(([x,,z])=>[x,z]);
 const wheelGate=api.rideDefs.ferris.boarding.entrance;
 const walks=api.world.mainParkPaths.westWalks;
 let welcomeDistance=0;
 for(let i=1;i<walks.welcome.length;i++){
  const previous=walks.welcome[i-1],current=walks.welcome[i];
  welcomeDistance+=Math.hypot(current[0]-previous[0],current[2]-previous[2]);
 }
 assert.ok(welcomeDistance<35,'first ride is within a 35 m walk from the inside of the gate');
 const shipSeats=api.rideDefs.pirate.seats.flatMap(s=>s.samples.map(frame=>frame.position));
 const minX=Math.min(...shipSeats.map(p=>p.x)),maxX=Math.max(...shipSeats.map(p=>p.x));
 const minZ=Math.min(...shipSeats.map(p=>p.z)),maxZ=Math.max(...shipSeats.map(p=>p.z));
 for(const {position:[x,,z]} of createCoasterRoute()){
  const gap=Math.hypot(Math.max(minX-x,0,x-maxX),Math.max(minZ-z,0,z-maxZ));
  assert.ok(gap>35,'the swinging ship and the coaster keep separate grounds');
 }
 for(const [branch,id] of [['welcome','carousel'],['pirate','pirate'],['drop','drop'],['coaster','coaster']]){
  const [x,,z]=walks[branch].at(-1),gate=api.rideDefs[id].boarding.entrance;
  assert.ok(Math.hypot(x-gate.x,z-gate.z)<.01,branch+' reaches its counter');
 }
 // The central floral bed occupies Z49. Take the public walk around its
 // east side and return to the gate axis before proceeding down Main Street.
 const entrance=[[0,68],[4.8,61],[8.9,56],[8.9,45],[5,37],[0,31],[0,18],[0,7]];
 const routes=[[...entrance,[0,-53],[0,-78],[0,-103],[0,-144],[boss.position[0],boss.position[2]]],...Object.values(walks).map(walk=>walk.map(([x,,z])=>[x,z])),
  [[0,-178],[8,-178],[8,-191],[8,-205],[22,-212],...boardwalk],
  [boardwalk.at(-1),[10,-330],...wheelWalk,[wheelGate.x,wheelGate.z]]];
 for(const phase of ['day','night']){
  const environment={colliders:[...api.worldColliders,...api[phase+'Colliders']],walkSurfaces:[...api.walkSurfaces,...api[phase+'WalkSurfaces']]};
  for(const route of routes){
   let current={x:route[0][0],y:route[0]===boardwalk.at(-1)?8.025:4.06,z:route[0][1]};
   for(const [x,z] of route.slice(1)){
    const start=current,steps=Math.ceil(Math.hypot(x-start.x,z-start.z)/.3);
    for(let i=1;i<=steps;i++){
     const target={x:start.x+(x-start.x)*i/steps,y:current.y,z:start.z+(z-start.z)*i/steps};
     const result=resolveWorldStep(current,target,environment);
     assert.equal(result.blocked,false,`${phase} ${target.x}, ${target.z} blocked by ${result.reason}`);
     assert.equal(result.mode,'walk');
     current=result.position;
    }
   }
   if(route.at(-1)===boardwalk.at(-1))assert.ok(Math.abs(current.y-8.025)<.03);
  }
 }
 assert.ok(Math.hypot(api.rideDefs.coaster.boarding.entrance.x+80,api.rideDefs.coaster.boarding.entrance.z+120)<.01);
});
