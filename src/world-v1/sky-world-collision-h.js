/** Shared H collision queries only: no movement integration, gravity or input. */

const EPS=1e-8,CELL=8;
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len2=a=>dot(a,a),clamp=v=>Math.max(0,Math.min(1,v));
const point=p=>p&&[p.x,p.y,p.z].every(Number.isFinite),nativeToGame=p=>[p[0],p[2],-p[1]];
const rockName=name=>/three offset suspended|heaved rim fracture|fractured hanging buttress/.test(name);
function baryHeight(x,z,a,b,c){const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(den)<EPS)return null;const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/den,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/den;return u>=-EPS&&v>=-EPS&&u+v<=1+EPS?u*a[1]+v*b[1]+(1-u-v)*c[1]:null;}
function rayTriangle(origin,dir,a,b,c){const ab=sub(b,a),ac=sub(c,a),h=cross(dir,ac),det=dot(ab,h);if(Math.abs(det)<EPS)return null;const s=sub(origin,a),u=dot(s,h)/det;if(u< -EPS||u>1+EPS)return null;const q=cross(s,ab),v=dot(dir,q)/det;if(v< -EPS||u+v>1+EPS)return null;const t=dot(ac,q)/det;return t>=-EPS?t:null;}
function pointTriangle2(p,a,b,c){
 const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);if(d1<=0&&d2<=0)return len2(ap);
 const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);if(d3>=0&&d4<=d3)return len2(bp);const vc=d1*d4-d3*d2;
 if(vc<=0&&d1>=0&&d3<=0)return len2(sub(p,add(a,mul(ab,d1/(d1-d3)))));
 const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);if(d6>=0&&d5<=d6)return len2(cp);const vb=d5*d2-d1*d6;
 if(vb<=0&&d2>=0&&d6<=0)return len2(sub(p,add(a,mul(ac,d2/(d2-d6)))));const va=d3*d6-d5*d4;
 if(va<=0&&d4-d3>=0&&d5-d6>=0)return len2(sub(p,add(b,mul(sub(c,b),(d4-d3)/(d4-d3+d5-d6)))));
 const total=va+vb+vc;if(Math.abs(total)<EPS)return Math.min(len2(ap),len2(bp),len2(cp));return len2(sub(p,add(a,add(mul(ab,vb/total),mul(ac,vc/total)))));
}
function segments2(p,q,a,b){const d1=sub(q,p),d2=sub(b,a),r=sub(p,a),aa=len2(d1),ee=len2(d2),ff=dot(d2,r);let s=0,t=0;if(aa<=EPS&&ee<=EPS)return len2(r);if(aa<=EPS)t=clamp(ff/ee);else{const cc=dot(d1,r);if(ee<=EPS)s=clamp(-cc/aa);else{const bb=dot(d1,d2),den=aa*ee-bb*bb;if(Math.abs(den)>EPS)s=clamp((bb*ff-cc*ee)/den);t=(bb*s+ff)/ee;if(t<0){t=0;s=clamp(-cc/aa);}else if(t>1){t=1;s=clamp((bb-cc)/aa);}}}return len2(sub(add(p,mul(d1,s)),add(a,mul(d2,t))));}
function segmentTriangle2(p,q,tri){const[a,b,c]=tri,dir=sub(q,p),hit=rayTriangle(p,dir,a,b,c);if(hit!==null&&hit<=1+EPS)return 0;return Math.min(pointTriangle2(p,a,b,c),pointTriangle2(q,a,b,c),segments2(p,q,a,b),segments2(p,q,b,c),segments2(p,q,c,a));}
function inside(p,mesh){const direction=[.87287156094,.43643578047,.21821789023];let first=Infinity,normal=null;for(const tri of mesh.tris){const t=rayTriangle(p,direction,...tri);if(t!==null&&t>EPS&&t<first){first=t;normal=cross(sub(tri[1],tri[0]),sub(tri[2],tri[0]));}}return normal!==null&&dot(normal,direction)*mesh.orientation>0;}
function approximateField(field,x,z){if(!field)return null;const xx=(x-field.minX)/field.step,nn=(-z-field.minN)/field.step;if(xx<0||nn<0||xx>field.columns-1||nn>field.rows-1)return null;const i=Math.min(field.columns-2,Math.floor(xx)),j=Math.min(field.rows-2,Math.floor(nn)),u=xx-i,v=nn-j,ids=[j*field.columns+i,j*field.columns+i+1,(j+1)*field.columns+i,(j+1)*field.columns+i+1],weights=[(1-u)*(1-v),u*(1-v),(1-u)*v,u*v];if(ids.some(k=>field.lower[k]===null||field.upper[k]===null))return null;return{lower:ids.reduce((s,k,n)=>s+field.lower[k]*weights[n],0),upper:ids.reduce((s,k,n)=>s+field.upper[k]*weights[n],0),approximate:true};}

