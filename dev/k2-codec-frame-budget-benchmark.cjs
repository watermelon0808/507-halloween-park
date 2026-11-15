async page=>{
 const origin='http://127.0.0.1:8799',sources=await Promise.all(['/src/world-v1/network-transport.js','/vendor/three/examples/jsm/libs/fflate.module.js'].map(async url=>{const r=await page.request.get(origin+url);if(!r.ok())throw Error('Benchmark source HTTP '+r.status());return r.text();}));
 return await page.evaluate(async({sources})=>{
  const urls=sources.map(text=>URL.createObjectURL(new Blob([text],{type:'text/javascript'}))),[current,fflate]=await Promise.all(urls.map(url=>import(url))),encoder=new TextEncoder();
  async function memoryDecode(bytes){const reader=new ReadableStream({start(controller){controller.enqueue(bytes);controller.close();}}).pipeThrough(new DecompressionStream('gzip')).getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let text='';try{for(;;){const{value,done}=await reader.read();if(done)break;text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}return JSON.parse(text);}
  const decoders={productionDecoder:bytes=>current.decodeWorldNetworkMessage(bytes),memoryStream:memoryDecode,fflateSync:bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(fflate.gunzipSync(bytes)))};
  const message={type:'cast-state',time:1794730000.25,characters:Array.from({length:100},(_,i)=>({id:'character-'+i,position:{x:i*1.7,y:4,z:i*.731},yaw:i*.017,phase:'wandering',action:null})),padding:''};message.padding='x'.repeat(20000-encoder.encode(JSON.stringify(message)).length);
  const bytes=encoder.encode(JSON.stringify(message)),gzip=new Uint8Array(await new Response(new ReadableStream({start(c){c.enqueue(bytes);c.close();}}).pipeThrough(new CompressionStream('gzip'))).arrayBuffer()),results=[];
  for(const[name,decode]of Object.entries(decoders)){
   let busy=true,frames=0;const loadAt=performance.now();
   function load(){if(!busy)return;if(performance.now()-loadAt>6000){busy=false;return;}frames++;const end=performance.now()+36;while(performance.now()<end){}requestAnimationFrame(load);}
   requestAnimationFrame(load);await new Promise(requestAnimationFrame);const start=performance.now(),samples=[];
   for(let i=0;i<50;i++){const one=performance.now(),decoded=await decode(gzip);if(decoded.type!==message.type)throw Error('Packet changed');samples.push(performance.now()-one);}
   busy=false;samples.sort((a,b)=>a-b);results.push({method:name,sequentialMessages:50,decodedBytes:bytes.length,gzipBytes:gzip.length,syntheticFrameBudgetMs:36,loadFrames:frames,totalMs:performance.now()-start,meanMs:samples.reduce((a,b)=>a+b,0)/samples.length,p95Ms:samples[47],maxMs:samples.at(-1)});await new Promise(r=>setTimeout(r,100));
  }
  const productionSourceSha256=crypto.subtle?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(sources[0])))).map(n=>n.toString(16).padStart(2,'0')).join(''):null;
  urls.forEach(url=>URL.revokeObjectURL(url));return{browser:navigator.userAgent,visibility:document.visibilityState,productionSourceSha256,productionUsesBlobStream:sources[0].includes('new Blob([bytes]).stream()'),results,scope:'Aboutblank only with synthetic36ms RAF main-thread work, representative20KB JSON. Not actual game/GPU measurement and not physical network latency.'};
 },{sources});
}
