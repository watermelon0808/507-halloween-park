import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {createWorldPlayer,startWorldAction,advanceWorldPlayer,isWorldJumpRequestId} from '../src/world-v1/game-rules.js';

const epoch=1790000000;
test('jump prediction correlation is bounded while its clock and origin remain authoritative',()=>{
 const p=createWorldPlayer('owner','Owner',epoch),requestId='owner:jump:1',message={kind:'jump',requestId,startAt:0,effectAt:0,endAt:1e20,origin:{x:1e6,y:1e6,z:1e6}},r=startWorldAction(p,message,epoch,{});
 assert.equal(r.error,undefined);assert.equal(r.player.action.requestId,requestId);assert.equal(r.player.action.startAt,epoch);assert.ok(Math.abs(r.player.action.effectAt-epoch-.12)<1e-6);assert.deepEqual(r.player.action.origin,p.position);assert.equal(p.action,null);
 for(const bad of['','x'.repeat(65),'space here','../jump',42,null,{}]){assert.equal(isWorldJumpRequestId(bad),false);const denied=startWorldAction(p,{kind:'jump',requestId:bad},epoch,{});assert.ok(denied.error);assert.equal(denied.player,p);}
 const legacy=startWorldAction(p,{kind:'jump'},epoch,{});assert.equal(legacy.error,undefined);assert.equal(legacy.player.action.requestId,undefined);
});

test('jump correlation does not bypass airborne, timed action or ride guards',()=>{
 const p=createWorldPlayer('owner','Owner',epoch),message={kind:'jump',requestId:'owner:jump:1'};
 for(const blocked of[{...p,grounded:false},{...p,mode:'fly'},{...p,ride:{id:'carousel'}},startWorldAction(p,{kind:'cast',element:'fire'},epoch,{}).player])assert.ok(startWorldAction(blocked,message,epoch,{}).error);
 let jumping=startWorldAction(p,message,epoch,{}).player;jumping=advanceWorldPlayer(jumping,{seq:1,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:true},.2,epoch+.2,{});
 assert.ok(jumping.position.y>p.position.y);assert.ok(startWorldAction(jumping,{kind:'jump',requestId:'owner:jump:2'},epoch+.2,{}).error);
});

async function connect(port){
 const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws'),messages=[];ws.on('message',data=>messages.push(JSON.parse(data)));ws.on('error',()=>{});
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
 const wait=async(predicate,after=0)=>{const deadline=Date.now()+4000;while(Date.now()<deadline){const found=messages.slice(after).find(predicate);if(found)return found;await new Promise(resolve=>setTimeout(resolve,5));}throw Error('Jump protocol message timeout');};
 const send=message=>ws.send(JSON.stringify(message));send({type:'join',room:'JUMP_PROTOCOL',name:'Jump protocol'});const welcome=await wait(m=>m.type==='welcome');return{ws,messages,wait,send,id:welcome.id};
}

test('authoritative jump results are ordered, quiet under repeated presses and cannot replay an old request',async t=>{
 let time=epoch;const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());const c=await connect(app.port);t.after(()=>c.ws.close());const room=app.rooms.get('JUMP_PROTOCOL'),player=()=>room.players.get(c.id),id=n=>c.id+':jump:'+n;
 async function request(requestId,extra={}){const after=c.messages.length;c.send({type:'action',kind:'jump',requestId,...extra});return c.wait(m=>m.type==='jump-result'&&m.requestId===(isWorldJumpRequestId(requestId)?requestId:null),after);}
 const before=c.messages.length,first=await request(id(1),{startAt:0,effectAt:0,position:{x:10000,y:10000,z:10000}});assert.equal(first.accepted,true);assert.equal(first.action.requestId,id(1));assert.equal(first.action.startAt,time);assert.deepEqual(first.action.origin,player().position);
 await c.wait(m=>m.type==='action'&&m.action.requestId===id(1),before);assert.ok(c.messages.findIndex((m,i)=>i>=before&&m.type==='jump-result')<c.messages.findIndex((m,i)=>i>=before&&m.type==='action'));
 const originalAction=player().action.id,noticeStart=c.messages.length;
 for(let serial=2;serial<=8;serial++){const result=await request(id(serial));assert.equal(result.accepted,false);assert.equal(result.player.id,c.id);assert.equal(result.player.action.id,originalAction);assert.equal(player().action.id,originalAction);}
 assert.equal(c.messages.slice(noticeStart).filter(m=>m.type==='notice').length,0,'repeated jump keys do not flood busy notices or enqueue more actions');
 for(let i=0;i<24;i++){time+=.05;app.tick();}assert.equal(player().action,null);assert.equal(player().grounded,true);
 assert.equal((await request(id(1))).accepted,false,'accepted request cannot relaunch after cooldown');assert.equal((await request(id(7))).accepted,false,'a previously rejected request cannot later turn into a queued jump');assert.equal(player().action,null);
 for(const malformed of['some-other-player:jump:9',c.id+':jump:0',c.id+':jump:09',c.id+':jump:9007199254740992','x'.repeat(65),{sequence:9}]){assert.equal((await request(malformed)).accepted,false);assert.equal(player().action,null);}
 const second=await request(id(9));assert.equal(second.accepted,true);assert.equal(second.action.startAt,time);assert.notEqual(second.action.id,originalAction);
 for(let i=0;i<24;i++){time+=.05;app.tick();}
 const p=player();p.action={kind:'element-fire',element:'fire',id:'trusted-cast',startAt:time,effectAt:time+.5,recoverAt:time+1,endAt:time+1.3};assert.equal((await request(id(10))).accepted,false);assert.equal(player().action.id,'trusted-cast');
 p.action=null;p.ride={id:'carousel'};assert.equal((await request(id(11))).accepted,false);assert.equal(player().ride.id,'carousel');p.ride=null;
 p.grounded=false;assert.equal((await request(id(12))).accepted,false);assert.equal(player().action,null);p.grounded=true;
 const legacyStart=c.messages.length;c.send({type:'action',kind:'jump'});const legacy=await c.wait(m=>m.type==='action'&&m.action.kind==='jump',legacyStart);assert.equal(legacy.action.requestId,undefined,'legacy clients keep their existing request path');
});
