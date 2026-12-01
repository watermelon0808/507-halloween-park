const TAU = Math.PI * 2;
const RX = 133.54946011582427, RZ = 97.4, CZ = -330, WALK = 4.064; // 730 m in plan
export const LAKE_BOARDWALK_HALF = 1.34;
const HALF = LAKE_BOARDWALK_HALF; // outer cut of the timber boards, including the rail mounting strip
const CLEAR_WIDTH = 2.5;
const EAST_APRON_START = .583979109, EAST_APRON_END = .690079050;
const ANGLE_S06 = Math.atan2(57.956 / RZ, -107.3 / RX);
const west = Math.atan2(83 / RZ, -94 / RX);
const theatre = Math.atan2(115 / RZ, -48 / RX), ferry = Math.atan2(-78.789 / RZ, 78.315 / RX);
const openings = [west, theatre, ferry, Math.PI / 2];

function difference(a,b) { return Math.atan2(Math.sin(a-b), Math.cos(a-b)); }

export function lakeBoardwalkPoint(angle, offset = 0) {
  const x = Math.cos(angle), z = Math.sin(angle);
  const nx = x / RX, nz = z / RZ, n = Math.hypot(nx,nz);
  const rise = Math.max(0, 1 - (difference(angle,ANGLE_S06) / .36) ** 2);
  return [RX*x + offset*nx/n, WALK + .4397*rise*rise, CZ + RZ*z + offset*nz/n];
}

// Geometry-grade samples for navigation and an independent inspection harness.
export const lakesideConnections = Object.freeze({
  south: [0,WALK,-232.6], east: [106,WALK,-266], west: [-94,WALK,-247],
  theatre: [-48,WALK,-215], ferry: [78.348,WALK,-408.878], offshoreStage: [-4,8,-330]
});

function timberGrain(T) {
  const w=64,h=256,data=new Uint8Array(w*h*4);
  let seed=381;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const warp=new Float32Array(h);
  for(let y=0;y<h;y++) warp[y]=.82*Math.sin(TAU*y/h)+.26*Math.sin(3*TAU*y/h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const phase=TAU*(x+.75*warp[y])/w;
    const line=Math.abs(Math.sin(phase*7+1.2*Math.sin(phase*3)));
    const value=Math.round(219+11*line+11*random()-13*(line<.10));
    const p=4*(y*w+x); data.set([value,value-3,value-7,255],p);
  }
  const tex=new T.DataTexture(data,w,h); tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true; tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.anisotropy=4;tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true;return tex;
}

function material(T,color,metalness=0,roughness=.72,extra={}) {
  return new T.MeshStandardMaterial({color,metalness,roughness,...extra});
}

// Each repeated profile shares one draw per local section. Keep the world lake
// in sectors so off-camera rails and piles can be culled independently.
function kit(T, parent, name, shapes) {
  const group=new T.Group();group.name=name;parent.add(group);
  const batches=new Map(),o=new T.Object3D(),up=new T.Vector3(0,1,0);
  function put(shape,mat,position,scale,orientation=0){
    const key=shape+' '+mat.uuid;
    let batch=batches.get(key);if(!batch){batch={shape,mat,matrices:[]};batches.set(key,batch);}
    o.position.set(...position);o.scale.set(...scale);
    if(typeof orientation==='number')o.rotation.set(0,orientation,0);
    else o.quaternion.copy(orientation);
    o.updateMatrix();batch.matrices.push(o.matrix.clone());
  }
  function rod(mat,a,b,r,shape='round'){
    const v=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const length=v.length();if(length<.0001)return;
    const rot=new T.Quaternion().setFromUnitVectors(up,v.multiplyScalar(1/length));
    put(shape,mat,a.map((n,i)=>(n+b[i])*.5),[r,length,r],rot);
  }
  function finish(){
    for(const {mat,shape,matrices} of batches.values()){
      const instance=new T.InstancedMesh(shapes[shape],mat,matrices.length);
      matrices.forEach((matrix,i)=>instance.setMatrixAt(i,matrix));
      instance.name=name+' / '+mat.name+' / '+shape;
      instance.receiveShadow=true;
      instance.castShadow=shape!=='glass' && !name.startsWith('Boardwalk');
      instance.computeBoundingSphere();group.add(instance);
    }
    return group;
  }
  return {group,put,rod,finish};
}

