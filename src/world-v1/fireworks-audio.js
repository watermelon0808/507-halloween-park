// Original synthesized spatial shells. No film soundtrack, speech or downloaded
// recording. The caller unlocks from Enter and forwards the existing mute flag.
const finite=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k]));
export function createFireworksAudio(){
 let context,master,noise,muted=false,lastTime=null,cues=[],played=new Set(),active=new Set();
 async function unlock(){try{if(!context){const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)return false;context=new Audio();master=context.createGain();master.gain.value=muted?0:.18;master.connect(context.destination);noise=context.createBuffer(1,context.sampleRate*2,context.sampleRate);let seed=17777;const data=noise.getChannelData(0);for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}}await context.resume();return context.state==='running';}catch{return false;}}
 function setMuted(value){muted=!!value;try{master?.gain.setTargetAtTime(muted?0:.18,context.currentTime,.03);}catch{}}
 function setShow(event,values){if(!event||!String(event.id??'')||!Array.isArray(values))return false;cues=values.filter(c=>Number.isFinite(c.at)&&finite(c.position)).map(c=>({...c,id:String(c.id),position:{...c.position}}));played=new Set();lastTime=null;return true;}
 function boom(cue){
  if(!context||context.state!=='running'||muted)return;
  try{
   const now=context.currentTime,panner=context.createPanner();panner.panningModel='HRTF';panner.distanceModel='inverse';panner.refDistance=65;panner.maxDistance=1100;panner.rolloffFactor=1;panner.setPosition(cue.position.x,cue.position.y,cue.position.z);panner.connect(master);
   const low=context.createBiquadFilter();low.type='lowpass';low.frequency.value=650;low.Q.value=.5;const body=context.createGain();body.gain.setValueAtTime(.0001,now);body.gain.exponentialRampToValueAtTime(cue.finale?.52:.42,now+.025);body.gain.exponentialRampToValueAtTime(.0001,now+1.6);low.connect(body).connect(panner);
   const source=context.createBufferSource();source.buffer=noise;source.connect(low);source.start(now);source.stop(now+1.7);
   const rumble=context.createOscillator(),rumbleGain=context.createGain();rumble.type='sine';rumble.frequency.setValueAtTime(68,now);rumble.frequency.exponentialRampToValueAtTime(29,now+1.1);rumbleGain.gain.setValueAtTime(.0001,now);rumbleGain.gain.exponentialRampToValueAtTime(.34,now+.02);rumbleGain.gain.exponentialRampToValueAtTime(.0001,now+1.4);rumble.connect(rumbleGain).connect(panner);rumble.start(now);rumble.stop(now+1.5);
   const crackle=context.createBufferSource(),bright=context.createBiquadFilter(),crackleGain=context.createGain();crackle.buffer=noise;bright.type='highpass';bright.frequency.value=1800;crackleGain.gain.setValueAtTime(0,now);
   for(let i=0;i<7;i++){const t=now+.15+i*.12;crackleGain.gain.setValueAtTime(0,t);crackleGain.gain.linearRampToValueAtTime(.055/(1+i*.22),t+.008);crackleGain.gain.exponentialRampToValueAtTime(.0001,t+.065);}crackle.connect(bright).connect(crackleGain).connect(panner);crackle.start(now+.12);crackle.stop(now+1.35);
   const entry={sources:[source,rumble,crackle],nodes:[panner,low,body,rumbleGain,bright,crackleGain]};active.add(entry);source.onended=()=>{for(const node of entry.nodes)node.disconnect();for(const node of entry.sources)node.disconnect();active.delete(entry);};
  }catch{ /* Optional device/autoplay failures never stop the game. */ }
 }
 function update(time,camera){
  const e=camera?.matrixWorld?.elements,position=e?{x:e[12],y:e[13],z:e[14]}:camera?.position??camera;if(!Number.isFinite(time)||!finite(position))return;
  if(context){try{const listener=context.listener;listener.setPosition(position.x,position.y,position.z);if(e)listener.setOrientation(-e[8],-e[9],-e[10],e[4],e[5],e[6]);}catch{}}
  for(const cue of cues){if(played.has(cue.id))continue;const delay=Math.hypot(position.x-cue.position.x,position.y-cue.position.y,position.z-cue.position.z)/343,arrival=cue.at+delay;if(arrival>time)continue;played.add(cue.id);if(lastTime!==null&&arrival>=lastTime&&time-arrival<.13)boom(cue);}
  lastTime=time;
 }
 function dispose(){for(const entry of active){for(const node of entry.sources)try{node.stop();node.disconnect();}catch{}for(const node of entry.nodes)node.disconnect();}active.clear();cues=[];played.clear();context?.close().catch(()=>{});context=null;}
 return{unlock,setMuted,setShow,update,dispose,stats:()=>({audioReady:context?.state==='running',cues:cues.length,played:played.size,active:active.size,muted})};
}
