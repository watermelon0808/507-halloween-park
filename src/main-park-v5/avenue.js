import { lakeBoardwalkPoint, LAKE_BOARDWALK_HALF } from './lakeside.js';
import { finishAvenue } from './avenue-wet-stone.js';

/** Newly cut limestone for the main park. Coordinates are in game metres (Y up). */
const WALK = 4.064;
const BED_TOP = WALK - .015;
const BASE = 3.908;
const COURT_Z = -197;
const COURT_OUTER_RADIUS = 14, COURT_CLEAR_INNER_RADIUS = 9.50;
const PLANTER_Z = 49;
const TAU = Math.PI * 2;
const SIDES = 240;
const JOINT = .009;
const LAST_STRAIGHT_COURSE = lakeBoardwalkPoint(Math.PI/2,LAKE_BOARDWALK_HALF)[2] + .61;

// Scribe each stone against the physical outer edge of the 2.5 m clear
// boardwalk. The 2.5 mm expansion joint is measured in plan at the mortar.
function thresholdFootprint(x0,x1) {
  const points=[],segments=Math.ceil((x1-x0)/.34);
  for(let i=0;i<=segments;i++){
    const x=x0+(x1-x0)*i/segments;
    let a=Math.PI/2-.05,b=Math.PI/2+.05;
    for(let j=0;j<24;j++){
      const c=(a+b)*.5;
      if(lakeBoardwalkPoint(c,LAKE_BOARDWALK_HALF)[0]>x)a=c;else b=c;
    }
    points.push([x,lakeBoardwalkPoint((a+b)*.5,LAKE_BOARDWALK_HALF)[2]+.0025]);
  }
  return [...points,[x1,LAST_STRAIGHT_COURSE],[x0,LAST_STRAIGHT_COURSE]];
}

