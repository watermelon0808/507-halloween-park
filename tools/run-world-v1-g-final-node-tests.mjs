import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),publicationFile='.runtime/world-v1-published/20261114G/publication.json';
const publication=JSON.parse(fs.readFileSync(path.join(root,publicationFile),'utf8'));
const runtime=path.join(root,publication.relativeRoot),stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
const raw=`output/G-final-complete-node-tests-${stamp}.tap`,output=`output/G-final-complete-node-tests-${stamp}.json`;
const sha=async file=>{const hash=createHash('sha256');for await(const bytes of fs.createReadStream(file))hash.update(bytes);return hash.digest('hex');};
const selected=publication.files.filter(r=>r.file.startsWith('src/')||r.file==='world-v1-server.mjs'||r.file==='assets/world-v1/world.json');
async function compare(){const rows=[];for(const row of selected){const working=path.join(root,row.file),frozen=path.join(runtime,row.file);if(!fs.existsSync(working)||!fs.existsSync(frozen)){rows.push({file:row.file,passed:false,missingWorking:!fs.existsSync(working),missingFrozen:!fs.existsSync(frozen)});continue;}const [workingSha256,frozenSha256]=await Promise.all([sha(working),sha(frozen)]);rows.push({file:row.file,expectedSha256:row.sha256,workingSha256,frozenSha256,passed:workingSha256===row.sha256&&frozenSha256===row.sha256});}return rows;}
const report={startedAt:new Date().toISOString(),scope:'Final complete current G Node suite, concurrency 2. Before/after all frozen publication src files, server entry and world.json must match working tree and publication SHA. CPU/local fixtures only; no browser/FPS, external-device or cold-restoration claim.',publication:{file:publicationFile,build:publication.build,files:publication.files.length,bytes:publication.files.reduce((n,f)=>n+f.bytes,0),sha256:await sha(path.join(root,publicationFile))},command:{executable:'node',arguments:['--test','--test-concurrency=2','--test-reporter=tap','tests/*.test.mjs']},raw,before:await compare()};
fs.mkdirSync(path.join(root,'output'),{recursive:true});
if(report.before.some(r=>!r.passed)){report.passed=false;report.failure='working-or-frozen-runtime-differs-before-tests';report.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(root,output),JSON.stringify(report,null,2));console.log(JSON.stringify({report:output,failure:report.failure,mismatches:report.before.filter(r=>!r.passed).map(r=>r.file)}));process.exitCode=1;}
else{
 console.log(JSON.stringify({started:true,raw,report:output,runtimeSourceFiles:report.before.length,allBeforeShaMatched:true}));
 const log=fs.createWriteStream(path.join(root,raw)),start=performance.now();
 const child=spawn(process.execPath,report.command.arguments,{cwd:root,stdio:['ignore','pipe','pipe'],windowsHide:true});
 child.stdout.on('data',bytes=>{log.write(bytes);const text=bytes.toString('utf8');if(text.includes('not ok '))console.log(text.slice(0,6000));});child.stderr.on('data',bytes=>log.write(bytes));
 const exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});await new Promise(resolve=>log.end(resolve));
 const text=fs.readFileSync(path.join(root,raw),'utf8'),count=name=>{const found=new RegExp('(?:^|\\n)# '+name+' ([0-9.]+)').exec(text);return found?Number(found[1]):null;};
 report.exitCode=exitCode;report.seconds=(performance.now()-start)/1000;report.counts={tests:count('tests'),passed:count('pass'),failed:count('fail'),cancelled:count('cancelled'),skipped:count('skipped'),todo:count('todo'),durationMs:count('duration_ms')};
 report.after=await compare();report.publicationSha256After=await sha(path.join(root,publicationFile));report.publicationUnchanged=report.publication.sha256===report.publicationSha256After;
 report.failedTestNames=text.split(/\r?\n/).filter(line=>line.startsWith('not ok '));report.finishedAt=new Date().toISOString();
 report.passed=exitCode===0&&report.counts.tests>0&&report.counts.failed===0&&report.after.every(r=>r.passed)&&report.publicationUnchanged;
 fs.writeFileSync(path.join(root,output),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,counts:report.counts,seconds:report.seconds,runtimeSourceFiles:report.after.length,allAfterShaMatched:report.after.every(r=>r.passed),publicationUnchanged:report.publicationUnchanged,failures:report.failedTestNames,raw,report:output}));if(!report.passed)process.exitCode=1;
}