function at(p,y){return [p[0],p[1]+y,p[2]];}
function inSpace(a,b,t) {return a.map((v,i)=>v+(b[i]-v)*t);}

function stoneStep(k,m,x,y,z,w,h,d,rot=0) {
  k.put('box',m,[x,y+h/2,z],[w,h,d],rot);
}

function addLantern(k,m,x,y,z,scale=1){
  k.put('round',m.iron,[x,y+.08*scale,z],[.21*scale,.16*scale,.21*scale]);
  k.put('round',m.iron,[x,y+.91*scale,z],[.071*scale,1.72*scale,.071*scale]);
  k.put('round',m.brass,[x,y+1.72*scale,z],[.112*scale,.09*scale,.112*scale]);
  k.put('glass',m.glass,[x,y+1.97*scale,z],[.173*scale,.40*scale,.173*scale]);
  k.put('round',m.iron,[x,y+1.78*scale,z],[.149*scale,.036*scale,.149*scale]);
  k.put('round',m.iron,[x,y+2.04*scale,z],[.166*scale,.021*scale,.166*scale]);
  for(const [dx,dz] of [[1,0],[-1,0],[0,-1],[0,1]]){
    k.rod(m.iron,[x+.13*dx*scale,y+1.77*scale,z+.13*dz*scale],
      [x+.165*dx*scale,y+2.17*scale,z+.165*dz*scale],.014*scale);
  }
  k.put('cap',m.brass,[x,y+2.22*scale,z],[.238*scale,.15*scale,.238*scale]);
  k.put('finial',m.iron,[x,y+2.34*scale,z],[.052*scale,.15*scale,.052*scale]);
}

