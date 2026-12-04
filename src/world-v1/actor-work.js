import {Frustum,Matrix4,Sphere} from 'three';

// Skip CPU posing outside the view, keeping the existing render/shadow objects.
// A generous nearby band also keeps offscreen cast shadows moving normally.
export function createActorPoseVisibility(camera,nearDistance=28){
 const frustum=new Frustum(),matrix=new Matrix4(),sphere=new Sphere();
 function updateSphere(position,scale){sphere.center.copy(position);sphere.center.y+=1.2*scale;sphere.radius=3.2*scale;}
 return {
  update(){camera.updateMatrixWorld();frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));},
  needsPose(position,scale=1){updateSphere(position,scale);return sphere.center.distanceToSquared(camera.position)<nearDistance*nearDistance||frustum.intersectsSphere(sphere);},
  inView(position,scale=1){updateSphere(position,scale);return frustum.intersectsSphere(sphere);}
 };
}

export function hasFishingPose(player,time){return !!player.fishing||!!(player.action?.kind?.startsWith('fishing-')&&time<player.action.endAt);}

// Text writes recreate DOM children even if the string is unchanged.
export function writeText(node,text){if(node.textContent!==text)node.textContent=text;}
export function placeLabel(node,visible,x=0,y=0){
 if(node.hidden!==!visible)node.hidden=!visible;if(!visible)return;
 const left=x.toFixed(1)+'px',top=y.toFixed(1)+'px';if(node.style.left!==left)node.style.left=left;if(node.style.top!==top)node.style.top=top;
}
