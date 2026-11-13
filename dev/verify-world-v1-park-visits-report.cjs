const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const parse=async file=>{const raw=await fs.readFile(file,'utf8'),match=raw.match(/### Result\s*\r?\n([\s\S]*?)\r?\n### Ran/);if(!match)throw new Error('No Playwright result: '+file);return JSON.parse(match[1]);};
(async()=>{
 const report=JSON.parse(await fs.readFile('output/world-v1-park-visits-verification.json','utf8'));
 report.wardrobe=await parse('output/park-d-wardrobe-run.txt');
 const shots=[];for(const v of report.visits)for(const shot of v.screenshots){const data=await fs.readFile(shot.path);shots.push({id:v.id,mode:shot.mode,view:shot.view,path:shot.path,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});}
 report.screenshotFiles=shots;
 report.profileSummary=report.visits.map(v=>({id:v.id,viewport:report.fixture.viewport,idle:{fps:v.idle.fps,calls:v.idle.calls,frame:v.idle.cpu.timing.frameInterval,camera:v.idle.cpu.timing.camera},walking:{samples:v.walkSamples.length,fps:v.walking.fps,calls:v.walking.calls,frame:v.walking.cpu.timing.frameInterval,camera:v.walking.cpu.timing.camera,reverseFrames:v.walkReverseFrames,blockedFrames:v.walkBlockedFrames},firstVisit:{elapsedMs:v.navigation.elapsedMs,frameMaxMs:v.navigation.frameMaxMs,largestFrameGapsMs:v.navigation.largestFirstVisitGapsMs}}));
 report.visualFindings=[
  {id:'gate-old-light-overexposure',path:'output/playwright/park-d-gate-halfway.png',observed:'Old inner-gate right ticket pillar has a broad pure-white hotspot.'},
  {id:'lake-white-hotspot',path:'output/playwright/park-d-landmark-lake-night.png',observed:'Left colonnade/fixture has a pure-white hotspot; default third-person framing cuts the top of the large moon ring.'},
  {id:'entry-luminous-windows',path:'output/playwright/park-d-arrival-first-night.png',observed:'Entrance luminous windows are pale yellow-white, while surrounding stone remains readable.'},
  {id:'academy-window-overexposure',path:'output/playwright/park-d-landmark-academy-night.png',observed:'The continuous row of luminous academy windows is pale yellow-white with broad bloom.'},
  {id:'underground-adjacent-old-light',path:'output/playwright/park-d-landmark-underground-night.png',observed:'The new furnace is readable, but a large yellow-white hotspot appears at the right-side existing round fixture.'},
  {id:'sky-arrival-framing',path:'output/playwright/park-d-landmark-sky-day.png',observed:'Default arrival is close to the front desks and crops the upper wings and observatory.'},
  {id:'ocean-arrival-interior',path:'output/playwright/park-d-landmark-ocean-day.png',observed:'Default arrival/yaw faces a hall wall from the interior rather than presenting the exterior facade.'},
  {id:'ancient-arrival-interior',path:'output/playwright/park-d-landmark-ancient-night.png',observed:'Default arrival shows the dark columned foyer and bare interior enclosure; the full exterior landmark is outside the frame.'}
 ];
 report.scopeLimits=['Single local headless browser at 1440x900, one room and one client.','Profiles are short stationary and walking samples, not sustained whole-world benchmarks or 20-device concurrency.','RenderSubmit is CPU submission time, not a GPU timestamp.','First-visit frame gaps include native map, transit and loading work; no isolated shader/upload attribution is claimed.','All seven tasks were authoritatively started; complete regional gameplay and task completion were not tested.','The newer spirit integration was not part of this running private D backend.','Visual findings remain open; navigation success is not final aesthetic approval.'];
 const checks=[
  {id:'native-gate-two-segments',pass:report.gateSegments.length===2&&report.gateSegments.every(s=>s.rows.length>300&&s.reverseFrames===0&&s.blockedFrames===0)},
  {id:'wardrobe-honest-native-dialogue',pass:report.wardrobe.passed===true},
  {id:'nine-native-map-destinations',pass:report.visits.length===9&&report.visits.every(v=>v.navigation.assetLoaded&&v.navigation.self.grounded)},
  {id:'day-night-and-first-person-images',pass:shots.length===22&&report.visits.every(v=>v.screenshots.some(s=>s.mode==='day')&&v.screenshots.some(s=>s.mode==='night'))},
  {id:'seven-authoritative-task-starts',pass:report.visits.filter(v=>v.npc?.questStarted).length===7},
  {id:'short-free-path-walk-no-reverse-block',pass:report.visits.every(v=>v.walkReverseFrames===0&&v.walkBlockedFrames===0)},
  {id:'no-captured-js-errors',pass:report.errors.length===0},
  {id:'native-map-return-main',pass:report.returnMain.self.grounded&&Math.abs(report.returnMain.self.position.x)<.01&&Math.abs(report.returnMain.self.position.z+80)<.01}
 ];
 report.checks=checks;
 await fs.writeFile('output/world-v1-park-visits-verification.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({checks,visits:report.visits.length,tasksStarted:7,screenshots:shots.length,walkFrames:report.visits.reduce((n,v)=>n+v.walkSamples.length,0),profiles:report.profileSummary.map(p=>({id:p.id,idleFps:p.idle.fps,calls:p.idle.calls,frameMeanMs:p.idle.frame.meanMs,frameP95Ms:p.idle.frame.p95Ms,cameraMeanMs:p.idle.camera.meanMs,firstVisitMaxMs:p.firstVisit.frameMaxMs}))},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
