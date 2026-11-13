import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {Vector3,Quaternion,Matrix4} from 'three';
const contract=JSON.parse(fs.readFileSync('assets/world-v1/rides/layout.json','utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const records=[];
for(const [id,ride]of Object.entries(contract.rides)){
 const bytes=fs.readFileSync(ride.path),jsonSize=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+jsonSize));let bin,offset=20+jsonSize;
 while(offset<bytes.length){const n=bytes.readUInt32LE(offset);if(bytes.toString('ascii',offset+4,offset+7)==='BIN')bin=bytes.subarray(offset+8,offset+8+n);offset+=n+8;}
 const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
 function at(index,i){const a=g.accessors[index],b=g.bufferViews[a.bufferView],width=widths[a.type],stride=b.byteStride??width*4,start=(b.byteOffset??0)+(a.byteOffset??0)+stride*i;assert.equal(a.componentType,5126);return Array.from({length:width},(_,j)=>bin.readFloatLE(start+j*4));}
 const parents=new Map();g.nodes.forEach((n,i)=>(n.children??[]).forEach(c=>parents.set(c,i)));
 function transforms(time){
  const nodes=g.nodes.map(n=>({p:[...(n.translation??[0,0,0])],q:[...(n.rotation??[0,0,0,1])],s:[...(n.scale??[1,1,1])]}));
  for(const clip of g.animations??[])for(const channel of clip.channels){
   const sampler=clip.samplers[channel.sampler],a=g.accessors[sampler.input];let i=0;
   while(i<a.count-2&&at(sampler.input,i+1)[0]<time)i++;
   const ta=at(sampler.input,i)[0],tb=at(sampler.input,Math.min(i+1,a.count-1))[0],f=Math.max(0,Math.min(1,(time-ta)/(tb-ta||1))),va=at(sampler.output,i),vb=at(sampler.output,Math.min(i+1,a.count-1)),node=nodes[channel.target.node];
   assert.equal(sampler.interpolation??'LINEAR','LINEAR');
   if(channel.target.path==='rotation')node.q=new Quaternion().fromArray(va).slerp(new Quaternion().fromArray(vb),f).toArray();
   else if(channel.target.path==='translation')node.p=va.map((v,j)=>v+(vb[j]-v)*f);
   else if(channel.target.path==='scale')node.s=va.map((v,j)=>v+(vb[j]-v)*f);
  }
  const cache=new Map();function world(i){if(cache.has(i))return cache.get(i);const n=nodes[i],m=new Matrix4().compose(new Vector3().fromArray(n.p),new Quaternion().fromArray(n.q),new Vector3().fromArray(n.s));if(parents.has(i))m.premultiply(world(parents.get(i)));cache.set(i,m);return m;}return world;
 }
 let maxPositionError=0,maxQuaternionError=0,comparisons=0;
 for(const seat of ride.seats){
  if(id==='coaster'){
   assert.equal(ride.sampling?.kind,'base-grid-plus-source-motion-keys','Coaster pose extraction must retain source motion knots');
   assert.equal(seat.samples.length,ride.sampling.sampleCount);const times=seat.samples.map(s=>s.time),contains=t=>times.some(v=>Math.abs(v-t)<1e-8);
   for(let n=0;n<=Math.round(ride.duration/.125);n++)assert.ok(contains(n*.125),'Missing base-grid time');
   for(const t of ride.sampling.nativeMotionKeyTimes)assert.ok(contains(t),'Missing authored motion knot');
   for(let n=1;n<times.length;n++)assert.ok(times[n]>times[n-1]&&times[n]-times[n-1]<=.125+1e-8,'Invalid nonuniform sampling gap');
  }else assert.equal(seat.samples.length,Math.round(ride.duration/.125)+1);
  const i=g.nodes.findIndex(n=>n.name===seat.id);assert.ok(i>=0,'Missing actual seat '+seat.id);
  for(const sampleIndex of [0,1,43,Math.floor((seat.samples.length-1)/2),seat.samples.length-1]){
   const sample=seat.samples[sampleIndex],m=transforms(sample.time)(i),p=new Vector3(),q=new Quaternion(),s=new Vector3();m.decompose(p,q,s);
   const expected=new Vector3(sample.position.x,sample.position.y,sample.position.z),expectedQ=new Quaternion().fromArray(sample.rotation),error=p.distanceTo(expected),angle=q.angleTo(expectedQ);maxPositionError=Math.max(maxPositionError,error);maxQuaternionError=Math.max(maxQuaternionError,angle);assert.ok(error<.0004,`${id} seat${seat.index} GLB/table position ${error}`);assert.ok(angle<.0005,`${id} GLB/table rotation ${angle}`);
   const eye=new Vector3(sample.eye.x,sample.eye.y,sample.eye.z),up=new Vector3(sample.up.x,sample.up.y,sample.up.z);assert.ok(Math.abs(up.length()-1)<1e-5);assert.ok(eye.distanceTo(expected.clone().addScaledVector(up,.67))<.0001);comparisons++;
  }
  const first=seat.samples[0],last=seat.samples.at(-1);assert.ok(Math.hypot(first.position.x-last.position.x,first.position.y-last.position.y,first.position.z-last.position.z)<.002,`${id} complete period closure`);
 }
 assert.equal(ride.animation.start,0);assert.ok(Math.abs(ride.animation.end-ride.duration)<1e-5);assert.equal(sha(bytes),ride.sha256);
 const listed=ride.boarding.boardableSeatIndices;assert.ok(listed.length);for(const index of listed){assert.ok(ride.boarding.paths[index]?.length>=3);assert.ok(ride.boarding.paths[index].every(p=>Object.values(p).every(Number.isFinite)));}
 if(id==='ferris')assert.deepEqual(listed,[0]);if(id==='coaster')assert.deepEqual(listed,[0,1]);
 for(const hinge of ride.hinges){const node=g.nodes.find(n=>n.name===hinge.name);assert.ok(node&&node.children?.length,'Hinge must retain its own visible leaf/bar');assert.equal(hinge.verifiedFromActualGltfNode,true);assert.ok(Math.abs(Math.hypot(...hinge.axis)-1)<1e-8);assert.deepEqual(hinge.closedRotation,node.rotation??[0,0,0,1]);}
 records.push({id,passed:true,bytes:bytes.length,seatComparisons:comparisons,maxPositionError,maxQuaternionError,boardableSeatIndices:listed,hinges:ride.hinges.length,start:ride.animation.start,duration:ride.duration});
}
assert.equal(sha(fs.readFileSync(contract.source)),contract.sourceSha256);
fs.writeFileSync('output/world-v1-rides-export-verification.json',JSON.stringify({passed:true,timestamp:new Date().toISOString(),source:contract.source,sourceSha256:contract.sourceSha256,scope:'Actual glTF animation channels evaluated independently against Blender authority tables; coaster includes every source motion knot in addition to the .125-second base grid. No browser or visual approval.',records},null,2));
console.log(JSON.stringify({passed:true,records},null,2));
