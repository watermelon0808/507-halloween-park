import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayerToTime,WORLD_LIMITS} from '../src/world-v1/game-rules.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';
const EPOCH=1790000000,input=(seq,moving)=>({seq,forward:moving?1:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false});
function simulate({fps=60,edgeSend=false,coalesced=false}){
 let authority=createWorldPlayer('tap','Tap',EPOCH),prediction=createWorldPrediction();prediction.receive(authority,{});
 let seq=0,moving=false,lastSend=0,nextFrame=1000/fps,previous=prediction.presentation(),history=[],inbound=[],outbound=[],sent=[],rows=[];
 const transmit=ms=>{const v=input(++seq,moving);sent.push({ms,forward:v.forward,seq:v.seq});outbound.push({at:coalesced&&ms<200?250:ms+100,value:v});};
 transmit(0);
 for(let ms=1;ms<=2000;ms++){
  if(ms===10||ms===42){moving=ms===10;if(edgeSend)transmit(ms);}
  while(outbound.length&&outbound[0].at<=ms){const {value}=outbound.shift(),frame={at:EPOCH+ms/1000,input:value,leaseSeconds:.75};if(history.at(-1)?.at===frame.at)history[history.length-1]=frame;else history.push(frame);}
  if(ms%50===0){authority=advanceWorldPlayerToTime(authority,history,EPOCH+ms/1000,{});if(history.length>1)history.splice(0,history.length-1);inbound.push({at:ms+100,state:structuredClone(authority)});}
  while(inbound.length&&inbound[0].at<=ms)prediction.receive(inbound.shift().state,{});
  if(ms+1e-6>=nextFrame){const t=EPOCH+ms/1000,dt=1/fps;
   if(ms-lastSend>50){lastSend=ms;transmit(ms);}
   prediction.advance(input(++seq,moving),t,dt,{});const shown=prediction.presentation();rows.push({ms,shownDistance:WORLD_LIMITS.walkSpeed*0+(-80-shown.z),authorityDistance:-80-authority.position.z,reverse:shown.z-previous.z>1e-5?shown.z-previous.z:0,remainingOffset:prediction.stats().remainingDisplayError});previous=shown;nextFrame+=1000/fps;
  }
 }
 return{fps,edgeSend,coalesced,tapMs:[10,42],movingMessages:sent.filter(v=>v.forward).length,peakForward:Math.max(...rows.map(v=>v.shownDistance)),finalForward:rows.at(-1).shownDistance,authorityForward:-80-authority.position.z,reverseFrames:rows.filter(v=>v.reverse>0).length,maxReverse:Math.max(...rows.map(v=>v.reverse)),sent,rows};
}
const cases=[simulate({fps:60}),simulate({fps:30}),simulate({fps:60,edgeSend:true}),simulate({fps:60,edgeSend:true,coalesced:true})];
assert.equal(cases[0].movingMessages,0);assert.ok(cases[0].peakForward>.1&&cases[0].finalForward<.001&&cases[0].reverseFrames>0);
assert.equal(cases[1].movingMessages,0);assert.ok(cases[2].movingMessages>0&&cases[2].authorityForward>.1);assert.equal(cases[3].authorityForward,0);
const report={createdAt:new Date().toISOString(),scope:'Pure-CPU reproduction of actual D1 client 50ms poll/keyboard-only key-set transitions and shared prediction/authority functions. No GPU, browser, live service mutation or claim of real WAN measurements.',sourceObservations:{client:'keydown adds held key, keyup deletes it; only frame poll sends input after >50ms. A 32ms pulse can fall entirely between polls.',prediction:'advance only bounds opposite correction when this frame has nonzero actual movement; on release it converges toward a stationary authority.',server:'same receipt timestamps replace earlier history frames; clock-coalesced press/release events lose their duration even with immediate edge sends.'},cases,passed:true};
fs.writeFileSync('output/world-v1-short-tap-cpu-audit-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,cases:cases.map(({sent,rows,...v})=>v)}));
