import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const courtyard = { x: 46, y: 4.064, z: -118, width: 18, depth: 13 };

function stoneTemplate(T) {
  // Short chamfer on all vertical edges and a bevel down to the recessed mortar.
  const profile = new T.Shape();
  const outline = [[-.475,-.5],[.475,-.5],[.5,-.46],[.5,.46],
    [.475,.5],[-.475,.5],[-.5,.46],[-.5,-.46]];
  outline.forEach(([x,y],i) => i ? profile.lineTo(x,y) : profile.moveTo(x,y));
  profile.closePath();
  const g = new T.ExtrudeGeometry(profile, { depth: .075, bevelEnabled: true,
    bevelThickness: .008, bevelSize: .008, bevelSegments: 1, steps: 1, curveSegments: 1 });
  g.rotateX(-Math.PI/2);
  return g.translate(0,-.083,0);
}

function grain(T, key) {
  const n=64, data=new Uint8Array(n*n*4);
  let seed=9355;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/4294967296;
    let tone=241+10*(noise-.5);
    if(key==='stone') tone=236+17*(noise-.5)+(noise<.032?-24:0)+3*Math.cos((i*2+j)*TAU/n);
    if(key==='wood') tone=237+7*Math.cos((6*i+2*Math.sin(j*TAU/n))*TAU/n)+10*(noise-.5);
    if(key==='canvas') tone=239+5*(i%2)+4*(j%2)+8*(noise-.5);
    const c=Math.round(tone), offset=4*(j*n+i);
    data.set([c,c,c,255],offset);
  }
  const texture=new T.DataTexture(data,n,n);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true;
  return texture;
}

