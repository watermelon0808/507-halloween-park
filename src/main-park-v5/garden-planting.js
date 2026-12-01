import walks from './garden-walk-data.js';

const TAU=Math.PI*2;
function generator(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

function stemsAndLeaves(T,variant,distant=false){
  const rand=generator(5029+variant*1407),positions=[],indices=[],colors=[];
  const bark=new T.Color('#63503f'),leaf=new T.Color(),tone=new T.Color();
  const species=[['#486951','#82955e'],['#4f6e5b','#8ba975'],['#667444','#a69a5c']];
  const low=new T.Color(species[variant][0]),high=new T.Color(species[variant][1]);
  function vertex(x,y,z,c){positions.push(x,y,z);colors.push(c.r,c.g,c.b);}
  function stem(a,b,r0,r1,sides=6){
    const d=b.clone().sub(a).normalize(),u=new T.Vector3(1,0,0).cross(d).normalize(),v=d.clone().cross(u);
    const base=positions.length/3;
    for(let j=0;j<2;j++) for(let k=0;k<sides;k++){
      const theta=TAU*k/sides,r=(j?r1:r0)*(1+.065*Math.cos(theta*3));
      const point=(j?b:a).clone().addScaledVector(u,r*Math.cos(theta)).addScaledVector(v,r*Math.sin(theta));
      tone.copy(bark).multiplyScalar(.72+.41*rand());vertex(point.x,point.y,point.z,tone);
    }
    for(let k=0;k<sides;k++){const a=base+k,b=base+(k+1)%sides;
      indices.push(a,b,b+sides,a,b+sides,a+sides);}
  }
  // The crown consists of layered sprays with gaps. Each spray has a shaded
  // underside, five serrated edges and a lifted central vein.
  function spray(center,r,a){
    const base=positions.length/3,lift=r*((distant?.65:.40)+.35*rand());
    leaf.copy(low).lerp(high,.27+.6*rand());
    vertex(center.x,center.y+lift,center.z,tone.copy(leaf).multiplyScalar(1.12));
    const n=distant?7:12;
    for(let i=0;i<n;i++){
      const th=TAU*i/n+a,rad=r*(i%2?.72+rand()*.16:.91+rand()*.15);
      vertex(center.x+rad*Math.cos(th),center.y+(rand()-.5)*.23*r,
        center.z+rad*Math.sin(th)*.88,tone.copy(leaf).multiplyScalar(.83+.22*rand()));
    }
    vertex(center.x,center.y-lift*.72,center.z,tone.copy(leaf).multiplyScalar(.60));
    for(let i=0;i<n;i++){
      const p=base+1+i,q=base+1+(i+1)%n;
      indices.push(base,q,p,base+n+1,p,q);
    }
  }
  const origin=new T.Vector3(0,0,0),fork=new T.Vector3(.08,2.75,.04),top=new T.Vector3(-.28,6.7,.14);
  stem(origin,fork,.27,.17,9); stem(fork,top,.17,.045,7);
  const branches=distant?5:variant===2?8:6;
  for(let k=0;k<branches;k++){
    const a=k*2.399+.2*rand(),h=2.05+rand()*2.55,len=1.45+rand()*1.13;
    const start=new T.Vector3(0,h,0),elbow=new T.Vector3(Math.cos(a)*len*.55,h+.65,Math.sin(a)*len*.55);
    const end=new T.Vector3(Math.cos(a)*len,h+1.65+rand()*.48,Math.sin(a)*len);
    stem(start,elbow,.112,.071);stem(elbow,end,.071,.035);
    if(distant){
      spray(end.clone().add(new T.Vector3(0,.71,0)),1.41+rand()*.43,a);
      spray(end.clone().add(new T.Vector3(.46*Math.sin(a),1.20,.64*Math.cos(a))),1.04+rand()*.33,a+.8);
      continue;
    }
    for(let twig=0;twig<4;twig++){
      const b=a+twig*1.52+rand()*.45,len=.40+rand()*.46;
      const tip=end.clone().add(new T.Vector3(Math.cos(b)*len,.58+rand()*.64,Math.sin(b)*len));
      stem(end,tip,.041,.013,4);
      spray(tip,.75+rand()*.38,b);
      const outer=tip.clone().add(new T.Vector3(Math.cos(b)*.4,-.18,Math.sin(b)*.45));
      spray(outer,.49+rand()*.34,b+.9);
    }
  }
  for(let i=0;i<(distant?4:12);i++){
    const a=i*2.399,l=.3+rand()*.80;
    spray(new T.Vector3(l*Math.cos(a),6.37+rand()*.94,l*Math.sin(a)),(distant?1.22:.76)+rand()*.40,a);
  }
  const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3)); g.setIndex(indices);g.computeVertexNormals();return g;
}

