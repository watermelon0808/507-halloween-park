import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,Mesh,MeshBasicMaterial,Group,Vector3,Raycaster,DoubleSide} from 'three';
import {createChaseCameraProbe} from '../src/world-v1/chase-camera.js';
import {isCameraObstacle} from '../src/world-v1/ride-camera.js';
import {STATIC_CAMERA_PROXY_LAYER} from '../src/world-v1/static-batches.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createCameraRaycastAcceleration} from '../src/world-v1/camera-raycast.js';

const base={target:new Vector3(0,1.65,0),direction:new Vector3(0,0,-1),distance:5.5,lift:.55,scale:1,side:0,dt:1/60,sampleFloor:()=>0};
test('a fast half turn around a stationary player keeps the full third-person boom in open space',()=>{
 for(const sign of [-1,1]){
  const probe=createChaseCameraProbe(),head=base.target;
  let position;
  for(let frame=0;frame<65;frame++){
   const yaw=sign*Math.PI*Math.min(1,frame/6);
   const direction=new Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
   const target=head.clone().add(new Vector3(.82*Math.cos(yaw),0,-.82*Math.sin(yaw)));
   position=probe.sample({...base,target,direction,anchor:head,continuous:true,occluders:[],reset:frame===0}).position;
   assert.ok(position.distanceTo(head)>5.4,'the camera must orbit rather than cut through the face');
  }
  assert.ok(position.distanceTo(new Vector3(-.82,head.y+.55,-5.5))<.02,'the camera must settle behind the new view');
 }
});
function box(x,y,z,width=1,height=3,depth=.2){const m=new Mesh(new BoxGeometry(width,height,depth),new MeshBasicMaterial({side:DoubleSide}));m.position.set(x,y,z);m.updateMatrixWorld(true);return m;}

test('camera skips hidden ancestors and occupied vehicle before exact raycasts, retaining original proxy layer',()=>{
 const root=new Group(),hidden=new Group(),train=new Group(),far=box(0,1.65,2),car=box(0,1.65,1),wall=box(0,1.65,3),proxy=box(0,1.65,4);hidden.visible=false;hidden.add(far);train.add(car);root.add(hidden,train,wall,proxy);proxy.layers.set(STATIC_CAMERA_PROXY_LAYER);root.updateMatrixWorld(true);
 let hiddenCasts=0,vehicleCasts=0;far.raycast=()=>{hiddenCasts++;};car.raycast=()=>{vehicleCasts++;};
 const probe=createChaseCameraProbe(),r=probe.sample({...base,seated:true,occluders:[far,car,wall,proxy],ignoredVehicle:train});
 assert.equal(hiddenCasts,0);assert.equal(vehicleCasts,0);assert.equal(probe.stats().visibleCandidates,2);assert.equal(probe.stats().sourceCandidates,4);assert.ok(Math.abs(r.allowed-(2.9/Math.cos(Math.atan(.55/5.5))-.25))<1e-6);
 wall.visible=false;const p=probe.sample({...base,seated:true,occluders:[far,car,wall,proxy],ignoredVehicle:train});assert.ok(p.allowed>3.6&&p.allowed<3.8);assert.equal(probe.stats().visibleCandidates,1);
});

test('door frames keep the actual open gap rather than using the whole building box',()=>{
 const left=box(-1.2,1.6,2,1.2),right=box(1.2,1.6,2,1.2),lintel=box(0,3.5,2,3,.5),p=createChaseCameraProbe();
 const open=p.sample({...base,seated:true,occluders:[left,right,lintel]});assert.ok(open.allowed>5.5);
 const wall=box(0,1.6,2,.6);assert.ok(p.sample({...base,seated:true,occluders:[left,right,lintel,wall]}).allowed<2);
});

