import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {selectNPCFocusH,npcFocusPromptH,stripNPCPromptH,NPC_CONTACT_RANGE_H} from '../src/world-v1/npc-focus-h.js';
import {createNamedNPCs,interactNamedNPC,advanceNamedNPCs,publicNamedNPCs} from '../src/world-v1/named-npcs.js';
import {createWorldPlayer,worldDistance} from '../src/world-v1/game-rules.js';

const definitions=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/named-npc-placements.json',import.meta.url))).characters,T=1000;
const environment={dayMode:'day',colliders:[],walkSurfaces:definitions.map(d=>({id:d.id+'-focus-test-floor',gameVertices:[[d.home.x-40,d.home.y,d.home.z-40],[d.home.x+40,d.home.y,d.home.z-40],[d.home.x+40,d.home.y,d.home.z+40],[d.home.x-40,d.home.y,d.home.z+40]]}))};
function fixture(id='hagrid'){
 const states=createNamedNPCs(definitions,T),p=createWorldPlayer('focus-player','同学',T,{...states[id].position,x:states[id].position.x+1}),players=new Map([[p.id,p]]);let time=T;
 const candidates=Object.values(states).map(s=>({id:s.id,name:({'hagrid-creature':'微翼幼兽',hagrid:'海格',noface:'无脸男',nyanko:'猫咪老师'})[s.id],role:'named-character',position:{...s.position},interactionRadius:4.5}));
 const tick=t=>{advanceNamedNPCs(states,{time:t,players,environment,definitions});time=t;},press=id=>interactNamedNPC(states,id,p,{time,environment,definitions}),focus=options=>selectNPCFocusH({player:p,candidates,namedStates:publicNamedNPCs(states),time,...options});
 return{states,p,players,candidates,tick,press,focus,get time(){return time;}};
}
function receiveFeed(f){f.press('hagrid');f.tick(T+1.25);assert.equal(f.p.action.kind,'npc-receive');f.tick(T+2.5);assert.equal(f.states.hagrid.phase,'await-feed');
 // Match the server's public field derived from its successful feed token.
 // The helper is never given _private/feedHolders or allowed to mint tokens.
 f.p.npcHeldProp={characterId:'hagrid',kind:'feed'};
}

test('real Hagrid/cub placement: a held public feed selects the cub even when Hagrid is closer, with actual timed server feed preserved',()=>{
 const f=fixture();receiveFeed(f);const h=f.states.hagrid,c=f.states['hagrid-creature'];f.p.position={x:h.position.x+.6,y:c.position.y,z:c.position.z};assert.ok(worldDistance(f.p.position,h.position)<worldDistance(f.p.position,c.position));
 const before=structuredClone({player:f.p,publicStates:publicNamedNPCs(f.states)}),selected=f.focus();assert.equal(selected.npc.id,'hagrid-creature');assert.equal(selected.canInteract,true);assert.equal(selected.contactReady,true);assert.equal(selected.prompt,'把饲料递给幼兽');assert.deepEqual({player:f.p,publicStates:publicNamedNPCs(f.states)},before,'Selecting focus performs no state transition or send');
 const action=f.press(selected.npc.id).event.action;assert.equal(action.kind,'npc-feed');assert.ok(action.effectAt>f.time+.3);assert.equal(f.p.souvenirs,undefined);f.tick(action.effectAt-.001);assert.equal(f.p.action.npcContactApplied,undefined);f.tick(action.effectAt+.001);assert.equal(f.p.action.npcContactApplied,true);assert.equal(f.p.souvenirs,undefined);f.tick(action.startAt+2.05);assert.deepEqual(f.p.souvenirs,['hagrid-care']);
});

test('held feed approach is measured against1.55m actual contact, not the selection/guidance envelope or smoothed avatar',()=>{
 const f=fixture();receiveFeed(f);const c=f.states['hagrid-creature'];f.p.position={...c.position,x:c.position.x-2.1};
 const cub=f.candidates.find(n=>n.id===c.id);cub.position={...f.p.position}; // Deliberately stale/interpolated position must not fake contact.
 const selected=f.focus();assert.equal(selected.npc.id,c.id);assert.equal(selected.canInteract,false);assert.equal(selected.reason,'approach');assert.ok(Math.abs(selected.additionalDistance-.55)<1e-8);assert.match(selected.prompt,/再走近 0\.6 米/);assert.ok(!f.press(c.id).event);assert.equal(f.p.action.kind,'npc-receive');
 f.p.position={...c.position,x:c.position.x-5};const guidance=f.focus();assert.equal(guidance.npc.id,c.id);assert.equal(guidance.canInteract,false);assert.match(guidance.prompt,/再走近 3\.5 米/);assert.ok(!f.press(c.id).event,'The UI guidance does not widen actual server interaction/contact bounds');
 f.p.position={...c.position,x:c.position.x-NPC_CONTACT_RANGE_H};assert.equal(f.focus().canInteract,true);assert.equal(f.press(c.id).event.action.kind,'npc-feed');
});

