import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {BufferGeometry, Float32BufferAttribute, Line3, Matrix4, Quaternion, Vector3} from 'three';
import {MeshBVH} from '../../../src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js';
import {characterMotion,motionNames} from './character-motion.js';

// Motion assurance deliberately omits images and materials in the in-memory
// copy. The browser uses the original GLB for the visible candidate.
async function load(url,untextured=false) {
  const data=await readFile(url);
  if(!untextured)return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
  const end=20+data.readUInt32LE(12);
  const json=JSON.parse(data.toString('utf8',20,end));
  delete json.images;
  delete json.textures;
  delete json.materials;
  for(const mesh of json.meshes)for(const primitive of mesh.primitives)delete primitive.material;
  const record=Buffer.from(JSON.stringify(json));
  const padded=Buffer.concat([record,Buffer.alloc((4-record.length%4)%4,32)]);
  const head=Buffer.from(data.subarray(0,20));
  head.writeUInt32LE(head.length+padded.length+data.length-end,8);
  head.writeUInt32LE(padded.length,12);
  const copy=Buffer.concat([head,padded,data.subarray(end)]);
  return new GLTFLoader().parseAsync(copy.buffer.slice(copy.byteOffset,copy.byteOffset+copy.length),'');
}
const driver=await load(new URL('./character-motion-driver.glb',import.meta.url));
const url=new URL(process.argv[2],new URL('./',import.meta.url));
const {scene:model}=await load(url,true);
let bindings={};
try{
  bindings=JSON.parse(await readFile(new URL(url.pathname.split('/').pop().replace(/\.glb$/,'-morph-report.json'),url),'utf8')).boneOffsets??{};
}catch(error){
  if(error.code!=='ENOENT')throw error;
}
const liftFlag=process.argv.find(arg=>arg.startsWith('--lift-garment-mm='));
const garmentLift=liftFlag?Number(liftFlag.split('=')[1])*.001:0;
if(garmentLift){
  model.traverse(node=>{
    if(!node.isSkinnedMesh||!/cloth.*(?:suit|shirt)/i.test(node.name))return;
    const {position,normal}=node.geometry.attributes;
    for(let i=0;i<position.count;i++){
      position.setXYZ(i,position.getX(i)+normal.getX(i)*garmentLift,
        position.getY(i)+normal.getY(i)*garmentLift,position.getZ(i)+normal.getZ(i)*garmentLift);
    }
  });
}
const motion=characterMotion(model,driver),point=new Vector3();
const positions=['pelvis','head','upperarm_l','lowerarm_l','hand_l','hand_r','thigh_l','calf_l','foot_l','foot_r','ball_l','ball_r'];
const p=(name)=>model.getObjectByName(name).getWorldPosition(point).toArray().map(x=>Math.round(x*1000)/1000);
const low=new Vector3();
const shoe=[];
model.traverse(node=>{
  if(node.isSkinnedMesh&&/shoe/i.test(node.name))shoe.push(node);
});
const footFloor=()=>{
  let y=Infinity;
  for(const mesh of shoe)for(let i=0;i<mesh.geometry.getAttribute('position').count;i++){
    mesh.getVertexPosition(i,low).applyMatrix4(mesh.matrixWorld);
    y=Math.min(y,low.y);
  }
  return Math.round(y*1000)/1000;
};
motion.reset();
const rootQuat=model.getWorldQuaternion(new Quaternion());
const viewport={
  rotation:rootQuat.toArray(),
  eyeAxes:model.getObjectByName('eye_l')?.parent.getWorldQuaternion(new Quaternion()).toArray(),
  feet:footFloor(),positions:Object.fromEntries(positions.map(name=>[name,p(name)]))
};
const clips={};
for(const name of motionNames){
  clips[name]=[0,.15,.3,.45,.6,.75,1].map(t=>{
    motion.pose(name,t,{autoBlink:false});
    return {t,floor:footFloor(),positions:Object.fromEntries(positions.map(name=>[name,p(name)]))};
  });
}