test('side avoidance turns gradually and checks clearance on the intermediate ray',()=>{
 const wall=box(0,1.6,2,.35),probe=createChaseCameraProbe(),occluders=[wall];let side=0;
 const first=probe.sample({...base,occluders,side});assert.ok(first.angle>0&&first.angle<=1.8/60+1e-9);assert.ok(first.allowed<2,'the clear destination side must not supply clearance to the blocked intermediate ray');
 let transitions=0,maxStep=0;
 for(let i=0;i<40;i++){
  const previous=side,r=probe.sample({...base,occluders,side});side=r.angle;maxStep=Math.max(maxStep,Math.abs(side-previous));if(side!==previous)transitions++;
  const ray=new Raycaster(base.target,r.direction,0,r.allowed),hit=ray.intersectObjects(occluders,false).find(h=>isCameraObstacle(h.object));assert.equal(hit,undefined,'the rendered boom segment must remain outside the wall');
 }
 assert.ok(transitions>1);assert.ok(maxStep<=1.8/60+1e-9);assert.ok(side>0&&side<.32);assert.ok(probe.stats().floorSamples>=12);
 assert.ok(Math.abs(probe.sample({...base,side:0,occluders,dt:1}).angle)<=.09+1e-9,'a long frame cannot skip the entire avoidance transition');
});

test('the chase view recentres after a side obstruction leaves its path',()=>{
 const wall=box(0,1.6,2,.35),probe=createChaseCameraProbe(),anchor=base.target,occluders=[wall];
 const frame={...base,anchor,continuous:true,occluders};
 let side=0,position;
 for(let i=0;i<30;i++){
  const sample=probe.sample({...frame,side,reset:i===0});side=sample.angle;position=sample.position.clone();
 }
 assert.ok(side>.05,'fixture must first build up a retained side offset');
 wall.visible=false;
 for(let i=0;i<30;i++){
  const sample=probe.sample({...frame,side});
  assert.ok(Math.abs(sample.angle-side)<=1.8/60+1e-9);
  assert.ok(sample.position.distanceTo(position)<=12/60+1e-7);
  side=sample.angle;position.copy(sample.position);
 }
 assert.equal(side,0);assert.ok(Math.abs(position.x-anchor.x)<1e-8);
});

test('a hidden loaded LOD does not take triangle work or change visible-hit results',()=>{
 const root=new Group(),objects=[];
 for(let i=0;i<80;i++){const parent=new Group(),m=box((i%5-2)*.1,1.6,1+i*.03);parent.add(m);parent.visible=i%3!==0;root.add(parent);objects.push(m);}
 const vehicle=new Group(),car=box(0,1.6,.4);vehicle.add(car);root.add(vehicle);objects.push(car);root.updateMatrixWorld(true);
 const direction=new Vector3(0,.55,5.5).normalize(),ray=new Raycaster(base.target,direction,0,Math.hypot(.55,5.5));ray.layers.enable(STATIC_CAMERA_PROXY_LAYER);
 const old=ray.intersectObjects(objects,false).find(h=>h.distance>.05&&isCameraObstacle(h.object,vehicle)),probe=createChaseCameraProbe();
 const sampled=probe.sample({...base,seated:true,occluders:objects,ignoredVehicle:vehicle});assert.ok(Math.abs(sampled.allowed-Math.max(0,old.distance-.25))<1e-9);assert.equal(probe.stats().visibleCandidates,53);
});

test('shoulder target stops before a thin side wall instead of beginning its boom inside it',()=>{
 const wall=box(.5,1.65,0,.02,4,6),probe=createChaseCameraProbe(),r=probe.sample({...base,target:new Vector3(.82,1.65,0),anchor:base.target,occluders:[wall],seated:true});
 assert.equal(probe.stats().shoulderClamped,true);assert.equal(probe.stats().shoulderChecks,1);assert.ok(r.target.x>=0&&r.target.x<.49);assert.ok(Math.abs(r.target.x-.34)<1e-7);assert.equal(r.target.y,base.target.y);
 const cam=r.target.clone().addScaledVector(r.direction,r.allowed);assert.ok(cam.x<.49);assert.ok(r.allowed>5.5,'the side wall does not unnecessarily shorten the forward-clear boom');
});

test('an extreme near boom hit never forces the camera through the wall',()=>{
 for(const gap of [.1,.03,0]){
  const wall=box(0,1.65,gap+.005,3,4,.01),probe=createChaseCameraProbe(),r=probe.sample({...base,occluders:[wall],seated:true});
  assert.ok(r.allowed>=0&&r.allowed<=gap/Math.cos(Math.atan(.55/5.5))+1e-7);assert.equal(r.allowed,0);assert.ok(Number.isFinite(r.direction.x+r.direction.y+r.direction.z));
 }
});