const exclusions = [
  [-27,-19,17],[-84,-58,22],[-108,-95,11],[-171,-183,17],[89,-460,28],
  [0,-197,18],[-48,-215,16],[46,-118,13],[28,46,12],[-21,23,11],[21,23,11],
  ...[144,196].flatMap(n=>[-81,-28,28,81].map(x=>[x,-n,17])),
];
const segments=walks.alignment.flatMap(points=>points.slice(1).map(([x,z],i)=>{
  const [a,b]=points[i],dx=x-a,dz=z-b;return [a,b,dx,dz,dx*dx+dz*dz];
}));
function closeToWalk(x,z,reach){
  if(Math.abs(x)<6+reach && z>-233&&z<70 || Math.abs(x)<20+reach&&z>34&&z<64)return true;
  if(exclusions.some(([a,b,r])=>(x-a)**2+(z-b)**2 < (r+reach)**2))return true;
  // Preserve both the boardwalk inside rim and the sightline across the lake.
  if(Math.hypot(x/130,(z+330)/95)<1.085)return true;
  return segments.some(([a,b,dx,dz,len])=>{
    const t=len?Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/len)):0;
    return (x-a-t*dx)**2+(z-b-t*dz)**2 < (2.2+reach)**2;
  });
}

function makeLampProfile(T,points){
  return new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),8);
}
function instances(T,parent,name,g,m,poses,shadows=false){
  const object=new T.InstancedMesh(g,m,poses.length),helper=new T.Object3D();
  object.name=name; object.castShadow=shadows;object.receiveShadow=true;
  poses.forEach(([x,y,z,angle,size],i)=>{
    helper.position.set(x,y,z);helper.rotation.set(0,angle,0);helper.scale.setScalar(size);
    helper.updateMatrix();object.setMatrixAt(i,helper.matrix);
  });
  object.computeBoundingSphere();parent.add(object);return object;
}

function lanternWalks(T,root,ctx,landHeight){
  const lamps=[],foot=[];
  for(const [routeIndex,route] of walks.alignment.entries()){
    let wait=10;
    for(let i=1;i<route.length;i++){
      const [x0,z0]=route[i-1],[x1,z1]=route[i];
      const dx=x1-x0,dz=z1-z0,len=Math.hypot(dx,dz);
      if(!len)continue;
      while(wait<=len){
        const side=(routeIndex+lamps.length)%2?1:-1;
        const x=x0+dx*wait/len,z=z0+dz*wait/len,s=3.0*side/len;
        const lx=x+dz*s,lz=z-dx*s;
        if(Math.abs(lx)>7.8 && lz<30 && Math.hypot(lx/130,(lz+330)/95)>1.04 &&
          !exclusions.some(([a,b,r])=>Math.hypot(lx-a,lz-b)<r) &&
          !lamps.some(([a,,b])=>Math.hypot(a-lx,b-lz)<12)){
          lamps.push([lx,landHeight(lx,lz),lz,.125,1]);foot.push([x,4.069,z,0,1]);
        }
        wait+=23;
      }
      wait-=len;
    }
  }
  const iron=new T.MeshStandardMaterial({color:'#354140',metalness:.57,roughness:.48}),
    bronze=new T.MeshStandardMaterial({color:'#9d8153',metalness:.68,roughness:.35}),
    glass=new T.MeshStandardMaterial({color:'#ead9b1',roughness:.31,emissive:'#ffd08e',emissiveIntensity:0});
  // Separate cap and lens preserve readable silhouettes at night.
  instances(T,root,'Garden lantern | cast posts',makeLampProfile(T,[[.22,0],[.22,.1],[.14,.15],[.135,.35],
    [.072,.48],[.059,2.64],[.15,2.72],[.21,2.78],[.15,2.81]]),iron,lamps);
  instances(T,root,'Garden lantern | fluted glass',makeLampProfile(T,[[.13,2.80],[.197,2.91],[.173,3.19],[.14,3.24]]),glass,lamps);
  instances(T,root,'Garden lantern | bronze hood',makeLampProfile(T,[[.15,3.19],[.236,3.22],[.235,3.25],[.08,3.36],[.02,3.42]]),bronze,lamps);
  const n=48,pixels=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const fall=Math.max(0,1-((i+.5-n*.5)**2+(j+.5-n*.5)**2)/(n*.5)**2)**2;
    pixels.set([255,181,95,Math.round(67*fall)],4*(j*n+i));
  }
  const glow=new T.DataTexture(pixels,n,n);glow.magFilter=T.LinearFilter;glow.minFilter=T.LinearFilter;glow.needsUpdate=true;
  const patch=new T.PlaneGeometry(5,6).rotateX(-Math.PI/2);
  instances(T,ctx.night,'Night | ground glow below garden lanterns',patch,
    new T.MeshBasicMaterial({map:glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}),foot);
  let last;
  ctx.registerUpdate((_,night)=>{if(last!==night){glass.emissiveIntensity=night?1.65:0;last=night;}});
}