/** Pass world.skyWorldH={exactSolids:{meshes:[...]},heightfield:{...}} once.
 * Do NOT append these per-mesh bounds to the ordinary AABB collider array:
 * that would fill the open hall and turn tapered crags into invisible boxes.
 * Existing terrain/ride/world physics remain authoritative. When the data says
 * replaceLegacyIsland=true (H08), disable the old sky ellipse floor and solid:
 * the new exact support/rock queries intentionally return null in real gaps.
 */
export function createSkyWorldCollisionH({exactSolids,heightfield,supportMeshes=[],replaceLegacyIsland=exactSolids?.replaceLegacyIsland??false}={}){
 if(!Array.isArray(exactSolids?.meshes))throw new TypeError('H exact solid mesh data is required');
 const rockCells=new Map(),supportCells=new Map(),architectureCells=new Map(),architecture=[],meshes=[],walkSurfaces=[];
 const indexTriangles=(cells,tris)=>{for(const tri of tris){const xs=tri.map(p=>p[0]),zs=tri.map(p=>p[2]),x0=Math.floor((Math.min(...xs)-EPS)/CELL),x1=Math.floor((Math.max(...xs)+EPS)/CELL),z0=Math.floor((Math.min(...zs)-EPS)/CELL),z1=Math.floor((Math.max(...zs)+EPS)/CELL);for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){const key=x+','+z;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(tri);}}};
 for(const surface of supportMeshes){const vs=surface.verticesGame;if(!Array.isArray(vs)||!Array.isArray(surface.triangles)||!vs.every(v=>v.length===3&&v.every(Number.isFinite)))throw new TypeError('Invalid H support mesh');const tris=surface.triangles.map((ids,i)=>{if(!ids.every(k=>Number.isInteger(k)&&vs[k]))throw new TypeError('Invalid H support triangle');const tri=ids.map(k=>vs[k]);walkSurfaces.push({id:'sky-H:floor:'+surface.node+':'+i,gameVertices:tri});return tri;});indexTriangles(supportCells,tris);}
 for(const source of exactSolids.meshes){
  if(!source.node||!Array.isArray(source.verticesNative)||!Array.isArray(source.triangles))throw new TypeError('Malformed H solid');
  const vs=source.verticesNative.map(p=>{if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))throw new TypeError('Invalid H vertex');return nativeToGame(p);});
  const tris=source.triangles.map(t=>{if(!Array.isArray(t)||t.length!==3||!t.every(i=>Number.isInteger(i)&&i>=0&&i<vs.length))throw new TypeError('Invalid H triangle');return t.map(i=>vs[i]);});
  const b={minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity,minZ:Infinity,maxZ:-Infinity};for(const v of vs){b.minX=Math.min(b.minX,v[0]);b.maxX=Math.max(b.maxX,v[0]);b.minY=Math.min(b.minY,v[1]);b.maxY=Math.max(b.maxY,v[1]);b.minZ=Math.min(b.minZ,v[2]);b.maxZ=Math.max(b.maxZ,v[2]);}
  const orientation=tris.reduce((s,[a,b,c])=>s+dot(a,cross(b,c)),0)<0?-1:1,mesh={id:'sky-H:'+source.node,gameBounds:b,tris,orientation,rock:source.kind==='terrain-rock'||rockName(source.node),supportSlab:source.kind==='support-slab'};meshes.push(mesh);
  if(mesh.rock){indexTriangles(rockCells,tris);continue;}
  architecture.push(mesh);for(let x=Math.floor(b.minX/CELL);x<=Math.floor(b.maxX/CELL);x++)for(let z=Math.floor(b.minZ/CELL);z<=Math.floor(b.maxZ/CELL);z++){const key=x+','+z;if(!architectureCells.has(key))architectureCells.set(key,[]);architectureCells.get(key).push(mesh);}
 }
 const bounds={minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity,minZ:Infinity,maxZ:-Infinity};for(const m of meshes)for(const k of['X','Y','Z']){bounds['min'+k]=Math.min(bounds['min'+k],m.gameBounds['min'+k]);bounds['max'+k]=Math.max(bounds['max'+k],m.gameBounds['max'+k]);}
 const outsideXZ=(x,z,pad=0)=>x+pad<bounds.minX||x-pad>bounds.maxX||z+pad<bounds.minZ||z-pad>bounds.maxZ;
 const getRockHeights=(x,z,{approximate=false}={})=>{
  if(!Number.isFinite(x)||!Number.isFinite(z)||outsideXZ(x,z))return null;if(approximate)return approximateField(heightfield,x,z);
  let lower=Infinity,upper=-Infinity;for(const tri of rockCells.get(Math.floor(x/CELL)+','+Math.floor(z/CELL))??[]){const y=baryHeight(x,z,...tri);if(y!==null){lower=Math.min(lower,y);upper=Math.max(upper,y);}}
  return lower<Infinity?{lower,upper,approximate:false}:null;
 };
 const topSurface=(p,options={})=>{if(!point(p)||outsideXZ(p.x,p.z))return null;const maxStep=typeof options==='number'?options:options.maxStep??.65;if(!Number.isFinite(maxStep))return null;let h=-Infinity;for(const tri of supportCells.get(Math.floor(p.x/CELL)+','+Math.floor(p.z/CELL))??[]){const y=baryHeight(p.x,p.z,...tri);if(y!==null&&y<=p.y+maxStep+EPS)h=Math.max(h,y);}return h> -Infinity?{id:'sky-H:authored-support',height:h,layer:'sky',walkable:true}:null;};
 const blockedAt=(p,{radius=.35,bodyHeight=1.8}={})=>{
  if(!point(p)||!Number.isFinite(radius)||radius<0||radius>3||!Number.isFinite(bodyHeight)||bodyHeight<=0)return 'sky-H:invalid-body';
  if(outsideXZ(p.x,p.z,radius)||p.y+bodyHeight<bounds.minY||p.y>bounds.maxY)return null;
  const r=Math.min(radius,bodyHeight/2),a=[p.x,p.y+r,p.z],b=[p.x,p.y+bodyHeight-r,p.z],r2=Math.max(0,r-.001)**2;
  // Exact rock heights are cheap indexed triangle projections, not interpolated
  // heightfield collision. Sample the round horizontal footprint as well.
  const samples=[[0,0]];for(let j=0;j<12&&radius>0;j++){const angle=j/12*Math.PI*2;samples.push([Math.cos(angle)*radius,Math.sin(angle)*radius]);}
  for(const[dx,dz]of samples){const h=getRockHeights(p.x+dx,p.z+dz);if(!h)continue;const cap=radius>0?r*Math.sqrt(Math.max(0,1-(dx*dx+dz*dz)/(radius*radius))):0,lo=p.y+r-cap,hi=p.y+bodyHeight-r+cap;if(hi>h.lower+.001&&lo<h.upper-.001)return 'sky-H:rock';}
  const nearby=new Set();for(let x=Math.floor((p.x-radius)/CELL);x<=Math.floor((p.x+radius)/CELL);x++)for(let z=Math.floor((p.z-radius)/CELL);z<=Math.floor((p.z+radius)/CELL);z++)for(const mesh of architectureCells.get(x+','+z)??[])nearby.add(mesh);
  for(const mesh of nearby){const bb=mesh.gameBounds;if(p.y+bodyHeight<bb.minY||p.y>bb.maxY||p.x+radius<bb.minX||p.x-radius>bb.maxX||p.z+radius<bb.minZ||p.z-radius>bb.maxZ)continue;
   // Standing on an actual slab is support, not penetration into a sloping
   // triangle by a rounded foot. Below-deck approach still meets the solid.
   if(mesh.supportSlab){const support=topSurface(p,{maxStep:0});if(support&&p.y>=support.height-.001)continue;}
   if(mesh.tris.some(t=>segmentTriangle2(a,b,t)<r2)||inside(mul(add(a,b),.5),mesh))return mesh.id;}
  return null;
 };
 const traceMovement=(from,to,options={})=>{if(!point(from)||!point(to))return{reason:'sky-H:invalid-body',fraction:0};const length=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z),steps=Math.max(1,Math.ceil(length/.35));if(steps>4096)return{reason:'sky-H:step-too-long',fraction:0};for(let i=1;i<=steps;i++){const t=i/steps,p={x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,z:from.z+(to.z-from.z)*t},reason=blockedAt(p,options);if(reason)return{reason,fraction:t,position:p};}return null;};
 const solidOverlap=(p,heightOrOptions=1.8,radius=.35)=>blockedAt(p,typeof heightOrOptions==='object'?heightOrOptions:{bodyHeight:heightOrOptions,radius});
 return Object.freeze({bounds:Object.freeze(bounds),getRockHeights,getUndersideHeight:(x,z)=>getRockHeights(x,z)?.lower??null,getUpperRockHeight:(x,z)=>getRockHeights(x,z)?.upper??null,topSurface,walkSurfaces:Object.freeze(walkSurfaces),blockedAt,solidOverlap,traceMovement,stats:Object.freeze({sourceMeshes:meshes.length,architectureMeshes:architecture.length,rockCells:rockCells.size,supportTriangles:walkSurfaces.length}),replaceLegacyIsland,legacySkySolidIsContained:!replaceLegacyIsland});
}
