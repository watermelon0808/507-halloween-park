import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,startWorldAction,advanceWorldPlayer,WORLD_ELEMENTS} from '../src/world-v1/game-rules.js';
import {getSkillHudState,skillActionPhase,createSkillHud,getSkillCountdown} from '../src/world-v1/skill-hud.js';
import fs from 'node:fs';

const epoch=1.79e9,row=(state,id)=>getSkillHudState(state).find(row=>row.id===id),input={seq:1,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false};
test('all five skills show their actual release duration and one shared cooldown, with exact action boundaries',()=>{
 for(const[id,phases]of Object.entries(WORLD_ELEMENTS)){
  const player=startWorldAction(createWorldPlayer('hud','HUD',epoch),{kind:'cast',element:id},epoch).player,a=player.action;
  assert.equal(skillActionPhase(a,epoch).phase,'windup');assert.equal(skillActionPhase(a,a.effectAt).phase,'active');assert.equal(skillActionPhase(a,a.recoverAt).phase,'recovery');assert.equal(skillActionPhase(a,a.endAt),null);
  for(const time of[epoch,a.effectAt,a.recoverAt,a.endAt+.05]){
   const rows=getSkillHudState({player,time});for(const item of rows.filter(r=>Object.hasOwn(WORLD_ELEMENTS,r.id)))assert.equal(item.cooldownRemaining,Math.max(0,player.cooldowns.cast-time));
   const active=rows.find(r=>r.id===id);assert.ok(active.timing.includes('释放 '+phases.active+'秒'));assert.ok(active.title.includes('五种元素共享冷却'));
  }
  const afterAction=row({player,time:a.endAt+.05},id);assert.equal(afterAction.phase,'cooldown');assert.equal(afterAction.activeRemaining,0);assert.ok(afterAction.cooldownRemaining>0);
  const ready=row({player,time:player.cooldowns.cast},id);assert.equal(ready.cooldownRemaining,0);assert.equal(ready.status,'可释放');
 }
});
test('giant buff, animation phase and cooldown remain separate and use authority expiry, including cancellation',()=>{
 let player=startWorldAction(createWorldPlayer('giant','HUD',epoch),{kind:'giant'},epoch).player,a=player.action;
 assert.ok(!player.giantUntil);assert.equal(player.cooldowns.giant-epoch,45);assert.equal(row({player,time:epoch},'giant').buffRemaining,0);
 player=advanceWorldPlayer(player,input,.05,a.effectAt);const now=a.effectAt+.2,giant=row({player,time:now},'giant');
 assert.ok(Math.abs(giant.buffRemaining-14.8)<1e-6);assert.ok(giant.status.includes('变身'));assert.ok(giant.status.includes('巨化'));assert.ok(giant.status.includes('冷却'));assert.ok(giant.timing.includes('15秒'));assert.ok(giant.timing.includes('45秒'));
 const afterBuff=row({player,time:player.giantUntil},'giant');assert.equal(afterBuff.buffRemaining,0);assert.ok(afterBuff.cooldownRemaining>0);assert.equal(afterBuff.phase,'cooldown');
 const cancelled=row({player:{...player,action:null,giantUntil:0},time:now},'giant');assert.equal(cancelled.buffRemaining,0);assert.equal(cancelled.phase,'cooldown');
});
test('broom uses actual variable landing endpoints; HUD states do not falsely claim day or ride availability',()=>{
 const player=createWorldPlayer('broom','HUD',epoch),takeoff=startWorldAction(player,{kind:'broom'},epoch).player;
 assert.ok(row({player:takeoff,time:takeoff.action.effectAt},'broom').status.includes('升空'));
 const land={...player,mode:'fly',action:{kind:'broom-land',startAt:epoch,effectAt:epoch+3.7,recoverAt:epoch+3.85,endAt:epoch+4.6}};
 assert.equal(row({player:land,time:epoch+1.2},'broom').status,'下降 2.5秒');assert.equal(row({player:land,time:epoch+3.85},'broom').status,'收起 0.8秒');
 assert.equal(row({player,time:epoch,dayMode:'day'},'fire').status,'夜晚开放');assert.equal(row({player,time:epoch,dayMode:'day',canCastByDay:true},'fire').status,'可释放');assert.equal(row({player:{...player,ride:{id:'coaster'}},time:epoch},'fire').status,'乘坐中');
 assert.deepEqual(getSkillHudState({player,time:NaN}),[]);
});
test('main park hides the entire skill UI on the first daytime frame, even during an active skill',()=>{
 const controls=Object.fromEntries(['#skill-countdown','#aim-setting','#day-broom-hint'].map(id=>[id,{hidden:true,textContent:''}]));
 const root={hidden:true,querySelectorAll:()=>[],ownerDocument:{querySelector:id=>controls[id]}},hud=createSkillHud(root);
 const player=startWorldAction(createWorldPlayer('switch','Switch',epoch),{kind:'cast',element:'lightning'},epoch).player;
 const state={mainParkOnly:true,player,time:epoch,canCastByDay:true};
 const update=dayMode=>hud.update({...state,dayMode});
 assert.ok(update('night'));assert.equal(root.hidden,false);assert.equal(controls['#skill-countdown'].hidden,false);assert.equal(controls['#aim-setting'].hidden,false);
 assert.ok(update('day'));assert.equal(root.hidden,true);assert.equal(controls['#skill-countdown'].hidden,true);assert.equal(controls['#aim-setting'].hidden,true);assert.equal(controls['#day-broom-hint'].hidden,false);
 assert.equal(getSkillCountdown({...state,dayMode:'day',player:{...player,giantUntil:epoch+10}}),'');
 assert.ok(update('night'));assert.equal(root.hidden,false);assert.equal(controls['#day-broom-hint'].hidden,true);
 const html=fs.readFileSync(new URL('../public/world-v1.html',import.meta.url),'utf8');
 assert.match(html,/<div id="skills" hidden/);assert.doesNotMatch(html,/day-training|元素课程|前往魔法学院/);
});
test('DOM updates are capped at ten per second, dirty-only, and preserve clicks and movement controls',()=>{
 let writes=0;const timing={_text:'',get textContent(){return this._text;},set textContent(v){this._text=v;writes++;}},status={...timing},attrs=new Map(),button={dataset:{element:'fire'},title:'',disabled:false,onclick:()=>{},querySelector:s=>s==='.skill-timing'?timing:status,getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>{attrs.set(k,v);writes++;}},onClick=button.onclick,hud=createSkillHud({querySelectorAll:()=>[button]}),player=createWorldPlayer('dom','HUD',epoch);
 assert.equal(hud.update({player,time:epoch}),true);const previous=writes;for(let n=1;n<6;n++)assert.equal(hud.update({player,time:epoch+n/60}),false);assert.equal(writes,previous);
 assert.equal(hud.update({player,time:epoch+.2}),true);assert.equal(writes,previous);assert.equal(button.disabled,false);assert.equal(button.onclick,onClick);
 assert.equal(hud.update({player,time:epoch-1}),true,'A clock correction must not freeze HUD updates');
});
test('compact HUD shows only the current phase, never a cooldown-only central card or permanent timing row',()=>{
 const player=startWorldAction(createWorldPlayer('compact','HUD',epoch),{kind:'cast',element:'fire'},epoch).player,a=player.action;
 assert.equal(getSkillCountdown({player,time:a.effectAt+.4}),'火焰 · 释放 1.1秒');
 assert.match(getSkillCountdown({player,time:a.recoverAt+.1}),/^火焰 · 收招/);
 assert.equal(getSkillCountdown({player,time:a.endAt+.05}),'');assert.ok(player.cooldowns.cast>a.endAt+.05);
 assert.equal(getSkillCountdown({player:{...player,action:null,giantUntil:epoch+15},time:epoch+1}),'巨化剩余 14.0秒');
 const html=fs.readFileSync(new URL('../public/world-v1.html',import.meta.url),'utf8');assert.ok(!/class="skill-(?:timing|state)"|id="skill-help"/.test(html));assert.match(html,/id="skill-countdown"/);
});
test('tiny button cooldown and the single action countdown both disappear at their own real endpoints',()=>{
 const cooldown={textContent:'',hidden:true},countdown={textContent:'',hidden:true},attrs=new Map(),button={dataset:{element:'fire'},title:'',disabled:false,onclick:()=>{},querySelector:()=>cooldown,getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v)},hud=createSkillHud({querySelectorAll:()=>[button],ownerDocument:{querySelector:()=>countdown}}),player=startWorldAction(createWorldPlayer('cd','HUD',epoch),{kind:'cast',element:'fire'},epoch).player;
 hud.update({player,time:epoch});assert.equal(cooldown.hidden,false);assert.equal(countdown.hidden,false);
 hud.update({player,time:player.action.endAt+.05});assert.equal(countdown.hidden,true);assert.equal(cooldown.hidden,false);
 hud.update({player,time:player.cooldowns.cast+.2});assert.equal(cooldown.textContent,'');assert.equal(cooldown.hidden,true);assert.equal(countdown.hidden,true);assert.equal(button.disabled,false);
});
