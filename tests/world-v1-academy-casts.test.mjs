import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
const root=path.resolve(import.meta.dirname,'..');
const base=path.join(root,'assets/production/world-v1/parade-cast-f');
const read=p=>JSON.parse(fs.readFileSync(p));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const expected={
 'academy-cast':['harry','hermione','ron','dumbledore','mcgonagall','snape','luna','dobby','nearly-headless-nick','peeves','dementor','hedwig','buckbeak','fawkes','mandrake'],
 'coco-coraline':['imelda','dante','pepita','ernesto','mama-coco','coraline','other-mother','wybie','coraline-cat'],
};
for(const [batch,ids]of Object.entries(expected)){
 test(`${batch}: ready character drafts have actual matching source/render/animation evidence`,()=>{
  const dir=path.join(base,batch),layout=read(path.join(dir,'layout.json'));
  assert.deepEqual(layout.characters.map(r=>r.id).sort(),[...ids].sort());
  assert.equal(sha(path.join(root,layout.source)),layout.sourceSha256);
  assert.equal(sha(path.join(root,layout.runtime)),layout.runtimeSha256);
  assert.equal(layout.userApproved,false,'source review does not imply user acceptance');
  const proof=read(path.join(dir,'geometry-verification.json'));
  assert.equal(proof.runtimeSha256,layout.runtimeSha256);
  assert.equal(proof.nativeClips,ids.length*4);
  const images=read(path.join(dir,'render-index.json')).records;
  assert.equal(images.length,ids.length);
  let retention;
  if(batch==='academy-cast'){
   retention=read(path.join(dir,'source-retention-verification.json'));
   assert.ok(retention.passed);assert.equal(retention.unchangedActors.length,13);
   assert.equal(retention.sourceSha256,layout.sourceSha256);
   const archive=path.join(dir,'history',`editable-${retention.previousSourceSha256.slice(0,12)}.blend`);
   assert.equal(sha(archive),retention.previousSourceSha256);
  }
  for(const row of layout.characters){
   assert.ok(row.visualReviewed);
   const image=images.find(r=>r.id===row.id);
   assert.equal(sha(path.join(root,image.path)),image.sha256);
   if(image.sourceSha256!==layout.sourceSha256){
    assert.ok(retention?.unchangedActors.includes(row.id));
    assert.equal(image.sourceSha256,retention.previousSourceSha256);
   }
   const actorProof=proof.records.find(r=>r.id===row.id);
   assert.equal(actorProof.clips.length,4);
   assert.ok(actorProof.clips.every(r=>r.animatedBones>0));
  }
 });
}
test('bird eyes remain in front of their actual exported head surfaces',()=>{
 const dir=path.join(base,'academy-cast'),layout=read(path.join(dir,'layout.json'));
 const eyes=read(path.join(dir,'eye-visibility-verification.json'));
 assert.equal(eyes.runtimeSha256,layout.runtimeSha256);
 assert.ok(eyes.passed);assert.equal(eyes.rows.length,4);
 assert.ok(eyes.rows.every(r=>/iris|ink/.test(r.material)));
});
