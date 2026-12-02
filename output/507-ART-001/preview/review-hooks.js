// Appended in memory to the unchanged v5 map module by the local review server.
shots.eye = [[-7.8,5.714,58],[0,11.8,26],25];
shots.wholeGate = [[0,5.714,88],[0,16.4,26],28];

const eyeY=4.064+1.65;
const pathControls=[
  [-7.9,eyeY,65],[-8.25,eyeY,55],[-8.2,eyeY,48],[-7.2,eyeY,41],
  [-4.2,eyeY,35],[-1.6,eyeY,30],[-.6,eyeY,25],[0,eyeY,19],[0,eyeY,11],
];
const pathLook=[
  [-.5,14.8,28],[-.4,13.6,26],[-.4,12.4,24],[-.4,11.2,23],
  [-.1,9.2,20],[0,7.65,15],[0,7.6,5],[0,8.,-8],[0,8.2,-20],
];
const path = new THREE.CatmullRomCurve3(pathControls.map(p=>new THREE.Vector3(...p)),false,'centripetal');
const aim = new THREE.CatmullRomCurve3(pathLook.map(p=>new THREE.Vector3(...p)),false,'centripetal');
const samplePosition=new THREE.Vector3(),sampleAim=new THREE.Vector3();
const length=path.getLength();
const nextPaint = ()=>new Promise(requestAnimationFrame);

function liveMode(){
  previous=performance.now();
  renderer.setAnimationLoop(()=>{
    const now=performance.now();
    draw(Math.min(.08,Math.max(0,(now-previous)/1000)));
    previous=now;
  });
}
function moveTo(p){
  const t=path.getUtoTmapping(p);
  path.getPoint(t,samplePosition);aim.getPoint(t,sampleAim);
  camera.position.copy(samplePosition);camera.lookAt(sampleAim);camera.updateMatrixWorld();
}
function diagnostics(){
  const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
  return {canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight],dpr:renderer.getPixelRatio(),
    renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
    webglVersion:gl.getParameter(gl.VERSION),threeRevision:THREE.REVISION,
    shadowMapSize:2048,bloom:[bloom.threshold,bloom.strength,bloom.radius],
    exposure:renderer.toneMappingExposure,background:document.visibilityState,userAgent:navigator.userAgent,
    routeMeters:length,routeControls:pathControls,aimControls:pathLook};
}
async function still(view,phase) {
  await build;renderer.setAnimationLoop(null);setShot(view);setTime(phase);
  time=4;draw(0);await nextPaint();
  const state=stats();state.fovDegrees=camera.fov;state.lensMM=focal;state.timeSeconds=time;
  return {state,conditions:diagnostics()};
}
async function walk(phase,seconds=14,record=false){
  await build;renderer.setAnimationLoop(null);setShot('eye');setTime(phase);
  time=0;moveTo(0);draw(0);await nextPaint();
  const result={conditions:diagnostics(),phase,seconds,record,frames:[]};
  const gl=renderer.getContext();
  const timer=record?null:gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pending=[];
  result.gpuQuery={supported:!!timer,intervalFrames:12,disjoints:0,samples:[]};
  function collect(){
    if(!timer||!pending.length)return;
    const disjoint=gl.getParameter(timer.GPU_DISJOINT_EXT);
    if(disjoint)result.gpuQuery.disjoints++;
    while(pending.length && (disjoint||gl.getQueryParameter(pending[0][1],gl.QUERY_RESULT_AVAILABLE))){
      const [index,q]=pending.shift();
      if(!disjoint)result.gpuQuery.samples.push([index,gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6]);
      gl.deleteQuery(q);
    }
  }
  let recorder,movie;
  if(record) {
    const stream=canvas.captureStream(60);
    const options=['video/webm;codecs=vp9','video/webm;codecs=vp8'];
    recorder=new MediaRecorder(stream,{mimeType:options.find(t=>MediaRecorder.isTypeSupported(t)),videoBitsPerSecond:18000000});
    const chunks=[];
    movie=new Promise((resolve,reject)=>{
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=reject;
      recorder.onstop=async()=>{
        stream.getTracks().forEach(track=>track.stop());
        const file=new Blob(chunks,{type:recorder.mimeType});
        const convert=new FileReader();
        convert.onload=()=>resolve(convert.result.split(',')[1]);convert.onerror=reject;
        convert.readAsDataURL(file);
      };
    });
    recorder.start();
  }
  const start=await nextPaint();let last=start;
  do {
    const now=await nextPaint(),dt=now-last;
    const p=Math.min(1,(now-start)/(seconds*1000));
    collect();
    const sampleGpu=timer && result.frames.length%12===0 && pending.length<12;
    const query=sampleGpu?gl.createQuery():null;
    if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
    moveTo(p);draw(Math.min(dt*.001,.08));
    if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push([result.frames.length,query]);}
    result.frames.push([Math.round((now-start)*100)/100,Math.round(dt*100)/100,
      renderer.info.render.calls,renderer.info.render.triangles]);
    last=now;
  } while(last-start<seconds*1000);
  if(recorder){recorder.stop();result.movie=await movie;}
  for(let i=0;i<12&&pending.length;i++){await nextPaint();collect();}
  for(const [,query] of pending)gl.deleteQuery(query);
  result.endPosition=camera.position.toArray();result.frameFields=['elapsedMs','frameIntervalMs','drawCalls','triangles'];
  return result;
}
window.gateReview={still,walk,liveMode,diagnostics};
if(shots[params.get('view')])setShot(params.get('view'));
for(const link of document.querySelectorAll('nav a[href*="variant="]')){
  const variant=new URL(link.href).searchParams.get('variant');
  link.onclick=event=>{
    event.preventDefault();
    const target=new URL(location.href);
    target.searchParams.set('variant',variant);
    target.searchParams.set('time',isNight?'night':'day');
    target.searchParams.set('view',shot);
    location.assign(target);
  };
}
document.querySelector('#walk').onclick=async function(){
  this.disabled=true;
  try{await walk(isNight?'night':'day');}
  finally{this.disabled=false;liveMode();}
};
