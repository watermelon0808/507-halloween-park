import {loadStreetGrass,plantAvenueMeadows,plantStreetBorders} from './playable-street-planting.js';
// The planting plan uses Three.js metres in the playable main park.
const ROOT='/assets/world-v1/entrance-004/gardens/';
const TAU=Math.PI*2;
const colours=['#fff2d3','#e8819c','#f1c35f','#a495dd','#efadc2','#f7f0e5'];
const lawnStrips=[
  {side:-1,from:34.8,to:45.8,depth:3.0},
  {side:-1,from:52.0,to:63.5,depth:4.0},
  {side: 1,from:53.8,to:63.5,depth:3.5}
];
function seeded(seed){
  let s=seed>>>0;
  return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return (s+.5)/4294967296;};
}
function distanceTo(camera,box){
  return box.distanceToPoint(camera.position);
}
function lawnWidth(strip,v){
  return strip.depth*(.27+.73*Math.sin(Math.PI*v)**.66)*(.93+.07*Math.cos(7*v));
}
export async function loadGardenLibrary(ctx){
  const T=ctx.THREE, loader=new T.TextureLoader();
  const keys=['gazania','tuft','sorrel','shrub'];
  const [rootList,color,normal,rough]=await Promise.all([
    Promise.all(keys.map(k=>ctx.load(ROOT+k+'.glb'))),
    ...['color','normal','roughness'].map(k=>loader.loadAsync(ROOT+'lawn-'+k+'.jpg'))
  ]);
  const library={};
  rootList.forEach((root,index)=>{
    const slots=[];
    (root.scene||root).traverse(n=>{
      if(!n.isMesh)return;
      const match=n.name.match(/_(\d+)_L([01])$/);if(!match)return;
      const variant=Number(match[1]), lod=Number(match[2]);
      (slots[variant]??=[])[lod]=n;
      const m=n.material;m.alphaTest=.46;m.transparent=false;m.depthWrite=true;m.side=T.DoubleSide;
      if(keys[index]==='tuft'){
        m.alphaTest=.39;m.alphaToCoverage=true;m.color.setRGB(1.55,1.62,1.48);
        m.emissive.setHex(0x20271b);m.emissiveIntensity=.45;
      }
      m.roughness=1;m.metalness=0;
      if(m.normalScale)m.normalScale.setScalar(.66);
      for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)t.anisotropy=4;
    });
    if(!slots.length || slots.some(a=>!a?.[0]||!a?.[1]))throw Error('Missing plant pair: '+keys[index]);
    library[keys[index]]=slots;
  });
  for(const t of [color,normal,rough]){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=6;}
  color.colorSpace=T.SRGBColorSpace;
  const lawn=new T.MeshStandardMaterial({map:color,normalMap:normal,roughnessMap:rough,
    color:0xa6aa84,roughness:.97,metalness:0,normalScale:new T.Vector2(.5,.5)});
  lawn.name='Grass005 | clipped fine fescue lawn';
  library.meadow=await loadStreetGrass(ctx);
  return {library,lawn};
}
function cultivar(base){
  const m=base.clone();
  // Apply the ornamental colour only to the warm ray florets of the source atlas.
  // Stem/leaf pixels and the darker central disc retain their photographed colour.
  m.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 floret; varying vec3 flowerTint;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nflowerTint=floret;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 flowerTint;')
      .replace('#include <map_fragment>',`#include <map_fragment>
        float petal=smoothstep(1.55,2.4,diffuseColor.r/max(.014,diffuseColor.g))*smoothstep(.15,.46,diffuseColor.r);
        vec3 tint=flowerTint*(.27+.73*clamp(diffuseColor.r,0.,1.));
        diffuseColor.rgb=mix(diffuseColor.rgb,tint,petal);
      `);
  };
  m.customProgramCacheKey=()=>'003-gazania-petal-v1';return m;
}
function turfStrip(ctx,strip,material){
  const T=ctx.THREE,positions=[],norm=[],uv=[],indices=[],edges=[],rows=26,cols=8;
  for(let a=0;a<=rows;a++)for(let b=0;b<=cols;b++){
    const t=a/rows,z=strip.from+(strip.to-strip.from)*t;
    const x=strip.side*(20.025+lawnWidth(strip,t)*b/cols);
    positions.push(x,ctx.groundY(x,z)+.018,z);norm.push(0,1,0);uv.push(x/2.1,z/2.1);
    edges.push(Math.max(0,Math.min(1,(1-b/cols)*3.5,t*6,(1-t)*6)));
    if(a&&b){
      const i=a*(cols+1)+b,old=i-cols-1;
      if(strip.side===1)indices.push(old-1,i-1,old,old,i-1,i);
      else indices.push(old-1,old,i-1,old,i,i-1);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  g.setAttribute('blendEdge',new T.Float32BufferAttribute(edges,1));
  const sod=material.clone();
  sod.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float blendEdge; varying vec3 sodBorder;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nsodBorder=vec3(position.xz,blendEdge);');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 sodBorder;')
      .replace('#include <map_fragment>',`#include <map_fragment>
        float coverage=smoothstep(.05,.93,sodBorder.z+.12*sin(13.*sodBorder.x+9.*sodBorder.y)*sin(5.*sodBorder.y));
        float noise=fract(sin(dot(floor(sodBorder.xy*170.),vec2(91.7,29.3)))*43758.5453);
        if(coverage<noise)discard;
      `);
  };sod.customProgramCacheKey=()=>'003-turf-edge';
  const mesh=new T.Mesh(g,sod);mesh.receiveShadow=true;mesh.name='003 | flank lawn';return mesh;
}
function replaceExistingLawn(ctx,lawn){
  const T=ctx.THREE;let surfaces=0;
  ctx.scene.traverse(n=>{
    if(!n.isMesh||n.material?.name!=='garden soil')return;
    let parent=n;while(parent&&!String(parent.userData.assetUrl||'').endsWith('/court-gardens.glb'))parent=parent.parent;
    if(!parent)return;
    const g=n.geometry.clone(),v=g.attributes.position,coords=[];
    for(let i=0;i<v.count;i++)coords.push(v.getX(i)/2.1,v.getZ(i)/2.1);
    g.setAttribute('uv',new T.Float32BufferAttribute(coords,2));n.geometry=g;n.material=lawn;n.receiveShadow=true;surfaces++;
  });return surfaces;
}
function avenueLawnSampler(ctx){
  const T=ctx.THREE, scene=ctx.worldScene;
  const area=new T.Box3(new T.Vector3(-75,3,-138),new T.Vector3(75,6,-10));
  const surfaces=[];
  scene.updateMatrixWorld(true);
  scene.traverseVisible(mesh=>{
    if(!mesh.isMesh || mesh.isInstancedMesh)return;
    const bounds=new T.Box3().setFromObject(mesh);
    if(bounds.intersectsBox(area))surfaces.push({mesh,bounds});
  });
  const ray=new T.Raycaster(), point=new T.Vector3(), down=new T.Vector3(0,-1,0);
  return (x,z,ground)=>{
    ray.set(point.set(x,ground+1.4,z),down);
    ray.far=1.55;
    const close=surfaces.filter(({bounds:b})=>b.min.x<=x&&b.max.x>=x&&b.min.z<=z&&b.max.z>=z);
    const hit=ray.intersectObjects(close.map(({mesh})=>mesh),false)[0];
    const mat=hit?.object.material;
    const finish=Array.isArray(mat)?mat[hit.face.materialIndex]:mat;
    return /damp_meadow_turf|clipped fine fescue lawn/i.test(finish?.name ?? '')?hit.point.y:null;
  };
}
function gardenPlan(ctx){
  const {groundY}=ctx;
  const rand=seeded(507003),rows=[];
  function add(key,zone,mode,x,y,z,size,tint=colours[0]){
    const count=key==='tuft'?1:3;rows.push({key,variant:Math.floor(rand()*count),zone,mode,x,y,z,
      height:size*(.92+.18*rand()),size,rot:rand()*TAU,tint});
  }
  const rings=[[5.00,4.524,23],[3.38,4.774,17],[1.72,5.054,9]];
  rings.forEach(([radius,y,count],index)=>{
    for(let j=0;j<count;j++){
      const phase=(j+.14+.14*Math.sin(j*2.8+index))/count*TAU+.32*index;
      const shade=colours[[0,1,5,2,4,3,0,1,2,4,5][(j+index*4)%11]];
      const petals=10+(j%4),ox=radius*Math.cos(phase),oz=49+radius*Math.sin(phase);
      for(let k=0;k<petals;k++){
        const a=k*2.399963+.12*rand(),r=.46*Math.sqrt(k/petals);
        const along=r*1.25*Math.cos(a),cross=r*.80*Math.sin(a);
        const x=ox+cross*Math.cos(phase)-along*Math.sin(phase);
        const z=oz+cross*Math.sin(phase)+along*Math.cos(phase);
        add('gazania','bed','day',x,y-.002,z,1.46+.43*(1-r/.48)+.22*rand(),shade);
      }
      // A loose skirt of round sorrel leaves makes the flower mounds read in silhouette.
      for(let k=0;k<4;k++){
        const a=phase+k*1.57+.2*rand();add('sorrel','bed','day',ox+.37*Math.cos(a),y-.002,oz+.37*Math.sin(a),1.3+.3*rand());
      }
    }
  });
  // Night accents are in the outer shoulder, with wide openings around front pumpkin sightlines.
  for(const [idx,start] of [-2.95,-2.30,-1.65,-1.12,-.48,.05,.65,1.99,2.66].entries()){
    for(let k=0;k<21;k++){
      const a=start+.40*rand(),r=4.50+.90*rand();
      add(k%4===0?'sorrel':'gazania','bed','night',Math.cos(a)*r,4.410,49+Math.sin(a)*r,1.21+.36*rand(),idx%3?colours[3]:'#d99a54');
    }
  }
  for(const side of [-1,1]){
    const yaw=side*.28;
    for(let i=0;i<15;i++){
      const u=(i%5-2)*.267+rand()*.025,v=(Math.floor(i/5)-1)*.106;
      add(i%4?'gazania':'sorrel','box'+side,'day',side*7.8+u*Math.cos(yaw)+v*Math.sin(yaw),
        4.4665,51.5-u*Math.sin(yaw)+v*Math.cos(yaw),.76+.22*rand(),side<0?colours[1]:colours[0]);
    }
  }
  for(const [i,z] of [42.22,49.68].entries()){
    for(let k=0;k<9;k++)add(k%3?'gazania':'sorrel','atelier-box'+i,'day',
      23.25+.064*(k%2?1:-1),4.3115,z+.107*(k-4),.65+.14*rand(),colours[i+3]);
  }
  lawnStrips.forEach((strip,j)=>{
    const zone='flank'+j;
    // Clumps occupy the back of the green verge, leaving the paving and west landing clear.
    for(let i=0;i<5;i++){
      const v=(i+.7)/6,z=strip.from+v*(strip.to-strip.from);
      const x=strip.side*(20.08+lawnWidth(strip,v)*(.62+.15*rand()));
      for(let c=0;c<3;c++){
        const ax=x+.28*Math.cos(c*2.39),az=z+.28*Math.sin(c*2.39);
        add('shrub',zone,'both',ax,groundY(ax,az),az,.70+rand()*.30);
      }
      for(let k=0;k<4;k++){
        const ax=x+strip.side*(-.38+.56*rand()),az=z+-.46+.92*rand();
        add('sorrel',zone,'both',ax,groundY(ax,az),az,1.25+.36*rand());
      }
    }
    const count=Math.ceil((strip.to-strip.from)*strip.depth*2.8);
    for(let i=0;i<count;i++){
      const v=.025+.95*rand(),z=strip.from+v*(strip.to-strip.from),x=strip.side*(20.12+(.05+.83*rand())*lawnWidth(strip,v));
      add('tuft',zone,'both',x,groundY(x,z),z,.70+.52*rand());
    }
  });
  plantStreetBorders(add,rand,groundY);
  plantAvenueMeadows(add,rand,avenueLawnSampler(ctx));
  return rows;
}
function plantBatches(ctx,library,rows){
  const T=ctx.THREE, plantRoot=new T.Group(),groups=new Map(), buckets=new Map();
  for(const plant of rows){
    const id=[plant.key,plant.variant,plant.zone,plant.mode].join('/');
    if(!buckets.has(id))buckets.set(id,[]);buckets.get(id).push(plant);
  }
  const empty=new T.Object3D(),tint=new T.Color();
  const flower= cultivar(library.gazania[0][0].material);
  const meadowMaterials=new WeakMap();
  const meadowTint=new T.Color().setRGB(.56,.63,.52);
  for(const [id,plants] of buckets){
    const {key,variant,zone,mode}=plants[0],groupKey=[key,zone,mode].join('/');
    const avenueMeadow=zone.startsWith('avenue-fab-meadow-');
    if(!groups.has(groupKey))groups.set(groupKey,{near:new T.Group(),far:new T.Group(),bounds:new T.Box3(),key,mode,avenueMeadow});
    const group=groups.get(groupKey);const range=group.bounds;
    for(const plant of plants)range.expandByPoint(new T.Vector3(plant.x,plant.y,plant.z));range.expandByScalar(.02);
    for(const level of [0,1]){
      const source=library[key][variant][level];
      const g=key==='gazania'?source.geometry.clone():source.geometry;
      let m=key==='gazania'?flower:source.material;
      if(avenueMeadow){
        if(!meadowMaterials.has(m)){
          const finish=m.clone();
          finish.color.multiply(meadowTint);
          finish.emissiveIntensity*=.25;
          meadowMaterials.set(m,finish);
        }
        m=meadowMaterials.get(m);
      }
      const mesh=new T.InstancedMesh(g,m,plants.length);mesh.name=id+'/L'+level;
      const tintData=key==='gazania'?new Float32Array(plants.length*3):null;
      plants.forEach((p,i)=>{
        empty.position.set(p.x,p.y,p.z);empty.rotation.set(0,p.rot,0);empty.scale.set(p.size,p.height,p.size);
        empty.updateMatrix();mesh.setMatrixAt(i,empty.matrix);
        if(tintData)tint.set(p.tint).toArray(tintData,i*3);
      });
      if(tintData)g.setAttribute('floret',new T.InstancedBufferAttribute(tintData,3));
      mesh.computeBoundingSphere();mesh.castShadow=level===0 && key!=='tuft'&&!avenueMeadow;mesh.receiveShadow=true;
      (level?group.far:group.near).add(mesh);
    }
  }
  for(const group of groups.values())plantRoot.add(group.near,group.far);
  const update=(seconds,isNight)=>{
    for(const group of groups.values()){
      const d=distanceTo(ctx.camera,group.bounds);
      const enabled=group.mode==='both'||group.mode===(isNight?'night':'day');
      const grass=group.key==='tuft'||group.key==='meadow';
      const near=grass?8:group.key==='shrub'?24:15;
      const far=group.avenueMeadow?38:grass?23:group.key==='shrub'?110:72;
      group.near.visible=enabled && d<near;group.far.visible=enabled && d>=near && d<far;
    }
  };
  ctx.registerUpdate(update);update(0,false);return plantRoot;
}
export async function plantGardens(ctx){
  const {library,lawn}=await loadGardenLibrary(ctx);const root=new ctx.THREE.Group();
  root.name='ART003 | entrance herbaceous planting';
  root.userData.authoredLawnCaps=replaceExistingLawn(ctx,lawn);
  const rows=gardenPlan(ctx);
  root.userData.specimens=rows.reduce((m,p)=>(m[p.key]=(m[p.key]||0)+1,m),{});
  for(const strip of lawnStrips)root.add(turfStrip(ctx,strip,lawn));
  root.add(plantBatches(ctx,library,rows));
  const glow=new ctx.THREE.Group();glow.name='003 | local pumpkin lantern bounce';
  // Short-throw emitters sit just above the existing west and east lanterns.
  for(const [x,z,c,w] of [[-3.22,50.98,0xffb263,12],[4.05,49.81,0xffa15e,12],[2.89,47.12,0xc495e9,6]]){
    const light=new ctx.THREE.PointLight(c,w,5.2,2);light.position.set(x,5.06,z);glow.add(light);
  }
  glow.visible=false;root.add(glow);ctx.registerUpdate((t,night)=>{glow.visible=night;});
  return root;
}
