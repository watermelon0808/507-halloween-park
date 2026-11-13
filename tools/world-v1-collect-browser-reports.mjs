import fs from 'node:fs';
const rows=[],missing=[];
for(const id of ['ferris','carousel','pirate','coaster']){
 const f=`output/playwright/world-v1/ride-${id}-run.txt`;if(!fs.existsSync(f)){missing.push(id);continue;}
 const s=fs.readFileSync(f,'utf8'),start=s.indexOf('{'),end=s.indexOf('\n### Ran Playwright code');
 if(start<0||end<start){missing.push(id);continue;}
 const report=JSON.parse(s.slice(start,end));rows.push(...report.rows);
}
const report={checkedAt:new Date().toISOString(),scope:'Real-time public map and NPC UI boarding, native running cycle, stand-up and walk-out. One local browser, not twenty devices.',rows,missing,passed:missing.length===0&&rows.length===4&&rows.every(r=>r.passed)};
fs.writeFileSync('output/world-v1-rides-browser-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({completed:rows.length,missing,passed:report.passed,errors:rows.map(r=>({id:r.id,hipError:r.seatSample.hipError,eyeError:r.seatSample.eyeError,pass:r.passed}))}));
