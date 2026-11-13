import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url),text=(await readFile(new URL('output/casting152-mobile-browser.txt',root),'utf8')).replaceAll('\r',''),records=JSON.parse(text.split('### Result\n')[1].split('\n###')[0]);
const checks=[];
for(const row of records){
  const phases={};
  for(const phase of ['windup','active','recovery']){
    const samples=row.samples.filter(s=>s.action==='element-'+row.element&&s.actionPhase===phase);assert.ok(samples.length>=2,row.element+' '+phase+' observed');
    const a=samples[0],b=samples.at(-1),travel=Math.hypot(Number(b.x)-Number(a.x),Number(b.z)-Number(a.z)),turn=Math.abs(Number(b.yaw)-Number(a.yaw));
    assert.ok(travel>.15,row.element+' '+phase+' moves');assert.ok(turn>.01,row.element+' '+phase+' steers');
    phases[phase]={samples:samples.length,horizontalTravel:travel,yawChange:turn};
  }
  checks.push({element:row.element,input:row.input,phases,passed:true});
}
const report={version:'0.15.2',checkedAt:new Date().toISOString(),passed:true,checks,method:'Pinned Playwright CLI with normal W, spell keys, water skill button and mouse moves. No mousedown required during casting, no game state or WebSocket injection.',limits:['Single local browser validation; not 20 physical devices.']};
await writeFile(new URL('output/casting152-browser-verification.json',root),JSON.stringify(report,null,2)+'\n');
await mkdir(new URL('output/live152/tests/',root),{recursive:true});
for(const file of ['mobile-casting.test.mjs','action-server.test.mjs','action-rules.test.mjs'])await copyFile(new URL('tests/'+file,root),new URL('output/live152/tests/'+file,root));
console.log(JSON.stringify({passed:true,elements:checks.length,phasesEach:3,inputRoutes:['keyboard','button']}));
