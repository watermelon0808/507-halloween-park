import { WORLD_V1_DATA as D } from './terrain-data.js';
import {createSkyWorldCollisionH} from './sky-world-collision-h.js';
import {SKY_SHAPE_H_DATA} from './sky-shape-h-data.js';
const authoredSky=createSkyWorldCollisionH(SKY_SHAPE_H_DATA);
export { WORLD_V1_DATA } from './terrain-data.js';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const finite=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k]));
const radial=(p,o)=>Math.hypot((p.x-o.center.x)/o.radii.x,(p.z-o.center.z)/o.radii.z);
const insideBounds=p=>p.x>=D.bounds.minX&&p.x<=D.bounds.maxX&&p.z>=D.bounds.minZ&&p.z<=D.bounds.maxZ;
// The authored base grid is static. Cache its exact corner heights, never a
// player's selected support or height-dependent layer.
const baseGrid=D.terrainGrid,baseColumns=Math.ceil((baseGrid.maxX-baseGrid.minX)/baseGrid.step)+2,baseRows=Math.ceil((baseGrid.maxZ-baseGrid.minZ)/baseGrid.step)+2,baseHeights=new Float64Array(baseColumns*baseRows).fill(NaN);
let baseHeightHits=0,baseHeightMisses=0;
function baseGridHeight(x,z){
 const ix=(x-baseGrid.minX)/baseGrid.step,iz=(z-baseGrid.minZ)/baseGrid.step;
 if(!Number.isInteger(ix)||!Number.isInteger(iz)||ix<0||iz<0||ix>=baseColumns||iz>=baseRows)return getAnalyticGroundHeight(x,z);
 const index=iz*baseColumns+ix,cached=baseHeights[index];if(!Number.isNaN(cached)){baseHeightHits++;return cached;}
 baseHeightMisses++;return baseHeights[index]=getAnalyticGroundHeight(x,z);
}
export const getBaseTerrainCacheStats=()=>({hits:baseHeightHits,misses:baseHeightMisses,capacity:baseHeights.length,bytes:baseHeights.byteLength});
function projection(p,a,b){const dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz,t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(l2||1));return {t,x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),distance:Math.hypot(p.x-mix(a.x,b.x,t),p.z-mix(a.z,b.z,t))};}
function lineInfo(points){let length=0;const segments=[];for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],l=Math.hypot(b.x-a.x,b.z-a.z);segments.push({a,b,s:length,length:l});length+=l;}return {segments,length};}
function nearest(p,line){let best=null;for(const seg of line.segments){const q=projection(p,seg.a,seg.b);if(!best||q.distance<best.distance)best={...q,s:seg.s+q.t*seg.length,height:mix(seg.a.y,seg.b.y,q.t),seg};}return best;}
const roadLines=new Map(D.roads.map(r=>[r.id,{...r,...lineInfo(r.points)}]));
const channelLines=D.channels.map(c=>({...c,...lineInfo(c.points)}));
const bridgeLines=D.bridges.map(b=>({...b,road:roadLines.get(b.roadId),s:nearest(b.center,roadLines.get(b.roadId)).s}));
function roadHeight(road,s){
 const seg=road.segments.find(g=>s<=g.s+g.length)||road.segments.at(-1);let h=mix(seg.a.y,seg.b.y,clamp((s-seg.s)/(seg.length||1)));
 for(const b of bridgeLines.filter(b=>b.roadId===road.id)){
  const left=Math.max(0,b.s-b.span/2),right=Math.min(road.length,b.s+b.span/2);
  const bridgeH=s<left?mix(road.points[0].y,b.deck,clamp(s/(left||1))):s>right?mix(b.deck,road.points.at(-1).y,clamp((s-right)/(road.length-right||1))):b.deck;
  h=Math.max(h,bridgeH);
 }
 return h;
}
function roadLayer(r,s){return r.layer==='ground'||r.layer==='ramp'&&s<120?'ground':'cave';}
export function getRoadHeightAt(id,x,z){const r=roadLines.get(id),own=nearest({x,z},r),h=roadHeight(r,own.s);let result=h;for(const other of roadLines.values()){if(other===r)continue;const q=nearest({x,z},other);if(roadLayer(other,q.s)!==roadLayer(r,own.s)||q.distance>other.width/2+8)continue;const oh=roadHeight(other,q.s);if(Math.abs(oh-h)>4)continue;result=Math.max(result,mix(h,oh,1-smooth((q.distance-other.width/2)/8)));}return result;}
export function getRoadSamples(id,step=2){
 const r=roadLines.get(id);if(!r)return [];
 const ss=new Set([0,r.length,...r.segments.map(s=>s.s)]);
 for(let s=step;s<r.length;s+=step)ss.add(s);
 for(const b of bridgeLines.filter(b=>b.roadId===id)){ss.add(Math.max(0,b.s-b.span/2));ss.add(Math.min(r.length,b.s+b.span/2));ss.add(b.s);}
 return [...ss].sort((a,b)=>a-b).map(s=>{const seg=r.segments.find(g=>s<=g.s+g.length)||r.segments.at(-1),t=clamp((s-seg.s)/(seg.length||1)),x=mix(seg.a.x,seg.b.x,t),z=mix(seg.a.z,seg.b.z,t);return {x,y:getRoadHeightAt(id,x,z),z,s};});
}
export function getBridgeFrame(id){const b=bridgeLines.find(b=>b.id===id);if(!b)return null;const q=nearest(b.center,b.road),seg=q.seg,l=seg.length||1;return {x:q.x,y:b.deck,z:q.z,dx:(seg.b.x-seg.a.x)/l,dz:(seg.b.z-seg.a.z)/l,s:b.s};}
export function getBridgeSamples(id,step=1){
 const b=bridgeLines.find(b=>b.id===id);if(!b)return [];const ss=new Set([-b.span/2,b.span/2,0]);
 for(let s=-b.span/2;s<b.span/2;s+=step)ss.add(s);
 for(const seg of b.road.segments)if(seg.s>b.s-b.span/2&&seg.s<b.s+b.span/2)ss.add(seg.s-b.s);
 const frames=[...ss].sort((a,b)=>a-b).map(offset=>{const s=clamp(b.s+offset,0,b.road.length),seg=b.road.segments.find(g=>s<=g.s+g.length)||b.road.segments.at(-1),t=clamp((s-seg.s)/(seg.length||1));return {x:mix(seg.a.x,seg.b.x,t),y:b.deck,z:mix(seg.a.z,seg.b.z,t),s:offset};});
 return frames.map((f,i)=>{const a=frames[Math.max(0,i-1)],c=frames[Math.min(frames.length-1,i+1)],l=Math.hypot(c.x-a.x,c.z-a.z)||1;return {...f,dx:(c.x-a.x)/l,dz:(c.z-a.z)/l};});
}
export function isBridgeParapetOpening(id,p){const b=bridgeLines.find(b=>b.id===id);return !!b&&[...roadLines.values()].some(r=>r.id!==b.roadId&&nearest(p,r).distance<=r.width/2+.5&&Math.abs(getRoadHeightAt(r.id,p.x,p.z)-b.deck)<.4);}
export function getCaveRampInfo(x,z){const r=roadLines.get(D.cave.rampRoadId),q=nearest({x,z},r),height=getRoadHeightAt(r.id,x,z);return {distance:q.distance,s:q.s,height,ceiling:height+10};}
const supportCache=new Map();
export function getBridgeSupports(id){if(supportCache.has(id))return supportCache.get(id);const b=bridgeLines.find(b=>b.id===id);if(!b)return [];const ps=getBridgeSamples(id),out=[];for(const end of[-1,1]){const f=end<0?ps[0]:ps.at(-1);for(const side of[-1,1])out.push(Object.freeze({id:id+':pier:'+end+':'+side,x:f.x+f.dx*end*.8-f.dz*side*(b.width/2-.4),z:f.z+f.dz*end*.8+f.dx*side*(b.width/2-.4),dx:f.dx,dz:f.dz,halfAlong:1.05,halfAcross:.6,minY:-14,maxY:b.deck}));}const result=Object.freeze(out);supportCache.set(id,result);return result;}
export function isInDryCityAir(p,bodyHeight=0){
 if(!finite(p))return false;
 const a=D.dryCity,g=D.gate,check=y=>{if(p.x>=g.x&&p.x<=g.dryX&&Math.abs(p.z-g.z)<=g.halfWidth&&y>=g.floor&&y<=g.floor+g.height)return true;return y>=a.floor&&((p.x-a.center.x)**2+(p.z-a.center.z)**2)/a.radius**2+((y-a.floor)/a.height)**2<=1;};
 return check(p.y)&&check(p.y+bodyHeight);
}
function waterField(x,z,layer='ground'){
 const p={x,z};if(layer==='ground'&&D.islands.some(i=>radial(p,i)<=1))return null;
 let best=null;
 for(const w of D.waters.filter(w=>w.layer===layer)){
  const r=radial(p,w),radius=Math.min(w.radii.x,w.radii.z),bank=w.bankWidth/radius;
  if(r>1+bank)continue;
  const depth=mix(w.depth.min,w.depth.max,1-Math.min(1,r*r))*smooth((1-r)/.12);
  const q={id:w.id,surface:w.surface,bottom:w.surface-depth,depth,navigable:w.navigable,inside:r<=1,bankBlend:r<=1?1:1-smooth((r-1)/bank)};
  if(!best||q.bottom<best.bottom)best=q;
 }
 if(layer==='ground')for(const c of channelLines){const q=nearest(p,c),r=q.distance/(c.width/2),bank=c.bankWidth/(c.width/2);if(r>1+bank)continue;const depth=c.depth*smooth((1-r)/.7),v={id:c.id,surface:q.height,bottom:q.height-depth,depth,navigable:c.navigable,inside:r<=1,bankBlend:r<=1?1:1-smooth((r-1)/bank)};if(!best||v.bottom<best.bottom)best=v;}
 return best;
}
export function getWaterFootprint(x,z,layer='ground'){const w=waterField(x,z,layer);return w?.inside?w:null;}
export function getAnalyticGroundHeight(x,z){
 let h=4;
 for(const c of D.groundControlPoints){const t=smooth(1-Math.hypot(x-c.x,z-c.z)/c.radius);h=Math.max(h,4+(c.height-4)*t);}
 const water=waterField(x,z);if(water)h=mix(h,water.inside?water.bottom:water.surface,water.bankBlend);
 for(const i of D.islands){const r=radial({x,z},i);if(r<1.12)h=mix(h,i.floor,1-smooth((r-1)/.12));}
 if(isInDryCityAir({x,y:D.dryCity.floor,z}))h=Math.max(h,D.dryCity.floor-.2);
 if(!water?.inside)for(const r of roadLines.values()){
  if(r.layer!=='ground')continue;const q=nearest({x,z},r),w=r.width/2;if(q.distance<w+5)h=mix(h,getRoadHeightAt(r.id,x,z)-.2,1-smooth((q.distance-w)/5));
 }
 return h;
}
function caveMouth(x,z){const r=roadLines.get(D.cave.rampRoadId),q=nearest({x,z},r);return q.distance<=r.width/2+1&&q.s>115&&getRoadHeightAt(r.id,x,z)+10>getAnalyticGroundHeight(x,z)-2;}
export function isTerrainHole(x,z){const l=D.cave.lift;return Math.hypot(x-l.top.x,z-l.top.z)<l.radius||caveMouth(x,z);}
export function isLiftShaft(x,z){return Math.hypot(x-D.cave.lift.top.x,z-D.cave.lift.top.z)<D.cave.lift.radius;}
function normal(a,b,c){const u={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},v={x:c.x-a.x,y:c.y-a.y,z:c.z-a.z};let n={x:u.y*v.z-u.z*v.y,y:u.z*v.x-u.x*v.z,z:u.x*v.y-u.y*v.x};if(n.y<0)n={x:-n.x,y:-n.y,z:-n.z};const l=Math.hypot(n.x,n.y,n.z)||1;return {x:n.x/l,y:n.y/l,z:n.z/l};}
export function sampleBaseSurface(x,z){
 const g=D.terrainGrid,k=g.step,x0=Math.floor((x-g.minX)/k)*k+g.minX,z0=Math.floor((z-g.minZ)/k)*k+g.minZ,tx=(x-x0)/k,tz=(z-z0)/k;
 const p=(xx,zz)=>({x:xx,y:baseGridHeight(xx,zz),z:zz});const a=p(x0,z0),b=p(x0+k,z0),c=p(x0+k,z0+k),e=p(x0,z0+k),tri=tx+tz<=1?[a,b,e]:[b,c,e];
 if(isTerrainHole(tri.reduce((s,p)=>s+p.x,0)/3,tri.reduce((s,p)=>s+p.z,0)/3))return null;
 const h=tx+tz<=1?a.y+(b.y-a.y)*tx+(e.y-a.y)*tz:c.y+(e.y-c.y)*(1-tx)+(b.y-c.y)*(1-tz);
 return {id:'ground',layer:'ground',height:h,normal:normal(...tri),walkable:true};
}
function rawLayerHeight(x,z,layer){const floor=layer==='cave'?D.cave.floor:D.sky.floor,w=waterField(x,z,layer);return w?mix(floor,w.inside?w.bottom:w.surface,w.bankBlend):floor;}
export function getLayerSurface(x,z,layer){const k=2,x0=Math.floor(x/k)*k,z0=Math.floor(z/k)*k,tx=(x-x0)/k,tz=(z-z0)/k,h=(x,z)=>rawLayerHeight(x,z,layer);const a=h(x0,z0),b=h(x0+k,z0),c=h(x0+k,z0+k),e=h(x0,z0+k);return {id:layer+'-floor',layer,height:tx+tz<=1?a+(b-a)*tx+(e-a)*tz:c+(e-c)*(1-tx)+(b-c)*(1-tz),normal:{x:0,y:1,z:0},walkable:true};}
function caveFloor(x,z){return getLayerSurface(x,z,'cave').height;}
function skyFloor(x,z){return getLayerSurface(x,z,'sky').height;}
export function getSkyUnderside(x,z){if(authoredSky.replaceLegacyIsland)return authoredSky.getUndersideHeight(x,z);const r=radial({x,z},D.sky),a=D.sky.undersideProfile;if(r>1)return null;for(let i=1;i<a.length;i++)if(r<=a[i][0])return D.sky.floor+mix(a[i-1][1],a[i][1],(r-a[i-1][0])/(a[i][0]-a[i-1][0]));return D.sky.floor-.5;}
export function getCaveCeiling(x,z){
 if(isLiftShaft(x,z))return null;
 const core=radial({x,z},D.cave)<1?D.cave.ceiling+1.2*Math.sin(x*.025)*Math.cos(z*.035):-Infinity;
 const r=roadLines.get(D.cave.rampRoadId),q=nearest({x,z},r),roof=getRoadHeightAt(r.id,x,z)+10;if(q.distance<=r.width/2+1&&roof<getAnalyticGroundHeight(x,z)-2)return Math.max(core,roof);
 return Number.isFinite(core)?core:null;
}
export function getGroundSurface(p,{layer='auto',maxStep=.65}={}){
 if(!finite(p)||!insideBounds(p))return null;const candidates=[];const add=s=>{if(s&&s.height<=p.y+maxStep&&(layer==='auto'||s.layer===layer))candidates.push(s);};
 add(sampleBaseSurface(p.x,p.z));
 for(const r of roadLines.values()){if(r.b==='lift-top'&&isLiftShaft(p.x,p.z))continue;const q=nearest(p,r);if(q.distance<=r.width/2)add({id:r.id,layer:roadLayer(r,q.s),height:getRoadHeightAt(r.id,p.x,p.z),normal:{x:0,y:1,z:0},walkable:true});}
 if(radial(p,D.cave)<1)add({id:'cave-floor',layer:'cave',height:caveFloor(p.x,p.z),normal:{x:0,y:1,z:0},walkable:true});
 if(authoredSky.replaceLegacyIsland){const top=authoredSky.topSurface(p,{maxStep});if(top)add({...top,normal:{x:0,y:1,z:0}});}else if(radial(p,D.sky)<=1)add({id:'sky-floor',layer:'sky',height:skyFloor(p.x,p.z),normal:{x:0,y:1,z:0},walkable:true});
 if(isInDryCityAir({...p,y:D.dryCity.floor}))add({id:'dry-city-floor',layer:'city',height:D.dryCity.floor,normal:{x:0,y:1,z:0},walkable:true});
 return candidates.sort((a,b)=>b.height-a.height)[0]||null;
}
export function getWaterVolume(p){
 if(!finite(p)||isInDryCityAir(p))return null;
 for(const layer of ['sky','cave','ground']){if(layer==='sky'&&authoredSky.replaceLegacyIsland&&!authoredSky.getRockHeights(p.x,p.z))continue;const w=waterField(p.x,p.z,layer);if(!w?.inside)continue;let bottom=layer==='ground'?sampleBaseSurface(p.x,p.z)?.height:w.bottom;if(!Number.isFinite(bottom))bottom=w.bottom;if(p.y>=bottom-.001&&p.y<=w.surface+.02&&bottom<w.surface-.02)return {...w,bottom,depth:w.surface-bottom,layer};}
 return null;
}
export function getFlightEnvelope(p){const ceiling=getCaveCeiling(p.x,p.z),inCave=ceiling!==null&&p.y<ceiling;return {min:(inCave?caveFloor(p.x,p.z):(getGroundSurface(p)?.height??0))+.8,max:inCave?ceiling-1.8:D.flight.max};}
function solidAt(p,bodyHeight,radius,mode){
 const lift=D.cave.lift,lr=Math.hypot(p.x-lift.top.x,p.z-lift.top.z),doorAngle=Math.atan2(D.cave.center.z-lift.bottom.z,D.cave.center.x-lift.bottom.x),angle=Math.atan2(p.z-lift.top.z,p.x-lift.top.x),delta=Math.atan2(Math.sin(angle-doorAngle),Math.cos(angle-doorAngle));
 if(lr>lift.radius-radius&&lr<lift.radius+1+radius&&p.y<lift.top.y&&p.y+bodyHeight>lift.bottom.y&&!(p.y>=lift.bottom.y-.01&&p.y+bodyHeight<=lift.bottom.y+4&&Math.abs(delta)<.5))return 'lift-shaft-wall';
 if(mode==='fly'){
  if(isInDryCityAir(p))return 'CITY_WALK_ONLY';
  const base=sampleBaseSurface(p.x,p.z),ceiling=getCaveCeiling(p.x,p.z),ramp=getCaveRampInfo(p.x,p.z);
  const caveAir=radial(p,D.cave)<1&&p.y>=caveFloor(p.x,p.z)&&ceiling!==null&&p.y+bodyHeight<=ceiling;
  const rampAir=ramp.distance<=6&&p.y>=ramp.height&&((ceiling===null)||p.y+bodyHeight<=ceiling);
  if(base&&p.y<base.height+.1&&!caveAir&&!rampAir)return 'GROUND';
 }
 if(authoredSky.replaceLegacyIsland){const hit=authoredSky.solidOverlap(p,bodyHeight,radius);if(hit)return hit==='sky-H:rock'?'sky-rock':hit;}else{const bottom=getSkyUnderside(p.x,p.z);if(bottom!==null&&p.y<skyFloor(p.x,p.z)-.01&&p.y+bodyHeight>bottom)return 'sky-rock';}
 const caveCeiling=getCaveCeiling(p.x,p.z);if(p.y<0&&caveCeiling!==null&&p.y+bodyHeight>caveCeiling&&p.y<caveCeiling+2)return 'cave-roof';
 for(const b of bridgeLines){for(const box of getBridgeSupports(b.id)){const dx=p.x-box.x,dz=p.z-box.z;if(Math.abs(dx*box.dx+dz*box.dz)<box.halfAlong+radius&&Math.abs(-dx*box.dz+dz*box.dx)<box.halfAcross+radius&&p.y<box.maxY-.01&&p.y+bodyHeight>box.minY)return 'bridge-pier';}const q=nearest(p,b.road),s=q.s-b.s,t=q.distance;if(Math.abs(s)>b.span/2+radius||Math.abs(t)>b.width/2+.3+radius)continue;
  const arch=b.archMin+(b.archCrown-b.archMin)*Math.sqrt(Math.max(0,1-(s/(b.span/2))**2));
  if(p.y<b.deck-(mode==='walk'?.65:.001)&&p.y+bodyHeight>arch)return 'bridge-vault';
  if(Math.abs(t)>b.width/2-.22-radius&&p.y<b.deck+b.parapetHeight&&p.y+bodyHeight>b.deck&&!isBridgeParapetOpening(b.id,p))return 'bridge-parapet';
 }
 return null;
}
function crossesDome(a,b,bodyHeight){
 const before=isInDryCityAir(a),after=isInDryCityAir(b),g=D.gate;
 if(before!==after){const t=(g.x-a.x)/(b.x-a.x||1e-20),y=mix(a.y,b.y,t),z=mix(a.z,b.z,t);return !(t>=0&&t<=1&&Math.abs(z-g.z)<=g.halfWidth-.32&&y>=g.floor-.05&&y+bodyHeight<=g.floor+g.height);}
 if(before)return !isInDryCityAir(b,bodyHeight);
 // Endpoints outside still cannot tunnel through the dome in one move.
 for(let j=1;j<20;j++){const t=j/20;if(isInDryCityAir({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t)}))return true;}
 return false;
}
export function resolveTerrainStep(current,next,{mode='walk',bodyHeight=1.8,radius=.32,layer='auto',airborne=false}={}){
 const fail=reason=>({position:{...current},mode,blocked:true,reason,surface:null});
 if(!finite(current)||!finite(next)||!Number.isFinite(bodyHeight)||bodyHeight<=0||!Number.isFinite(radius)||radius<0||radius>3||!insideBounds(next))return fail('BOUNDS');
 if(!['walk','fly','swim','dive'].includes(mode))return fail('MODE');
 if(crossesDome(current,next,bodyHeight))return fail('DOME');
 const candidate={...next},surface=getGroundSurface({...next,y:Math.max(current.y,next.y)},{layer,maxStep:.7});
 if(mode==='walk'&&isInDryCityAir(current)&&!isInDryCityAir(next))mode='dive';
 if(mode==='walk'){
  if(!surface)return fail('NO_SUPPORT');if(!airborne&&next.y-surface.height<=.7||next.y<=surface.height)candidate.y=surface.height;
  const w=getWaterVolume(candidate);if(w&&w.depth>.4&&!isInDryCityAir(candidate)){mode='swim';candidate.y=Math.max(w.bottom+.1,w.surface-1.25);}
 }else if(mode==='fly'){
  if(next.y>D.flight.max||getWaterVolume(next))return fail('FLIGHT_RANGE');
  const ground=getGroundSurface({...next,y:next.y+.01});if(ground&&next.y<ground.height+.35)return fail('GROUND');
 }else{
  if(isInDryCityAir(next,bodyHeight)){mode='walk';candidate.y=D.dryCity.floor;}
  else{const w=getWaterVolume(next);if(!w){const shore=getGroundSurface({...next,y:Math.max(next.y,current.y)+2});if(!shore)return fail('WATER');mode='walk';candidate.y=shore.height;}else{if(mode==='dive'&&w.depth<2.2)return fail('SHALLOW');candidate.y=mode==='swim'?Math.max(w.bottom+.1,w.surface-1.25):clamp(next.y,w.bottom+.35,w.surface-1.85);}}
 }
 const length=Math.hypot(candidate.x-current.x,candidate.y-current.y,candidate.z-current.z),steps=Math.max(1,Math.ceil(length/.35));
 if(steps>4096)return fail('STEP_TOO_LONG');
 for(let j=1;j<=steps;j++){const t=j/steps,p={x:mix(current.x,candidate.x,t),y:mix(current.y,candidate.y,t),z:mix(current.z,candidate.z,t)};const hit=solidAt(p,bodyHeight,radius,mode);if(hit)return fail(hit);}
 return {position:candidate,mode,blocked:false,reason:null,surface};
}
