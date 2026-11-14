import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,startWorldAction,advanceWorldPlayer} from '../src/world-v1/game-rules.js';
import {buildQuidditchFConfig,createQuidditchF,commandQuidditchF,advanceQuidditchF,publicQuidditchF,getQuidditchFSnitch,getQuidditchFHand} from '../src/world-v1/quidditch-f.js';

const config=()=>{
 const c={available:true,center:{x:0,y:34,z:0},halfLength:54,halfWidth:30,minY:24,maxY:54,landing:{x:0,y:4,z:8},referee:{x:0,y:4,z:8},refereeId:'academy-quidditch',botCastIds:['harry','ron','hermione','luna','mcgonagall','snape']};
 c.goals=['amber','violet'].flatMap(team=>[-1,0,1].map((i,j)=>({id:`quidditch-goal-${team}-${j}`,team,position:{x:team==='amber'?-45:45,y:34+i*4,z:i*13},radius:3,normal:{x:team==='amber'?-1:1,y:0,z:0}})));return c;
};
function fixture(){
 const s=createQuidditchF(0,{config:config()}),players=new Map();let time=0;
 const player=id=>{const p=createWorldPlayer(id,id,time,s.config.referee);players.set(id,p);return p;};
 const cmd=(p,action,extra={})=>commandQuidditchF(s,p,{action,...extra},time,{players});
 const tick=(end,step=.025)=>{const events=[];while(time+1e-8<end){time=Math.min(end,time+step);events.push(...advanceQuidditchF(s,{time,players}).events);}return events;};
 const join=(id,team='amber',role='chaser')=>{const p=player(id);assert.ok(!cmd(p,'join',{team,role}).error);return p;};
 const enter=(p,position={x:-20,y:34,z:0})=>{const slot=s.slots.find(q=>q.playerId===p.id);p.action={id:p.id+':actual-takeoff',kind:'broom-takeoff',effectAt:time};p.mode='fly';p.grounded=false;p.position={...position};tick(time+.025);p.action=null;return slot;};
 const start=p=>{assert.ok(!cmd(p,'start').error);tick(8.05);};
 const noBots=()=>{for(const q of s.slots)if(q.npc){q.playerId='idle:'+q.id;q.npc=false;const p=player(q.playerId);p.position={x:-50,y:34,z:28};}};
 return{s,players,player,cmd,tick,join,enter,start,noBots,get time(){return time;}};
}
test('exact 3v3 slots, real six-human competition, captain, role locks and between-game rotation',()=>{
 const f=fixture();const p=f.join('a','amber','seeker');f.join('b','amber');f.join('c','amber');const q=f.join('d','violet','seeker');f.join('e','violet');f.join('f','violet');
 assert.equal(f.s.slots.filter(q=>q.npc).length,0);assert.equal(f.s.slots.filter(q=>q.role==='seeker').length,2);
 assert.match(f.cmd(f.player('g'),'join',{team:'amber',role:'chaser'}).error,/占用/);
 assert.match(f.cmd(q,'start').error,/最先/);assert.ok(!f.cmd(p,'start').error);
 assert.match(f.cmd(p,'role',{role:'chaser'}).error,/锁定/);assert.equal(p.arena,undefined);assert.equal(p.quidditch.role,'seeker');
});
test('merely setting fly or menu actions cannot touch a ball; current shared takeoff must be observed',()=>{
 const f=fixture(),p=f.join('p');f.noBots();f.start(p);p.mode='fly';p.position={x:0,y:34,z:0};f.tick(f.time+.03);
 assert.equal(p.quidditch.entered,false);assert.match(f.cmd(p,'reach').error,/起飞/);assert.match(f.cmd(p,'score').error,/起飞/);
 const slot=f.enter(p);assert.equal(slot.entered,true);assert.ok(!f.cmd(p,'reach').error);assert.equal(f.s.quaffle.ownerId,null);
});
test('throw has windup, uses latest moving hand and aim, and travels rather than menu scoring',()=>{
 const f=fixture(),p=f.join('p');f.noBots();f.start(p);const q=f.enter(p);f.s.quaffle.ownerId=q.id;f.s.quaffle.possessedAt=f.time-1;
 p.aimYaw=0;f.cmd(p,'throw');const action=q.action;f.tick(action.effectAt-.03);assert.equal(f.s.quaffle.ownerId,q.id);
 p.position={x:10,y:34,z:7};p.aimYaw=-Math.PI/2;p.aimPitch=.1;f.tick(action.effectAt+.03);
 assert.equal(f.s.quaffle.ownerId,null);assert.ok(f.s.quaffle.velocity.x>30);assert.ok(Math.abs(f.s.quaffle.velocity.z)<1);assert.ok(f.s.quaffle.position.x>10);assert.equal(f.s.scores.amber,0);
 assert.equal(p.action,null,'ball presentation must not freeze the physics action channel');
});
test('actual ball plane crossing inside a ring awards ten; rim miss and occluding solid do not',()=>{
 for(const scenario of['goal','rim-miss','solid']){
  const f=fixture(),p=f.join('p');f.noBots();f.start(p);f.enter(p);
  f.s.quaffle={ownerId:null,position:{x:44,y:34,z:scenario==='rim-miss'?4:0},velocity:{x:32,y:0,z:0},freeAt:0,lastThrow:{team:'amber'},possessedAt:0};
  let events;if(scenario==='solid'){
   const environment={colliders:[{id:'actual-goal-obstacle',gameBounds:{minX:44.25,maxX:44.4,minY:30,maxY:40,minZ:-2,maxZ:2}}]};
   events=advanceQuidditchF(f.s,{time:f.time+.05,players:f.players,environment}).events;
  }else events=f.tick(f.time+.1);
  assert.equal(f.s.scores.amber,scenario==='goal'?10:0,scenario);assert.equal(events.some(e=>e.kind==='goal'),scenario==='goal');
 }
});
test('reaching catches a moving segment and a steal checks the opponent after the windup',()=>{
 const f=fixture(),p=f.join('p');const enemy=f.join('enemy','violet');f.noBots();f.start(p);const q=f.enter(p,{x:0,y:34,z:0}),e=f.enter(enemy,{x:0,y:34,z:-2});
 p.aimYaw=0;f.cmd(p,'reach');f.s.quaffle.position={x:.28,y:35.2,z:-3};f.s.quaffle.velocity={x:0,y:0,z:12};f.s.quaffle.freeAt=0;f.s.quaffle.lastThrow={team:'violet'};
 f.tick(q.action.recoverAt-.02);assert.equal(f.s.quaffle.ownerId,q.id);
 f.tick(q.readyAt+.01);f.s.quaffle.ownerId=e.id;f.s.quaffle.possessedAt=f.time-1;f.cmd(p,'reach');enemy.position.z=-12;f.tick(q.action.effectAt+.03);assert.equal(f.s.quaffle.ownerId,e.id,'opponent can move away during a steal');
});
test('snitch requires seeker, availability, contact-time proximity; fifty ends and ties remain draws',()=>{
 const f=fixture(),p=f.join('p','amber','seeker'),q=f.join('q','violet');f.noBots();f.start(p);const a=f.enter(p),b=f.enter(q);
 assert.match(f.cmd(q,'catch-snitch').error,/找球手/);assert.match(f.cmd(p,'catch-snitch').error,/二十五/);
 f.tick(f.s.startAt+26);f.s.scores.violet=50;f.cmd(p,'catch-snitch');const t=a.action.effectAt,point=getQuidditchFSnitch(f.s.config,t-f.s.startAt);
 p.position={x:point.x,y:point.y-1.2,z:point.z+.45};p.aimYaw=0;f.tick(t+.025);
 assert.equal(f.s.status,'complete');assert.equal(f.s.scores.amber,50);assert.equal(f.s.winner,'draw');assert.equal(f.s.result,'snitch');
 const g=fixture(),u=g.join('u');g.noBots();g.start(u);g.tick(g.s.endAt+.01,.2);assert.equal(g.s.status,'complete');assert.equal(g.s.winner,'draw');assert.equal(g.s.result,'time');
});
test('single human gets five physical bots; they actually take off and play without awarded menu points',()=>{
 const f=fixture(),p=f.join('p','amber','seeker');f.start(p);f.enter(p);const events=f.tick(70,.05);
 assert.equal(f.s.slots.filter(q=>q.npc).length,5);assert.ok(f.s.slots.filter(q=>q.npc).every(q=>q.tookOff&&q.entered));
 assert.ok(events.some(e=>e.kind==='throw'),'bots must physically possess then throw');assert.ok(events.some(e=>e.kind==='goal'),'bots score by actual flight and hoop crossing');
 assert.equal(f.s.status,'running','NPC seekers leave a fair initial human practice window');
 const bot=f.s.slots.find(q=>q.npc);assert.ok(bot.body.lastSeq>10);assert.equal(bot.body.mode,'fly');
});
test('shared broom physics really supplies admission and return needs an actual landing before claim',()=>{
 const f=fixture(),p=f.join('p');f.noBots();f.start(p);
 let body=startWorldAction(p,{kind:'broom'},f.time,{}).player;
 for(let i=0;i<230;i++){
  const t=f.time+.025,input={seq:i,forward:0,strafe:0,lift:1,yaw:0,pitch:0,sprint:true};body=advanceWorldPlayer(body,input,.025,t,{});Object.assign(p,body);f.tick(t);
 }
 assert.equal(p.quidditch.tookOff,true);assert.equal(p.quidditch.entered,true);
 f.s.status='complete';f.s.winner='draw';p.position={...f.s.config.referee};p.mode='walk';p.grounded=true;p.action=null;f.tick(f.time+.025);
 assert.match(f.cmd(p,'claim').error,/降落/);p.action={kind:'broom-land',id:'actual-land',effectAt:f.time};f.tick(f.time+.025);p.action=null;f.tick(f.time+.025);
 const result=f.cmd(p,'claim');assert.ok(!result.error);assert.equal(result.events[0].stamp,'academy-quidditch');assert.equal(p.quidditch,null);assert.match(f.cmd(p,'claim').error,/报名/);
});
test('disconnect fills the same slot, and public snapshots omit private bot bodies and pending commands',()=>{
 const f=fixture(),p=f.join('p');const q=f.join('q','violet','seeker');f.start(p);const slot=f.enter(q);f.players.delete(q.id);f.tick(f.time+.03);assert.ok(slot.npc);assert.equal(slot.playerId,null);
 const snapshot=publicQuidditchF(f.s,p.id,f.time);assert.equal(snapshot.slots.length,6);assert.ok(snapshot.slots.every(q=>!('body'in q)&&!('pending'in q)&&!('readyAt'in q)));
 assert.equal(snapshot.referee.id,'academy-quidditch');assert.equal(snapshot.rules.goalScore,10);assert.equal(snapshot.rules.snitchScore,50);
});
