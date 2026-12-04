import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const client=readFileSync(new URL('../src/world-v1/client.js',import.meta.url),'utf8');
const start=client.indexOf('async function downloadParadePhoto(');
const end=client.indexOf('\nfunction frame(',start);
assert.ok(start>=0&&end>start);

function shoot(){
 const clicks=[],notices=[],timers=[],revoked=[];
 const canvas=(frame='')=>({
  frame,width:4,height:4,
  toBlob(done,type){assert.equal(type,'image/png');done({frame:this.frame});},
  getContext(){return {drawImage:source=>{this.frame=source.frame;}};}
 });
 const live=canvas('the shutter frame');
 const document={createElement(tag){
  if(tag==='canvas')return canvas();
  assert.equal(tag,'a');
  return {click(){clicks.push([this.download,this.href]);}};
 }};
 const context={stage:{renderer:{domElement:live}},document,
  URL:{createObjectURL:blob=>'blob:'+blob.frame,revokeObjectURL:value=>revoked.push(value)},
  notify:value=>notices.push(value),setTimeout:cb=>timers.push(cb)};
 const save=vm.runInNewContext('('+client.slice(start,end)+')',context);
 return {live,canvas,clicks,notices,timers,revoked,save};
}

test('ordinary shutter output keeps the PNG filename, captures once and releases its download URL',async()=>{
 const f=shoot();
 const writing=f.save(null);
 f.live.frame='next frame';
 await writing;
 assert.deepEqual(f.clicks,[['暮光乐园-巡游合照.png','blob:the shutter frame']]);
 assert.equal(f.notices.length,1);
 f.timers[0]();
 assert.deepEqual(f.revoked,['blob:the shutter frame']);
});

test('a successful depth read saves the focused image, a failed read saves the same original frame',async()=>{
 for(const succeeds of [true,false]){
  const f=shoot();
  let resolve,reject;
  const pending=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
  const writing=f.save(pending);
  f.live.frame='next frame';
  if(succeeds)resolve(f.canvas('focused'));else reject(new Error('read failed'));
  await writing;
  assert.deepEqual(f.clicks,[['暮光乐园-巡游合照.png',succeeds?'blob:focused':'blob:the shutter frame']]);
  assert.equal(f.notices.length,1);
 }
});