function makeWorkshop(T, root, shared) {
  const specs = {
    stone: { roughness: .88 }, wood: { roughness: .65 }, paint: { roughness: .54 },
    brass: { metalness: .64, roughness: .38 }, porcelain: { roughness: .23 },
    canvas: { roughness: .94, side: T.DoubleSide }, lantern: { roughness: .78,
      emissive: '#ff883e', emissiveIntensity: .04 }
  };
  const piles = new Map(), materials = shared ?? {};
  for (const [key,spec] of Object.entries(specs)) {
    if(!shared) materials[key] = new T.MeshStandardMaterial({ vertexColors: true, ...spec });
    if(!shared && ['stone','wood','canvas'].includes(key)){
      const tex=grain(T,key);
      materials[key].map=tex;
      materials[key].bumpMap=tex;
      materials[key].bumpScale=key==='stone'?.009:.004;
    }
    piles.set(key, []);
  }
  const boxShape = new T.BoxGeometry(), cylinder = new T.CylinderGeometry(1,1,1,12);
  const up = new T.Vector3(0,1,0), p = new T.Vector3(), s = new T.Vector3();
  const m = new T.Matrix4(), q0 = new T.Quaternion(), rgb = new T.Color();
  function part(key, geometry, tint, position = [0,0,0], scale = [1,1,1], rotation = q0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.clearGroups();
    m.compose(p.fromArray(position), rotation, s.fromArray(scale));
    g.applyMatrix4(m);
    const count = g.getAttribute('position').count, colors = new Float32Array(count * 3);
    rgb.set(tint);
    for (let i=0;i<colors.length;i+=3) { colors[i]=rgb.r; colors[i+1]=rgb.g; colors[i+2]=rgb.b; }
    g.setAttribute('color', new T.BufferAttribute(colors,3));
    if(materials[key].map) {
      const vertices=g.getAttribute('position'), normals=g.getAttribute('normal');
      const uv=new Float32Array(2*count);
      for(let i=0;i<count;i++){
        const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
        const faceUp=Math.abs(normals.getY(i))>.58;
        const alongX=Math.abs(normals.getX(i))>.7;
        uv[2*i]=(faceUp?x:(alongX?z:x))*.90;
        uv[2*i+1]=(faceUp?z:y)*.90;
      }
      g.setAttribute('uv',new T.BufferAttribute(uv,2));
    } else g.deleteAttribute('uv');
    piles.get(key).push(g);
  }
  function box(key,tint,x,y,z,w,h,d) { part(key,boxShape,tint,[x,y,z],[w,h,d]); }
  function rod(key,tint,a,b,r) {
    const v = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const length = v.length(), center = a.map((n,i)=>(n+b[i])*.5);
    part(key,cylinder,tint,center,[r,length,r],new T.Quaternion().setFromUnitVectors(up,v.normalize()));
  }
  function turned(key,tint,x,y,z,points,segments=24,scale=[1,1,1]) {
    const g = new T.LatheGeometry(points.map(([r,h])=>new T.Vector2(r,h)),segments);
    part(key,g,tint,[x,y,z],scale);
    g.dispose();
  }
  function surface(key,tint,cols,rows,at,flip=false) {
    const pos=[], idx=[];
    for (let j=0;j<=rows;j++) for (let i=0;i<=cols;i++) {
      pos.push(...at(i/cols,j/rows));
      if (!i||!j) continue;
      const d=j*(cols+1)+i, c=d-1, b=d-cols-1, a=b-1;
      idx.push(...(flip?[a,b,c,b,d,c]:[a,c,b,b,c,d]));
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setIndex(idx); g.computeVertexNormals();
    part(key,g,tint); g.dispose();
  }
  function finish() {
    for (const [key, list] of piles) {
      if(!list.length) continue;
      const all = mergeGeometries(list,false);
      for(const g of list) g.dispose();
      all.computeBoundingSphere();
      const obj = new T.Mesh(all,materials[key]);
      obj.name = 'Moon tea | '+key; obj.receiveShadow=true;
      obj.castShadow = key!=='stone'; root.add(obj);
    }
    boxShape.dispose(); cylinder.dispose();
  }
  return {part,box,rod,turned,surface,finish,materials};
}

function pave(T,w,root) {
  const stone=stoneTemplate(T);
  const tiles=[];
  w.box('stone','#786f61',0,-.071,0,18,.112,13);
  const grays=['#bbb2a2','#ada696','#c3b9a6','#b6ac9c','#b4ab99','#bdb3a0'];
  const edge=['#8a8980','#929184','#908e80','#999789'];
  const course=.50, length=1.0, joint=.008;
  function slab(x0,z0,x1,z1,color) {
    // Template bevel reaches 0.508 from the origin of its normalized footprint.
    tiles.push({color,x:(x0+x1)*.5,z:(z0+z1)*.5,
      w:(x1-x0-joint)/1.016,d:(z1-z0-joint)/1.016});
  }
  for (let row=0;row<26;row++) {
    const z0=-6.5+row*course;
    for (let i=0;i<19;i++) {
      const a=-9+i*length-(row%2)*.5, b=a+length, x0=Math.max(-9,a), x1=Math.min(9,b);
      if(x1<=x0)continue;
      const band=row===0||row===25||x0<=-8.5||x1>=8.5;
      const colors=band?edge:grays;
      const tint=colors[(i*37+row*19+(row*i)%9)%colors.length];
      slab(x0,z0,x1,z0+course,tint);
    }
  }
  // One bevelled solid reused across hundreds of stones. Each tile still casts
  // an independent silhouette into its recessed joint.
  const mat=w.materials.stone.clone();
  mat.vertexColors=false;
  const stones=new T.InstancedMesh(stone,mat,tiles.length);
  const matrix=new T.Matrix4(), c=new T.Color();
  for(const [i,tile] of tiles.entries()){
    matrix.makeScale(tile.w,1,tile.d).setPosition(tile.x,0,tile.z);
    stones.setMatrixAt(i,matrix);stones.setColorAt(i,c.set(tile.color));
  }
  stones.name='Moon tea | limestone flags';stones.receiveShadow=true;
  stones.computeBoundingBox();stones.computeBoundingSphere();
  root.add(stones);
}

const timber='#775238', darkWood='#513e31', jade='#426c63', brass='#bd965a', cream='#e3d7b9';
function buildPavilion(w) {
  const x0=2.38,x1=8.53,z0=-6.27,z1=-2.12;
  function canopy(u,v) {
    const x=x0+(x1-x0)*u, z=z0+(z1-z0)*v;
    const corners=Math.pow(Math.abs(2*u-1),2.5);
    const y=2.95+.66*Math.sin(Math.PI*v)+.13*(1-v)+corners*(.12+.19*Math.pow(2*v-1,2));
    return [x,y,z];
  }
  w.surface('canvas','#416960',24,12,canopy);
  for (let i=0;i<=8;i++) {
    const u=i/8;
    for(let j=0;j<8;j++){
      const a=canopy(u,j/8), b=canopy(u,(j+1)/8);
      a[1]-=.07;b[1]-=.07;
      w.rod('wood',i===0||i===8?timber:'#b99564',a,b,i===0||i===8?.047:.023);
    }
  }
  for(const v of [0,1]){
    for(let i=0;i<24;i++){
      const a=canopy(i/24,v),b=canopy((i+1)/24,v);
      w.rod('brass',brass,a,b,.029);
    }
    // Ochre binding and a scalloped hem hang forward of the glazed display.
    w.surface('canvas',v===1?'#b58855':'#688376',40,1,(u,t)=>{
      const p=canopy(u,v);
      p[1]-=.028+t*(.105+.095*Math.pow(Math.sin(8*Math.PI*u),2)); return p;
    });
  }
  for(const x of [2.74,8.15])for(const z of [-5.95,-2.55]){
    const h=canopy((x-x0)/(x1-x0),(z-z0)/(z1-z0))[1]-.026;
    w.turned('wood',timber,x,0,z,[[0,0],[.102,0],[.104,.24],[.080,.31],[.075,h-.26],[.10,h-.19],[.10,h],[0,h]],12);
    w.turned('brass',brass,x,.042,z,[[.103,0],[.108,.014],[.108,.094],[.103,.109]],12);
  }
  w.box('wood',darkWood,5.46,2.70,-5.95,5.68,.15,.14);
  w.box('wood',darkWood,8.15,2.70,-4.25,.14,.15,3.45);
  // Low rear dresser and its joinery. The west and south faces stay open.
  w.box('paint',jade,5.73,.54,-5.7,4.52,1.05,.49);
  w.box('wood',timber,5.73,1.09,-5.67,4.62,.066,.64);
  w.box('paint','#627b67',5.73,1.73,-5.97,4.56,1.21,.084);
  for(const x of [3.45,4.99,6.48,8.02]) w.box('wood',timber,x,1.73,-5.90,.069,1.30,.12);
  for(const y of [1.4,2.05,2.38]) w.box('wood',timber,5.74,y,-5.75,4.67,.057,.38);
  // Partial east lattice screen shelters the kettle yet leaves three sides open.
  for(let i=0;i<14;i++)w.box('wood',timber,8.10,1.28,-5.70+i*.157,.078,2.33,.036);
  for(const y of [.25,2.40])w.box('wood',darkWood,8.10,y,-4.68,.12,.082,2.25);
  w.box('wood',darkWood,5.82,.505,-3.05,4.35,.91,.69);
  w.box('paint',jade,5.82,.53,-2.697,4.15,.75,.03);
  for (const x of [3.82,5.15,6.49,7.80]) w.box('wood',timber,x,.53,-2.667,.048,.77,.055);
  for (const y of [.22,.84]) w.box('wood',timber,5.82,y,-2.656,4.12,.042,.053);
  w.box('porcelain','#d0c7a7',5.82,.993,-3.03,4.49,.09,.82);
  for(let i=0;i<11;i++){
    const x=3.75+(i%6)*.70, y=i<6?1.434:2.083;
    const t=['#b69c75','#829587','#c6b79a','#78958e'][i%4];
    w.turned('porcelain',t,x,y,-5.65,[[.071,0],[.103,.015],[.105,.17],[.081,.19],[.078,.213],[.015,.213]],16);
    w.turned('brass',brass,x,y+.196,-5.65,[[.079,0],[.087,.006],[.087,.028],[0,.028]],16);
  }
  teaSet(w,5.83,1.040,-2.99,1.18);
  teaSet(w,7.15,1.040,-3.11,.88);
  for(const x of [3.57,7.48]) {
    w.rod('brass',brass,[x,3.01,-2.82],[x,2.52,-2.82],.009);
    paperLantern(w,x,2.07,-2.82,.20);
  }
  for(const x of [4.88,6.02])w.rod('brass',brass,[x,2.99,-2.22],[x,2.66,-2.22],.011);
  w.box('wood',darkWood,5.45,2.46,-2.222,1.52,.48,.077);
  w.box('paint','#2c504b',5.45,2.46,-2.175,1.44,.404,.025);
  // Thin inlaid brass strokes spell 鏈堣尪 on a small lacquer sign.
  const glyphs=[
    [[.18,.01],[.24,.19],[.24,.91],[.79,.92],[.79,.03],[.66,.09]],
    [[.25,.61],[.78,.61]],[[.25,.36],[.78,.36]],
    [[.07,.78],[.94,.78]],[[.31,.92],[.31,.67]],[[.70,.92],[.70,.67]],
    [[.06,.42],[.30,.57],[.50,.73],[.72,.57],[.95,.45]],[[.24,.37],[.76,.37]],
    [[.50,.55],[.50,.03]],[[.38,.28],[.16,.10]],[[.62,.28],[.85,.10]]
  ];
  glyphs.forEach((line,index)=>{
    const start=index<3?4.99:5.48;
    const points=line.map(([u,v])=>[start+u*.425,2.29+v*.325,-2.152]);
    for(let i=1;i<points.length;i++) w.rod('brass','#d7bc78',points[i-1],points[i],.010);
  });
}

function paperLantern(w,x,y,z,r) {
  const h=r*2.1;
  w.turned('lantern','#e6ba7b',x,y,z,[[.52*r,0],[.79*r,.14*h],[r,.35*h],[r,.64*h],[.79*r,.86*h],[.51*r,h]],20);
  for(const f of [0,1])
    w.turned('brass','#916c43',x,y+f*h-.012,z,[[0,0],[r*.59,0],[r*.59,.026],[0,.026]],18);
  for(const f of [.19,.5,.80]){
    const rr=r*(f===.5?1.004:.875);
    w.turned('wood','#aa784b',x,y+f*h,z,[[rr,0],[rr,.008]],20);
  }
}
function teaSet(w,x,y,z,scale) {
  function vessel(key,color,dx,dy,dz,profile) {
    w.turned(key,color,x+dx*scale,y+dy*scale,z+dz*scale,profile,18,[scale,scale,scale]);
  }
  w.turned('wood','#866044',x,y,z,[[0,0],[.33,0],[.35,.013],[.35,.027],[.31,.02],[0,.02]],22,[scale,scale,scale*.74]);
  vessel('porcelain','#7faaa0',-.085,.021,0,[[.042,0],[.075,.012],[.112,.046],[.127,.098],[.115,.151],[.080,.171],[.077,.181],[.05,.181]]);
  vessel('porcelain','#88b0a2',-.085,.197,0,[[.082,0],[.057,.016],[.022,.022],[.020,.045],[.012,.053],[0,.053]]);
  const curve=(xy,radii)=>{
    for(let i=1;i<xy.length;i++){
      const sub=([dx,dy])=>[x+dx*scale,y+dy*scale,z];
      w.rod('porcelain','#88ae9f',sub(xy[i-1]),sub(xy[i]),radii[i-1]*scale);
    }
  };
  curve([[.001,.106],[.087,.147],[.123,.199],[.16,.205]],[.042,.029,.021]);
  curve([[-.172,.158],[-.231,.179],[-.261,.160],[-.265,.103],[-.235,.078],[-.185,.090]],[.014,.014,.014,.014,.014]);
  for(const [dx,dz] of [[.17,.10],[.115,-.129]]){
    vessel('porcelain',cream,dx,.024,dz,[[0,0],[.052,0],[.055,.008],[0,.009]]);
    vessel('porcelain',cream,dx,.035,dz,[[.025,0],[.030,.006],[.049,.052],[.050,.063],[.044,.065],[.041,.048],[.025,.014],[0,.013]]);
  }
}

function table(w,x,z,shade) {
  w.turned('brass','#8e7851',x,0,z,[[0,0],[.37,0],[.39,.033],[.33,.07],[.13,.12],[.072,.25],[.064,.65],[.19,.71],[0,.71]]);
  w.turned('wood',timber,x,0,z,[[0,.70],[.67,.70],[.705,.72],[.706,.77],[.685,.782],[0,.782]],36);
  for(const a of [.55,2.60,4.65]){
    const cx=x+Math.cos(a)*1.18,cz=z+Math.sin(a)*1.18;
    w.turned('paint',jade,cx,0,cz,[[0,0],[.23,0],[.24,.027],[.19,.058],[.07,.088],[.052,.34],[.16,.382],[0,.382]],16);
    w.turned('wood','#a5815a',cx,0,cz,[[0,.38],[.251,.38],[.282,.397],[.282,.435],[.269,.447],[0,.447]],20);
  }
  teaSet(w,x+.185,.784,z+.09,.82);
  // A pierced metal holder puts a little warm light at eye level on each table.
  const vx=x-.32, vz=z-.11;
  w.turned('brass',brass,vx,.783,vz,[[0,0],[.059,0],[.064,.016],[.052,.024],[0,.024]],16);
  w.turned('lantern','#ddb17a',vx,.807,vz,[[.043,0],[.046,.071],[.051,.102],[.047,.108],[.042,.102],[.038,.012]],16);
  for(const a of [0,TAU/3,TAU*2/3]){
    const dx=.048*Math.cos(a),dz=.048*Math.sin(a);
    w.rod('brass',brass,[vx+dx,.806,vz+dz],[vx+dx,.909,vz+dz],.0038);
  }
  if(!shade) return;
  const [main,accent]=shade, radius=1.57, hub=2.5;
  w.rod('wood',timber,[x,0,z],[x,2.67,z],.032);
  w.turned('brass',brass,x,2.58,z,[[0,0],[.053,0],[.043,.055],[.033,.075],[.017,.128],[0,.137]],16);
  for(let i=0;i<8;i++){
    const a=i*TAU/8,b=(i+1)*TAU/8;
    const at=(u,v)=>{
      const angle=a+(b-a)*u, corner=1-.07*Math.pow(Math.sin(Math.PI*u),2);
      const rr=.045+v*(radius*corner-.045);
      return [x+Math.cos(angle)*rr,hub+.12-.43*v*v-.075*Math.sin(Math.PI*u)*v*v,z+Math.sin(angle)*rr];
    };
    w.surface('canvas',i%2?main:accent,6,5,at,true);
    const p=at(0,0);
    for(let j=0;j<5;j++){
      const a1=at(0,j/5),b1=at(0,(j+1)/5);a1[1]-=.018;b1[1]-=.018;
      w.rod('brass',brass,a1,b1,.010);
    }
    const edge=at(.0,.57);
    w.rod('wood',timber,[x,p[1]-.42,z],[edge[0],edge[1]-.018,edge[2]],.013);
    w.surface('canvas',i%2?main:accent,6,1,(u,t)=>{
      const point=at(u,1);point[1]-=t*(.04+.088*Math.sin(Math.PI*u));return point;
    });
  }
}
function pumpkin(w,x,z,size,turn=0){
  for(let i=0;i<10;i++){
    const a=turn+i*TAU/10;
    w.turned('paint',i%2?'#ad693f':'#b67448',x+.27*size*Math.cos(a),.022,z+.27*size*Math.sin(a),
      [[0,0],[.19,.04],[.255,.14],[.263,.23],[.203,.33],[0,.37]],14,[size,size,size]);
  }
  w.turned('wood',darkWood,x,.34*size,z,[[.052,0],[.043,.082],[.026,.13],[0,.13]],9,[size,size,size]);
  for(const dx of [-.108,.108]){
    w.turned('lantern','#eda05a',x+dx*size,.24*size,z+.508*size,
      [[0,0],[.024,0],[.027,.035],[.021,.046],[0,.050]],12,[size,size,size]);
  }
}
export function createGardenTea(ctx) {
  const {THREE:T,scene}=ctx, root=new T.Group();
  root.name='Moon tea courtyard';root.position.set(courtyard.x,courtyard.y,courtyard.z);
  const w=makeWorkshop(T,root);
  pave(T,w,root);
  buildPavilion(w);
  table(w,-5.00,-3.95,null);
  table(w,-5.15,3.79,['#60796b','#c0af89']);
  table(w,4.80,3.89,['#b67d5b','#dfcba4']);
  w.finish();
  const nightPumpkins=new T.Group(), dayFlowers=new T.Group();
  nightPumpkins.name='Moon tea | autumn pumpkin lanterns';
  dayFlowers.name='Moon tea | daytime table flowers';
  const nightSet=makeWorkshop(T,nightPumpkins,w.materials);
  pumpkin(nightSet,2.95,-2.80,.82,.2);pumpkin(nightSet,3.33,-2.60,.52,.5);
  nightSet.finish();
  const flowers=makeWorkshop(T,dayFlowers,w.materials);
  for(const [x0,z0] of [[-5,-3.95],[-5.15,3.79],[4.80,3.89]]){
    const x=x0-.18,z=z0+.32;
    flowers.turned('porcelain','#a4beae',x,.783,z,
      [[.043,0],[.051,.008],[.058,.07],[.049,.115],[.026,.124],[.026,.14],[.022,.141]],14);
    for(const [dx,dz,h,color] of [[-.043,.014,.236,'#f4d9aa'],[.029,-.018,.270,'#cc8a75'],[.017,.026,.211,'#f2d2a2']]){
      flowers.rod('paint','#748360',[x,.899,z],[x+dx,.783+h,z+dz],.0029);
      for(let i=0;i<5;i++){
        const a=TAU*i/5;
        flowers.turned('paint',color,x+dx+.017*Math.cos(a),.783+h,z+dz+.017*Math.sin(a),
          [[0,0],[.012,.002],[.015,.009],[.011,.014],[0,.015]],8);
      }
    }
  }
  flowers.finish();
  root.add(nightPumpkins,dayFlowers);
  const lanternLight=new T.PointLight('#ffc078',0,7.4,2);
  lanternLight.position.set(5.45,2.42,-2.82);
  root.add(lanternLight);
  function setNight(night) {
    dayFlowers.visible=!night;nightPumpkins.visible=night;
    w.materials.lantern.emissiveIntensity=night?1.08:.04;
    lanternLight.visible=night; lanternLight.intensity=night?19:0;
  }
  setNight(false);
  ctx.registerUpdate?.((time,night)=>setNight(Boolean(night)));
  root.userData.teaCourt={...courtyard,clearAisle:3,tables:3,seats:9,paperLanterns:2,tableVotives:3,dayVases:3,nightPumpkins:2};
  scene.add(root);
  return root;
}
