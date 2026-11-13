import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3,Timer} from 'three';
import {createActorPoseVisibility,hasFishingPose,writeText,placeLabel} from '../src/world-v1/actor-work.js';
import {createSkeleton} from '../src/avatar.js';

test('CPU pose culling preserves visible, near shadow casters, giants and vertical-level visibility',()=>{
 const camera=new PerspectiveCamera(60,1,.1,400),view=createActorPoseVisibility(camera);view.update();
 assert.equal(view.needsPose(new Vector3(0,0,-80)),true);assert.equal(view.needsPose(new Vector3(0,0,80)),false);assert.equal(view.needsPose(new Vector3(0,0,10)),true);assert.equal(view.needsPose(new Vector3(0,100,-50)),false);assert.equal(view.needsPose(new Vector3(49,0,-80),3),true);
 camera.rotation.y=Math.PI;view.update();assert.equal(view.needsPose(new Vector3(0,0,80)),true);
});

test('inactive fishing avoids procedural pose work while full cast, waiting, retrieval and stow stay eligible',()=>{
 assert.equal(hasFishingPose({},100),false);assert.equal(hasFishingPose({action:{kind:'element-fire',endAt:120}},100),false);
 for(const kind of ['fishing-cast','fishing-reel','fishing-stow'])assert.equal(hasFishingPose({action:{kind,endAt:120}},100),true);
 assert.equal(hasFishingPose({action:{kind:'fishing-stow',endAt:99}},100),false);assert.equal(hasFishingPose({fishing:{phase:'waiting'}},100),true);
});

test('HUD and label projection write only changed, visible DOM values',()=>{
 let text='A',hidden=true,writes=0;const node={style:{},get textContent(){return text;},set textContent(v){text=v;writes++;},get hidden(){return hidden;},set hidden(v){hidden=v;writes++;}};
 writeText(node,'A');assert.equal(writes,0);writeText(node,'B');assert.equal(writes,1);placeLabel(node,false);assert.equal(writes,1);placeLabel(node,true,10.123,20.01);assert.equal(writes,2);assert.deepEqual(node.style,{left:'10.1px',top:'20.0px'});Object.freeze(node.style);placeLabel(node,true,10.124,20.011);assert.equal(writes,2);placeLabel(node,false,200,400);assert.equal(writes,3);
});

test('the native real-time frame timer keeps the actual skeleton gait continuous at 8 and 60 FPS',()=>{
 function sample(fps){const a=createSkeleton(),timer=new Timer();for(let i=0;i<20;i++)a.update(.1,{moving:true,time:998+i*.1});timer.update(1000);for(let i=1;i<=fps;i++){timer.update(1000+i*1000/fps);a.update(timer.getDelta(),{moving:true,time:1000+i/fps});}const angle=a.group.getObjectByName('skeleton-left-thigh').rotation.x;a.dispose();return angle;}
 assert.ok(Math.abs(sample(8)-sample(60))<.00001);
});

test('hand socket queries update moved skeleton ancestors without forcing its full mesh tree',()=>{
 const a=createSkeleton();a.group.position.set(10,3,-4);a.group.rotation.y=.7;a.update(.05,{moving:true,time:1000});const socket=a.getHandPosition('right',new Vector3());a.group.updateMatrixWorld(true);const full=a.getHandPosition('right',new Vector3());assert.ok(socket.distanceTo(full)<1e-10);assert.ok(Math.abs(socket.x-10)<2);a.dispose();
});