function flowerBorders(T,root,landHeight){
  const random=generator(70912),positions=[],colors=[],indices=[];
  const leaf=new T.Color(),palettes=['#a2af75','#809263','#607951'];
  function append(x,y,z,c){positions.push(x,y,z);colors.push(c.r,c.g,c.b);}
  for(let j=0;j<12;j++){
    const a=j*2.39996+.32*random(),l=.15+.16*random(),h=.23+.26*random(),w=.022+.035*random();
    const dx=Math.cos(a),dz=Math.sin(a),k=positions.length/3;
    leaf.set(palettes[j%3]);append(0,0,0,leaf);
    append(dx*l*.6-dz*w,h*.55,dz*l*.6+dx*w,leaf);
    append(dx*l*.5,h*.63,dz*l*.5,leaf);
    append(dx*l*.6+dz*w,h*.55,dz*l*.6-dx*w,leaf);
    append(dx*l,h,dz*l,leaf);
    indices.push(k,k+1,k+2,k,k+2,k+3,k+1,k+4,k+2,k+2,k+4,k+3);
  }
  const leafy=new T.BufferGeometry();
  leafy.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  leafy.setAttribute('color',new T.Float32BufferAttribute(colors,3));leafy.setIndex(indices);leafy.computeVertexNormals();
  const blossoms=new T.BufferGeometry(),bp=[],bi=[],bc=[];
  for(let j=0;j<4;j++){
    const a=j*2.4,r=.045+j*.024,stem=.27+.07*j,x=r*Math.cos(a),z=r*Math.sin(a);
    // A bent sprig terminates in five visible, cupped ray florets.
    for(let petal=0;petal<5;petal++){
      const th=a+petal*TAU/5,dx=Math.cos(th),dz=Math.sin(th),k=bp.length/3;
      bp.push(x,stem,z,x+dx*.024-dz*.016,stem+.011,z+dz*.024+dx*.016,
        x+dx*.052,stem+.029,z+dz*.052,x+dx*.024+dz*.016,stem+.011,z+dz*.024-dx*.016);
      bc.push(.62,.41,.16,1,.94,.8,1,1,1,1,.94,.8);bi.push(k,k+1,k+2,k,k+2,k+3);
    }
  }
  blossoms.setAttribute('position',new T.Float32BufferAttribute(bp,3));
  blossoms.setAttribute('color',new T.Float32BufferAttribute(bc,3));blossoms.setIndex(bi);blossoms.computeVertexNormals();
  const beds=[
    [-22,58,1.22,4.3],[-22,39,1.35,3.9],[22,60,1.25,3.4],[-8.1,-11,1.2,4],[8.15,-13,1.05,5],
    [9.2,-36,1.47,7],[-9.1,-53,1.35,7],[8.8,-71,1.4,6],[-9.3,-89,1.55,6],
    [9.1,-99,1.35,3.1],[-10,-103,1.12,2.5],[-8,-170,1,3.5],[9.2,-167,1.1,4],
    [-18,-213,1.55,4],[19.3,-217,2.15,3.1],[-56,-226,2.2,2.8],[71,-153,1.5,3.9],
  ];
  const plants=[],flowers=[];
  for(const [cx,cz,rx,rz] of beds){
    let n=0;
    for(let j=0;j<rx*rz*11;j++){
      const angle=random()*TAU,r=Math.sqrt(random()),x=cx+r*Math.cos(angle)*rx,z=cz+r*Math.sin(angle)*rz;
      if(closeToWalk(x,z,.1))continue;
      const p=[x,landHeight(x,z),z,TAU*random(),.7+.65*random()];plants.push(p);
      if(n++%3!==1)flowers.push(p);
    }
  }
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.85,side:T.DoubleSide});
  instances(T,root,'Herbaceous borders | folded leaves',leafy,material,plants);
  const mesh=instances(T,root,'Herbaceous borders | cream, apricot and lilac flowerheads',blossoms,material,flowers);
  const color=new T.Color(),palette=['#f6dfb7','#d98f73','#c0aad2','#fff0d1'];
  flowers.forEach((p,i)=>mesh.setColorAt(i,color.set(palette[Math.abs(Math.floor(p[0]*.9+p[2]*.19))%4])));
}

