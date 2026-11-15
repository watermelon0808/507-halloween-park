export const WORLD_GZIP_PROTOCOL='twilight-gzip-v1';
const MAX_DECODED_BYTES=8*1024*1024,MAX_QUEUED_BYTES=2*1024*1024;

export function worldNetworkProtocols(){
 try{new DecompressionStream('gzip');return[WORLD_GZIP_PROTOCOL];}catch{return[];}
}

export async function decodeWorldNetworkMessage(data){
 let text;
 if(typeof data==='string'){
  if(data.length>MAX_DECODED_BYTES)throw new Error('Game packet is too large');text=data;
 }else{
  const bytes=data instanceof ArrayBuffer?new Uint8Array(data):ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):null;
  if(!bytes||bytes.length<2||bytes[0]!==0x1f||bytes[1]!==0x8b)throw new Error('Invalid compressed game packet');
  // Blob delivery waits across rendering tasks; keep each packet in memory.
  const reader=new ReadableStream({start(controller){controller.enqueue(bytes);controller.close();}}).pipeThrough(new DecompressionStream('gzip')).getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let length=0;text='';
  try{for(;;){const{value,done}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX_DECODED_BYTES)throw new Error('Decoded game packet is too large');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}
  catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 }
 const message=JSON.parse(text);if(!message||typeof message!=='object'||Array.isArray(message))throw new Error('Invalid game message');return message;
}

// Decompression is asynchronous: queue all messages, including plain JSON,
// so a small state can never overtake the compressed welcome or previous state.
export function createWorldNetworkReceiver({onMessage,onError}){
 let tail=Promise.resolve(),failed=false,closed=false,queuedBytes=0,queuedFrames=0;
 const fail=error=>{if(!failed&&!closed){failed=true;onError(error);}};
 function receive(event){
  if(failed||closed)return tail;const data=event.data,size=typeof data==='string'?data.length*2:data?.byteLength??0;
  if(queuedBytes+size>MAX_QUEUED_BYTES||queuedFrames>=256){fail(new Error('Game connection queue is too large'));return tail;}
  queuedBytes+=size;queuedFrames++;
  tail=tail.then(async()=>{try{if(!failed&&!closed){const message=await decodeWorldNetworkMessage(data);if(!failed&&!closed)await onMessage(message);}}catch(error){fail(error);}finally{queuedBytes-=size;queuedFrames--;}});return tail;
 }
 return{receive,close:()=>{closed=true;}};
}
