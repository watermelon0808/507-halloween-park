import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root=path.resolve(import.meta.dirname,'..'),base=path.join(root,'assets/production/world-v1/parade-cast-f');
const [batchName,selector]=process.argv.slice(2);
if(!batchName||!selector)throw Error('Pass the existing source batch and actually inspected character ids');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),write=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const folder=path.join(base,batchName),layout=read(path.join(folder,'layout.json')),renders=read(path.join(folder,'render-index.json')),verified=read(path.join(folder,'geometry-verification.json')),ids=selector.split(',');
if(!verified.passed||sha(path.join(root,layout.source))!==layout.sourceSha256||sha(path.join(root,layout.runtime))!==layout.runtimeSha256)throw Error('Actual geometry verification and frozen bytes are required');
for(const id of ids){
 const row=layout.characters.find(c=>c.id===id),render=renders.records.find(r=>r.id===id);
 if(!row||!render||!render.actualBlenderRender||render.sourceSha256!==layout.sourceSha256||sha(path.join(root,render.path))!==render.sha256)throw Error('Missing actual current-source individual render: '+id);
 Object.assign(row,{visualReviewed:true,sourceVisualReview:'passed-by-agent-user-unapproved',sourceVisualReviewNote:'Individually inspected original 3D fan draft against actual reference stills. Recognizable proportions, costume and physical props; this is not exact original film geometry or final user art approval.',visualReviewCoverage:'Actual three-quarter individual source pose plus all native clips CPU sampled. Full turntable, integrated interaction and final likeness acceptance remain separate.',sourceRenderReview:render.path});
}
layout.reviewStatus=`${ids.length} individually source-reviewed fan drafts in this batch; any other characters remain explicitly unreviewed and excluded from the ready registry`;
write(path.join(folder,'layout.json'),layout);write(path.join(folder,'staging/layout.json'),layout);
const readyPath=path.join(base,'ready-batches.json'),ready=read(readyPath);
for(const batch of ready.batches)if(batch.id!==layout.id&&batch.characterIds.some(id=>ids.includes(id))){if(!process.argv.includes('--replace-reviewed-revision'))throw Error('Do not count an earlier character revision twice');batch.characterIds=batch.characterIds.filter(id=>!ids.includes(id));}
ready.batches=ready.batches.filter(batch=>batch.characterIds.length);
ready.batches=ready.batches.filter(b=>b.id!==layout.id);ready.batches.push({id:layout.id,layout:path.relative(root,path.join(folder,'layout.json')).replaceAll('\\','/'),runtime:layout.runtime,characterIds:ids,sourceVisualReview:'passed-by-agent-user-unapproved'});write(readyPath,ready);
console.log(JSON.stringify({batch:layout.id,sourceReviewed:ids,notUserApproved:true}));