export function plantGardenEdges(ctx,root,landHeight){
  const T=ctx.THREE,rand=generator(50789),placements=[[],[],[]];
  // Pocket gardens beside the avenue; loose perimeter groves around the rides.
  // A gap through the central view keeps the gate, flight ring and lake aligned.
  const groves=[
    [-17,72,11,7,6],[17,75,11,7,6],[-43,45,13,14,7],[54,32,9,18,8],
    [-17,-48,7,17,5],[19,-51,5,13,5],[-25,-85,12,16,8],[21,-85,9,12,5],
    [-61,-81,18,18,12],[74,-61,26,30,18],[-137,-75,19,23,9],[111,-98,24,30,13],
    [-136,-184,12,25,9],[-58,-175,11,13,8],[42,-174,9,8,4],[107,-187,18,21,11],
    [-173,-268,33,43,27],[157,-259,21,39,16],[-166,-359,21,56,28],[159,-398,30,45,24],
    [-86,-452,63,12,25],[22,-461,32,14,14],[151,-497,45,23,16],[-218,-431,34,41,25],
    [-202,43,27,93,22],[185,-28,23,106,29],[-287,-197,22,54,16],
  ];
  const occupied=[];
  for(const [cx,cz,rx,rz,count] of groves){
    for(let attempt=0,placed=0;placed<count && attempt<count*12;attempt++){
      const a=rand()*TAU,r=Math.sqrt(rand()),x=cx+rx*r*Math.cos(a),z=cz+rz*r*Math.sin(a);
      if(closeToWalk(x,z,2) || occupied.some(([a,b])=>(a-x)**2+(b-z)**2<13))continue;
      occupied.push([x,z]);placed++;
      const type=Math.floor(rand()*3);
      placements[type].push([x,landHeight(x,z)-.05,z,rand()*TAU,.68+rand()*.73]);
    }
  }
  const leaves=new T.MeshStandardMaterial({vertexColors:true,roughness:.91});
  placements.forEach((poses,i)=>{
    // Partition distant copies so a ground-level view does not submit the
    // entire perimeter grove if a single nearby tree is in the frustum.
    const cells=new Map();
    for(const p of poses){
      const key=Math.floor(p[0]/100)+','+Math.floor(p[2]/100);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(p);
    }
    const g=stemsAndLeaves(T,i),far=stemsAndLeaves(T,i,true);
    for(const [cell,parts] of cells){
      const cx=parts.reduce((s,p)=>s+p[0],0)/parts.length,cz=parts.reduce((s,p)=>s+p[2],0)/parts.length;
      const local=parts.map(([x,y,z,a,s])=>[x-cx,y,z-cz,a,s]),lod=new T.LOD();
      lod.position.set(cx,0,cz);lod.name='Grove '+i+' / '+cell;root.add(lod);
      lod.addLevel(instances(T,lod,'Garden trees | close',g,leaves,local,true),0);
      lod.addLevel(instances(T,lod,'Garden trees | far',far,leaves,local),112,.13);
    }
  });
  flowerBorders(T,root,landHeight);
  lanternWalks(T,root,ctx,landHeight);
}
