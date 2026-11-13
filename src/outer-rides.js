import * as THREE from 'three';
import { EXPANSION_RIDES } from './expansion-rules.js';

const TAU = Math.PI * 2;
const upAxis = new THREE.Vector3(0, 1, 0);
const mod = n => ((n % 1) + 1) % 1;

// Three additional rigs use the same world clock and world-space seat contract.
export function addOuterRides({root,mat,materials,box,cylinder,sphere,beam,ring,platform,sign,glow,collider,attraction,animated,V}) {
  const hooks = {}, starts = {};
  const begin = id => { starts[id] = new Set(root.children); };
  const pale = glow('#83eac6'), amber = glow('#fbd193');
  const purple = mat('#65567d'), copper = mat('#b48b53'), steel = mat('#466d72');
  function makeRig(name) { const group = new THREE.Group(); group.name = name; root.add(group); return group; }
  function anchor(id, index, parent, x, y, z, yaw = 0) {
    const seat = new THREE.Object3D(); seat.name = `ride-seat-${id}-${index}`; seat.position.set(x,y,z); seat.rotation.y = yaw; parent.add(seat);
    box(.68,.17,.64,materials.cream,x,y-.09,z,parent).rotation.y=yaw;
    const back=box(.68,.55,.11,purple,x+Math.sin(yaw)*.31,y+.23,z+Math.cos(yaw)*.31,parent);back.rotation.y=yaw;
    return seat;
  }
  function frame(position, direction, roll = 0) {
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, position.clone().add(direction),upAxis));
    if(roll)quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(0,0,1),roll));
    return {position,quaternion};
  }
  function pose(seat, {position,quaternion}) {
    const q=quaternion.clone().multiply(seat.quaternion), p=seat.position.clone().applyQuaternion(quaternion).add(position);
    return {position:p,target:V(0,0,-9).applyQuaternion(q).add(p),up:V(0,1,0).applyQuaternion(q)};
  }
  function register(id, rigFrames, seats, frameAt) {
    const def=EXPANSION_RIDES[id],{x,z}=def.position,b=def.boarding;
    animated.push({id,update:t=>rigFrames.forEach((rig,i)=>{const f=frameAt(i,t);rig.position.copy(f.position);rig.quaternion.copy(f.quaternion);})});
    attraction(id,def.name,'ride',x,z,[b.x,b.y,b.z],def.seats,(index,t)=>{const s=seats[index];return pose(s.node,frameAt(s.rig,t));},def.period);
    sign(def.name,5.5,b.x,3.6,b.z-1.7);
    const staticLegacy = new THREE.Group(); staticLegacy.name = `legacy-expanded-${id}-static`;
    for (const object of [...root.children]) if (!starts[id].has(object) && !rigFrames.includes(object)) staticLegacy.add(object);
    root.add(staticLegacy);
    hooks[id] = { staticLegacy, movers: id === 'saucer' ? {body:rigFrames[0]} : id === 'train' ? {coaches:rigFrames} : {boat:rigFrames[0]} };
  }

  // A tilting, rising disc. Riders face out so the park moves around their seats.
  {
    const id='saucer',{x,z}=EXPANSION_RIDES[id].position;
    begin(id);
    platform(x,z,10.3);
    cylinder(1.5,2.4,3.4,steel,x,1.6,z,root,16);
    ring(2.2,.13,copper,x,.4,z,root,true);
    const ship=makeRig('moon-saucer');
    cylinder(6.5,5.9,.48,purple,0,0,0,ship,32);
    cylinder(5.8,6.25,.22,materials.iron,0,.33,0,ship,32);
    ring(6.46,.095,pale,0,.15,0,ship,true);
    ring(5.2,.09,copper,0,.52,0,ship,true);
    const dome=sphere(1.75,steel,0,1.15,0,ship);dome.scale.y=.72;
    sphere(.36,amber,0,2.56,0,ship);
    const seats=[];
    for(let i=0;i<8;i++){
      const a=i/8*TAU, sx=Math.cos(a), sz=Math.sin(a), yaw=Math.atan2(-sx,-sz);
      seats.push({rig:0,node:anchor(id,i,ship,sx*4.55,.72,sz*4.55,yaw)});
      sphere(.16,i%2?amber:pale,sx*6.45,.24,sz*6.45,ship);
      const side=V(-sz,0,sx);
      beam(V(sx*5.38+side.x*.44,.78,sz*5.38+side.z*.44),V(sx*5.38-side.x*.44,.78,sz*5.38-side.z*.44),.065,copper,ship);
    }
    register(id,[ship],seats,(_,t)=>{
      const lift=Math.pow(Math.max(0,Math.sin(Math.PI*mod(t))),1.25);
      return {position:V(x,1.72+6.3*lift,z),quaternion:new THREE.Quaternion().setFromEuler(new THREE.Euler(.22*lift*Math.sin(TAU*t*2),TAU*t*2,.25*lift*Math.sin(TAU*t*3),'YXZ'))};
    });
    collider(x,z,4,4);
  }

  // Each coach follows the track independently, keeping a real train spacing in curves.
  {
    const id='train',{x,z}=EXPANSION_RIDES[id].position, rx=16.3, rz=12.4;
    begin(id);
    ring(rx,.085,materials.iron,x,.16,z,root,true).scale.y=rz/rx;
    ring(rx-1.35,.085,copper,x,.16,z,root,true).scale.y=(rz-1.35)/(rx-1.35);
    for(let i=0;i<28;i++){
      const a=TAU*i/28;
      box(1.9,.13,.26,materials.wood,x+Math.cos(a)*(rx-.66),.07,z+Math.sin(a)*(rz-.66)).rotation.y=-a;
    }
    box(9,.2,3.2,materials.wood,x+1,.1,z+rz+1.5);
    for(let i=0;i<9;i++){
      const a=TAU*i/9, px=x+Math.cos(a)*9.5,pz=z+Math.sin(a)*6.7;
      cylinder(.17,.23,3.4,materials.trunk,px,1.7,pz,root,6);
      cylinder(0,1.8,4.6,materials.leaf,px,4.3,pz,root,7);
      if(i%3===0)sphere(.18,pale,px+.8,1.2,pz);
    }
    const coaches=[],seats=[];
    for(let car=0;car<3;car++){
      const rig=makeRig(`forest-train-coach-${car}`);coaches.push(rig);
      box(2.3,.35,3.5,car===0?materials.teal:purple,0,.23,0,rig);
      box(2.2,.18,3.4,copper,0,.49,0,rig);
      for(const side of [-1,1]){
        box(.12,.55,3.28,materials.dark,side*1.1,.76,0,rig);
        for(const zz of [-1.12,1.12])cylinder(.33,.33,.18,materials.black,side*1.13,-.04,zz,rig,10).rotation.z=Math.PI/2;
      }
      if(car===0){
        const boiler=cylinder(.52,.56,1.05,steel,0,.94,-1.21,rig,12);boiler.rotation.x=Math.PI/2;
        cylinder(.16,.23,.62,materials.iron,0,1.58,-1.38,rig,9);
        sphere(.23,amber,0,1,-1.79,rig);
      }else{
        for(const xx of [-1,1])for(const zz of [-1.23,1.23])box(.09,1.52,.09,copper,xx,1.43,zz,rig);
        box(2.28,.16,2.98,purple,0,2.19,0,rig);
      }
      for(let side=0;side<2;side++)seats.push({rig:car,node:anchor(id,car*2+side,rig,side?.53:-.53,.78,.45)});
      box(.22,.15,.66,materials.iron,0,.22,1.92,rig);
    }
    register(id,coaches,seats,(i,t)=>{
      const a=(mod(t-i*.052)+.25)*TAU;
      return frame(V(x+Math.cos(a)*rx,.38,z+Math.sin(a)*rz),V(-Math.sin(a)*rx,0,Math.cos(a)*rz));
    });
    collider(x,z,16,11);
  }

  // A low water chute with a slow lift, then a visibly descending curved section.
  {
    const id='raft',{x,z}=EXPANSION_RIDES[id].position;
    begin(id);
    const path=new THREE.CatmullRomCurve3([V(x,.36,z+12),V(x+10,1.1,z+9),V(x+14,4.4,z+1),V(x+10,5.3,z-8),V(x,2.65,z-12),V(x-9,1.05,z-8),V(x-13,.38,z),V(x-9,.34,z+9)],true,'centripetal');
    const positions=[],indices=[],left=[],right=[];
    for(let i=0;i<=100;i++){
      const u=i/100,p=path.getPointAt(u),t=path.getTangentAt(u),side=V(t.z,0,-t.x).normalize().multiplyScalar(1.88);
      const a=p.clone().sub(side),b=p.clone().add(side);
      positions.push(...a.toArray(),...b.toArray());left.push(a.clone().add(V(0,.16,0)));right.push(b.clone().add(V(0,.16,0)));
      if(i<100){const k=i*2;indices.push(k,k+2,k+1,k+1,k+2,k+3);}
      if(i%7===0&&p.y>.7)cylinder(.14,.21,p.y,materials.iron,p.x,p.y/2,p.z,root,6);
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
    const water=mat('#4c91a0',{emissive:'#286a76',emissiveIntensity:.28,roughness:.25,side:THREE.DoubleSide});
    const channel=new THREE.Mesh(geometry,water);channel.name='starlight-flume-channel';root.add(channel);
    for(const points of [left,right])root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.slice(0,-1),true),100,.14,5,true),steel));
    box(8,.25,3.2,materials.wood,x,.12,z+13.5);
    for(let i=0;i<5;i++){
      const a=TAU*i/5,rock=sphere(1.2,materials.stone,x+Math.cos(a)*4,.65,z+Math.sin(a)*4);rock.scale.set(1.35,.85,1);
      sphere(.17,i%2?amber:pale,x+Math.cos(a)*4,1.85,z+Math.sin(a)*4);
    }
    const boat=makeRig('starlight-flume-raft');
    cylinder(1.37,1.05,.36,materials.wood,0,.19,0,boat,20);
    ring(1.29,.17,purple,0,.41,0,boat,true);ring(1.32,.048,copper,0,.53,0,boat,true);
    sphere(.15,pale,0,.56,-1.23,boat);
    const seats=Array.from({length:4},(_,i)=>({rig:0,node:anchor(id,i,boat,i%2?.47:-.47,.66,i<2?-.41:.42)}));
    register(id,[boat],seats,(_,t)=>{
      const u=mod(t),p=path.getPointAt(u);p.y+=.13+.055*Math.sin(u*TAU*7);
      return frame(p,path.getTangentAt(u),.14*Math.sin(TAU*u*3));
    });
    collider(x,z,14,12);
  }
  return hooks;
}
