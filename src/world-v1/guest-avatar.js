import {AnimationMixer,Box3,BufferGeometry,Group,Matrix4,Object3D,PropertyBinding,Quaternion,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {loadModelWithRetry} from './asset-retry.js';
import {ENTRANCE_EXHIBIT_DIR} from './entrance-exhibit-layout.js';
import {captureHumanoidDriverRest,createHumanoidPoseBridge} from './humanoid-pose.js';
import {createTwoBoneIK} from './humanoid-ik.js';
import {releasePreparedModelParser} from './model-lifetime.js';
import {GUEST_MODELS,WARDROBE_GUESTS} from './wardrobe-guests.js';
import {wardrobeMascotScale,createWardrobeMascotPose} from './wardrobe-mascot-pose.js';
import {createRepairPose} from './member-repair-pose.js';
export {GUEST_MODELS} from './wardrobe-guests.js';
const poBones=['Hips','Spine','Chest','Neck','Head'].map(name=>[name,name]);
const gojoBones=poBones.map(([name])=>[name,name.toLowerCase()]);
for(const [s,prefix] of [['L','Left'],['R','Right']])for(const [a,b] of [['Shoulder','Shoulder'],['UpperArm','UpperArm'],['ForeArm','LowerArm'],['Hand','Hand'],
 ['Thigh','UpperLeg'],['Shin','LowerLeg'],['Foot','Foot'],['Toe','ToeBase']])poBones.push([a+'_'+s,prefix+b]);
for(const s of ['L','R']){
 for(const [a,b] of [['Shoulder','shoulder'],['UpperArm','upper_arm'],['ForeArm','forearm'],['Hand','hand'],['Thigh','thigh'],['Shin','shin'],['Foot','foot'],['Toe','toe']])gojoBones.push([a+'_'+s,b+s]);
 for(const digit of ['Index','Middle','Pinky','Ring','Thumb'])for(const [k,suffix] of ['','Mid','Tip'].entries()){
  if(digit==='Thumb'&&k===2)continue;
  gojoBones.push([digit+suffix+'_'+s,(digit==='Thumb'?'thumb':'f_'+digit.toLowerCase())+'_0'+(k+1)+s]);
 }
}
const assets=new Map(),armGeometry=new WeakMap(),loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const unitScale=new Vector3(1,1,1),weaponViewGeometry=new WeakMap();
function dottedBones(fairy){
 const pairs=poBones.slice(0,5).map(([name])=>[name,name.toLowerCase()]);
 for(const side of ['L','R']){
  for(const [key,target] of [['Shoulder','shoulder'],['UpperArm',fairy?'upperarm':'upper_arm'],['ForeArm','forearm'],['Hand','hand'],['Thigh','thigh'],['Shin','shin'],['Foot','foot']])pairs.push([key+'_'+side,target+'.'+side]);
  if(!fairy)pairs.push(['Toe_'+side,'toe.'+side]);
 }
 return pairs;
}
const dottedHumanBones=dottedBones(false),fairyBones=dottedBones(true);
const gojoFinger=/^(?:Index|Middle|Pinky|Ring|Thumb)(?:Mid|Tip)?_[LR]$/;
function prepareAsset(scene,animations){
 const box=new Box3().setFromObject(scene,true);
 if(box.isEmpty()||box.max.y<=box.min.y)throw Error('角色缺少可见网格');
 return {scene,animations,height:box.max.y-box.min.y,floor:box.min.y};
}
function loadAsset(id,{firstPerson=false}={}){
 const viewFile=firstPerson&&WARDROBE_GUESTS[id].firstPersonFile;
 const file=viewFile||GUEST_MODELS[id];
 if(!assets.has(file)){
  const url=new URL('../../'+ENTRANCE_EXHIBIT_DIR+file,import.meta.url).href;
  assets.set(file,loadModelWithRetry(loader,url).then(async gltf=>{
   let asset;
   if(viewFile){
    const base=await loadAsset(id);
    asset={...base,scene:gltf.scene,animations:gltf.animations};
   }else asset=prepareAsset(gltf.scene,gltf.animations);
   releasePreparedModelParser(gltf);
   return asset;
  }).catch(error=>{assets.delete(file);throw error;}));
 }
 return assets.get(file);
}
// The full held weapon remains visible on the world model. The close
// camera excludes the distal head, which can otherwise fill the lens.
function trimHeldWeaponView(geometry){
 if(weaponViewGeometry.has(geometry))return weaponViewGeometry.get(geometry);
 const source=geometry.attributes.position,index=geometry.index,keep=[];
 const box=new Box3().makeEmpty(),v=new Vector3();
 for(let i=0;i<index.count;i++)box.expandByPoint(v.fromBufferAttribute(source,index.getX(i)));
 const minX=box.min.x+(box.max.x-box.min.x)*.275;
 const minY=box.min.y+(box.max.y-box.min.y)*.32;
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
  if([a,b,c].some(j=>source.getX(j)<minX||source.getY(j)<minY))continue;
  keep.push(a,b,c);
 }
 const mesh=new BufferGeometry();
 for(const [key,attr] of Object.entries(geometry.attributes))mesh.setAttribute(key,attr);
 mesh.setIndex(keep);weaponViewGeometry.set(geometry,mesh);return mesh;
}

