import * as THREE from 'three';

// Decorations stay on the original moving parents; seats and motion are unchanged.
export function decorateParkRides({root,surfaces}) {
  const cube=new THREE.BoxGeometry(1,1,1), bead=new THREE.SphereGeometry(1,8,6), tube=new THREE.TorusGeometry(1,.035,5,32);
  const glow=new THREE.MeshStandardMaterial({color:'#caa478',emissive:'#ffb66a',emissiveIntensity:.1,roughness:.5});
  const red=new THREE.MeshStandardMaterial({color:'#643645',roughness:.85}), ivory=new THREE.MeshStandardMaterial({color:'#c7b18b',roughness:.88});
  const dummy=new THREE.Object3D();
  function batch(parent,geometry,material,items,name) {
    const mesh=new THREE.InstancedMesh(geometry,material,items.length);mesh.name=name;
    items.forEach((item,i)=>{dummy.position.set(...item.p);dummy.rotation.set(...(item.r||[0,0,0]));dummy.scale.set(...(item.s||[1,1,1]));dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);});
    mesh.computeBoundingSphere();parent.add(mesh);return mesh;
  }
  function trim(parent,p,s,material=surfaces.gold){const mesh=new THREE.Mesh(cube,material);mesh.position.set(...p);mesh.scale.set(...s);parent.add(mesh);return mesh;}
  const wheel=root.getObjectByName('ferris-wheel');
  if(wheel){
    const bulbs=[],bolts=[];
    for(let i=0;i<96;i++){const a=i/96*Math.PI*2;bulbs.push({p:[Math.cos(a)*11.62,Math.sin(a)*11.62,1.02],s:[.09,.09,.09]});}
    for(let i=0;i<24;i++){const a=i/24*Math.PI*2;bolts.push({p:[Math.cos(a)*10.85,Math.sin(a)*10.85,1.02],s:[.10,.10,.06]});}
    batch(wheel,bead,glow,bulbs,'art-ferris-bulb-trace');batch(wheel,bead,surfaces.gold,bolts,'art-ferris-rivets');
    for(const radius of [2,4.8,9.7]){const rim=new THREE.Mesh(tube,surfaces.gold);rim.scale.setScalar(radius);rim.position.z=1.02;wheel.add(rim);}
  }
  for(let i=0;i<8;i++){
    const cabin=root.getObjectByName(`ferris-cabin-${i}`);if(!cabin)continue;
    const rivets=[];
    for(const side of [-1,1]){
      trim(cabin,[side*1.105,-.25,0],[.055,.08,1.82]);
      trim(cabin,[side*1.11,-.52,0],[.06,.035,1.82]);
      for(const z of [-.7,-.35,0,.35,.7])rivets.push({p:[side*1.14,-.26,z],s:[.045,.045,.045]});
    }
    batch(cabin,bead,surfaces.gold,rivets,`art-ferris-cabin-${i}-rivets`);
    const crown=new THREE.Mesh(tube,surfaces.gold);crown.scale.set(.48,.38,.48);crown.position.set(0,1.83,.98);cabin.add(crown);
    trim(cabin,[0,1.69,0],[2.65,.06,2.23]);
    const lamp=new THREE.Mesh(bead,glow);lamp.scale.setScalar(.11);lamp.position.set(0,1.89,1.02);cabin.add(lamp);
  }
  const carousel=root.getObjectByName('carousel-platform');
  if(carousel){
    const panel=new THREE.BufferGeometry();panel.setAttribute('position',new THREE.Float32BufferAttribute([0,9.22,0,7.025,6.20,0,7.025*Math.cos(Math.PI/8),6.20,7.025*Math.sin(Math.PI/8)],3));panel.computeVertexNormals();
    const panels=[[],[]],trimBulbs=[],pendants=[];
    for(let i=0;i<16;i++){const a=i/16*Math.PI*2;panels[i%2].push({p:[0,0,0],r:[0,-a,0]});for(let j=0;j<4;j++){const b=a+j/4*Math.PI/8;trimBulbs.push({p:[Math.cos(b)*6.83,5.94,Math.sin(b)*6.83],s:[.085,.085,.085]});}pendants.push({p:[Math.cos(a)*6.82,5.68,Math.sin(a)*6.82],r:[0,-a,0],s:[.17,.40,.17]});}
    red.side=ivory.side=THREE.DoubleSide;
    batch(carousel,panel,red,panels[0],'art-carousel-crimson-canopy');batch(carousel,panel,ivory,panels[1],'art-carousel-ivory-canopy');
    batch(carousel,bead,glow,trimBulbs,'art-carousel-eave-bulbs');batch(carousel,new THREE.ConeGeometry(1,1,5),surfaces.gold,pendants,'art-carousel-gold-pendants');
    // Carved mast collars and fluting create depth below the striped canopy.
    const ribs=[];for(let i=0;i<12;i++){const a=i/12*Math.PI*2;ribs.push({p:[Math.cos(a)*1.29,3.05,Math.sin(a)*1.29],s:[.075,5.4,.075]});}
    batch(carousel,cube,surfaces.gold,ribs,'art-carousel-carved-mast');
    for(const y of [.6,1,5.1,5.5]){const rim=new THREE.Mesh(tube,surfaces.gold);rim.rotation.x=Math.PI/2;rim.position.y=y;rim.scale.setScalar(1.36);carousel.add(rim);}
  }
  const hull=root.getObjectByName('pirate-hull');
  if(hull){
    const ribs=[],rivets=[];
    for(const side of [-1,1]){
      for(let x=-4.7;x<=4.8;x+=.65){ribs.push({p:[x,.57,side*2.49],s:[.08,1,.06]});for(const y of [.18,.9])rivets.push({p:[x,y,side*2.53],s:[.055,.055,.055]});}
      trim(hull,[0,.1,side*2.51],[10.6,.10,.08]);trim(hull,[0,1.12,side*2.51],[10.6,.10,.08]);
    }
    batch(hull,cube,surfaces.gold,ribs,'art-pirate-brass-ribs');batch(hull,bead,surfaces.gold,rivets,'art-pirate-hull-rivets');
    trim(hull,[0,-.34,0],[10.2,.24,.4],surfaces.wood);
  }
  for(let i=0;i<4;i++){
    const cart=root.getObjectByName(`coaster-cart-${i}`);if(!cart)continue;
    const rivets=[];for(const x of [-.92,.92])for(const z of [-.92,-.45,0,.45,.9])rivets.push({p:[x,.35,z],s:[.04,.04,.04]});
    batch(cart,bead,surfaces.gold,rivets,`art-coaster-cart-${i}-rivets`);
    for(const x of [-.49,.49]){const lamp=new THREE.Mesh(bead,glow);lamp.position.set(x,.23,-1.28);lamp.scale.set(.11,.1,.045);cart.add(lamp);}
    trim(cart,[0,-.06,-1.28],[1.91,.14,.13]);
  }
  return {update(time,night){glow.emissiveIntensity=.12+night*3.6;}};
}
