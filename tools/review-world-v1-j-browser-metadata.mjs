import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const source='output/J-browser-metadata-audit.json',raw=fs.readFileSync(source),audit=JSON.parse(raw),reviews=[];
for(const entry of audit.flagged){
 const bytes=fs.readFileSync(entry.file),chunks=[];assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 for(let at=8;at<bytes.length;){const length=bytes.readUInt32BE(at),type=bytes.toString('ascii',at+4,at+8);assert.ok(at+12+length<=bytes.length);chunks.push({type,start:at,dataStart:at+8,dataEnd:at+8+length,bytes:length});at+=12+length;if(type==='IEND'){assert.equal(at,bytes.length);break;}}
 const markers=[...bytes.toString('latin1').matchAll(/c2pa/ig)].map(m=>({offset:m.index,chunk:chunks.find(c=>m.index>=c.dataStart&&m.index+4<=c.dataEnd)?.type??'outside-data'}));
 const metadata=chunks.filter(c=>!['IHDR','IDAT','IEND','sRGB','gAMA','cHRM','pHYs'].includes(c.type));
 assert.ok(markers.length&&markers.every(m=>m.chunk==='IDAT'));assert.equal(metadata.length,0);
 reviews.push({file:entry.file,sha256:entry.sha256,serviceFindingPreserved:true,chunks,markers,classification:'Byte-scan marker occurs only in compressed IDAT image data; no matching metadata chunk. No confirmed AI-specific metadata field to remove.',filesModified:0});
}
const report={schemaVersion:1,sourceAudit:source,sourceAuditSha256:createHash('sha256').update(raw).digest('hex'),inspected:audit.records.length,serviceFlags:audit.flagged.length,confirmedAiMetadataFields:0,reviews,filesModified:0,pixelsAndOrdinaryMetadataPreserved:true,scope:'Read-only PNG chunk evidence for this batch. No pixel watermark or author-identity claim.'};fs.writeFileSync('output/J-browser-metadata-review.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({inspected:report.inspected,serviceFlags:report.serviceFlags,confirmedAiMetadataFields:0,modified:0}));
