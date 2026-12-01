import * as T from 'three';
import { setForumDressingClearance } from './forum-clearance.js';
import { prepareAtelierInterior } from './atelier-interior.js';

const parts = '/assets/world-v1/main-park-v5/architecture/';
const festival = '/assets/world-v1/main-park-v5/festival/';

export async function createArchitecture({scene, night, load, registerUpdate}) {
  const [gate, bed, boulevard, room, fittings, shopfront, dressing, boss, gardens] = await Promise.all([
    load(parts + 'eclipse-gate.glb'), load(parts + 'flowerbed.glb'),
    load(parts + 'boulevard.glb'), load(parts + 'atelier-front-v6.glb'), load(parts + 'atelier-interior-v6.glb'),
    load(parts + 'atelier-front-dressing-v6.glb'),
    load(festival + 'seasonal-decor.glb'), load(festival + 'court-hero.glb'),
    load(parts + 'court-gardens.glb'),
  ]);
  setForumDressingClearance(dressing,scene);
  // Align the new gate recess, garden and atelier to the S13 survey, in metres.
  const gateYScale = (18.6 - 4.064) / (22.5 - 4.064);
  gate.scale.y = gateYScale;
  gate.position.set(-.23, 4.064 * (1 - gateYScale), 5.38);
  for (const child of [...gate.children]) {
    if (child.userData.season === 'night') gate.remove(child);
  }
  const eclipse = new T.Group();
  eclipse.name = 'S01 · 月蚀环';
  eclipse.position.set(0, 18.6, 29.4);
  const brass = new T.MeshStandardMaterial({color:0xc5a56f,metalness:.66,roughness:.3});
  const gold = new T.MeshStandardMaterial({color:0xd1a26a,metalness:.47,roughness:.28,
    emissive:0xffb46a,emissiveIntensity:0});
  const rim = new T.Mesh(new T.TorusGeometry(2.96,.24,14,96,Math.PI*5/3),brass);
  rim.rotation.z = Math.PI*2/3;
  const wick = new T.Mesh(new T.TorusGeometry(2.78,.07,10,96,Math.PI*5/3),gold);
  wick.rotation.z = rim.rotation.z; wick.position.z = .18;
  eclipse.add(rim,wick);
  const reveal = new T.CylinderGeometry(2.68,2.68,7.4,96,1,true).rotateX(Math.PI/2);
  const wall=reveal.attributes.position, slope=(18.6-6.264)/(64-29.4);
  for(let i=0;i<wall.count;i++){
    const depth=3.7-wall.getZ(i);
    wall.setY(i,wall.getY(i)+depth*slope);
  }
  reveal.computeVertexNormals();
  const throat = new T.Mesh(reveal,
    new T.MeshStandardMaterial({color:0x826e56,roughness:.78,side:T.DoubleSide}));
  throat.position.z=-3.8;eclipse.add(throat);
  const disk = new T.Mesh(new T.CylinderGeometry(2.74,2.74,.16,90),
    new T.MeshStandardMaterial({color:0x121a28,roughness:.53,metalness:.43}));
  disk.rotation.x = Math.PI/2; disk.position.z=-.02; eclipse.add(disk);
  const sliver = new T.Shape();
  sliver.moveTo(-2.25,-.32);
  sliver.bezierCurveTo(-1.60,-2.95,1.75,-3.15,2.16,.1);
  sliver.bezierCurveTo(1.14,-1.94,-.93,-2.09,-2.25,-.32);
  const crescent=new T.Mesh(new T.ExtrudeGeometry(sliver,{depth:.035,bevelEnabled:false,curveSegments:36}),gold);
  crescent.position.z=.096;eclipse.add(crescent);
  bed.position.z = 4;
  room.position.set(28,4.064,46);
  boss.position.set(0,5.658,-197);
  // Recessed stage lights reveal the gold armour at visitor eye level.
  // The nearer fixture illuminates the face; the rear grazes the cape.
  const bezel=new T.MeshStandardMaterial({color:0x433c34,metalness:.67,roughness:.44});
  const body=new T.CylinderGeometry(.13,.16,.12,12);
  const glass=new T.CircleGeometry(.105,12);
  for(const [x,z,tint,intensity,aimY] of [[-1.85,-194.75,0xffc58a,135,10.0],[1.65,-198.9,0xb6a7e6,78,9.6]]){
    const base=new T.Mesh(body,bezel);base.position.set(x,4.579,z);scene.add(base);
    const lens=new T.Mesh(glass,new T.MeshBasicMaterial({color:new T.Color(tint).multiplyScalar(2.4)}));
    lens.rotation.x=-Math.PI/2;lens.position.set(x,4.641,z);night.add(lens);
    const lamp=new T.SpotLight(tint,intensity,11,.51,.76,2);
    lamp.position.set(x,4.65,z);lamp.target.position.set(0,aimY,-197);
    night.add(lamp,lamp.target);
  }
  // The flowerbed imp and the motionless centrepiece are authored landmarks.
  // There is deliberately no character registry or population manager in this scene.
  const dayNodes = [], nightNodes = [], glow = new Map();
  for (const set of [gate,bed,boulevard,room,fittings,shopfront,dressing,boss,gardens]) {
    set.traverse(node => {
      const mode = node.userData.season || node.userData.mode;
      if (mode === 'day') dayNodes.push(node);
      if (mode === 'night') nightNodes.push(node);
      if (!node.isMesh) return;
      node.castShadow = true; node.receiveShadow = true;
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        if (m.userData.night_glow) glow.set(m,m.userData.night_emissive_strength ?? 2.2);
      }
    });
  }
  // The original festival module used a zero-metre staging water plane.
  // Its instanced floating lanterns use world-space translations.
  for(const sector of ['Fete_night_0_3','Fete_night_-1_3']){
    const afloat=dressing.getObjectByName(sector);
    if(afloat)afloat.position.y+=3.2;
  }
  scene.add(gate,eclipse,bed,boulevard,room,fittings,shopfront,dressing,boss,gardens);
  prepareAtelierInterior({THREE:T,scene,registerUpdate}, fittings);
  let last;
  registerUpdate((seconds,isNight) => {
    if (last === isNight) return;
    last=isNight;
    for (const node of dayNodes) node.visible = !isNight;
    for (const node of nightNodes) node.visible = isNight;
    for (const [m,power] of glow) m.emissiveIntensity = isNight ? power : 0;
    gold.emissiveIntensity = isNight ? 3.8 : 0;
    disk.visible = isNight;crescent.visible=isNight;
  });
}
