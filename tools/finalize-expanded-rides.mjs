import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path=new URL('../assets/park/expanded-rides.glb',import.meta.url),reportPath=new URL('../assets/production/expanded-rides-v1/report.json',import.meta.url);
const bytes=readFileSync(path),oldLength=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+oldLength)),report=JSON.parse(readFileSync(reportPath));
const names=new Set(report.parts.map(part=>'expanded-'+part.key));
for(const node of doc.nodes){const clean=node.name?.replace(/\.\d+$/,'');if(names.has(clean))node.name=clean;}
const raw=Buffer.from(JSON.stringify(doc)),padding=(4-raw.length%4)%4,json=Buffer.concat([raw,Buffer.alloc(padding,32)]),binary=bytes.subarray(20+oldLength),header=Buffer.alloc(20);
header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+json.length+binary.length,8);header.writeUInt32LE(json.length,12);header.write('JSON',16);
const output=Buffer.concat([header,json,binary]);writeFileSync(path,output);report.bytes=output.length;report.runtime_sha256=createHash('sha256').update(output).digest('hex');
writeFileSync(reportPath,JSON.stringify(report,null,2));console.log(JSON.stringify({bytes:output.length,parts:names.size,sha256:report.runtime_sha256}));