test('a newly blocked orbit retracts through a continuous visible path instead of snapping to a near radial hit',()=>{
 const wall=box(-2,1.65,.9,3.7,5,2.2),probe=createChaseCameraProbe(),head=new Vector3(0,1.65,0),occluders=[wall],ray=new Raycaster();let previous=null,side=0,maxStep=0,maxRadialDrop=0,lastRadius=0,limited=0;
 for(let i=0;i<=160;i++){
  const yaw=-i*.012,direction=new Vector3(0,0,-1).applyAxisAngle(new Vector3(0,1,0),yaw),r=probe.sample({...base,target:head,anchor:head,direction,occluders,side,continuous:true,reset:i===0});side=r.angle;
  const current=r.position.clone(),radius=current.distanceTo(head);
  if(previous){maxStep=Math.max(maxStep,current.distanceTo(previous));maxRadialDrop=Math.max(maxRadialDrop,lastRadius-radius);}
  const beam=current.clone().sub(head);ray.set(head,beam.clone().normalize());ray.far=beam.length();assert.equal(ray.intersectObjects(occluders,false).length,0,'rendered camera must remain visible from the true head, not only the shoulder');
  if(probe.stats().trajectoryLimited)limited++;assert.equal(probe.stats().safetyClamped,false,'stationary anchor orbit must not need emergency recovery');previous=current;lastRadius=radius;
 }
 assert.ok(limited>0,'fixture must actually encounter a discontinuous radial obstacle');assert.ok(maxStep<=12/60+1e-6,`camera moved ${maxStep}m in one 60Hz frame`);assert.ok(maxRadialDrop<=12/60+1e-6);
});

test('walking and backpedalling along a thin wall retain a clear, continuous camera path',()=>{
 const wall=box(-.42,1.65,0,.05,5,16),probe=createChaseCameraProbe(),occluders=[wall],head=new Vector3(),target=new Vector3(),ray=new Raycaster();let previous=null,previousHead=null,side=0;
 for(let i=0;i<180;i++){
  head.set(0,1.65,Math.sin(i/70)*3);target.copy(head).add(new Vector3(.82,0,0));const yaw=i*.008,direction=new Vector3(0,0,-1).applyAxisAngle(new Vector3(0,1,0),yaw),r=probe.sample({...base,target,anchor:head,direction,occluders,side,continuous:true,reset:i===0});side=r.angle;
  const current=r.position.clone();if(previous){const relative=current.clone().sub(head).sub(previous.clone().sub(previousHead));assert.ok(relative.length()<=12/60+1e-5,`relative camera step ${relative.length()}`);}
  const beam=current.clone().sub(head);ray.set(head,beam.clone().normalize());ray.far=beam.length();assert.equal(ray.intersectObjects(occluders,false).length,0);assert.ok(current.x>-.395);assert.equal(probe.stats().safetyClamped,false);
  previous=current;previousHead=head.clone();
 }
});

test('resetting a camera intentionally resets trajectory history and seated probes do not inherit walking lag',()=>{
 const probe=createChaseCameraProbe(),r=probe.sample({...base,continuous:true,reset:true});assert.ok(r.position.z>5);
 const target=new Vector3(100,1.65,100),reset=probe.sample({...base,target,continuous:true,reset:true});assert.ok(reset.position.x>=100&&reset.position.z>105);
 const seat=probe.sample({...base,target:new Vector3(0,1.65,0),continuous:true,seated:true});assert.ok(seat.position.z>5);assert.ok(seat.position.x===0);
});

test('continuous third person still clears a rising terrain bank and retains the underground layer',()=>{
 for(const underground of [false,true]){
  const probe=createChaseCameraProbe(),head=new Vector3(),target=new Vector3(),floor=p=>(underground?-50:0)+p.x*.15+p.z*.4;let side=0;
  for(let i=0;i<80;i++){
   const x=i*.04;head.set(x,(underground?-50:0)+x*.15+1.65,0);target.copy(head).add(new Vector3(.82,0,0));const r=probe.sample({...base,target,anchor:head,side,continuous:true,reset:i===0,sampleFloor:floor});side=r.angle;
   for(let j=1;j<=12;j++){const q=head.clone().lerp(r.position,j/12);assert.ok(q.y>=floor(q)+.38-1e-6,`camera ray intersected the terrain at ${JSON.stringify(q)}`);}
   assert.equal(probe.stats().safetyClamped,false);if(underground)assert.ok(r.position.y<-40);
  }
 }
});

