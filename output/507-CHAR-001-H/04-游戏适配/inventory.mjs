import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';

const directory=path.resolve(import.meta.dirname,'../02-角色');
const files=[];
for(const base of ['male','female']){
  for(const extension of ['glb','blend']){
    const file=base+'.'+extension,bytes=readFileSync(path.join(directory,file));
    const item={file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    if(extension==='glb'){
      const jsonEnd=20+bytes.readUInt32LE(12);
      const model=JSON.parse(bytes.subarray(20,jsonEnd));
      const imageData=bytes.subarray(jsonEnd+8);
      item.triangles=model.meshes.flatMap(mesh=>mesh.primitives).reduce((sum,primitive)=>sum+(model.accessors[primitive.indices??primitive.attributes.POSITION]?.count??0)/3,0);
      item.materials=model.materials.map(material=>material.name);
      item.skinJoints=model.skins.map(skin=>skin.joints.length);
      item.textures=model.images.map(image=>{
        const buffer=model.bufferViews[image.bufferView],offset=buffer.byteOffset??0;
        const data=imageData.subarray(offset,offset+buffer.byteLength);
        const resolution=image.mimeType==='image/png'?[data.readUInt32BE(16),data.readUInt32BE(20)]:null;
        return {name:image.name,mimeType:image.mimeType,bytes:data.length,resolution};
      });
    }
    files.push(item);
  }
}
writeFileSync(path.join(directory,'资产实测清单.json'),JSON.stringify({files},null,2)+'\n');