const rectangle = (x0, z0, x1, z1) => [[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
const cross = (x,z,u,v) => x*v-z*u;
function area(p) {
  let a = 0;
  for (let j = 0; j < p.length; ++j) {
    const q = p[(j+1)%p.length];
    a += p[j][0]*q[1]-q[0]*p[j][1];
  }
  return a*.5;
}
function clean(p) {
  const a=p.filter((v,i)=>Math.hypot(v[0]-p[(i+p.length-1)%p.length][0],
    v[1]-p[(i+p.length-1)%p.length][1])>.00001);
  if (a.length<3) return [];
  return a.filter((q,i)=>{
    const f=a[(i+a.length-1)%a.length], t=a[(i+1)%a.length];
    return Math.abs(cross(q[0]-f[0],q[1]-f[1],t[0]-q[0],t[1]-q[1]))>1e-9;
  });
}
function disk(z, radius) {
  const poly = Array.from({length:SIDES},(_,i)=>[radius*Math.cos(TAU*i/SIDES),z+radius*Math.sin(TAU*i/SIDES)]);
  return {z,radius,poly};
}
function inDisk(p,c) {
  const x=p[0],z=p[1]-c.z, k=((Math.floor(Math.atan2(z,x)*SIDES/TAU)%SIDES)+SIDES)%SIDES;
  const a=c.poly[k],b=c.poly[(k+1)%SIDES];
  return cross(b[0]-a[0],b[1]-a[1],p[0]-a[0],p[1]-a[1])>=-1e-10;
}
// Boundary walking preserves each cut sett as a single stone. Both the
// clipped grids and adjacent radial bands use precisely the same 240 chords.
function cutBox(box,c) {
  const [[x0,z0],,[x1,z1]]=box;
  const dx=Math.max(0,x0,-x1),dz=Math.max(0,z0-c.z,c.z-z1);
  if(dx*dx+dz*dz>=c.radius*c.radius+1e-9) return [box];
  if(box.every(p=>inDisk(p,c))) return [];
  const parts=[], nodeKey=p=>Math.round(p[0]*1e6)+','+Math.round(p[1]*1e6);
  const sides=box.map((p,i)=>({p,q:box[(i+1)%4],cuts:[0,1]}));
  function segments(e,keep,reverse) {
    e.cuts.sort((a,b)=>a-b);
    const at=t=>[e.p[0]+t*(e.q[0]-e.p[0]),e.p[1]+t*(e.q[1]-e.p[1])];
    for(let j=1;j<e.cuts.length;j++){
      const a=e.cuts[j-1],b=e.cuts[j];
      if(b-a<1e-8 || !keep(at((a+b)*.5)))continue;
      parts.push(reverse?[at(b),at(a)]:[at(a),at(b)]);
    }
  }
  for(let i=0;i<SIDES;i++){
    const p=c.poly[i],q=c.poly[(i+1)%SIDES];
    if(Math.max(p[0],q[0])<x0 || Math.min(p[0],q[0])>x1 ||
       Math.max(p[1],q[1])<z0 || Math.min(p[1],q[1])>z1)continue;
    const ux=q[0]-p[0], uz=q[1]-p[1], arc={p,q,cuts:[0,1]};
    for(const e of sides){
      const vx=e.q[0]-e.p[0],vz=e.q[1]-e.p[1],det=cross(ux,uz,vx,vz);
      if(Math.abs(det)<1e-12)continue;
      const ex=e.p[0]-p[0],ez=e.p[1]-p[1], t=cross(ex,ez,vx,vz)/det,s=cross(ex,ez,ux,uz)/det;
      if(t>=-1e-9&&s>=-1e-9&&t<=1+1e-9&&s<=1+1e-9){
        arc.cuts.push(Math.min(1,Math.max(0,t)));e.cuts.push(Math.min(1,Math.max(0,s)));
      }
    }
    segments(arc,v=>v[0]>x0-1e-10&&v[0]<x1+1e-10&&v[1]>z0-1e-10&&v[1]<z1+1e-10,true);
  }
  for(const e of sides)segments(e,v=>!inDisk(v,c),false);
  const next=new Map(parts.filter(([p,q])=>nodeKey(p)!==nodeKey(q)).map(([p,q])=>[nodeKey(p),[p,q]]));
  const polygons=[];
  while(next.size){
    let start=next.keys().next().value,key=start;
    const loop=[];
    do {
      const edge=next.get(key);if(!edge)break;
      next.delete(key);loop.push(edge[0]);key=nodeKey(edge[1]);
    } while(key!==start);
    const poly=clean(loop);
    if(key===start&&poly.length>2&&area(poly)>.00003)polygons.push(poly);
  }
  return polygons;
}

function inset(poly,d) {
  return poly.map((q,i)=>{
    const a=poly[(i+poly.length-1)%poly.length],b=poly[(i+1)%poly.length];
    const g=Math.hypot(q[0]-a[0],q[1]-a[1]),h=Math.hypot(b[0]-q[0],b[1]-q[1]);
    const n=[(a[1]-q[1])/g,(q[0]-a[0])/g], m=[(q[1]-b[1])/h,(b[0]-q[0])/h];
    const k=d/Math.max(.16,1+n[0]*m[0]+n[1]*m[1]);
    return [q[0]+(n[0]+m[0])*k,q[1]+(n[1]+m[1])*k];
  });
}

function writer(T) {
  const position=[],normal=[],uv=[],colors=[],idx=[];
  function point(x,y,z,n,pigment) {
    const k=position.length/3;
    position.push(x,y,z);normal.push(...n);uv.push(x*.53+z*.12,z*.53-x*.12);
    colors.push(pigment.r,pigment.g,pigment.b);return k;
  }
  function cap(outer,holes,y,c,top) {
    const all=[outer,...holes], shapes=all.map(r=>r.map(p=>new T.Vector2(...p)));
    const tris=T.ShapeUtils.triangulateShape(shapes[0],shapes.slice(1)), base=position.length/3;
    for(const loop of all)for(const [x,z] of loop)point(x,y,z,[0,top?1:-1,0],c);
    for(const [a,b,d] of tris)idx.push(base+a,base+(top?d:b),base+(top?b:d));
  }
  function fringe(outer,inner,base,top,c){
    for(let i=0;i<outer.length;i++){
      const j=(i+1)%outer.length,a=outer[i],b=outer[j],p=inner[i],q=inner[j];
      const dx=b[0]-a[0],dz=b[1]-a[1],gx=p[0]-a[0],gz=p[1]-a[1],dy=top-base;
      const n=[dz*dy,dx*gz-dz*gx,-dx*dy],len=Math.hypot(...n);
      if(len<1e-12)continue;
      for(let k=0;k<3;k++)n[k]/=len;
      const off=position.length/3;
      point(a[0],base,a[1],n,c);point(b[0],base,b[1],n,c);point(q[0],top,q[1],n,c);point(p[0],top,p[1],n,c);
      idx.push(off,off+2,off+1,off,off+3,off+2);
    }
  }
  function solid(poly,holes,y0,y1,c){
    cap(poly,holes,y1,c,true);cap(poly,holes,y0,c,false);
    for(const loop of [poly,...holes])fringe(loop,loop,y0,y1,c);
  }
  function stone(poly,y,c) {
    if(poly.length<3)return false;
    const ar=area(poly);
    const per=poly.reduce((s,v,i)=>s+Math.hypot(v[0]-poly[(i+1)%poly.length][0],v[1]-poly[(i+1)%poly.length][1]),0);
    if(ar<.003||ar/per<.012)return false;
    const d=Math.min(.009,ar/per*.21), outer=inset(poly,JOINT*.5),inner=inset(outer,d);
    if(area(inner)<=0)return false;
    cap(inner,[],y,c,true);cap(outer,[],y-.085,c,false);
    fringe(outer,outer,y-.085,y-.0075,c);fringe(outer,inner,y-.0075,y,c);
    return true;
  }
  function finish() {
    const g=new T.BufferGeometry();
    for(const [name,data,size] of [['position',position,3],['normal',normal,3],['color',colors,3],['uv',uv,2]])
      g.setAttribute(name,new T.Float32BufferAttribute(data,size));
    g.setIndex(idx);g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
  return {solid,stone,finish};
}

// Interpolating the polygon chord at arbitrary angles lets staggered, differently
// sized ring courses meet without double-covered wedges or tessellation cracks.
function arcPoint(c,r,t) {
  const i=Math.floor(t),f=t-i,a=TAU*i/SIDES,b=TAU*(i+1)/SIDES;
  return [r*((1-f)*Math.cos(a)+f*Math.cos(b)),c+r*((1-f)*Math.sin(a)+f*Math.sin(b))];
}
function arc(c,r,t0,t1) {
  const points=[arcPoint(c,r,t0)];
  for(let i=Math.floor(t0)+1;i<t1-1e-7;i++)points.push(arcPoint(c,r,i));
  points.push(arcPoint(c,r,t1));return points;
}
function sector(c,r0,r1,t0,t1) {
  return [...arc(c,r1,t0,t1),...arc(c,r0,t0,t1).reverse()];
}
function stoneTexture(T) {
  const w=128,col=new Uint8Array(w*w*4),norm=new Uint8Array(w*w*4),height=new Float32Array(w*w);
  let seed=19745;
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const a=i*TAU/w,b=j*TAU/w,g=seed/4294967296;
    const seam=Math.sin(3*a+b+.63*Math.sin(a-2*b))+.33*Math.sin(4*b-2*a);
    const mineral=Math.sin(a+2*b)*3.7+Math.cos(3*a-b)*2;
    const v=222+mineral+g*12-(g<.072?13:0)-Math.max(0,1-7*Math.abs(seam))*13;
    const p=j*w+i;height[p]=.34*g+v*.025;
    col.set([v,v,v-1,255],p*4);
  }
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    const at=(x,z)=>height[((z+w)%w)*w+(x+w)%w];
    norm.set([128+26*(at(i-1,j)-at(i+1,j)),128+26*(at(i,j-1)-at(i,j+1)),254,255],4*(j*w+i));
  }
  const make=(bytes,srgb)=>{
    const tex=new T.DataTexture(bytes,w,w,T.RGBAFormat);
    if(srgb)tex.colorSpace=T.SRGBColorSpace;
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
    tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.anisotropy=4;tex.needsUpdate=true;return tex;
  };
  return [make(col,true),make(norm,false)];
}

export function createAvenue({THREE:T,scene,registerUpdate}) {
  const root=new T.Group();root.name='V5 | Gate court, promenade and lunar forum';scene.add(root);
  const circle=disk(COURT_Z,COURT_OUTER_RADIUS), planter=disk(PLANTER_Z,6.01), skirt=disk(PLANTER_Z,6.98);
  const beds=writer(T), courtStone=writer(T), entranceStone=writer(T), instances=new Map();
  const detailAt=z=>z<0?courtStone:entranceStone;
  const mortar=new T.Color('#827c71'),white=new T.Color(1,1,1);
  const palettes=[
    ['#aba293','#b4ab9d','#a79e92','#b3aa9a','#b9aea0'],
    ['#c7bba6','#c1b6a3','#c8beac','#bfb29e'],
    ['#91887b','#968e7e','#a49982'],
    ['#bcad8a','#bdaf96','#c5b79d'],
    ['#aaa69d','#b3afa4','#a6a196','#b6afa1']
  ].map(p=>p.map(s=>new T.Color(s)));
  let rng=507045,custom=0;
  function random(){rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;}
  function shade(p){return palettes[p][Math.floor(random()*palettes[p].length)];}
  function addBox(x0,z0,x1,z1,palette,clip=null){
    const poly=rectangle(x0,z0,x1,z1),pieces=clip?cutBox(poly,clip):[poly];
    for(const part of pieces){
      const color=shade(palette),y=WALK+(random()-.5)*.0012;
      if(part===poly){
        const k=Math.floor((z0+232)/55);
        if(!instances.has(k))instances.set(k,[]);
        instances.get(k).push([(x1+x0)/2,y,(z1+z0)/2,x1-x0-JOINT,z1-z0-JOINT,color]);
      }else if(detailAt(z0).stone(part,y,color))custom++;
    }
  }
  function field(x0,x1,z0,z1,course,width,palette,clip){
    const rows=Math.ceil((z1-z0)/course),depth=(z1-z0)/rows;
    for(let j=0;j<rows;j++){
      const lo=z0+j*depth,hi=z0+(j+1)*depth;let x=x0;
      const length=(x1-x0)/Math.max(1,Math.round((x1-x0)/width));
      if(j%2 && x1-x0>1.52*length){addBox(x,lo,x+length*.5,hi,palette,clip);x+=length*.5;}
      while(x<x1-.005){
        const right=Math.min(x1,x+length);
        addBox(x,lo,right,hi,palette,clip);x=right;
      }
    }
  }
  beds.solid(rectangle(-6,64,6,69),[],BASE,BED_TOP,mortar);
  beds.solid(rectangle(-20,34,20,64),[planter.poly.slice().reverse()],BASE,BED_TOP,mortar);
  for(const p of cutBox(rectangle(-5.5,LAST_STRAIGHT_COURSE,5.5,34),circle))beds.solid(p,[],BASE,BED_TOP,mortar);
  beds.solid(thresholdFootprint(-5.5,5.5),[],BASE,BED_TOP,mortar);
  beds.solid(circle.poly,[],BASE,BED_TOP,mortar);

  // Ordinary road courses run across the direction of travel. The narrow
  // dressed kerbs also reserve the shoulders through the gate threshold.
  field(-4,4,LAST_STRAIGHT_COURSE,34,.60,1.18,0,circle);
  for(const [x0,x1] of [[-5.5,-5.34],[-4.17,-4],[4,4.17],[5.34,5.5]])
    field(x0,x1,LAST_STRAIGHT_COURSE,34,.92,.19,2,circle);
  for(const [x0,x1] of [[-5.34,-4.17],[4.17,5.34]])
    field(x0,x1,LAST_STRAIGHT_COURSE,34,.43,.58,1,circle);

  // Individually scribed end stones follow the board ends and the shoulders.
  for(const [x0,x1,count,palette] of [
    [-5.5,-5.34,1,2],[-5.34,-4.17,2,1],[-4.17,-4,1,2],[-4,4,7,0],
    [4,4.17,1,2],[4.17,5.34,2,1],[5.34,5.5,1,2]
  ]){
    for(let i=0;i<count;i++){
      const a=x0+(x1-x0)*i/count,b=x0+(x1-x0)*(i+1)/count;
      if(courtStone.stone(thresholdFootprint(a,b),WALK,shade(palette)))custom++;
    }
  }
  // Running bond in the arrival court stops at the circular tree/pumpkin bed.
  const border=.39;
  field(-6+border,6-border,64,69,.55,1.12,0);
  for(const [a,b] of [[-6,-6+border],[6-border,6]])field(a,b,64,69,.80,.4,3);
  field(-20+border,20-border,34+border,64-border,.63,1.22,1,skirt);
  for(const [a,b] of [[34,34+border],[64-border,64]])field(-20,20,a,b,.39,1.05,3);
  for(const [a,b] of [[-20,-20+border],[20-border,20]])field(a,b,34+border,64-border,.95,.40,3);

  function rings(z,radii,paletteFor) {
    for(let i=0;i<radii.length-1;i++){
      const r=(radii[i]+radii[i+1])/2,candidates=[12,16,20,24,30,40,48,60,80,120];
      const count=candidates.reduce((a,b)=>Math.abs(a-TAU*r/1.17)<Math.abs(b-TAU*r/1.17)?a:b);
      for(let j=0;j<count;j++){
        const t0=(j+.5*(i%2))*SIDES/count,t1=t0+SIDES/count;
        if(detailAt(z).stone(sector(z,radii[i],radii[i+1],t0,t1),WALK,shade(paletteFor(i,j,count))))custom++;
      }
    }
  }
  rings(PLANTER_Z,[6.01,6.33,6.48,6.98],i=>i===1?2:3);
  const radii=[2.4,2.57,3.12,3.73,4.34,4.95,5.56,6.17,6.78,7.39,7.62,8.24,8.86,COURT_CLEAR_INNER_RADIUS,10.10,10.72,11.34,11.96,12.58,13.20,13.60,COURT_OUTER_RADIUS];
  rings(COURT_Z,radii,i=>i===0||i===9||i===20?3:i===19?2:4);
  // Eight pale limestone rays cut into a flush central medallion; all colours
  // share a single walking surface with their neighbours.
  for(let j=0;j<16;j++){
    const a=j*SIDES/16,b=(j+1)*SIDES/16;
    const lo=arcPoint(COURT_Z,j%2?.74:2.16,a),hi=arcPoint(COURT_Z,j%2?2.16:.74,b);
    if(courtStone.stone([[0,COURT_Z],lo,hi],WALK,shade(j%2?3:1)))custom++;
    if(courtStone.stone([...arc(COURT_Z,2.4,a,b),hi,lo],WALK,shade(2)))custom++;
  }
  const bed=new T.Mesh(beds.finish(),new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.97}));
  bed.name='V5 | Recessed, continuous mortar beds';bed.receiveShadow=true;root.add(bed);
  const [map,normalMap]=stoneTexture(T);
  const surface=new T.MeshStandardMaterial({vertexColors:true,color:0xffffff,map,normalMap,
    normalScale:new T.Vector2(.48,.48),roughness:.81,metalness:0});
  finishAvenue(T,scene,surface,registerUpdate);
  for(const [name,stonework] of [['entry court',entranceStone],['lunar forum',courtStone]]){
    const mesh=new T.Mesh(stonework.finish(),surface);
    mesh.name='V5 | Hand-cut bindings and radial setts — '+name;mesh.receiveShadow=true;root.add(mesh);
  }
  // One closed bevelled unit for all full rectangular stones, spatially
  // batched so the far end of the avenue can leave the view independently.
  const unit=writer(T);
  // detail.stone normally carves the joint inside the shape. Full units are
  // scaled to joint width here, so expand their unit by that same allowance.
  unit.stone(rectangle(-.5-JOINT*.5,-.5-JOINT*.5,.5+JOINT*.5,.5+JOINT*.5),0,white);
  const template=unit.finish(), matrix=new T.Matrix4();
  for(const [k,list] of instances){
    const mesh=new T.InstancedMesh(template,surface,list.length);
    mesh.name='V5 | Staggered cut stone, course '+k;mesh.receiveShadow=true;
    for(let i=0;i<list.length;i++){
      const [x,y,z,w,d,c]=list[i];matrix.makeScale(w,1,d).setPosition(x,y,z);
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,c);
    }
    mesh.computeBoundingBox();mesh.computeBoundingSphere();root.add(mesh);
  }
  root.userData.paving={level:WALK,roadWidth:8,sidewalkWidth:1.5,plaza:[-20,34,20,64],
    planter:[0,PLANTER_Z,6.01],entranceApproach:[-6,64,6,69],forum:[0,COURT_Z,COURT_OUTER_RADIUS],forumRingWidth:COURT_OUTER_RADIUS-COURT_CLEAR_INNER_RADIUS,fullStones:[...instances.values()].reduce((n,r)=>n+r.length,0),cutStones:custom};
  return root;
}

