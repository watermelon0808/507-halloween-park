// Read-only native-record audit. Never opens a browser or changes a runtime.
// node dev/k3-audit-native-cast-records.mjs --fp output/FP.txt --tp output/TP.txt --out output/UNIQUE.json [--inspect-only] [--frozen PATH]
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readNativeTranscript} from './k3-extract-motion-metrics.mjs';

const root=path.resolve(import.meta.dirname,'..'),options={};
for(let i=2;i<process.argv.length;i++){
 const key=process.argv[i];
 if(key==='--inspect-only')options.inspectOnly=true;
 else if(['--fp','--tp','--out','--frozen'].includes(key)&&process.argv[i+1])options[key.slice(2)]=process.argv[++i];
 else throw Error('Unknown/missing argument: '+key);
}
if(!options.fp||!options.tp||!options.out)throw Error('Provide --fp, --tp and a new --out filename.');
const output=path.resolve(root,options.out),outputRelative=path.relative(path.join(root,'output'),output);
if(outputRelative.startsWith('..')||path.isAbsolute(outputRelative)||!outputRelative.endsWith('.json'))throw Error('Output must be a new JSON inside output/.');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const names=['skeleton-right-upper-arm','skeleton-right-forearm','skeleton-left-upper-arm','skeleton-left-forearm'];
const expectedSources=['world-v1-server.mjs','src/world-v1/client.js','src/world-v1/motion.js','src/world-v1/game-rules.js','src/world-v1/input-edges.js','src/world-v1/terrain-rules.js','src/world-v1/camera-comfort.js','src/world-v1/chase-camera.js','src/world-v1/scene.js','src/world-v1/model-lifetime.js','src/world-v1/authored-transforms.js','src/world-v1/camera-raycast.js','src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js','src/world-v1/vendor/three-mesh-bvh-0.9.18/license.json','src/world-v1/vendor/three-mesh-bvh-0.9.18/provenance.json','src/park-rendering.js','src/world-v1/quidditch-view-f.js','src/avatar.js'];
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const quaternion=q=>Array.isArray(q)&&q.length===4&&q.every(finite)&&Math.hypot(...q)>0;
function angle(a,b){if(!quaternion(a)||!quaternion(b))return null;return 2*Math.acos(Math.max(0,Math.min(1,Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))/(Math.hypot(...a)*Math.hypot(...b)))));}
const wrap=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const distance=(a,b)=>a?.length===3&&b?.length===3&&[...a,...b].every(finite)?Math.hypot(...a.map((v,i)=>v-b[i])):null;
const armSet=(frame,mode)=>mode==='fp'?frame.firstPersonHands?.arms:frame.arms;
const worldTime=frame=>frame.motion?.prediction?.requestedTime;
const budget=delta=>finite(delta)?8*Math.max(0,Math.min(delta,.1)):null;
const maximum=rows=>rows.reduce((best,row)=>finite(row.maximumArmStepRadians)&&(!best||row.maximumArmStepRadians>best.maximumArmStepRadians)?row:best,null);
function inspect(result,mode,file,bytes){
 const frames=result.frames??result.samples?.frames??[],issues=[];
 for(const[index,frame]of frames.entries()){
  if(!finite(frame.at)||!finite(frame.sampleAt)||!finite(worldTime(frame)))issues.push({index,problem:'Missing/nonfinite RAF, observation or requestedTime.'});
  for(const name of names){const arm=armSet(frame,mode)?.find(a=>a.name===name);if(!quaternion(arm?.quaternion))issues.push({index,name,problem:'Missing/nonfinite actual joint quaternion.'});}
  if(mode==='fp'&&(!frame.firstPersonHands?.present||typeof frame.firstPersonHands.visible!=='boolean'))issues.push({index,problem:'Missing actual camera-local hand root/visibility.'});
 }
 const pins=result.sourceMetadata?.performanceFixesK3?.sourceSha256??{};
 return{mode,file,rawSha256:sha(bytes),completed:result.completed,error:result.error??null,frames:frames.length,states:(result.states??result.samples?.states??[]).length,casts:(result.cases??[]).length,capturedSourceCount:Object.keys(pins).length,expected18SourceNames:expectedSources.length===Object.keys(pins).length&&expectedSources.every(file=>pins[file]),schemaIssues:issues,firstPersonRequested:result.firstPersonRequested,lookOnly:result.lookOnly,selectedAimMode:result.selectedAimMode,pageErrors:result.errors??[],consoleErrors:result.consoleErrors??[],dropped:result.dropped??result.samples?.dropped??null};
}
async function sourceAudit(result){
 const directory=path.resolve(root,options.frozen??'.runtime/world-v1-published/20261115K3'),file=path.join(directory,'publication.json');
 try{
  const bytes=await fs.readFile(file),p=JSON.parse(bytes),manifest=new Map(p.files.map(f=>[f.file,f.sha256])),captured=result.sourceMetadata?.performanceFixesK3?.sourceSha256??{},pins=[];
  for(const name of expectedSources){let actual=null,error=null;try{actual=sha(await fs.readFile(path.join(directory,name)));}catch(e){error=e.message;}pins.push({file:name,captured:captured[name]??null,manifest:manifest.get(name)??null,actual,error,matched:!!captured[name]&&captured[name]===manifest.get(name)&&captured[name]===actual});}
  return{directory,publicationSha256:sha(bytes),build:p.build,capturedBuild:result.sourceMetadata?.build,expected18SourceNames:Object.keys(captured).length===18&&expectedSources.every(name=>captured[name]),all18Match:pins.every(p=>p.matched)&&Object.keys(captured).length===18,pins};
 }catch(error){return{directory,error:error.message,all18Match:false};}
}
function contracts(result){
 const map=new Map(),states=[...(result.states??[]),...(result.cases??[]).flatMap(c=>[c.before,c.started,c.afterWindup,c.finished].filter(Boolean))];
 for(const s of states){const a=s.self?.action;if(!a?.id)continue;if(!map.has(a.id))map.set(a.id,[]);map.get(a.id).push({at:s.at,time:s.time,action:a});}
 return map;
}
async function audit(result,info){
 const frames=result.frames??result.samples?.frames??[],cases=result.cases??[],stateSamples=result.states??result.samples?.states??[],byAction=contracts(result),pairs=[],transitions=[];
 let previousKey=null,elapsedRaf=0,elapsedWorld=0,transition=null,previousActionId=null;
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1],b=frames[i],t=worldTime(b),partial=b.motion?.action,full=byAction.get(partial?.id)?.[0]?.action??partial;
  const busy=!!full&&finite(t)&&t>=full.startAt&&t<full.endAt,key=busy?full.id:'idle',phase=!full?'idle':t<full.startAt?'pending':t<full.effectAt?'windup':finite(full.recoverAt)&&t<full.recoverAt?'active':t<full.endAt?'active-or-recovery':'finished';
  const rafDelta=(b.at-a.at)/1000,requestedDelta=finite(t)&&finite(worldTime(a))?t-worldTime(a):null,wasElapsed=elapsedRaf;
  if(key!==previousKey){transition={index:i,kind:busy?'cast-or-action-entry':'action-exit',actionId:busy?full.id:previousActionId,at:b.sampleAt,time:t,detectedFrom:'Observed busy action identity; private semantic flags/join state were not recorded.'};transitions.push(transition);elapsedRaf=0;elapsedWorld=0;}
  const beforeElapsed=key!==previousKey?0:wasElapsed;
  elapsedRaf+=finite(rafDelta)?Math.max(0,Math.min(rafDelta,.1)):0;elapsedWorld+=finite(requestedDelta)?Math.max(0,Math.min(requestedDelta,.1)):0;
  const knownCast=transition&&cases.some(c=>c.actionId===transition.actionId),certainMinimumWindow=knownCast&&beforeElapsed<.12&&transition.kind!=='initial';
  const category=certainMinimumWindow?(transition.kind==='action-exit'?'certain-minimum-exit-window':'certain-minimum-entry-window'):busy?(phase==='windup'?'windup-join-unobserved':'active-or-recovery-not-automatically-entry-constrained'):'ordinary-or-post-exit-not-automatically-entry-constrained';
  const joints=names.map(name=>{const before=armSet(a,info.mode)?.find(n=>n.name===name),after=armSet(b,info.mode)?.find(n=>n.name===name);return{name,before:before?.quaternion??null,after:after?.quaternion??null,radians:angle(before?.quaternion,after?.quaternion)};});
  const valid=joints.filter(j=>finite(j.radians)),max=valid.length?Math.max(...valid.map(j=>j.radians)):null,rafBudget=budget(rafDelta),requestedBudget=budget(requestedDelta);
  pairs.push({index:i,label:b.label,actionId:partial?.id??null,phase,category,certainMinimumWindow,privateFiniteTransitionStateObserved:false,transitionActionId:transition?.actionId??null,transitionStartIndex:transition?.index??null,elapsedRafClampedSeconds:elapsedRaf,elapsedRequestedClampedSeconds:elapsedWorld,before:{rafAt:a.at,sampleAt:a.sampleAt,requestedTime:worldTime(a),firstPerson:a.firstPerson,actorVisible:a.visible,firstHandsVisible:a.firstPersonHands?.visible},after:{rafAt:b.at,sampleAt:b.sampleAt,requestedTime:t,firstPerson:b.firstPerson,actorVisible:b.visible,firstHandsVisible:b.firstPersonHands?.visible},rafDeltaSeconds:rafDelta,observationDeltaSeconds:(b.sampleAt-a.sampleAt)/1000,requestedDeltaSeconds:requestedDelta,rafBudgetRadians:rafBudget,requestedTimeBudgetRadians:requestedBudget,maximumArmStepRadians:max,exceedsRafBudget:finite(max)&&finite(rafBudget)?max>rafBudget+1e-7:null,exceedsRequestedBudget:finite(max)&&finite(requestedBudget)?max>requestedBudget+1e-7:null,bodyTravelMeters:distance(a.bodyPosition,b.bodyPosition),joints});
  previousKey=key;if(busy)previousActionId=full.id;
 }
 const caseResults=cases.map(c=>{
  const action=c.started?.self?.action,observed=stateSamples.filter(s=>s.self?.action?.id===c.actionId),windup=observed.filter(s=>s.time<s.self.action.effectAt),snapshots=byAction.get(c.actionId)??[],clockKeys=[...new Set(snapshots.map(s=>JSON.stringify(Object.fromEntries(['startAt','effectAt','recoverAt','endAt'].map(k=>[k,s.action[k]])))))];
  const own=pairs.filter(p=>p.actionId===c.actionId),preparation=own.filter(p=>p.phase==='windup'),projectiles=new Map();let turn=0;
  for(let i=1;i<windup.length;i++)if(finite(windup[i].controls?.yaw)&&finite(windup[i-1].controls?.yaw))turn+=wrap(windup[i].controls.yaw,windup[i-1].controls.yaw);
  for(const s of [...stateSamples,...[c.before,c.started,c.afterWindup,c.finished].filter(Boolean)])for(const p of s.projectiles??[])if(p.actionId===c.actionId&&!projectiles.has(p.id))projectiles.set(p.id,p);
  return{label:c.label,actionId:c.actionId,actionContract:action??null,clockContractsObserved:clockKeys.map(s=>JSON.parse(s)),clockContractStable:clockKeys.length===1,actualFirstPerson:[c.before,c.started,c.afterWindup,c.finished].map(s=>s?.controls?.firstPerson??null),beforeHandsVisible:c.before?.firstPersonHands?.visible??null,firstPair:own[0]??null,maximumPair:maximum(own),maximumWindupPair:maximum(preparation),minimumEntryWindowMaximum:maximum(own.filter(p=>p.certainMinimumWindow)),windupStateSamples:windup.length,windupDisplayedTravelMeters:windup.length>1?distance(windup[0].body?.position,windup.at(-1).body?.position):null,windupControlTurnRadians:windup.length>1?turn:null,authoritativeProjectiles:[...projectiles.values()].map(p=>({id:p.id,actionId:p.actionId,element:p.element,direction:p.direction,releaseYaw:finite(p.direction?.x)&&finite(p.direction?.z)?Math.atan2(-p.direction.x,-p.direction.z):null,startAt:p.startAt,releaseMinusEffectAtSeconds:action?p.startAt-action.effectAt:null})),renderRootActionAssociationObserved:observed.some(s=>s.renderedProjectiles?.some(p=>p.actionId)),afterWindupStateRead:{at:c.afterWindup?.at,time:c.afterWindup?.time,skillCountdown:c.afterWindup?.skillCountdown},afterRecovery:{action:c.finished?.self?.action??null,handsVisible:c.finished?.firstPersonHands?.visible??null,bodyYaw:c.finished?.bodyYaw,aimYaw:c.finished?.self?.aimYaw}};
 });
 const screenshots=[];for(const s of result.screenshots??[]){let hash=null,error=null;try{hash=sha(await fs.readFile(path.resolve(root,s.path)));}catch(e){error=e.message;}screenshots.push({...s,sha256:hash,error,reviewOwner:'root',viewedByThisHelper:false,imageFormationTimeKnown:false,recordedAtMeans:'Prior afterWindup state read, before asynchronous screenshot capture.'});}
 const down=(result.keyEvents??[]).filter(k=>k.type==='keydown'),quarter=caseResults.filter(c=>c.label.startsWith('stationary-')).map(c=>c.authoritativeProjectiles[0]?.releaseYaw??null);
 return{...info,sourceValidation:await sourceAudit(result),actualKeys:{counts:Object.fromEntries([...new Set(down.map(k=>k.code))].map(code=>[code,down.filter(k=>k.code===code).length])),movementKeyDowns:down.filter(k=>['KeyW','KeyA','KeyS','KeyD','ShiftLeft','Space','ControlLeft'].includes(k.code)),trusted:down.every(k=>k.trusted)},quarterReleaseYaws:quarter,quarterShortArcChanges:quarter.slice(1).map((y,i)=>finite(y)&&finite(quarter[i])?wrap(y,quarter[i]):null),maximumBodyDisplacementMeters:frames.length?Math.max(...frames.map(f=>distance(f.bodyPosition,frames[0].bodyPosition)).filter(finite)):null,firstHiddenFPIdle:info.mode==='fp'?frames.findIndex(f=>f.firstPerson===true&&f.firstPersonHands?.visible===false&&f.motion?.action==null):null,firstObservedViewFrames:frames.slice(0,12).map(f=>({at:f.sampleAt,firstPerson:f.firstPerson,actorVisible:f.visible,firstHandsVisible:f.firstPersonHands?.visible})),globalMaximumPair:maximum(pairs),allRafBudgetExceedances:pairs.filter(p=>p.exceedsRafBudget),allRequestedTimeBudgetExceedances:pairs.filter(p=>p.exceedsRequestedBudget),certainMinimumWindowRafExceedances:pairs.filter(p=>p.certainMinimumWindow&&p.exceedsRafBudget),nonpositiveOrMissingIntervals:pairs.filter(p=>!finite(p.rafDeltaSeconds)||!finite(p.requestedDeltaSeconds)||p.rafDeltaSeconds<=0||p.requestedDeltaSeconds<=0||p.observationDeltaSeconds<=0),transitions,cases:caseResults,screenshots,allAdjacentPairs:pairs};
}
const runs=[];
for(const mode of ['fp','tp']){const file=options[mode],bytes=await fs.readFile(path.resolve(root,file)),result=readNativeTranscript(bytes.toString('utf8')),info=inspect(result,mode,file,bytes);runs.push(options.inspectOnly?info:await audit(result,info));}
const report={schemaVersion:1,checkedAt:new Date().toISOString(),inspectOnly:!!options.inspectOnly,helperSha256:sha(await fs.readFile(import.meta.filename)),runs,old3736FirstCastReference:{publicationSha256:'3736bb591a5dbda6a13e6f5aa67abba4e902afeadc776bdea6e734c024a7aba2',fpMaximumRadians:.8043961154651376,tpMaximumRadians:.63633523698379,scope:'Descriptive angular-step reference only. Different runs are not a single-variable FPS experiment.'},interpretation:{actualVisibleJoints:'FP uses camera-local firstPersonHands only; TP uses actor arms only. Hidden TP actor fields never substitute for visible FP hands.',budget:'Both 8*clamped requestedTime delta and 8*clamped RAF delta are retained. Current client animation dt comes from RAF Timer; requestedTime is the absolute animation target clock, not an interchangeable dt.',finiteScope:'The first 120ms observed action/exit window is a conservative certain minimum. After that, private join state was not recorded: every large step is retained, but active/recovery and ordinary gait are not automatically declared constrained or failed. Missing semantic flags or private state prevent a full finite-join acceptance.',clock:'Action contracts and authoritative projectile timestamps are checked independently from anonymous render-root observations; afterWindup reads and PNG formation can show different phases.',acceptance:'This audit does not certify pixel/VFX quality, FPS, complete animation continuity, all interactions or the finished game.'},runtimeChanged:false,browserOpened:false,geometryLoaded:false};
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({output:path.relative(root,output).replaceAll('\\','/'),sha256:sha(await fs.readFile(output)),inspectOnly:report.inspectOnly,runs:runs.map(r=>({mode:r.mode,frames:r.frames,states:r.states,casts:r.casts,schemaIssues:r.schemaIssues.length,sourcePins:r.capturedSourceCount}))}));
