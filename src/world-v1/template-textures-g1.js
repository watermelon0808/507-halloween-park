// Template materials remain independent. Only proven identical embedded image
// payloads with the same texture interpretation and sampling state are shared.
const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const bytesOf=value=>value instanceof ArrayBuffer?new Uint8Array(value):new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
const hex=bytes=>[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
const rotate=(x,n)=>(x>>>n)|(x<<(32-n));
// LAN HTTP has no crypto.subtle. Preserve content identity there too, without
// fetching another library or falling back to texture names/dimensions.
export function templatePayloadSha256Fallback(value){
 const input=bytesOf(value),length=Math.ceil((input.length+9)/64)*64,padded=new Uint8Array(length);padded.set(input);padded[input.length]=0x80;
 const view=new DataView(padded.buffer);view.setUint32(length-8,Math.floor(input.length/0x20000000));view.setUint32(length-4,(input.length*8)>>>0);
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64);
 for(let at=0;at<length;at+=64){
  for(let i=0;i<16;i++)w[i]=view.getUint32(at+i*4);
  for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(rotate(x,7)^rotate(x,18)^(x>>>3))+w[i-7]+(rotate(y,17)^rotate(y,19)^(y>>>10)))>>>0;}
  let [a,b,c,d,e,f,g,j]=h;
  for(let i=0;i<64;i++){const t1=(j+(rotate(e,6)^rotate(e,11)^rotate(e,25))+((e&f)^((~e)&g))+K[i]+w[i])>>>0,t2=((rotate(a,2)^rotate(a,13)^rotate(a,22))+((a&b)^(a&c)^(b&c)))>>>0;j=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
  const values=[a,b,c,d,e,f,g,j];for(let i=0;i<8;i++)h[i]=(h[i]+values[i])>>>0;
 }
 return [...h].map(n=>n.toString(16).padStart(8,'0')).join('');
}
export async function templatePayloadSha256(value){
 const bytes=bytesOf(value);return globalThis.crypto?.subtle?hex(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))):templatePayloadSha256Fallback(bytes);
}
function interpretation(t){
 return JSON.stringify([t.constructor.name,t.colorSpace,t.mapping,t.channel,t.wrapS,t.wrapT,t.wrapR,t.magFilter,t.minFilter,t.anisotropy,t.flipY,t.generateMipmaps,t.premultiplyAlpha,t.unpackAlignment,t.format,t.internalFormat,t.type,t.compareFunction,t.offset.toArray(),t.repeat.toArray(),t.center.toArray(),t.rotation,t.matrixAutoUpdate,t.matrixAutoUpdate?null:t.matrix.toArray(),t.image?.width??t.image?.naturalWidth,t.image?.height??t.image?.naturalHeight]);
}
const rgba8=t=>(t.image?.width??t.image?.naturalWidth??0)*(t.image?.height??t.image?.naturalHeight??0)*4;
export function createTemplateTextureCache(){
 const externalImages=new Map();
 function registerExternal(rows=[]){for(const row of rows){const m=/^\/assets\/world-v1\/shared-h-01\/([a-f0-9]{64})\.(png|jpg)$/.exec(row.url||'');if(m&&m[1]===row.sha256&&Number.isSafeInteger(row.bytes)&&row.bytes>0)externalImages.set(m[1]+'.'+m[2],{sha256:row.sha256,encodedBytes:row.bytes,mimeType:m[2]==='png'?'image/png':'image/jpeg'});}}
 const canonical=new Map(),parserImages=new WeakMap(),prepared=new WeakMap(),payloads=new Set(),seenInputImages=new WeakSet();let inputTextures=0,inputImages=0,replacedTextures=0,skippedTextures=0,rgba8BytesBefore=0,rgba8ImageBytesBefore=0;
 async function payload(parser,t){
  const index=parser.associations?.get(t)?.textures,def=parser.json?.textures?.[index];
  // Extension-selected sources, external URLs, custom uploads and unresolved
  // clone associations are left untouched rather than guessed.
  if(!Number.isInteger(index)||!def||Object.keys(def.extensions??{}).length||t.onUpdate||t.mipmaps?.length)return null;
  const image=parser.json.images?.[def.source];if(typeof image?.uri==='string'){const match=/^(?:\.\.\/shared-h-01\/|\/assets\/world-v1\/shared-h-01\/)([a-f0-9]{64}\.(?:png|jpg))$/.exec(image.uri);return match?externalImages.get(match[1])??null:null;}if(!Number.isInteger(image?.bufferView))return null;
  let images=parserImages.get(parser);if(!images){images=new Map();parserImages.set(parser,images);}
  if(!images.has(image.bufferView))images.set(image.bufferView,(async()=>{const bytes=await parser.getDependency('bufferView',image.bufferView);return{sha256:await templatePayloadSha256(bytes),encodedBytes:bytes.byteLength,mimeType:image.mimeType??null};})());
  return images.get(image.bufferView);
 }
 async function share(gltf){
  if(prepared.has(gltf))return prepared.get(gltf);
  const operation=(async()=>{
   const materials=new Set(),textures=new Set();gltf.scene.traverse(n=>{for(const m of[n.material].flat())if(m){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});
   const entries=await Promise.all([...textures].map(async texture=>({texture,payload:gltf.parser?await payload(gltf.parser,texture):null}))),replacements=new Map();let replaced=0,skipped=0;
   for(const {texture,payload:p}of entries){
    inputTextures++;rgba8BytesBefore+=rgba8(texture);if(texture.image&&typeof texture.image==='object'&&!seenInputImages.has(texture.image)){seenInputImages.add(texture.image);inputImages++;rgba8ImageBytesBefore+=rgba8(texture);}if(!p){skipped++;skippedTextures++;continue;}
    payloads.add(p.sha256);const key=p.sha256+'|'+p.mimeType+'|'+interpretation(texture);
    const shared=canonical.get(key);if(shared){replacements.set(texture,shared.texture);if(texture!==shared.texture){replaced++;replacedTextures++;}}
    else canonical.set(key,{texture,payload:p});
   }
   for(const m of materials)for(const key of Object.keys(m)){const shared=replacements.get(m[key]);if(shared)m[key]=shared;}
   // Detach only redundant Texture references from their old Sources. Neither
   // Source.data nor ImageBitmap.close/dispose is touched; another UV/color
   // variant may still own the original decoded bitmap. Cached parser texture
   // promises now also reference the canonical pixels instead of retaining a
   // second identical image just for an unused Texture object.
   for(const [texture,shared]of replacements)if(texture!==shared)texture.source=shared.source;
   return{inputTextures:textures.size,replacedTextures:replaced,skippedTextures:skipped};
  })();prepared.set(gltf,operation);return operation;
 }
 return{share,registerExternal,stats(){const images=new Set([...canonical.values()].map(e=>e.texture.image));return{inputTextures,inputImages,replacedTextures,skippedTextures,uniquePayloads:payloads.size,uniqueTextures:canonical.size,uniqueImages:images.size,rgba8BytesBefore,rgba8ImageBytesBefore,rgba8BytesAfter:[...canonical.values()].reduce((n,e)=>n+rgba8(e.texture),0),scope:'Theoretical base-level RGBA8 of referenced textures/images. Does not include mipmaps/driver overhead and is not a measured GPU/VRAM/FPS result.'};}};
}