const body=[],garments=[];
model.traverse(node=>{
  if(!node.isSkinnedMesh)return;
  if(/(?:^|_)body(?:$|_)|^base\b|^skin\b/i.test(node.name))body.push(node);
  if(/cloth|shirt|suit|shoe/i.test(node.name))garments.push(node);
});
const meshNames=()=>{
  const names=[];
  model.traverse(node=>{if(node.isSkinnedMesh)names.push(node.name);});
  return names;
};
const millimeters=x=>Math.round(x*100000)/100;

function bindBoundaries(mesh) {
  const edges=new Map(),pos=mesh.geometry.attributes.position,a=new Vector3(),b=new Vector3();
  const index=mesh.geometry.index;
  const at=i=>index?.getX(i)??i;
  const candidate=(x,y)=>{
    const first=a.fromBufferAttribute(pos,x).toArray().map(v=>Math.round(v*10000)).join(',');
    const second=b.fromBufferAttribute(pos,y).toArray().map(v=>Math.round(v*10000)).join(',');
    const key=[first,second].sort().join('|');
    if(!edges.has(key))edges.set(key,{x,y,count:0});
    edges.get(key).count++;
  };
  for(let i=0;i<(index?.count??pos.count);i+=3){
    const [x,y,z]=[i,i+1,i+2].map(at);
    candidate(x,y);candidate(y,z);candidate(z,x);
  }
  return [...edges.values()].filter(edge=>edge.count===1);
}
function bake(mesh) {
  const old=mesh.geometry;
  const positions=new Float32Array(old.attributes.position.count*3);
  for(let i=0;i<positions.length/3;i++){
    mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
    point.toArray(positions,3*i);
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  if(old.index)geo.setIndex(old.index.clone());
  return geo;
}

const garmentChecks=[];
const actorMeshes=[];
model.traverse(node=>{if(node.isSkinnedMesh)actorMeshes.push(node);});
function sampleVertices(){
  return actorMeshes.flatMap(mesh=>[
    0,Math.floor(mesh.geometry.attributes.position.count*.25),Math.floor(mesh.geometry.attributes.position.count*.75)
  ].map(i=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld)));
}
function maxMovement(first,second){
  return millimeters(Math.max(...first.map((point,i)=>point.distanceTo(second[i]))));
}
function combineOffsets(values){
  const result={};
  for(const [key,value] of Object.entries(values)){
    const target='shape_'+key+'_'+(value<0?'minus':'plus');
    for(const [name,offset] of Object.entries(bindings[target]??{})){
      result[name]??=[0,0,0];
      for(let i=0;i<3;i++)result[name][i]+=Math.abs(value)*offset[i];
    }
  }
  return result;
}
const anchorTests={};
const sampleOffsets=combineOffsets({height:.57,legLength:.49,eyeSpacing:.62});
if(Object.keys(sampleOffsets).length){
  motion.reset();
  const neutralSkin=sampleVertices(),hip=p('pelvis');
  motion.setRigOffsets(sampleOffsets);
  anchorTests.sampleCount=neutralSkin.length;
  anchorTests.maxNeutralSkinDriftMm=maxMovement(neutralSkin,sampleVertices());
  anchorTests.requestedOffsetsM=sampleOffsets;
  anchorTests.neutralPelvisBeforeM=hip;
  anchorTests.neutralPelvisAfterM=p('pelvis');
  motion.setRigOffsets();
  anchorTests.maxNeutralSkinAfterResetMm=maxMovement(neutralSkin,sampleVertices());
}
function faceValues(){
  const result={};
  for(const mesh of actorMeshes){
    for(const [name,index] of Object.entries(mesh.morphTargetDictionary??{})){
      if(!name.startsWith('expr_'))continue;
      result[name]??=[];result[name].push(mesh.morphTargetInfluences[index]);
    }
  }
  return result;
}
motion.pose('idle',.3,{autoBlink:false});
const eyeBones=['eye_l','eye_r'].map(name=>model.getObjectByName(name)).filter(Boolean);
const eyeNeutral=eyeBones.map(bone=>bone.quaternion.clone());
motion.pose('idle',.3,{gazeX:1,blinkLeft:.9,blinkRight:.25,brow:.6,smile:.5,autoBlink:false});
const faceTest={nativeWeights:faceValues(),eyeYawDegrees:eyeBones.map((eye,i)=>eye.quaternion.angleTo(eyeNeutral[i])*180/Math.PI)};
if(process.argv.includes('--garments')){
  if(!body.length||!garments.length)throw new Error('Missing native body/clothing nodes: '+meshNames().join(', '));
  const boundaries=new Map(garments.map(node=>[node,bindBoundaries(node)]));
  const relative=new Matrix4(),intersection=new Line3(),seam=new Line3(),nearest=new Vector3(),midpoint=new Vector3();
  const profiles={
    default:{},
    broad_upper:{weight:.70,muscle:.65,shoulders:.78,chest:.66,upperArms:.62,forearms:.51},
    broad_lower:{height:-.52,weight:.67,legLength:-.54,hips:.74,waist:.67,thighs:.71,calves:.57},
    tall_lean:{height:.61,weight:-.61,legLength:.66,armLength:.58,waist:-.59,shoulders:-.50},
  };
  const limits=[['idle',.3],['walk',.25],['walk',.65],['run',.15],['run',.4],['jump',.35],['jump',.66],
    ['crouch',.6],['wave',.45],['hold',.75],['broom',.55],['ride',.78],['cast',.33],['hit',.12]];
  for(const [profile,values] of Object.entries(profiles)){
    model.traverse(node=>{
      for(const [name,index] of Object.entries(node.morphTargetDictionary??{})){
        const match=name.match(/^shape_(.+)_(minus|plus)$/);
        if(!match)continue;
        const [,key,sign]=match;
        node.morphTargetInfluences[index]=Math.max(0,(values[key]??0)*(sign==='plus'?1:-1));
      }
    });
    motion.setRigOffsets(combineOffsets(values));
    for(const [motionName,time] of limits){
      motion.pose(motionName,time,{autoBlink:false});
      for(const surface of body){
        const skin=bake(surface),skinBvh=new MeshBVH(skin,{indirect:true});
        for(const cloth of garments){
          const fabric=bake(cloth),fabricBvh=new MeshBVH(fabric,{indirect:true}),pos=fabric.attributes.position;
          const report={profile,motion:motionName,time,footFloor:footFloor(),skin:surface.name,garment:cloth.name,
            nearHemSegments:0,interiorSegments:0,longestInteriorSegmentMm:0,locations:[]};
          skinBvh.bvhcast(fabricBvh,relative,{intersectsTriangles:(skinTriangle,fabricTriangle)=>{
            if(!skinTriangle.intersectsTriangle(fabricTriangle,intersection,true)||intersection.distanceSq()<.00000025)return false;
            intersection.getCenter(midpoint);
            const nearBoundary=boundaries.get(cloth).some(({x,y})=>{
              seam.start.fromBufferAttribute(pos,x);seam.end.fromBufferAttribute(pos,y);
              return seam.closestPointToPoint(midpoint,true,nearest).distanceToSquared(midpoint)<.015**2;
            });
            if(nearBoundary){
              report.nearHemSegments++;
            }else{
              report.interiorSegments++;
              const length=millimeters(intersection.distance());
              report.longestInteriorSegmentMm=Math.max(length,report.longestInteriorSegmentMm);
              if(report.locations.length<5)report.locations.push(midpoint.toArray().map(millimeters));
            }
            return false;
          }});
          garmentChecks.push(report);
          fabric.dispose();
        }
        skin.dispose();
      }
    }
  }
}

const fingerprint=createHash('sha256').update(await readFile(url)).digest('hex');
console.log(JSON.stringify({asset:url.pathname,sha256:fingerprint,features:motion.features,meshNames:meshNames(),anchorTests,faceTest,
  method:'Native morph plus CPU skinning, exact posed triangle intersections over 0.5 mm, near hems within 15 mm of welded boundary. Coordinates and lengths in millimeters; segments describe surface crossings, not penetration distance.',
  viewport,clips,garmentLift,garmentChecks},null,2));
