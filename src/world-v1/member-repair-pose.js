import {Vector3} from 'three';

// Articulating the upper arm moves the original bent elbow and held object
// together. Do not straighten the two fused pieces to match a human palm.
export function createRepairPose(profile,{model,mount,bones,firstPerson}){
  if(!['repair-bear','repair-panty','repair-albedo'].includes(profile))return null;
  const bear=profile==='repair-bear', albedo=profile==='repair-albedo';
  const neutral=new Map(Object.entries(bones).map(([name,bone])=>[name,bone.quaternion.clone()]));
  const startY=mount.position.y,goalLocal=new Vector3(),current=new Vector3();
  const relax=(name,ratio)=>bones[name].quaternion.slerp(neutral.get(name),ratio);
  const broom=mount.parent.parent.getObjectByName('skeleton-broom');
  const gripL=broom?.getObjectByName('broom-grip-left'),gripR=broom?.getObjectByName('broom-grip-right');
  const left=model.getObjectByName('wardrobe-palm-left'),right=model.getObjectByName('wardrobe-palm-right');
  const original=new Vector3(),last=new Vector3(),center=new Vector3(),anchor=new Vector3(),temp=new Vector3();
  let adjustedParent=null;
  function placeBroom(options){
    if(!bear||!broom||!left||!right||!gripL||!gripR)return;
    // Remove our own placement from the previous frame only if the original
    // animation has not meanwhile assigned a transition or landing transform.
    if(broom.parent===adjustedParent&&broom.position.distanceToSquared(last)<1e-12)broom.position.copy(original);
    adjustedParent=null;
    if(!options.broom||options.action||!broom.visible)return;
    original.copy(broom.position);
    left.getWorldPosition(center);center.add(right.getWorldPosition(temp)).multiplyScalar(.5);
    gripL.getWorldPosition(anchor);anchor.add(gripR.getWorldPosition(temp)).multiplyScalar(.5);
    broom.parent.worldToLocal(center);broom.parent.worldToLocal(anchor);
    // This is the visible ridden prop's placement; the player's flight root,
    // jump path and the real grip markers all continue to use the normal game.
    broom.position.add(center.sub(anchor));last.copy(broom.position);adjustedParent=broom.parent;
    broom.updateWorldMatrix(true,true);
  }
  return {
    update(options){
      const riding=options.broom||options.seated||options.action?.kind?.startsWith('ride-');
      const moving=options.moving&&!riding;
      if(firstPerson){
        const albedoGrip=albedo&&options.broom&&!options.action;
        mount.position.y=startY+(bear ? .52 : albedo ? .13 : .16)+(albedoGrip ? -.07 : 0);
        if(albedo)mount.position.z=albedoGrip ? -.038 : 0;
      }
      for(const name of ['Spine','Chest','Neck','Head'])relax(name,bear?.73:.43);
      for(const side of ['L','R']){
        const held=!bear&&side==='R';
        relax('Shoulder_'+side,held?.94:bear?.77:.42);
        relax('UpperArm_'+side,held?(moving?.82:.90):bear?.79:.51);
        relax('ForeArm_'+side,held?.96:bear?.87:.69);
        relax('Hand_'+side,held?.99:bear?.92:.72);
      }
      if(albedo){
        // The sculpt has one knee lifted; preserve the authored closed dress
        // while retaining visible leg cycles and the driver's moving root.
        for(const side of ['L','R']){
          relax('Thigh_'+side,.65);relax('Shin_'+side,.66);relax('Foot_'+side,.47);
        }
      }
      placeBroom(options);
    },
    handTarget(side,options,palm,goal){
      // This palm already contains a rigid artist-authored held object.
      // Its companion hand can still follow reachable ride/interaction grips.
      if(!bear&&side==='right')return false;
      // The cloth coat has no hidden humanoid shoulder of full reach. Limit
      // each IK correction from the animated socket to its real remaining arc.
      palm.getWorldPosition(current);goalLocal.copy(goal).sub(current);
      const flying=options.broom&&!options.action;
      const travel=flying?(bear ? .43 : albedo ? .52 : .42):(bear ? .092 : .118);
      if(goalLocal.length()>travel)goalLocal.setLength(travel);
      goal.copy(current).add(goalLocal);return true;
    },
  };
}