// Each source has one material per skinned primitive. Reuse vertex buffers,
// skinning weights and artwork, filtering only triangles in the first-person view.
function isolateArms(mesh){
 const g=mesh.geometry;
 if(armGeometry.has(g))return armGeometry.get(g);
 const index=g.index,joints=g.attributes.skinIndex,weights=g.attributes.skinWeight;
 const arm=mesh.skeleton.bones.map(b=>/^(Left|Right)(UpperArm|LowerArm|Hand)$|^(upper_?arm|forearm|hand|f_\w+_\d+|thumb_\d+)\.?[LR]$/.test(b.name));
 const include=new Uint8Array(joints.count),triangles=[];
 for(let v=0;v<include.length;v++){
  let sum=0;for(let k=0;k<4;k++)if(arm[joints.getComponent(v,k)])sum+=weights.getComponent(v,k);
  include[v]=sum>=.56;
 }
 const count=index?.count??include.length;
 for(let j=0;j<count;j+=3){
  const a=index?index.getX(j):j,b=index?index.getX(j+1):j+1,c=index?index.getX(j+2):j+2;
  if(include[a]&&include[b]&&include[c])triangles.push(a,b,c);
 }
 let result=null;
 if(triangles.length){
  result=new BufferGeometry();for(const [key,attribute] of Object.entries(g.attributes))result.setAttribute(key,attribute);
  result.setIndex(triangles);
 }
 armGeometry.set(g,result);return result;
}

// A scanned figure can arrive with crossed legs or a hand already raised.
// Align the actual skin's limb segments once before the pose bridge records
// its neutral frame. Preserve the original offsets, proportions and inverse binds.
function alignRestLimbs(root, bones, sources, rest, preserveArms) {
 const origin=new Vector3(),direction=new Vector3(),desired=new Vector3();
 const rootRotation=root.getWorldQuaternion(new Quaternion()),delta=new Quaternion(),parentInverse=new Quaternion();
 for(const side of ['L','R'])for(const [start,end] of [['UpperArm','ForeArm'],['ForeArm','Hand'],['Thigh','Shin'],['Shin','Foot']]){
  if(preserveArms&&end!=='Shin'&&end!=='Foot')continue;
  const a=start+'_'+side,b=end+'_'+side,joint=bones[a];
  joint.getWorldPosition(origin);bones[b].getWorldPosition(direction).sub(origin).normalize();
  origin.setFromMatrixPosition(rest.get(sources[a]));
  desired.setFromMatrixPosition(rest.get(sources[b])).sub(origin).normalize().applyQuaternion(rootRotation);
  delta.setFromUnitVectors(direction,desired);
  joint.parent.getWorldQuaternion(parentInverse).invert();
  joint.quaternion.premultiply(parentInverse.clone().multiply(delta).multiply(parentInverse.clone().invert())).normalize();
  joint.updateWorldMatrix(true,true);
 }
}

