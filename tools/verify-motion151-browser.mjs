import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url);
async function result(file){const text=await readFile(new URL('output/'+file,root),'utf8');return JSON.parse(text.split('### Result\n')[1]?.split('\n###')[0]??text.replaceAll('\r','').split('### Result\n')[1]?.split('\n###')[0]);}
const jump=await result('motion151-jump-browser.txt'),flight=await result('motion151-flight-browser.txt'),modal=await result('motion151-modal-flight-browser.txt'),aim=await result('motion151-aim-browser.txt');
const numbers=s=>s.map(p=>({...p,x:Number(p.x),y:Number(p.y),z:Number(p.z)}));
const planar=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z),j=numbers(jump),f=numbers(flight),m=numbers(modal);
const phases=(samples,label)=>samples.filter(s=>s.label===label),checks=[];
function check(name,condition){assert.ok(condition,name);checks.push({name,passed:true});}
const activeJump=j.filter(s=>s.action==='jump'),height=Math.max(...activeJump.map(s=>s.y));
check('jump has airborne arc and returns to ground',height>1&&height<=1.126&&j.at(-1).y===0);
check('jump continues horizontal travel through windup, air and landing',activeJump.every((s,i)=>!i||planar(activeJump[i-1],s)>.15));
const lift=f.filter(s=>s.action==='broom-takeoff'&&s.actionPhase==='active');
check('takeoff permits horizontal travel during the authored lift',planar(lift[0],lift.at(-1))>3&&lift.at(-1).y>lift[0].y);
for(const [label,sign]of [['ascend',1],['descend',-1]]){const p=phases(f,label);check(label+' combines horizontal and vertical movement',planar(p[0],p.at(-1))>3&&(p.at(-1).y-p[0].y)*sign>2);}
const land=f.filter(s=>s.action==='broom-land'&&s.actionPhase==='windup'),ground=f.filter(s=>s.action==='broom-land'&&s.actionPhase==='recovery');
check('descent permits safe position adjustment and preserves the new landing site',planar(land[0],land.at(-1))>2&&planar(land.at(-1),ground[0])<.3&&ground[0].y===0);
check('opening the map does not freeze automatic takeoff',phases(m,'map-takeoff').some(s=>s.y>.2&&s.y<2.4)&&phases(m,'map-takeoff').at(-1).y>2.4);
check('opening the map does not freeze automatic landing',phases(m,'map-land').some(s=>s.y>.1&&s.y<2)&&phases(m,'map-land').at(-1).y===0);
const received=aim.received.filter(e=>e.type==='aim');
check('normal mouse input synchronizes changed aim before and after release',received.length>=5&&received[0].direction.x!==received.at(-1).direction.x&&aim.received.some(e=>e.type==='element'&&received.some(a=>a.time>e.startAt)));
check('normal cast test receives no server errors',!aim.received.some(e=>e.type==='error'));
const report={version:'0.15.1',checkedAt:new Date().toISOString(),method:'Pinned Playwright CLI; real keyboard and mouse input. Debug DOM and WebSocket frames are read only; no player state or messages were injected.',passed:true,checks,jumpPeak:height,aimUpdates:received.length,evidence:['output/motion151-jump-browser.txt','output/motion151-flight-browser.txt','output/motion151-modal-flight-browser.txt','output/motion151-aim-browser.txt'],limits:['Browser control checks ran on one computer. Actual 20-device performance and multiple mainland ISPs remain untested.']};
await writeFile(new URL('output/motion151-browser-verification.json',root),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,checks:checks.length,jumpPeak:height,aimUpdates:received.length}));
