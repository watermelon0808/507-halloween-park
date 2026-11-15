import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readNativeTranscript} from './k3-extract-motion-metrics.mjs';

// Run after the controlled helper has finished and its CLI result was saved.
// This imports no browser code and never connects to the QA game or sockets.
const input=process.argv[2];if(!input)throw Error('Usage: node dev/k3-extract-night-profiles.mjs output/<trusted-native-transcript>.txt');
const root=path.resolve(import.meta.dirname,'..'),sha=b=>createHash('sha256').update(b).digest('hex'),raw=await fs.readFile(path.resolve(root,input)),result=readNativeTranscript(raw.toString('utf8'));
if(!/^[A-Za-z0-9_-]{1,64}$/.test(result.runId??''))throw Error('Invalid controlled-profile runId');
const allowed=new Set(['night-first-no-fireworks','fireworks-alone']),saved=[];
for(const entry of result.cpuProfiles??[]){
 if(!allowed.has(entry.phase)||saved.some(row=>row.phase===entry.phase))throw Error('Unexpected or duplicate CPU-profile phase');
 const profile=entry.profile;
 if(!Array.isArray(profile?.nodes)||!Number.isFinite(profile.startTime)||!Number.isFinite(profile.endTime)||profile.endTime<profile.startTime)throw Error('Invalid DevTools CPU profile');
 const file='output/K3-night-fireworks-'+result.runId+'-'+entry.phase+'.cpuprofile',bytes=Buffer.from(JSON.stringify(profile)+'\n');
 await fs.writeFile(path.join(root,file),bytes,{flag:'wx'});
 saved.push({phase:entry.phase,file,bytes:bytes.length,sha256:sha(bytes),nodes:profile.nodes.length,samples:profile.samples?.length??0,durationSeconds:(profile.endTime-profile.startTime)/1e6,samplingIntervalMicroseconds:entry.samplingIntervalMicroseconds});
}
const {cpuProfiles,...observations}=result,output='output/K3-night-fireworks-'+result.runId+'-observations.json';
await fs.writeFile(path.join(root,output),JSON.stringify({...observations,cpuProfileFiles:saved,extraction:{rawTranscript:input,rawSha256:sha(raw),profilesReturned:cpuProfiles?.length??0,profilesSaved:saved.length,originalRetained:true,profileContentModified:false,browserStarted:false}},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({completed:result.completed,observations:output,profiles:saved,rawRetained:true,gameAccepted:false}));
