import {Quaternion,Vector3} from 'three';

export function createDayVisitorHandVolumeUpdate(model){
 const arms=model.getObjectByName('VisitorArms'),entries=arms?.userData.visitor_joint_supports;
 if(!entries)return null;
 const {bones,boneInverses}=arms.skeleton;
 const indices=new Map(bones.map((bone,index)=>[bone.name,index]));
 const vectors=[new Vector3(),new Vector3()];
 function bindRotation(index){
  const local=boneInverses[index].clone().invert(),parent=indices.get(bones[index].parent?.name);
  if(parent!==undefined)local.premultiply(boneInverses[parent]);
  const rotation=new Quaternion();
  local.decompose(vectors[0],rotation,vectors[1]);
  return rotation;
 }
 const supports=(typeof entries==='string'?JSON.parse(entries):entries).map(([name,source,fraction])=>{
  const index=indices.get(name),driverIndex=indices.get(source),bone=bones[index],driver=bones[driverIndex];
  if(!bone||!driver||bone.parent!==driver.parent||!Number.isFinite(fraction)||fraction<0||fraction>1)
   throw new Error('日间游客体积支撑关节无效 '+name);
  return {bone,driver,fraction,reference:bindRotation(driverIndex).invert(),rest:bindRotation(index)};
 });
 const delta=new Quaternion(),part=new Quaternion();
 return ()=>{
  for(const {bone,driver,reference,rest,fraction} of supports){
   delta.copy(reference).multiply(driver.quaternion).normalize();
   part.identity().slerp(delta,fraction);
   bone.quaternion.copy(rest).multiply(part);
  }
 };
}
