import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url)),project=path.resolve(here,'../..');
const inventory=JSON.parse(fs.readFileSync(path.join(here,'current-preview-inventory.json'),'utf8'));
const ids=['entrance','sky','ocean','underground','forest','academy','ancient','anime'];
const proposalNames=['A-entrance-lake','B-sky','C-ocean','D-underground','E-forest','F-academy','G-ancient','H-anime'];
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
fs.mkdirSync(path.join(here,'current'),{recursive:true});
const images=[];
for(const [index,id] of ids.entries()){
  const entry=inventory.entries.find(item=>item.id===id);
  for(const time of ['day','night']){
    const source=entry.selectedCurrentAssetPreview[time],original=path.resolve(project,source.path),relative=`current/${id}-${time}.png`,copy=path.join(here,relative);
    if(!fs.existsSync(copy))fs.copyFileSync(original,copy);
    const originalSha256=hash(original),copySha256=hash(copy);
    if(originalSha256!==source.sha256||copySha256!==originalSha256)throw Error(`Preview differs from recorded original: ${relative}`);
    images.push({id,kind:'existing-blender-preview',time,original:source.path,copy:relative,originalSha256,copySha256,bytes:fs.statSync(copy).size,originalPreserved:true});
  }
  const relative=`proposals/${proposalNames[index]}-day-night.png`,file=path.join(here,relative),exists=fs.existsSync(file);
  const deliveryPath=`delivery/${relative}`,deliveryFile=path.join(here,deliveryPath),deliveryExists=fs.existsSync(deliveryFile);
  const rawSha256=exists?hash(file):null,deliverySha256=deliveryExists?hash(deliveryFile):null;
  images.push({id,kind:'new-concept-proposal',copy:relative,exists,sha256:rawSha256,bytes:exists?fs.statSync(file).size:null,rawPath:relative,rawSha256,deliveryPath,deliveryExists,deliverySha256,deliveryBytes:deliveryExists?fs.statSync(deliveryFile).size:null,selectedDisplayPath:deliveryExists?deliveryPath:exists?relative:null,selectedDisplaySha256:deliveryExists?deliverySha256:rawSha256,notBlenderRender:true,notGameScreenshot:true,userApproved:false});
}
const map={schemaVersion:2,updatedAtUTC:new Date().toISOString(),images,userApproved:false,originalsModified:false,displayPolicy:'Prefer delivery/proposals; temporarily fall back to raw proposals; show a pending placeholder if neither is available.'};
fs.writeFileSync(path.join(here,'image-map.json'),JSON.stringify(map,null,2)+'\n');
console.log(JSON.stringify({currentCopies:images.filter(i=>i.kind==='existing-blender-preview').length,availableProposals:images.filter(i=>i.kind==='new-concept-proposal'&&i.exists).length,deliveryCopies:images.filter(i=>i.kind==='new-concept-proposal'&&i.deliveryExists).length,map:'image-map.json'}));
