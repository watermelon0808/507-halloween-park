const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const {WebSocket}=require('ws');
const out=path.join(os.homedir(),'Desktop','507_VFX_001_REVIEW','碰撞'), origin='http://127.0.0.1:9031',room='VFXCOL'+Date.now().toString(36);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report={origin,room,method:'One Edge game client pressing keyboard keys. Second independent ordinary game WebSocket client stays still; it also records authoritative movement.',steps:[]};
let b,peer,roster=[];
const save=()=>fs.writeFileSync(path.join(out,'browser-collision.json'),JSON.stringify(report,null,2));
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11','--disable-renderer-backgrounding','--disable-features=CalculateNativeWinOcclusion','--mute-audio']});
 const p=await b.newPage({viewport:{width:1056,height:624}});
 p.setDefaultTimeout(150000);
 await p.goto(origin+'/public/world-v1.html?review=1&room='+room,{waitUntil:'domcontentloaded'});
 await p.locator('#player-name').fill('碰撞实走');await p.locator('#enter').click();await p.locator('body.playing').waitFor();
 const step=async(label)=>{const data=await p.evaluate(()=>{const s=worldV1Review.stats();return {pred:s.self.position,blocked:s.self.blocked,mode:s.self.mode,angle:s.controls.yaw,npc:s.npcs};});report.steps.push({label,...data,authoritative:roster.find(p=>p.name==='碰撞实走')?.position,peer:roster.find(p=>p.name==='静止访客')?.position});console.log(label,data.pred,data.blocked,data.angle);save();return data;};
 async function keyUntil(key,test,limit=14000){await p.keyboard.down(key);try{await p.waitForFunction(test,undefined,{timeout:limit,polling:100});await wait(240);return await step(key);}finally{await p.keyboard.up(key);await wait(230);}}
 peer=new WebSocket('ws://127.0.0.1:9031/ws');
 const peerState=await new Promise((resolve,reject)=>{peer.on('open',()=>peer.send(JSON.stringify({type:'join',room,name:'静止访客'})));peer.on('error',reject);peer.on('message',payload=>{const m=JSON.parse(payload.toString());if(m.players){roster=m.players;if(m.type==='welcome')resolve(m.players.find(p=>p.id===m.id));}});});
 const initial=await step('出生与第二位访客');await wait(350);
 const dx=peerState.position.x-initial.pred.x,dz=peerState.position.z-initial.pred.z;
 const forward=-dx*Math.sin(initial.angle)-dz*Math.cos(initial.angle);
 const strafe=dx*Math.cos(initial.angle)-dz*Math.sin(initial.angle);
 const key=Math.abs(forward)>Math.abs(strafe)?(forward>0?'w':'s'):(strafe>0?'d':'a');
 const hit=await keyUntil(key,()=>worldV1Review.stats().self.blocked?.startsWith('player:'));
 assert.ok(Math.hypot(hit.pred.x-peerState.position.x,hit.pred.z-peerState.position.z)>=.695);
 await p.screenshot({path:path.join(out,'01-同房玩家-接触止步.jpg'),quality:87,type:'jpeg'});
 await p.keyboard.down(key==='s'?'w':key==='w'?'s':key==='d'?'a':'d');await wait(700);await p.keyboard.up(key==='s'?'w':key==='w'?'s':key==='d'?'a':'d');
 const escaped=await step('退离对方');assert.ok(Math.hypot(escaped.pred.x-peerState.position.x,escaped.pred.z-peerState.position.z)>1);
 await p.evaluate(()=>worldV1Review.send({type:'travel',destination:'entry'}));await p.waitForFunction(()=>Math.abs(worldV1Review.stats().self.position.z+80)<2);
 await wait(1000);await step('地图现有暮光大街站');
 // The normal street arrival faces the lake and the turnip NPC stands on the centre line.
 const guide=await keyUntil('w',()=>worldV1Review.stats().self.blocked==='npc:entry-guide',15000);
 assert.ok(guide.pred.z> -86);
 await p.screenshot({path:path.join(out,'02-暮光大街-服务人物止步.jpg'),quality:87,type:'jpeg'});
 // Shift sideways at the same street station into the clockmaker wall south of its door.
 const wall=await keyUntil('a',()=>{const id=worldV1Review.stats().self.blocked||'';return id.startsWith('w1:')||id.startsWith('507-004:');},16000);
 await p.screenshot({path:path.join(out,'03-店铺外墙-实走止步.jpg'),quality:87,type:'jpeg'});
 assert.ok(wall.blocked&&!wall.blocked.startsWith('npc:'));
 report.result='pass';save();
})().catch(e=>{report.error=String(e.stack||e);save();console.error(e);process.exitCode=1;}).finally(async()=>{peer?.close();await b?.close();});