test('continuous extreme near thin walls preserve the zero-length safety limit',()=>{
 for(const gap of [.1,.03,0]){
  const probe=createChaseCameraProbe(),wall=box(0,1.65,gap+.005,6,5,.01);let side=0;
  for(let i=0;i<4;i++){const r=probe.sample({...base,anchor:base.target,occluders:[wall],continuous:true,reset:i===0,side});side=r.angle;assert.ok(r.position.z<=gap+1e-6);assert.ok(Number.isFinite(r.position.x+r.position.y+r.position.z));}
 }
});

test('a wall that actually appears across the whole old view invokes safe recovery rather than interpolating through it',()=>{
 const probe=createChaseCameraProbe(),initial=probe.sample({...base,anchor:base.target,continuous:true,reset:true});assert.ok(initial.position.z>5);
 const wall=box(0,1.65,1,10,8,.01),r=probe.sample({...base,anchor:base.target,continuous:true,occluders:[wall]});assert.equal(probe.stats().safetyClamped,true);assert.ok(r.position.z<.995);assert.ok(r.position.z>=0);
});

test('an actually replaced terrain layer cannot leave the emergency camera buried below its surface',()=>{
 const probe=createChaseCameraProbe(),head=new Vector3(0,3.65,0);let ridge=false;const floor=p=>ridge&&p.z>2?7:0;
 probe.sample({...base,target:head,anchor:head,continuous:true,reset:true,sampleFloor:floor});ridge=true;
 const r=probe.sample({...base,target:head,anchor:head,continuous:true,sampleFloor:floor});assert.equal(probe.stats().safetyClamped,true);
 for(let i=1;i<=12;i++){const q=head.clone().lerp(r.position,i/12);assert.ok(q.y>=floor(q)+.38-1e-6);}
});

test('a local canvas visibility fade never removes the actual camera sweep or a stone wall behind it',()=>{
 const cloth=box(0,1.65,.2,8,5,.02);cloth.material.name='E2_cloth';const probe=createChaseCameraProbe();
 for(let i=0;i<8;i++){
  const r=probe.sample({...base,anchor:base.target,occluders:[cloth],continuous:true,reset:i===0});assert.ok(r.allowed>5);assert.ok(r.position.z<.19,'camera movement must still collide with the canvas');assert.deepEqual(r.softOccluders,[cloth]);
 }
 const wall=box(0,1.65,1,8,5,.02),r=createChaseCameraProbe().sample({...base,anchor:base.target,occluders:[cloth,wall],continuous:true,reset:true});assert.ok(r.allowed<1,'near-head canvas must not hide a farther solid wall');
 const remote=box(0,1.65,2,8,5,.02);remote.material.name='E2_cloth';const d=createChaseCameraProbe().sample({...base,anchor:base.target,occluders:[remote],continuous:true,reset:true});assert.equal(d.softOccluders.length,0);assert.ok(d.allowed<2,'canvas outside the head vicinity remains an ordinary obstruction');
});

test('complete BVH visibility hits retain the distant canvas faces in the same mesh',async()=>{
 const a=new BoxGeometry(8,5,.02).translate(0,1.65,.2),b=new BoxGeometry(8,5,.02).translate(0,1.65,2),geometry=mergeGeometries([a,b]),material=new MeshBasicMaterial({side:DoubleSide});material.name='E2_cloth';
 const mesh=new Mesh(geometry,material);mesh.updateMatrixWorld(true);mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;const acceleration=createCameraRaycastAcceleration({minTriangles:1,yieldTask:async()=>{}});await acceleration.prepare([mesh]);
 const r=createChaseCameraProbe().sample({...base,anchor:base.target,occluders:[mesh],continuous:true,reset:true});assert.ok(r.allowed>1&&r.allowed<2);assert.deepEqual(r.softOccluders,[mesh]);acceleration.dispose();geometry.dispose();a.dispose();b.dispose();material.dispose();
});