// These scans hold objects or clasp their hands in the source artwork. The
// original gestures are maintained for casting instead of tearing the joined
// fingers apart to reach a generic open-hand pose.
function createClaspedPose(profile,bones,firstPerson,mount){
 if(profile!=='the-mask')return null;
 const controls=[];
 for(const side of ['L','R'])for(const limb of ['Shoulder','UpperArm','ForeArm','Hand']){
  const bone=bones[limb+'_'+side];controls.push([bone,bone.quaternion.clone()]);
 }
 return options=>{
  const kind=options.action?.kind??'',cast=kind.startsWith('element-');
  if(!cast&&(options.broom||options.handTargets||/^(ride-|broom-|contact)/.test(kind)))return false;
  for(const [bone,rest] of controls)bone.quaternion.slerp(rest,.35);
  if(firstPerson)mount.position.z=cast?.09:0;
  return cast;
 };
}

export function createGuestSkin(id,driver,{firstPerson=false,load=loadAsset}={}){
 const entry=WARDROBE_GUESTS[id],human=id==='gojo';
 const family=human?gojoBones:entry?.rig==='dotted'?dottedHumanBones:entry?.rig==='fairy'?fairyBones:poBones;
 const source={},bonePairs=[];
 for(const [key,name] of family){
  const bone=driver.getObjectByName(key);
  // The legacy day visitor has a complete walking rig but no finger chain.
  // Keep the costume fingers attached to their wrist in that profile.
  if(!bone&&human&&gojoFinger.test(key))continue;
  if(!bone)throw Error('角色动作模板缺少骨骼 '+key);
  bonePairs.push([key,name]);source[key]=bone;
 }
 const rest=captureHumanoidDriverRest(driver,Object.values(source)),owned=new Set();
 const explorerView=firstPerson&&id==='class-explorer'&&Boolean(entry.firstPersonFile);
 const explorerRig=explorerView?driver.parent.parent:null,explorerCamera=explorerRig?.parent;
 let explorerWasHoldingBroom=false;
 let active=false,disposed=false,bridge,mount,guestBones,mascotPose,claspedPose,wingMixer,hoverMixer,hoverPose,wingDuration,hoverDuration;
 const mountRest=new Quaternion(),gripRotation=new Quaternion(),cameraRotation=new Quaternion();
 const hands={},goal=new Vector3(),pole=new Vector3(),rotation=new Quaternion();
 const ready=load(id,{firstPerson}).then(asset=>{
  if(disposed)return;
  const model=clone(asset.scene);
  mount=new Group();mount.name='wardrobe-character-'+id;
  mount.quaternion.copy(driver.quaternion);mountRest.copy(mount.quaternion);driver.parent.add(mount);
  // Fit the human-sized costume by its shoulders. Its antenna extends above
  // the visitor's eye line; including it in the height fit shortens both arms.
  const profile=entry?.profile;
  const scale=entry?.height?entry.height/asset.height:wardrobeMascotScale(id,model)??(human?1.84/asset.height:1.22/(model.getObjectByName('LeftUpperArm').getWorldPosition(goal).y-asset.floor));
  model.scale.multiplyScalar(scale);model.position.y-=asset.floor*scale;mount.add(model);
  guestBones={};
  const bindings=bonePairs.map(([a,b])=>{
   const bone=model.getObjectByName(PropertyBinding.sanitizeNodeName(b));
   if(!bone?.isBone)throw Error('角色缺少骨骼 '+b);
   // Authored unit thigh scales can pick up a few 1e-5 of Blender TRS decomposition noise.
   if((human||entry?.rig==='dotted'||profile==='ainz-walk')&&a.startsWith('Thigh_')&&bone.scale.distanceToSquared(unitScale)<6e-10)bone.scale.setScalar(1);
   guestBones[a]=bone;
   // Gojo's foot joints are parented to ground-space IK controls, separate
   // from the shin. Transfer the foot positions as well as their rotations.
   return {source:source[a],bone,translate:a==='Hips'||human&&a.startsWith('Foot_')};
  });
  model.traverse(node=>{
   if(!node.isMesh)return;
   if(entry?.hideStaff&&/^(StaffGold|StaffGemRed|StaffGemBlue)\b/.test(node.material?.name??''))node.visible=false;
   node.receiveShadow=true;node.castShadow=!firstPerson;
   if(node.isSkinnedMesh)owned.add(node.skeleton);
   if(explorerView)return; // The dedicated asset contains only the complete sleeves and gloves.
   if(firstPerson){
    const arms=node.isSkinnedMesh?isolateArms(node):null;
    if(arms)node.geometry=profile==='repair-albedo'?trimHeldWeaponView(arms):arms;
    else node.visible=false;
   }
  });
  const firstPersonPalms = {},explorerGripRotations={};
  function handFrame(finger,normal){
    finger.normalize();const across=new Vector3().crossVectors(finger,normal).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across,finger,new Vector3().crossVectors(across,finger)));
  }
  if(explorerView){
    let skin;model.traverse(node=>{if(!skin&&node.isSkinnedMesh)skin=node;});
    for(const [side,s,sign] of [['left','L',1],['right','R',-1]]){
      const slot=skin.skeleton.bones.indexOf(guestBones['Hand_'+s]);
      const bindQ=new Quaternion();
      new Matrix4().copy(skin.skeleton.boneInverses[slot]).invert().decompose(new Vector3(),bindQ,new Vector3());
      // Finger direction and palm center come from the original glove in bind space.
      const scan=handFrame(new Vector3(-sign*.06,-.94,.32),new Vector3(-sign,0,0));
      const seen=handFrame(sign>0?new Vector3(.54,-.32,-.78):new Vector3(-.92,-.16,-.36),new Vector3(0,-.8,.32));
      explorerGripRotations[side]=seen.multiply(scan.invert()).multiply(bindQ);
      firstPersonPalms[side]=new Vector3(sign*.84,2.87,.51-(sign<0?.105:0)).applyMatrix4(skin.bindMatrix).applyMatrix4(skin.skeleton.boneInverses[slot]);
    }
  }
  if (firstPerson && id === 'hex-makima-1') {
   // The scanned palms bend across the forearms. Calibrate in the unposed model before rest alignment.
   for (const [side, suffix, center] of [
    ['left', 'L', [-.1146, .9965, .1815]],
    ['right', 'R', [-.1153, .9522, .1522]],
   ]) {
    const wrist = guestBones['Hand_' + suffix];
    firstPersonPalms[side] = wrist.worldToLocal(model.localToWorld(new Vector3(...center)));
   }
  }
  if(!human&&!entry?.rig&&!['po','minion','no-face','repair-bear','repair-albedo'].includes(profile))alignRestLimbs(mount,guestBones,source,rest,['the-mask','ainz-walk','repair-panty'].includes(profile));
  if(entry?.flight==='hover'){
   hoverPose=Object.values(guestBones).map(bone=>[bone,bone.position.clone(),bone.quaternion.clone(),bone.scale.clone()]);
   const clip=asset.animations?.find(animation=>animation.name==='IdleHover');
   if(clip?.duration>0){hoverDuration=clip.duration;hoverMixer=new AnimationMixer(model);hoverMixer.clipAction(clip).play();}
  }
  claspedPose=createClaspedPose(profile,guestBones,firstPerson,mount);
  bridge=createHumanoidPoseBridge({root:mount,driverRoot:driver,driverRest:rest,bindings});
  for(const [side,s,sign] of [['left','L',-1],['right','R',1]]){
   const upper=guestBones['UpperArm_'+s],lower=guestBones['ForeArm_'+s],end=guestBones['Hand_'+s],palm=new Object3D();
   // The source hand pivot is at its proximal edge. Place the palm along
   // the authored forearm direction, expressed in wrist-local units.
   end.getWorldPosition(goal);lower.getWorldPosition(pole);
   const tip=goal.clone().addScaledVector(goal.clone().sub(pole),.18);
   palm.position.copy(firstPersonPalms[side] ?? end.worldToLocal(tip));palm.name='wardrobe-palm-'+side;end.add(palm);
   hands[side]={palm,sign,source:driver.getObjectByName('day-visitor-palm-'+side),shaft:driver.getObjectByName('broom-grip-'+side),
    explorerGripRotation:explorerGripRotations[side],solver:createTwoBoneIK({root:mount,upper,lower,end,effector:palm})};
  }
  driver.getObjectByName('VisitorArms').visible=false;driver.getObjectByName('VisitorBody').visible=false;
  const poseContext={model,mount,bones:guestBones,firstPerson};
  mascotPose=createRepairPose(profile,poseContext)??createWardrobeMascotPose(id,poseContext);
  const wingClip=!firstPerson&&entry?.rig==='fairy'&&asset.animations?.find(clip=>clip.name==='WingFlap');
  if(wingClip?.duration>0){wingDuration=wingClip.duration;wingMixer=new AnimationMixer(model);wingMixer.clipAction(wingClip).play();}
  active=true;bridge.update();
 });
 function update(options){
  if(!active)return;
  const time=options.time??0;
  const hovering=hoverPose&&!options.seated&&!options.action&&!options.handTargets&&
   (options.mode==='fly'||options.mode==='walk'||options.mode===undefined);
  if(hovering){
   if(hoverMixer)hoverMixer.setTime(time%hoverDuration);
   else for(const [bone,position,quaternion] of hoverPose){
    bone.position.copy(position);bone.quaternion.copy(quaternion);
   }
   mount.position.y=.038*(1+Math.sin(time*3.7));
   mount.quaternion.copy(mountRest);
   mount.rotateX(options.flightMoving ? .105 : 0);
   mount.rotateZ((options.flightBank??0)*.14);
   wingMixer?.setTime((time*.78)%wingDuration);
   return;
  }
  if(hoverPose){
   mount.position.y=0;mount.quaternion.copy(mountRest);
   for(const [bone,,,scale] of hoverPose)bone.scale.copy(scale);
  }
  const explorerGrip=explorerView&&options.broom;
  if(explorerView){
    // Keep both elbows outside the grip and below the near camera edge.
    mount.position.y=explorerGrip?-.18:0;
    explorerRig.position.y=explorerGrip?.13:0;
    if(explorerGrip&&!explorerWasHoldingBroom)for(const h of Object.values(hands))h.solver.reset();
    explorerWasHoldingBroom=explorerGrip;
  }
  bridge.update();mascotPose?.update(options);
  wingMixer?.setTime((time*.78)%wingDuration);
  if(claspedPose?.(options))return;
  const contact=options.handTargets||options.broom||/^(broom-|ride-|element-|contact)/.test(options.action?.kind??'');
  if(!contact)return;
  mount.getWorldQuaternion(rotation);
  for(const [side,h] of Object.entries(hands)){
   const target=options.broom&&!options.action&&h.shaft?h.shaft:h.source;
   target.getWorldPosition(goal);
   if(explorerGrip){
     explorerCamera.getWorldQuaternion(cameraRotation);
     goal.add(pole.set(h.sign*.026,.012,h.sign<0?.04:-.07).applyQuaternion(cameraRotation));
   }
   if(mascotPose&&!mascotPose.handTarget(side,options,h.palm,goal))continue;
   if(explorerGrip)pole.set(-h.sign*.78,-.9,-.10).applyQuaternion(rotation);
   else pole.set(h.sign*.56,-.48,.57).applyQuaternion(rotation);
   const wrist=explorerGrip&&h.explorerGripRotation
     ?gripRotation.copy(rotation).invert().multiply(cameraRotation).multiply(h.explorerGripRotation)
     :undefined;
   h.solver.solve({target:goal,pole,endRotation:wrist,followForearm:true});
  }
 }
 return {ready,update,getBone:name=>guestBones?.[name],palm:side=>active?hands[side]?.palm:null,
  dispose(){disposed=true;wingMixer?.stopAllAction();hoverMixer?.stopAllAction();mount?.removeFromParent();for(const s of owned)s.dispose();}};
}
