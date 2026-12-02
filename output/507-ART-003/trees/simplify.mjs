import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {MeshoptSimplifier as simp} from '../../../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';
await simp.ready;
const tmp=path.join(os.tmpdir(),'507-art003-sources-trees');
function load(id){
 const doc=JSON.parse(fs.readFileSync(path.join(tmp,id+'.gltf'))),bin=fs.readFileSync(path.join(tmp,id,id+'.bin'));
 function acc(i){const a=doc.accessors[i],view=doc.bufferViews[a.bufferView],dim={VEC2:2,VEC3:3,VEC4:4,SCALAR:1}[a.type],Type={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
 return new Type(bin.buffer,bin.byteOffset+(a.byteOffset||0)+(view.byteOffset||0),a.count*dim);}
 return {doc,acc};
}
function components(ind,pos){
 const root=new Int32Array(pos.length/3); for(let i=0;i<root.length;i++)root[i]=i;
 const find=a=>{while(root[a]!==a){a=root[a]=root[root[a]];}return a;};
 for(let i=0;i<ind.length;i+=3){const a=find(ind[i]);root[find(ind[i+1])]=a;root[find(ind[i+2])]=a;}
 const runs=new Map();for(let i=0;i<ind.length;i+=3){const c=find(ind[i]);if(!runs.has(c))runs.set(c,[]);runs.get(c).push(i);}
 return runs;
}
function reduceLeaves(src,lod,runs) {
 const target=lod==='near'?17200:8500;
 const odds=Math.min(1,target/runs.size);
 const grow=lod==='near'?Math.min(1.58,Math.pow(1/odds,.39)):.83*Math.min(2.5,Math.pow(1/odds,.50)*1.15);
 const pos=[],uv=[],normal=[],ind=[],library=new Map();
 let state=98373;
 for(const offsets of runs.values()){
   state=(Math.imul(1664525,state)+1013904223)>>>0;
   if(state/4294967296>odds)continue;
   const globals=new Map();const ids=[];const loc=[];
   for(const o of offsets)for(let j=0;j<3;j++){
     const g=src.ind[o+j];
     if(!globals.has(g)){globals.set(g,ids.length);ids.push(g);}
     loc.push(globals.get(g));
   }
   if(ids.length<3)continue;
   const au=Float32Array.from(ids.flatMap(g=>[src.uv[2*g],src.uv[2*g+1]]));
   const key=[offsets.length,ids.length,...[0,2,4,au.length-2].map(n=>Math.round(au[n]*3000)),...loc.slice(0,18)].join('.');
   let faces=library.get(key);
   if(!faces){
     const ap=Float32Array.from(ids.flatMap(g=>[src.pos[3*g],src.pos[3*g+1],src.pos[3*g+2]]));
     const idx=Uint32Array.from(loc);
     const n=Math.min(loc.length,lod==='near'?21:15);
     faces=simp.simplifyWithAttributes(idx,ap,3,au,2,[.09,.09],null,n,1.,['Permissive'])[0];
     if(!faces.length)faces=idx;
     library.set(key,faces);
   }
   const center=[0,0,0];for(const v of ids)for(let j=0;j<3;j++)center[j]+=src.pos[3*v+j]/ids.length;
   const used=new Map();
   for(const li of faces){
     if(!used.has(li)){
       const g=ids[li];used.set(li,pos.length/3);
       for(let j=0;j<3;j++){pos.push(center[j]+grow*(src.pos[3*g+j]-center[j]));normal.push(src.normal[3*g+j]);}
       uv.push(src.uv[2*g],src.uv[2*g+1]);
     } ind.push(used.get(li));
   }
 }
 return {pos:new Float32Array(pos),normal:new Float32Array(normal),uv:new Float32Array(uv),ind:new Uint32Array(ind)};
}
function reduceWood(src,lod,branches){
 const n=lod==='near'?(branches?25000:6500):(branches?6500:2000);
 const reduced=simp.simplify(src.ind,src.pos,3,Math.min(src.ind.length,3*n),lod==='near'?.032:.065,['Permissive','Prune'])[0];
 const picked=new Map(),pos=[],uv=[],normal=[],ind=[];
 for(const v of reduced){if(!picked.has(v)){
    picked.set(v,pos.length/3);
    pos.push(...src.pos.slice(v*3,v*3+3));normal.push(...src.normal.slice(v*3,v*3+3));uv.push(...src.uv.slice(v*2,v*2+2));
 }ind.push(picked.get(v));}
 return {pos:new Float32Array(pos),normal:new Float32Array(normal),uv:new Float32Array(uv),ind:new Uint32Array(ind)};
}
for(const id of process.argv.slice(2)){
 const {doc,acc}=load(id),next=structuredClone(doc),blocks=[];
 next.bufferViews=[];next.accessors=[];next.meshes=[];next.nodes=[];next.scenes=[{nodes:[]}];next.scene=0;
 let bytes=0;
 function append(arr,dim){
   const data=Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength);const view=next.bufferViews.push({buffer:0,byteOffset:bytes,byteLength:data.length})-1;
   bytes+=data.length;blocks.push(data);const min=Array(dim).fill(Infinity),max=Array(dim).fill(-Infinity);
   for(let i=0;i<arr.length;i++){const d=i%dim;min[d]=Math.min(min[d],arr[i]);max[d]=Math.max(max[d],arr[i]);}
   return next.accessors.push({bufferView:view,componentType:arr instanceof Uint32Array?5125:5126,type:({1:'SCALAR',2:'VEC2',3:'VEC3'})[dim],count:arr.length/dim,min,max})-1;
 }
 for(const m of next.materials)if(m.name.includes('leaves')){
   m.alphaMode='MASK';m.alphaCutoff=.36;m.doubleSided=true;
   const i=next.textures[m.pbrMetallicRoughness.baseColorTexture.index].source;
   next.images[i].uri='textures/leaf-atlas.png';next.images[i].mimeType='image/png';
 }
 const layers=['near','far'].map(lod=>({name:id+'_'+lod,primitives:[]}));
 for(const p of doc.meshes[0].primitives){
  const name=doc.materials[p.material].name,leaf=name.includes('leaves');
  const src={pos:acc(p.attributes.POSITION),uv:acc(p.attributes.TEXCOORD_0),normal:acc(p.attributes.NORMAL),ind:acc(p.indices)};
  const runs=leaf?components(src.ind,src.pos):null;
  for(let i=0;i<2;i++){
   const lod=i?'far':'near',result=leaf?reduceLeaves(src,lod,runs):reduceWood(src,lod,name.includes('branch'));
   console.log(id,lod,name,result.ind.length/3);
   const attrs={POSITION:append(result.pos,3),NORMAL:append(result.normal,3),TEXCOORD_0:append(result.uv,2)};
   layers[i].primitives.push({attributes:attrs,indices:append(result.ind,1),material:p.material});
  }
 }
 next.meshes=layers;next.nodes=layers.map((m,i)=>({name:id+(i?'_far':'_near'),mesh:i}));next.scenes[0].nodes=[0,1];
 next.buffers=[{byteLength:bytes,uri:'selected.bin'}];
 fs.writeFileSync(path.join(tmp,id,'selected.bin'),Buffer.concat(blocks));fs.writeFileSync(path.join(tmp,id,'selected.gltf'),JSON.stringify(next));
}