test('jumping through a thin decorative canopy keeps the external camera continuous in both directions',()=>{
 const canopy=box(0,2,.3,4,.035,1.2);canopy.material.name='E2_cloth';const probe=createChaseCameraProbe(),head=new Vector3(),target=new Vector3(),path=[...Array.from({length:25},(_,i)=>1.25+i*.05),...Array.from({length:25},(_,i)=>2.45-i*.05)];let previous=null,previousHead=null,side=0,faded=0;
 for(let i=0;i<path.length;i++){
  head.set(0,path[i],0);target.copy(head).add(new Vector3(.82,0,0));const r=probe.sample({...base,target,anchor:head,side,occluders:[canopy],continuous:true,reset:i===0});side=r.angle;
  if(previous){const shift=r.position.clone().sub(head).sub(previous.clone().sub(previousHead));assert.ok(shift.length()<=12/60+1e-6);}
  assert.equal(probe.stats().safetyClamped,false);assert.ok(r.position.z>.9,'the camera remains outside the canopy footprint');faded+=r.softOccluders.length;previous=r.position.clone();previousHead=head.clone();
 }
 assert.ok(faded>0,'the fixture must actually exercise local canvas visibility handling');
});

test('segment sphere filtering preserves exact hits and invalidates cached frozen matrices and geometry bounds',()=>{
 const wall=box(0,1.65,3),objects=[wall,...Array.from({length:30},(_,i)=>box(100+i,1.65,2+i))];for(const m of objects)m.matrixAutoUpdate=m.matrixWorldAutoUpdate=false;
 const probe=createChaseCameraProbe(),direction=new Vector3(0,.55,5.5).normalize(),native=new Raycaster(base.target,direction,0,Math.hypot(.55,5.5));
 const check=()=>{const hit=native.intersectObjects(objects,false)[0],r=probe.sample({...base,seated:true,occluders:objects});assert.ok(Math.abs(r.allowed-(hit?Math.max(0,hit.distance-.25):Math.hypot(.55,5.5)))<1e-8);};
 check();assert.ok(probe.stats().broadPhaseRejected>=30);check();assert.equal(probe.stats().boundsCacheHits,objects.length);assert.equal(probe.stats().boundsRefreshed,0);
 wall.matrixWorld.makeTranslation(0,1.65,1.4);check();assert.equal(probe.stats().boundsRefreshed,1);
 wall.geometry.translate(50,0,0);wall.geometry.computeBoundingSphere();check();assert.equal(probe.stats().boundsRefreshed,1);assert.ok(probe.stats().broadPhaseRejected>=31);
});

test('moving doors refresh their sphere each sample while custom picking remains unfiltered',()=>{
 const door=box(2,1.65,2,.4),probe=createChaseCameraProbe();for(const x of [2,0,2,0]){door.position.x=x;door.updateMatrixWorld(true);const r=probe.sample({...base,seated:true,occluders:[door]});assert.equal(r.allowed<2,x===0);assert.equal(probe.stats().boundsRefreshed,1);assert.equal(probe.stats().boundsCacheHits,0);}
 const custom=box(100,100,100);custom.raycast=function(ray,hits){hits.push({object:this,distance:1,point:ray.ray.at(1,new Vector3())});};const r=probe.sample({...base,seated:true,occluders:[custom]});assert.equal(r.allowed,.75);assert.equal(probe.stats().broadPhaseRejected,0);
});

test('long arms and nonuniform mirrored transforms retain the exact source obstacle',()=>{
 const wall=box(0,1.65,15,3,4,.15);wall.scale.set(-2,.7,1.3);wall.rotation.y=.3;wall.updateMatrixWorld(true);wall.matrixAutoUpdate=wall.matrixWorldAutoUpdate=false;
 const distance=30,direction=new Vector3(0,.55,distance).normalize(),native=new Raycaster(base.target,direction,0,Math.hypot(distance,.55)),hit=native.intersectObject(wall,false)[0],r=createChaseCameraProbe().sample({...base,distance,seated:true,occluders:[wall]});assert.ok(hit);assert.ok(r.allowed>14&&r.allowed<15);assert.ok(Math.abs(r.allowed-(hit.distance-.25))<1e-8);
});