test('No-Face greeting at3m stays available; receiving an offered ticket requires real arm contact and never grants at button-selection time',()=>{
 const f=fixture('noface'),n=f.states.noface;f.p.position={...n.position,x:n.position.x+3};let selected=f.focus();assert.equal(selected.npc.id,'noface');assert.equal(selected.contactRequired,false);assert.equal(selected.canInteract,true);assert.match(selected.prompt,/打招呼/);assert.ok(f.press('noface').notice.includes('注意'));assert.equal(f.states.noface.phase,'greet');assert.equal(f.focus().canInteract,false);
 f.tick(T+1.4);f.tick(T+2.61);selected=f.focus();assert.equal(selected.contactRequired,true);assert.equal(selected.canInteract,false);assert.match(selected.prompt,/再走近 1\.5 米/);assert.ok(!f.press('noface').event);assert.equal(f.p.souvenirs,undefined);
 f.p.position={...n.position,x:n.position.x+1.55};assert.equal(f.focus().canInteract,true);const action=f.press('noface').event.action;assert.equal(action.kind,'npc-receive');assert.ok(action.effectAt>f.time+.3);assert.equal(f.p.souvenirs,undefined);f.tick(action.effectAt+.001);assert.deepEqual(f.p.souvenirs,['noface-ticket']);
});

test('contact boundary hints agree with unchanged live rules for Hagrid and Nyanko',()=>{
 for(const id of['hagrid','nyanko'])for(const distance of[1.55,1.5501,2.5]){const f=fixture(id),n=f.states[id];f.p.position={...n.position,x:n.position.x+distance};const focus=f.focus(),result=f.press(id);assert.equal(focus.npc.id,id);assert.equal(focus.canInteract,distance===1.55,id+' '+distance);assert.equal(!!f.states[id].ownerId,distance===1.55);if(distance!==1.55){assert.match(result.notice,/靠近/);assert.equal(focus.reason,'approach');}}
});

test('missing/wrong feed, unloaded actors, public opacity and busy recovery preserve the two-step public focus contract',()=>{
 const f=fixture(),h=f.states.hagrid,c=f.states['hagrid-creature'];f.p.position={...h.position,x:h.position.x+.1};assert.equal(f.focus().npc.id,'hagrid');f.p.npcHeldProp={characterId:'other',kind:'feed'};assert.equal(f.focus().npc.id,'hagrid');f.p.npcHeldProp={characterId:'hagrid',kind:'feed'};
 const cubCandidate=f.candidates.find(n=>n.id===c.id);cubCandidate.enabled=false;assert.equal(f.focus().npc.id,'hagrid');cubCandidate.enabled=true;cubCandidate.avatar=null;assert.equal(f.focus().npc.id,'hagrid');cubCandidate.avatar={};c.opacity=0;assert.equal(f.focus().npc.id,'hagrid');c.opacity=1;f.p.position={...c.position,x:c.position.x+.5};f.p.action={kind:'npc-receive',endAt:T+.25,cancelled:true};assert.equal(f.focus().reason,'player-busy');assert.match(f.focus().prompt,/收势/);delete f.p.action;
 const publicOnly=publicNamedNPCs(f.states),map=new Map(publicOnly.map(s=>[s.id,s]));assert.ok(publicOnly.every(s=>!('_private'in s)));const focus=selectNPCFocusH({player:f.p,candidates:f.candidates,namedStates:map,time:T});assert.equal(focus.npc.id,c.id);
});

test('UI prompt helper removes duplicate E instructions without deleting ordinary character names or words',()=>{
 for(const[a,b]of[['E 靠近打招呼','靠近打招呼'],['按 E 与海格交谈','与海格交谈'],['已领饲料后，走近幼兽按E','已领饲料后，走近幼兽'],['再靠近一点，等收手后按 E 重新互动','再靠近一点，等收手后重新互动'],['EVA 引导员','EVA 引导员'],['欢迎来到 E 区','欢迎来到 E 区'],['按 Enter 确认','按 Enter 确认'],['按 Escape 退出','按 Escape 退出']])assert.equal(stripNPCPromptH(a),b);
 const f=fixture('noface');const prompt=npcFocusPromptH({player:f.p,npc:f.candidates.find(n=>n.id==='noface'),state:publicNamedNPCs(f.states).find(n=>n.id==='noface'),time:T});assert.ok(prompt.canInteract);assert.ok(!/^E\s/.test(prompt.prompt));
});