function addDeck(T, parent, material, name, n, corners) {
  const p=[],normal=[],uv=[],colors=[],indices=[];
  let seed=1741; const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function quad(v,shade,u){
    const a=new T.Vector3().fromArray(v[0]),b=new T.Vector3().fromArray(v[1]),c=new T.Vector3().fromArray(v[2]);
    const norm=b.sub(a).cross(c.sub(a)).normalize(),i=p.length/3;
    for(let j=0;j<4;j++){
      p.push(...v[j]);normal.push(norm.x,norm.y,norm.z);colors.push(shade,shade*.987,shade*.964);
      uv.push(j<2?u+.55:u,j===0||j===3?0:1);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  for(let i=0;i<n;i++){
    const [a,b,c,d]=corners(i), bottom=v=>at(v,-.15);
    const shade=.72+random()*.22, u=random()*4;
    // Accept either polygon winding. On sharp board edges the front, top
    // and end grain each get their own surface normal.
    const positive=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>0;
    const ring=positive?[a,b,c,d]:[d,c,b,a];quad(ring,shade,u);
    for(let j=0;j<4;j++){const v=ring[j],w=ring[(j+1)%4];quad([w,v,bottom(v),bottom(w)],shade*.72,u);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeBoundingSphere();const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.receiveShadow=true;
  mesh.userData.walkSurface=true;
  parent.add(mesh);return mesh;
}

function addBench(k,m,center,yaw=0){
  const [x,y,z]=center;
  const p=(lx,ly,lz)=>[x+Math.cos(yaw)*lx+Math.sin(yaw)*lz,y+ly,z-Math.sin(yaw)*lx+Math.cos(yaw)*lz];
  for(const s of [-.76,.76]){
    k.rod(m.iron,p(s,0,-.22),p(s,.44,-.19),.042);
    k.rod(m.iron,p(s,0,.23),p(s,.44,.15),.042);
    k.rod(m.iron,p(s,.30,.15),p(s,.94,.34),.037);
  }
  for(let i=0;i<4;i++)k.put('box',m.slats,p(0,.47,-.235+i*.14),[2.13,.062,.122],yaw);
  for(let i=0;i<3;i++)k.put('box',m.slats,p(0,.665+i*.101,.28+i*.022),[2.13,.081,.052],yaw);
}

function putHandrail(vertices,angleA,angleB,sign){
  // Each face nearest a visitor is scribed to the 2.50 m free corridor.
  // Two millimetres per side absorb chord sag and float rounding.
  const inside=CLEAR_WIDTH*.5+.002, outside=HALF+.072;
  const profile=[[inside,1.005],[outside,1.005],[outside,1.075],
    [outside-.017,1.092],[inside+.017,1.092],[inside,1.075]];
  function slice(angle){
    return profile.map(([radius,height])=>at(lakeBoardwalkPoint(angle,sign*radius),height));
  }
  const tri=(a,b,c)=>vertices.push(...a,...(sign>0?b:c),...(sign>0?c:b));
  const endGap=.000024, sections=4;
  let start=slice(angleA+endGap);
  for(let j=1;j<profile.length-1;j++)tri(start[0],start[j+1],start[j]);
  for(let i=1;i<=sections;i++){
    const end=slice(angleA+endGap+(angleB-angleA-2*endGap)*i/sections);
    for(let j=0;j<profile.length;j++){
      const next=(j+1)%profile.length;
      tri(start[j],start[next],end[next]);tri(start[j],end[next],end[j]);
    }
    start=end;
  }
  for(let j=1;j<profile.length-1;j++)tri(start[0],start[j],start[j+1]);
}

function buildRing(T,root,shapes,m){
  const sectors=6, rails=264,boards=2640;
  for(let s=0;s<sectors;s++){
    const k=kit(T,root,'Boardwalk bay '+(s+1),shapes);
    const handrails=[];
    const start=s*(boards/sectors);
    addDeck(T,k.group,m.wood,'Cross-laid larch '+s,boards/sectors,i=>{
      const a=(start+i+.014)*TAU/boards,b=(start+i+1-.014)*TAU/boards;
      return [lakeBoardwalkPoint(a,-HALF),lakeBoardwalkPoint(a,HALF),lakeBoardwalkPoint(b,HALF),lakeBoardwalkPoint(b,-HALF)];
    });
    for(let j=s*(rails/sectors);j<(s+1)*(rails/sectors);j++){
      const a=j*TAU/rails,b=(j+1)*TAU/rails;
      for(const sign of [-1,1]){
        const off=sign*(HALF+.007),v=lakeBoardwalkPoint(a,off),w=lakeBoardwalkPoint(b,off);
        k.rod(m.stringer,at(v,-.20),at(w,-.20),.13,'square');
        if(j%2===0) k.rod(m.pile,at(v,-1.5),at(v,-.21),.129);
        // Leave mainland joins on the outer edge. The lake-side railing never breaks.
        const middle=(a+b)/2;
        const eastBay=middle>=EAST_APRON_START-.006&&middle<=EAST_APRON_END+.006;
        const gap=sign===1&&(eastBay||openings.some(entry=>Math.abs(difference(middle,entry))<.037));
        if(gap)continue;
        k.put('box',m.iron,at(v,.49),[.09,.98,.09],-a);
        k.put('round',m.brass,at(v,.99),[.071,.06,.071]);
        putHandrail(handrails,a,b,sign);
        for(const y of [.41,.72])k.rod(m.cable,at(v,y),at(w,y),.016);
      }
      if(j%4===0){
        const p=lakeBoardwalkPoint(a,-HALF-.19);
        const mount=lakeBoardwalkPoint(a,-HALF-.135);
        k.put('box',m.iron,at(mount,-.075),[.51,.15,.51],-a);
        addLantern(k,m,p[0],p[1],p[2],.99);
      }
    }
    const railGeometry=new T.BufferGeometry();
    railGeometry.setAttribute('position',new T.Float32BufferAttribute(handrails,3));
    const wash=[];
    for(let i=0;i<handrails.length;i+=3){
      const x=handrails[i]/RX,z=(handrails[i+2]-CZ)/RZ;
      const a=Math.atan2(z,x);
      if(x*x+z*z>1){wash.push(0);continue;}
      const bay=(a/TAU*rails+rails)%1;
      const nearest=Math.min(...[.16,.48,.80].map(t=>Math.abs(bay-t)));
      const height=handrails[i+1]-lakeBoardwalkPoint(a)[1];
      const face=height>1.075?.34:1;
      wash.push(face*(.22+.78*Math.exp(-38*nearest*nearest)));
    }
    railGeometry.setAttribute('lampSpill',new T.Float32BufferAttribute(wash,1));
    railGeometry.computeVertexNormals();railGeometry.computeBoundingSphere();
    const rail=new T.Mesh(railGeometry,m.handrail);rail.name='Scribed two-sided timber handrails '+s;
    rail.receiveShadow=true;k.group.add(rail);
    k.finish();
  }
}

// Pressed/ribbed amber lenses. The bands are drawn by the lens geometry and
// its pigment, without a transparent shell or second bloom sprite.
function festivalLens(T,small=false) {
  const profile=small?[[0,-.50,.65],[.82,-.31,.93],[1,.08,1],[.61,.39,.82],[0,.5,.59]]:[
    [0,-.50,.36],[.48,-.49,.53],[.73,-.39,.73],[.89,-.25,.91],
    [.92,-.236,.47],[.94,-.217,.93],[.99,-.04,1.02],[1,-.025,.55],
    [1,-.007,1.04],[.98,.19,1],[.955,.205,.47],[.94,.222,.93],
    [.84,.35,.80],[.55,.47,.59],[.36,.50,.45],[0,.5,.36],
  ];
  const sides=small?8:14;
  const lens=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),sides);
  const appearance=[];
  for(let j=0;j<=sides;j++)for(const [,h,tone] of profile) {
    const v=tone*(.94+.05*Math.cos(j*Math.PI*2/sides))*(1-.09*Math.abs(h));
    appearance.push(v,v,v);
  }
  lens.setAttribute('color',new T.Float32BufferAttribute(appearance,3));
  return lens;
}

function festivalGlass(T,tint,strength) {
  const glass=new T.MeshBasicMaterial({color:new T.Color(tint).multiplyScalar(strength),vertexColors:true});
  // A 9 cm globe on the opposite bank is smaller than a pixel. Hibernate
  // the tiny material detail there and filter its bright core over a stable
  // footprint inside the existing opaque draw. At handrail distance both
  // the silhouette and the light output stay at the authored values.
  glass.onBeforeCompile=shader=>{
    shader.vertexShader='varying float distantGlow;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        float eyeDepth=-(modelViewMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).z;
        float globeRadius=length(instanceMatrix[0].xyz);
        float filterRadius=min(.235,max(globeRadius,eyeDepth*.00108));
        transformed*=min(3.25,filterRadius/globeRadius);
        distantGlow=smoothstep(75.,175.,eyeDepth);`);
    shader.fragmentShader='varying float distantGlow;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb*=1.+1.6*distantGlow;');
  };
  glass.customProgramCacheKey=()=>'lake-festoon-opaque';
  return glass;
}

function litHandrail(base){
  const rail=base.clone(),night={value:0};
  rail.userData.festoonNight=night;
  // Light from bulbs fixed to the rail can be baked into that same timber
  // surface. Only the waterside face and a little of its top edge receive it.
  rail.onBeforeCompile=shader=>{
    shader.uniforms.festoonNight=night;
    shader.vertexShader='attribute float lampSpill; varying float railGlow;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n railGlow=lampSpill;');
    shader.fragmentShader='uniform float festoonNight; varying float railGlow;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=vec3(.089,.028,.006)*railGlow*festoonNight;');
  };
  rail.customProgramCacheKey=()=>'boardwalk-warm-rail';
  return rail;
}

function hangFestivalLights(T,root,shapes,m) {
  const bays=264, offset=-HALF-.18;
  const k=kit(T,root,'Waterside evening festoon',shapes);
  // The only attachment to the rail is a bracket on its water-facing side.
  // A modest sag between posts stops the cable reading as another handrail.
  for(let i=0;i<bays;i++){
    function suspension(t) {
      const angle=(i+t)*TAU/bays;
      return at(lakeBoardwalkPoint(angle,offset),1.055-.195*4*t*(1-t));
    }
    const a=i*TAU/bays;
    k.rod(m.iron,at(lakeBoardwalkPoint(a,-HALF-.04),1.055),suspension(0),.022,'festoonRod');
    for(let j=0;j<4;j++)k.rod(m.cable,suspension(j/4),suspension((j+1)/4),.012,'festoonRod');
    for(const fraction of [.16,.48,.80]){
      const large=i%4===0 && fraction===.48;
      const t=large?.32:fraction,anchor=suspension(t);
      const r=large?.148:.046, height=large?.303:.098, pendant=large?.02:.046;
      const shoulder=at(anchor,-pendant);
      k.rod(m.iron,anchor,shoulder,.011,'festoonRod');
      k.put('festoonRod',m.brass,at(shoulder,-.014),[r*.57,.028,r*.57]);
      k.put(large?'festoonLens':'festoonBulb',large||i%3===1?m.amberLens:m.honeyLens,
        at(shoulder,-height*.5-.023),[r,height,r]);
      if(large)k.put('festoonRod',m.brass,at(shoulder,-height-.023),[r*.48,.022,r*.48]);
    }
  }
  const lights=k.finish();
  lights.traverse(o=>{if(o.isMesh)o.castShadow=false;});
  lights.userData.pendantCount=bays*3;
  lights.userData.opalLanternCount=bays/4;
  return lights;
}

function buildLanding(T,root,shapes,m,name,angle,end,width,benches=false){
  const k=kit(T,root,name,shapes),start=lakeBoardwalkPoint(angle,HALF);
  const deltaX=end[0]-start[0],deltaZ=end[2]-start[2],length=Math.hypot(deltaX,deltaZ);
  const side=[-deltaZ/length,0,deltaX/length];
  const tangent=[-RX*Math.sin(angle),RZ*Math.cos(angle)];
  const anglePerMetre=Math.sign(tangent[0]*side[0]+tangent[1]*side[2])/Math.hypot(...tangent);
  function sample(t,s){
    const shore=lakeBoardwalkPoint(angle+s*anglePerMetre,HALF);
    return inSpace(shore,[end[0]+s*side[0],end[1],end[2]+s*side[2]],t);
  }
  const count=Math.ceil(length/.30);
  addDeck(T,k.group,m.wood,name+' / approach boards',count,i=>[
    sample((i+.012)/count,-width/2),sample((i+.012)/count,width/2),
    sample((i+.988)/count,width/2),sample((i+.988)/count,-width/2)]);
  if(benches){
    const angle=Math.atan2(deltaX,deltaZ);
    for(const sign of [-1,1]){
      const p=sample(.64,sign*(width/2-.55));
      addBench(k,m,p,angle+sign*Math.PI/2);
      const tip=sample(.86,sign*(width/2-.35));addLantern(k,m,...tip,1.2);
    }
  }
  k.finish();
}

function arcMember(k,m,x,y,z,rx,ry,thickness,t0=0,t1=Math.PI,count=28){
  for(let i=0;i<count;i++){
    const a=t0+(t1-t0)*i/count,b=t0+(t1-t0)*(i+1)/count;
    k.rod(m,[x+rx*Math.cos(a),y+ry*Math.sin(a),z],
      [x+rx*Math.cos(b),y+ry*Math.sin(b),z],thickness);
  }
}

function buildEastOverlook(T,root,shapes,m){
  const k=kit(T,root,'East dining — park telescope',shapes);
  // The adjoining garden pavement ends along z=-265.87, x=103.88..108.12.
  // Scribe this apron directly to the curved outer board edge and square the dry edge.
  const farZ=-265.87, start=EAST_APRON_START, end=EAST_APRON_END, count=34;
  function board(t){
    const near=lakeBoardwalkPoint(start+(end-start)*t,HALF);
    const far=[near[0],near[1],farZ];
    return [near,far];
  }
  addDeck(T,k.group,m.wood,'Telescope apron — scribed joist ends',count,i=>{
    const [a,b]=board((i+.012)/count),[d,c]=board((i+.988)/count);
    return [a,b,c,d];
  });
  addBench(k,m,[110.68,WALK,-266.72],.45);
  const x=110.54,z=-270.18;
  stoneStep(k,m.basalt,x,WALK,z,.62,.11,.62);
  k.rod(m.iron,[x,WALK+.1,z],[x,WALK+1.18,z],.095);
  k.put('round',m.brass,[x,WALK+.25,z],[.18,.10,.18]);
  for(const dx of [-.14,.14]){
    k.rod(m.brass,[x,WALK+1.10,z],[x+dx,WALK+1.43,z-.10],.052);
  }
  const eye=[x+.33,WALK+1.36,z+.18],lens=[x-.47,WALK+1.58,z-.61];
  k.rod(m.copper,eye,lens,.10);
  k.rod(m.iron,inSpace(eye,lens,.52),lens,.147);
  k.rod(m.brass,inSpace(eye,lens,.94),lens,.166);
  k.rod(m.enamel,inSpace(eye,lens,.99),inSpace(eye,lens,1.018),.127);
  addLantern(k,m,111.89,WALK,-266.39,1.10);
  k.finish();
}

function buildMoonStage(T,root,shapes,m){
  const k=kit(T,root,'Island moon theatre',shapes);
  k.group.position.set(-4,8,-330);
  k.group.userData.source='Locally authored architecture from the approved Jimeng moon-stage concept';
  stoneStep(k,m.basalt,0,0,0,11.40,1.06,7.66);
  stoneStep(k,m.stone,0,1.06,0,11.35,.14,7.61);
  for(let i=0;i<6;i++)stoneStep(k,m.stone,0,0,4.02+(5-i)*.315,3.75,(i+1)*.185,.32);
  for(const x of [-4.78,4.78])for(const z of [-2.95,2.95]){
    stoneStep(k,m.stone,x,1.20,z,1.00,.52,.94);
    k.put('round',m.iron,[x,4.89,z],[.235,6.58,.235]);
    for(const [y,r,h] of [[1.84,.32,.21],[2.12,.26,.08],[6.84,.29,.11],[7.25,.34,.17],[7.85,.33,.19]])
      k.put('round',m.brass,[x,y,z],[r,h,r]);
    k.put('cap',m.iron,[x,7.63,z],[.47,.46,.47]);
  }
  for(const z of [-2.96,2.96]){
    arcMember(k,m.brass,0,2.51,z,5.08,6.93,.105);
    arcMember(k,m.iron,0,2.51,z,5.46,7.60,.125);
    for(const sign of [-1,1]){
      stoneStep(k,m.stone,sign*5.27,1.20,z,.72,.22,.57);
      k.rod(m.iron,[sign*5.46,1.42,z],[sign*5.46,2.55,z],.123);
      k.rod(m.brass,[sign*5.08,1.42,z],[sign*5.08,2.55,z],.105);
    }
    for(let i=0;i<28;i++){
      const a=i*Math.PI/28,b=(i+1)*Math.PI/28;
      k.rod(m.iron,[5.08*Math.cos(a),2.51+6.93*Math.sin(a),z],[5.46*Math.cos(b),2.51+7.6*Math.sin(b),z],.052);
    }
    for(const x of [-4.78,4.78])k.rod(m.brass,[x,7.76,z],[x*.83,8.67,z],.075);
  }
  const roof=(x)=>8.05+2.39*(1-Math.pow(Math.min(1,Math.abs(x)/5.59),1.41));
  for(let i=0;i<16;i++){
    const a=-5.59+11.18*i/16,b=a+11.18/16;
    const p=[a,roof(a),0],q=[b,roof(b),0];
    const roofAngle=Math.atan2(q[1]-p[1],b-a);
    const rot=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),roofAngle);
    k.put('box',m.roof,[(a+b)/2,(p[1]+q[1])/2,0],[Math.hypot(b-a,q[1]-p[1])+.003,.13,7.34],rot);
    k.rod(m.copper,[a,p[1]+.08,-3.685],[b,q[1]+.08,-3.685],.07);
    k.rod(m.copper,[a,p[1]+.08,3.685],[b,q[1]+.08,3.685],.07);
    if(i%2===0)k.rod(m.copper,[a,p[1]+.086,-3.65],[a,p[1]+.086,3.65],.033);
  }
  for(const side of [-1,1]){
    for(const z of [-1.78,-.62,.62,1.78]) {
      const x=side*5.04;
      k.rod(m.brass,[x,1.21,z],[x,8.04,z],.043);
      for(const y of [1.84,6.4])k.put('finial',m.copper,[x,y,z],[.093,.27,.093]);
    }
    for(let j=0;j<4;j++)stoneStep(k,m.basalt,side*3.88,1.19,-2.55+j*.43,1.92,(4-j)*.165,.45);
  }
  // Recessed eclipse oculus and eight bronze sun points remain legible across the water.
  const emblem=new T.Mesh(new T.TorusGeometry(1.04,.145,10,56),m.brass);
  emblem.position.set(0,10.87,3.77);k.group.add(emblem);
  const disk=new T.Mesh(new T.CylinderGeometry(.975,.975,.10,56),m.enamel);
  disk.rotation.x=Math.PI/2;disk.position.set(0,10.87,3.75);k.group.add(disk);
  const crescent=new T.Shape(),n=40,r=.793;
  for(let i=0;i<=n;i++){const a=-Math.PI/2-Math.PI*i/n;const x=r*Math.cos(a),y=r*Math.sin(a);if(!i)crescent.moveTo(x,y);else crescent.lineTo(x,y);}
  for(let i=1;i<=n;i++){const a=Math.PI/2+Math.PI*i/n;crescent.lineTo(.41*Math.cos(a),r*Math.sin(a));}
  crescent.closePath();
  const moon=new T.Mesh(new T.ExtrudeGeometry(crescent,{depth:.045,bevelEnabled:false}),m.moon);
  moon.position.set(.07,10.87,3.822);k.group.add(moon);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;const inner=1.11,outer=i%2===0?1.63:1.42;
    const from=[inner*Math.sin(a),10.87+inner*Math.cos(a),3.75],to=[outer*Math.sin(a),10.87+outer*Math.cos(a),3.75];
    k.rod(m.copper,from,to,.138,'finial');
  }
  for(const x of [-4.5,4.5])for(const z of [-2.7,2.7]){
    k.rod(m.brass,[x,7.90,z],[x,7.32,z],.024);
    k.put('glass',m.glass,[x,7.15,z],[.19,.37,.19]);k.put('cap',m.brass,[x,7.36,z],[.26,.14,.26]);
  }
  for(let i=0;i<15;i++){
    const x=-5.18+i*.74;k.put('round',m.brass,[x,.945,3.838],[.038,.037,.038],
      new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2));
  }
  k.finish();return k.group;
}

function buildAmphitheatre(T,root,shapes,m){
  const k=kit(T,root,'South bank open-air theatre',shapes);
  k.group.position.set(-48,WALK,-215);
  // Four curved terraces leave the central, west and east approaches open.
  for(let row=0;row<4;row++)for(let seat=0;seat<14;seat++){
    if(seat===6||seat===7)continue;
    const a=(-65+(seat+.5)*130/14)*Math.PI/180,r=6.4+row*1.37;
    const x=r*Math.sin(a),z=r*Math.cos(a)-1.2,y=.08+.255*row;
    k.put('box',m.basalt,[x,y/2,z],[r*.14,y,1.24],a);
    for(let j=0;j<3;j++)k.put('box',m.slats,[x+Math.sin(a)*(j-1)*.13,y+.32,z+Math.cos(a)*(j-1)*.13],[r*.143,.105,.116],a);
    for(const side of [-1,1]){
      k.put('box',m.iron,[x+side*.32*Math.cos(a),y+.17,z-side*.32*Math.sin(a)],[.064,.31,.28],a);
    }
  }
  stoneStep(k,m.basalt,0,0,-3.76,10.8,.45,4.8);
  stoneStep(k,m.slats,0,.45,-3.76,10.75,.12,4.77);
  for(let t=0;t<3;t++)stoneStep(k,m.stone,0,0,-.45-t*.31,3.25,(t+1)*.155,.32);
  for(const sign of [-1,1]){
    const x=sign*5.08,z=-4.6;
    stoneStep(k,m.stone,x,0,z,.68,.45,.68);
    for(const dx of [-.18,.18])k.rod(m.iron,[x+dx,.45,z],[x+dx,4.05,z],.054);
    for(let j=0;j<5;j++)k.rod(m.copper,[x-.18,.48+j*.7,z],[x+.18,1.12+j*.7,z],.035);
    k.rod(m.iron,[x,4.02,z],[x-sign*.99,4.02,z],.075);
    for(const p of [.18,.76]){k.put('round',m.iron,[x-sign*p,3.83,z],[.16,.37,.16]);k.put('glass',m.stageLens,[x-sign*p,3.64,z],[.127,.032,.127]);}
  }
  k.finish();
}

export async function createLakeside({THREE:T,scene,registerUpdate}){
  const root=new T.Group();root.name='V5 | Moon Lake piers and theatres';scene.add(root);
  const shapes={box:new T.BoxGeometry(1,1,1),round:new T.CylinderGeometry(1,1,1,12),
    glass:new T.CylinderGeometry(1,.73,1,8),square:new T.CylinderGeometry(1,1,1,4),
    cap:new T.ConeGeometry(1,1,8),finial:new T.ConeGeometry(1,1,6)};
  shapes.festoonLens=festivalLens(T);
  shapes.festoonBulb=festivalLens(T,true);
  shapes.festoonRod=new T.CylinderGeometry(1,1,1,5);
  const woodGrain=timberGrain(T);
  const m={iron:material(T,'#33464c',.54,.55),brass:material(T,'#c3995e',.61,.43),
    cable:material(T,'#56656a',.64,.46),wood:material(T,'#cdb395',0,.8,{map:woodGrain,vertexColors:true}),
    slats:material(T,'#997353',0,.66),stringer:material(T,'#4b3c32',0,.83),pile:material(T,'#59473a',.03,.86),
    basalt:material(T,'#55545a',.07,.79),stone:material(T,'#c7b99e',.02,.77),
    copper:material(T,'#b67c4e',.57,.44),roof:material(T,'#39475a',.43,.60),enamel:material(T,'#293a48',.4,.44),
    glass:material(T,'#ddc8a8',.10,.46,{emissive:0xffb783,emissiveIntensity:0}),
    moon:material(T,'#dfad70',.48,.32,{emissive:0xffc280,emissiveIntensity:0}),
    stageLens:material(T,'#eedac0',.18,.38,{emissive:0xffb876,emissiveIntensity:0}),
    honeyLens:festivalGlass(T,'#ffbf7b',1.22),amberLens:festivalGlass(T,'#ff832c',1.42)};
  m.handrail=litHandrail(m.slats);
  for(const [name,mat] of Object.entries(m))mat.name='Lakeside '+name;
  buildRing(T,root,shapes,m);
  const festoon=hangFestivalLights(T,root,shapes,m);
  buildLanding(T,root,shapes,m,'West garden — lookout apron',west,lakesideConnections.west,6.6,true);
  buildEastOverlook(T,root,shapes,m);
  // Follow the audience-side aisle. Going straight to centre would end at the
  // unstepped, 0.57 m tall back wall of the performance platform.
  buildLanding(T,root,shapes,m,'South bank theatre approach',theatre,[-39.45,WALK,-215.65],CLEAR_WIDTH);
  const island=buildMoonStage(T,root,shapes,m);
  buildAmphitheatre(T,root,shapes,m);
  const lamps=[];
  for(const [x,y,z,range,power] of [[-4,15,-327.6,12,56],[-51.8,7.6,-219.4,6,32],[-44.2,7.6,-219.4,6,32]]){
    const light=new T.PointLight(0xffbe82,0,range,2);light.name='Theatre practical';light.position.set(x,y,z);
    root.add(light);lamps.push({light,power});
  }
  let last;
  registerUpdate((seconds,isNight)=>{
    if(last===isNight)return;last=isNight;
    festoon.visible=isNight;
    m.handrail.userData.festoonNight.value=Number(isNight);
    m.glass.emissiveIntensity=isNight?.72:0;m.moon.emissiveIntensity=isNight?2.6:0;
    m.stageLens.emissiveIntensity=isNight?2.0:0;
    for(const {light,power} of lamps){light.intensity=isNight?power:0;light.visible=!!isNight;}
  });
  root.userData.boardwalkWidthMetres=CLEAR_WIDTH;
  root.userData.islandStage=island.name;
  return root;
}
