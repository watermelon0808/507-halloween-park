import fs from'node:fs';import{createHash}from'node:crypto';import{gzipSync}from'node:zlib';
const sha=b=>createHash('sha256').update(b).digest('hex');
for(const id of['noface','nyanko','hagrid']){
 const folder=`assets/production/world-v1/named-npcs/${id}`,layout=JSON.parse(fs.readFileSync(folder+'/layout.json')),model=fs.readFileSync(folder+'/character.glb');
 if(sha(model)!==layout.runtimeSha256||sha(fs.readFileSync(layout.source))!==layout.sourceSha256)throw Error('NPC source/export no longer frozen: '+id);
 const runtime=`assets/world-v1/npc-${id}.glb`;fs.mkdirSync(`assets/world-v1/npc-${id}`,{recursive:true});fs.writeFileSync(runtime,model);fs.writeFileSync(runtime+'.gz',gzipSync(model,{level:9}));fs.writeFileSync(`assets/world-v1/npc-${id}/layout.json`,JSON.stringify({...layout,runtime,derivedFrom:layout.runtime},null,2)+'\n');
}
console.log('Three frozen guest models copied with verified source/export hashes.');
