import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleSpiritMotion,sampleParadeSpiritMotion,sampleAmbientSpiritMotion} from '../src/world-v1/spirit-motion.js';

const near=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`);
const angular=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

test('ambient spirits really roam in 3D with bounded full vertical sweeps and individual phases',()=>{
 const samples=Array.from({length:600},(_,i)=>sampleSpiritMotion(i/10,{seed:'forest',index:2,radius:4,height:3.6}));
 const span=axis=>Math.max(...samples.map(s=>s.offset[axis]))-Math.min(...samples.map(s=>s.offset[axis]));
 assert.ok(span('x')>5);assert.ok(span('z')>3);assert.ok(span('y')>2);
 for(const s of samples){assert.ok(Math.hypot(s.offset.x,s.offset.z)<=4.000001);assert.ok(Math.abs(s.offset.y)<=1.800001);assert.ok(Math.abs(s.roll)<=.3);assert.ok(Math.abs(s.pitch)<=.2);}
 assert.notDeepEqual(sampleSpiritMotion(300,{seed:'forest',index:2}).offset,sampleSpiritMotion(300,{seed:'forest',index:3}).offset);
 assert.notDeepEqual(sampleSpiritMotion(300,{seed:'forest',index:2}).offset,sampleSpiritMotion(300,{seed:'lake',index:2}).offset);
});

test('analytic velocity and acceleration match position differences, not a camera billboard',()=>{
 const options={seed:'tattered',index:4,style:'swoop'},epsilon=.0001;
 for(const t of [.2,3.7,12.4,41.8]){const c=sampleSpiritMotion(t,options),lo=sampleSpiritMotion(t-epsilon,options),hi=sampleSpiritMotion(t+epsilon,options);for(const axis of ['x','y','z']){near((hi.offset[axis]-lo.offset[axis])/(epsilon*2),c.velocity[axis],.00001);near((hi.velocity[axis]-lo.velocity[axis])/(epsilon*2),c.acceleration[axis],.00001);}const h=c.headingVelocity,n=Math.hypot(h.x,h.z);near(-Math.sin(c.yaw)*h.x/n-Math.cos(c.yaw)*h.z/n,1);}
});

test('periodic position, derivatives and wrapped orientation stay continuous at loop seams and future epochs',()=>{
 const options={seed:'seam',style:'wisp'},period=sampleSpiritMotion(0,options).parameters.period;
 for(const t of [0,.2,17,1794595000]){const a=sampleSpiritMotion(t,options),b=sampleSpiritMotion(t+period,options);for(const key of ['offset','velocity','acceleration','tailWind'])for(const axis of ['x','y','z'])near(a[key][axis],b[key][axis],.00001);near(angular(a.yaw,b.yaw),0,.00001);}
 const lo=sampleSpiritMotion(period-.00001,options),hi=sampleSpiritMotion(period+.00001,options);assert.ok(Math.hypot(hi.offset.x-lo.offset.x,hi.offset.y-lo.offset.y,hi.offset.z-lo.offset.z)<.0002);assert.ok(Math.abs(angular(hi.yaw,lo.yaw))<.001);
});

test('pose is frame-rate independent, seekable and deterministic without per-frame randomness',()=>{
 const options={seed:'幻影',index:7,style:'heavy'},time=1794595012.25,expected=sampleSpiritMotion(time,options),reuse={};
 const original=Math.random;Math.random=()=>{throw new Error('frame randomness is forbidden');};
 try{for(const fps of [8,30,60,144]){for(let i=0;i<fps;i++)sampleSpiritMotion(time-1+i/fps,options,reuse);assert.strictEqual(sampleSpiritMotion(time,options,reuse),reuse);assert.deepEqual(reuse,expected);}assert.deepEqual(sampleSpiritMotion(time,options),expected);}finally{Math.random=original;}
});

test('reduced motion freezes the exact current phase without resetting the pose',()=>{
 const freezeAt=1794595030.3,options={seed:'freeze',index:4},at=sampleSpiritMotion(freezeAt,options),frozen=sampleSpiritMotion(freezeAt,{...options,reducedMotion:true,freezeAt});assert.deepEqual(at,frozen);
 for(const time of [freezeAt+.001,freezeAt+1,freezeAt+1000])assert.deepEqual(sampleSpiritMotion(time,{...options,reducedMotion:true,freezeAt}),at);
 const parade={...options,pathVelocity:{x:0,y:0,z:-2},pathAcceleration:{x:1,y:0,z:0}},p=sampleParadeSpiritMotion(freezeAt,parade);assert.deepEqual(sampleParadeSpiritMotion(freezeAt+100,{...parade,reducedMotion:true,freezeAt}),p);
});

test('trailing torso and cloth lag the body with useful bounded deform inputs',()=>{
 const options={seed:'tail',style:'wisp'},samples=Array.from({length:120},(_,i)=>sampleSpiritMotion(i*.1,options));
 assert.ok(samples.some(s=>Math.abs(s.torsoYaw)>.03));assert.ok(samples.some(s=>Math.abs(s.tailWind.x)>.05));assert.ok(samples.some(s=>s.tailWind.z>.1));
 for(const s of samples){assert.ok(Math.abs(s.tailWind.x)<=.5);assert.ok(Math.abs(s.tailWind.y)<=.22);assert.ok(Math.abs(s.tailWind.z)<=.65);assert.ok(s.tailPhase>=0&&s.tailPhase<Math.PI*2);assert.ok(s.tailStrength>=.3&&s.tailStrength<=.55);}
});

test('parade float remains below 0.6m and banks with the actual route turn, independently of facing the camera',()=>{
 for(let i=0;i<480;i++){const s=sampleParadeSpiritMotion(i*.1,{seed:'parade',index:3,radius:500,height:500,pathVelocity:{x:0,y:0,z:-2}});assert.ok(Math.hypot(s.offset.x,s.offset.y,s.offset.z)<.6);assert.ok(Math.abs(s.yaw)<.09);assert.ok(s.tailWind.z>0);near(s.routeYaw,0);}
 const right=sampleParadeSpiritMotion(1,{seed:'turn',pathVelocity:{x:0,y:0,z:-2},pathAcceleration:{x:3,y:0,z:0}}),left=sampleParadeSpiritMotion(1,{seed:'turn',pathVelocity:{x:0,y:0,z:-2},pathAcceleration:{x:-3,y:0,z:0}});assert.ok(right.roll<0);assert.ok(left.roll>0);assert.ok(right.tailWind.x<left.tailWind.x);
 near(sampleParadeSpiritMotion(1,{pathVelocity:{x:-2,y:0,z:0}}).routeYaw,Math.PI/2);
});

test('reusing output preserves vector identities and malformed clocks/options cannot poison the scene',()=>{
 const out=sampleSpiritMotion(1,{seed:'reuse'}),offset=out.offset,tail=out.tailWind,parameters=out.parameters;sampleSpiritMotion(2,{seed:'reuse'},out);assert.strictEqual(out.offset,offset);assert.strictEqual(out.tailWind,tail);assert.strictEqual(out.parameters,parameters);
 for(const fn of [sampleSpiritMotion,sampleParadeSpiritMotion]){const s=fn(NaN,{speed:Infinity,radius:-5,height:NaN,phase:Infinity,baseHeight:NaN,pathVelocity:{x:NaN,z:Infinity}});for(const key of ['offset','velocity','acceleration','tailWind'])for(const axis of ['x','y','z'])assert.ok(Number.isFinite(s[key][axis]));for(const key of ['yaw','pitch','roll','tailPhase','tailStrength'])assert.ok(Number.isFinite(s[key]));}
});

test('pure vertical hover retains a stable seed heading instead of signed-zero atan flips',()=>{
 const options={seed:'vertical',radius:0},heading=sampleSpiritMotion(0,options).yaw;
 for(let i=0;i<100;i++){const s=sampleSpiritMotion(i*.17,options);near(s.yaw,heading);near(s.torsoYaw,0);near(s.offset.x,0);near(s.offset.z,0);}
});

test('normal styles turn and bank continuously through a whole loop',()=>{
 for(const style of ['drift','wisp','heavy','swoop']){const options={seed:'continuous',style},period=sampleSpiritMotion(0,options).parameters.period;let previous=sampleSpiritMotion(0,options);for(let t=.02;t<=period;t+=.02){const s=sampleSpiritMotion(t,options);assert.ok(Math.abs(angular(s.yaw,previous.yaw))<.15);assert.ok(Math.abs(s.roll-previous.roll)<.08);assert.ok(Math.abs(s.tailWind.x-previous.tailWind.x)<.1);previous=s;}}
});

test('white ambient ghosts dart across a broad 3D route and turn with their actual velocity',()=>{
 const options={seed:'white-guide',index:4},samples=Array.from({length:600},(_,i)=>sampleAmbientSpiritMotion(i/20,options));
 for(const axis of ['x','z'])assert.ok(Math.max(...samples.map(s=>s.offset[axis]))-Math.min(...samples.map(s=>s.offset[axis]))>12);
 assert.ok(Math.max(...samples.map(s=>s.offset.y))-Math.min(...samples.map(s=>s.offset.y))>4);
 assert.ok(Math.max(...samples.map(s=>s.speed))>6);assert.ok(samples.some(s=>s.velocity.x>3)&&samples.some(s=>s.velocity.x< -3));
 for(const s of samples){const v=s.velocity,n=Math.hypot(v.x,v.z);if(n>.001)near((-Math.sin(s.yaw)*v.x-Math.cos(s.yaw)*v.z)/n,1);assert.ok(Math.abs(s.roll)<=.34);}
 for(const t of [.2,3,8,1794595030]){const e=.0001,c=sampleAmbientSpiritMotion(t,options),lo=sampleAmbientSpiritMotion(t-e,options),hi=sampleAmbientSpiritMotion(t+e,options);for(const axis of ['x','y','z']){near((hi.offset[axis]-lo.offset[axis])/(2*e),c.velocity[axis],.012);near((hi.velocity[axis]-lo.velocity[axis])/(2*e),c.acceleration[axis],.012);}}
 const p=samples[0].parameters.period;for(const t of [0,2,1794595030]){const a=sampleAmbientSpiritMotion(t,options),b=sampleAmbientSpiritMotion(t+p,options);for(const axis of ['x','y','z'])near(a.offset[axis],b.offset[axis],.00002);}
 const frozen=sampleAmbientSpiritMotion(7,options);assert.deepEqual(sampleAmbientSpiritMotion(100,{...options,reducedMotion:true,freezeAt:7}),frozen);
});
