import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../dev/k3-native-moving-cast.cjs',import.meta.url),'utf8');
const start=source.indexOf('  // K3-CAST-ROUTE-BEGIN'),end=source.indexOf('  // K3-CAST-ROUTE-END',start);
assert.ok(start>=0&&end>start);
const route=source.slice(start,end);

async function observeRoute(lookOnly){
 const events=[],casts=[],state={self:{position:{x:0,y:4,z:68},velocity:{x:0,z:0},mode:'walk',action:null},controls:{yaw:0},presentation:{bodyYaw:0}};
 const page={keyboard:{
  async down(key){events.push({type:'down',key});if(key==='ArrowRight')state.controls.yaw-=Math.PI/2;if(key==='w'){state.self.position.x+=1;state.presentation.bodyYaw=state.controls.yaw;}},
  async up(key){events.push({type:'up',key});},
  async press(key){events.push({type:'press',key});if(key==='f')state.self.mode='fly';}
 },async waitForFunction(fn,arg){assert.equal(!!fn(arg),true,'Actual route condition must be satisfiable by the modeled keyboard action');}};
 const run=vm.runInNewContext('(async()=>{'+route+'})',{
  page,lookOnly,worldV1Review:{stats:()=>state},readyToCast:async()=>{},phase:async()=>{},
  read:async()=>structuredClone(state),cast:async(label,key,element,options)=>casts.push({label,key,element,options}),Math
 });
 await run();return{events,casts,position:state.self.position};
}

test('the actual camera-only QA route has four casts and no movement or mounting key-down',async()=>{
 const result=await observeRoute(true);
 assert.deepEqual(result.casts.map(c=>c.label),['stationary-0','stationary-1','stationary-2','stationary-3']);
 assert.equal(result.events.filter(e=>e.type==='down'&&e.key==='ArrowRight').length,3);
 assert.deepEqual(result.events.filter(e=>e.type==='down'&&['w','a','s','d','Shift','Space','Control'].includes(e.key)),[]);
 assert.deepEqual(result.events.filter(e=>e.type==='press'&&e.key==='f'),[]);
 assert.deepEqual(result.position,{x:0,y:4,z:68});
});

test('the original QA route retains four walk-then-stop casts and its moving and flying cases',async()=>{
 const result=await observeRoute(false);
 assert.deepEqual(result.casts.map(c=>c.label),['stationary-0','stationary-1','stationary-2','stationary-3','moving-turn-fire','flying-rise-turn-water']);
 assert.equal(result.events.filter(e=>e.type==='down'&&e.key==='w').length,4);
 assert.equal(result.events.filter(e=>e.type==='press'&&e.key==='f').length,1);
 assert.equal(result.casts[4].options.moving,true);assert.equal(result.casts[5].options.flying,true);
});

test('the optional first-person route uses real V and waits for an observed hidden idle; the default sends no view input',async()=>{
 const start=source.indexOf('  // K3-CAST-VIEW-BEGIN'),end=source.indexOf('  // K3-CAST-VIEW-END',start);
 assert.ok(start>=0&&end>start);const viewRoute=source.slice(start,end);
 for(const firstPersonRequested of[false,true]){
  const events=[],state={controls:{firstPerson:false},self:{action:null}},probe={frames:[]};
  const page={keyboard:{async press(key){events.push(key);assert.equal(key,'v');state.controls.firstPerson=true;probe.frames.push({label:'first-person-idle',firstPerson:true,firstPersonHands:{present:true,visible:false,arms:[1,2,3,4]}});}},async waitForFunction(fn){assert.equal(fn(),true);events.push('waited');}};
  await vm.runInNewContext('(async()=>{'+viewRoute+'})()', {firstPersonRequested,page,phase:async()=>{},read:async()=>state,worldV1Review:{stats:()=>state},k3CastProbe:probe});
  assert.deepEqual(events,firstPersonRequested?['v','waited']:[]);
 }
 assert.match(source,/review\.stage\.camera\.getObjectByName\('skeleton-first-person-hands'\)/);
 assert.match(source,/firstPersonHands:handSample\(\)/);
});
