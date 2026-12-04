import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {availableParallelism,cpus,totalmem} from 'node:os';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {WebSocket} from 'ws';
import {WORLD_LIMITS} from '../src/world-v1/game-rules.js';
import {WORLD_GZIP_PROTOCOL} from '../src/world-v1/network-transport.js';

const room='LOCAL_50_BENCH';
const seats=50;
const tickBudgetMs=50;
const require=createRequire(import.meta.url);

function distribution(values){
 if(!values.length)return null;
 const sorted=values.slice().sort((a,b)=>a-b);
 const quantile=p=>Number(sorted[Math.round((sorted.length-1)*p)].toFixed(3));
 return {samples:values.length,p05:quantile(.05),p50:quantile(.5),p95:quantile(.95),p99:quantile(.99),max:quantile(1)};
}

async function worker(){
 const {createWorldV1Server}=await import('../world-v1-server.mjs');
 let ticks=[],startCpu,startElu,startMs,maxRss=0,phase;
 const app=await createWorldV1Server({
  host:'127.0.0.1',port:0,walletDb:':memory:',parkScope:'main',
  onTick(tick){if(startMs!==undefined)ticks.push({...tick,phase});},
 });
 const memory=setInterval(()=>{maxRss=Math.max(maxRss,process.memoryUsage().rss);},1000);
 process.on('message',async message=>{
  if(message.type==='sample-start'){
   ticks=[];phase='close';maxRss=process.memoryUsage().rss;startCpu=process.cpuUsage();startElu=performance.eventLoopUtilization();startMs=performance.now();
   process.send({type:'sample-started'});
  }else if(message.type==='sample-phase'){
   phase=message.phase;
  }else if(message.type==='sample-end'){
   const elapsedMs=performance.now()-startMs,cpu=process.cpuUsage(startCpu),elu=performance.eventLoopUtilization(startElu);
   startMs=undefined;
   const active=ticks.filter(tick=>tick.playerCount===seats);
   const durations=active.map(tick=>tick.durationMs);
   const intervals=active.slice(1).map(tick=>tick.intervalMs).filter(Number.isFinite);
   const over=durations.filter(ms=>ms>tickBudgetMs).length;
   process.send({type:'sample-result',elapsedMs,tickCount:ticks.length,atCapacityTicks:active.length,tickHz:active.length*1000/elapsedMs,
    tickMs:distribution(durations),intervalMs:distribution(intervals),ticksOverBudget:over,
    byPhase:Object.fromEntries(['close','spread','mixed'].map(phase=>[phase,
     distribution(active.filter(t=>t.phase===phase).map(t=>t.durationMs))])),
    cpuEquivalentCores:(cpu.user+cpu.system)/(elapsedMs*1000),eventLoopUtilization:elu.utilization,
    peakRssMiB:Number((maxRss/2**20).toFixed(1))});
  }else if(message.type==='stop'){
   clearInterval(memory);await app.close();process.disconnect();
  }
 });
 process.on('disconnect',()=>{clearInterval(memory);void app.close();});
 process.send({type:'ready',port:app.port});
}

function expectFrom(child,type,ms=20000){
 return new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>result(new Error('Server did not send '+type)),ms);
  const onMessage=message=>{if(message.type===type)result(null,message);};
  const onExit=code=>result(new Error('Server process exited '+code));
  const onError=error=>result(error);
  function result(error,message){
   clearTimeout(timeout);child.off('message',onMessage);child.off('exit',onExit);child.off('error',onError);
   if(error)reject(error);else resolve(message);
  }
  child.on('message',onMessage);child.once('exit',onExit);child.once('error',onError);
 });
}

function connectBot(port,index){
 const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`,[WORLD_GZIP_PROTOCOL]);
 const bot={ws,index,id:null,seq:0,wireIn:0,frames:0,casts:0,castStarts:0,errors:[],
  seen:null,anchor:null,maxTravel:0,distanceRows:new Set(),rosterCount:0,rtt:[]};
 bot.send=message=>{
  if(ws.readyState!==WebSocket.OPEN)return;
  ws.send(JSON.stringify(message));
 };
 return new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(new Error(`Join timed out for bot ${index}`)),12000);
  ws.once('upgrade',response=>{bot.socket=response.socket;});
  ws.once('open',()=>bot.send({type:'join',room,name:`访客 ${String(index+1).padStart(2,'0')}`,aoi:1}));
  ws.on('error',error=>{bot.errors.push(error.message);if(!bot.id){clearTimeout(timeout);reject(error);}});
  ws.on('close',code=>{if(!bot.id){clearTimeout(timeout);reject(new Error(`Bot ${index} closed on join: ${code}`));}});
  let lastSample=-Infinity;
  ws.on('message',(bytes,binary)=>{
   const now=performance.now();
   bot.wireIn+=bytes.length;bot.frames++;
   // Each socket consumes every frame. Sample decoded state for its input
   // controller at 4 Hz so the driver does not dominate the server workload.
   if(bot.id&&index!==0&&now-lastSample<240)return;
   lastSample=now;
   try{
    const message=JSON.parse((binary?gunzipSync(bytes):bytes).toString('utf8'));
    if(message.type==='notice'&&!bot.id){
     clearTimeout(timeout);reject(new Error(`Bot ${index} join rejected: ${message.message}`));return;
    }
    if(message.type==='welcome'){
     clearTimeout(timeout);bot.id=message.id;bot.welcome=message;resolve(bot);
    }
    if(message.type==='pong'&&Number.isFinite(message.echo))bot.rtt.push(now-message.echo);
    if(message.type!=='welcome'&&message.type!=='state')return;
    const own=message.players?.find(player=>player.id===bot.id);
    if(!own?.position)return;
    bot.seen=own;
    if(!bot.anchor||bot.anchorEpoch!==own.travelEpoch){
     bot.anchor=own.position;bot.anchorEpoch=own.travelEpoch;
    }
    bot.maxTravel=Math.max(bot.maxTravel,Math.hypot(own.position.x-bot.anchor.x,own.position.z-bot.anchor.z));
    if(own.action?.element&&bot.previousCast!==own.action.id){
     bot.previousCast=own.action.id;bot.castStarts++;
    }
    bot.rosterCount=message.playerCount??message.roster?.length??message.players.length;
    bot.distanceRows.add(message.players.length);
   }catch(error){bot.errors.push(error.message);}
  });
 });
}

function moveBots(bots,elapsedMs,phase){
 for(const bot of bots){
  if(!bot.seen||bot.seen.action?.kind==='zone-transit')continue;
  const {position}=bot.seen;
  const angle=elapsedMs/3400+bot.index*2.399963;
  const radius=4+(bot.index%8)*1.2;
  const dx=bot.anchor.x+Math.cos(angle)*radius-position.x;
  const dz=bot.anchor.z+Math.sin(angle)*radius-position.z;
  const yaw=Math.atan2(-dx,-dz);
  bot.send({type:'input',seq:++bot.seq,forward:Math.hypot(dx,dz)>1.3?1:0,
   strafe:0,lift:0,yaw,pitch:0,sprint:bot.index%5===0});
  if(bot.index%10===0&&elapsedMs>=(bot.nextPingAt??0)){
   bot.nextPingAt=elapsedMs+1000;bot.send({type:'ping',echo:performance.now()});
  }
  // Alternate visible elemental effects so the load is not 50 idle sockets.
  const slot=Math.floor((elapsedMs+bot.index*153)/3200);
  if(phase==='mixed'&&slot!==bot.lastCastSlot&&bot.index%3!==0){
   bot.lastCastSlot=slot;bot.casts++;
   bot.send({type:'action',kind:'cast',element:['fire','water','lightning','ice','dark'][bot.index%5]});
  }
 }
}

function relocateGroup(bots,destinations){
 for(const bot of bots){
  const destination=destinations[bot.index%destinations.length];
  bot.send({type:'travel',destination});
 }
}

async function verifyOverflow(port){
 const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);
 try{
  await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>done(new Error('No answer for visitor 51')),5000);
   function done(error){clearTimeout(timeout);if(error)reject(error);else resolve();}
   ws.once('error',done);
   ws.once('open',()=>ws.send(JSON.stringify({type:'join',room,name:'访客 51',aoi:1})));
   ws.once('message',body=>{
    const message=JSON.parse(body.toString('utf8'));
    if(message.type==='notice'&&message.message.includes('50'))done();
    else done(new Error('Expected room-full rejection for visitor 51'));
   });
  });
 }finally{ws.terminate();}
}

const totals=bots=>bots.map(bot=>({rx:bot.socket.bytesRead,tx:bot.socket.bytesWritten,
 payloadRx:bot.wireIn,frames:bot.frames}));
function wireReport(bots,before,seconds){
 const inbound=[],outbound=[],frames=[],payload=[];
 let bytesDown=0,bytesUp=0;
 const current=totals(bots);
 for(let index=0;index<bots.length;index++){
  const rx=current[index].rx-before[index].rx,tx=current[index].tx-before[index].tx;
  bytesDown+=rx;bytesUp+=tx;
  inbound.push(rx/seconds/1024);outbound.push(tx/seconds/1024);
  payload.push((current[index].payloadRx-before[index].payloadRx)/seconds/1024);
  frames.push((current[index].frames-before[index].frames)/seconds);
 }
 return {downloadPerClientKiBs:distribution(inbound),uploadPerClientKiBs:distribution(outbound),
  decodedDownloadPerClientKiBs:distribution(payload),
  wsFramesPerClientSecond:distribution(frames),roomDownloadMbit:bytesDown*8/seconds/1e6,
  roomUploadMbit:bytesUp*8/seconds/1e6};
}

async function sampleBrowser(browser,port,profile,output,site){
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
 await page.addInitScript(value=>localStorage.setItem('world-v1-quality',value),profile);
 try{
  await page.goto(`http://127.0.0.1:${port}/public/world-v1.html?room=${room}&review=1`,{waitUntil:'domcontentloaded',timeout:120000});
  await page.getByRole('button',{name:'进入乐园',exact:true}).click({timeout:120000});
  await page.waitForFunction(()=>window.worldV1Review?.stats().playing,null,{timeout:25000});
  if(site==='boss'){
   await page.evaluate(()=>worldV1Review.send({type:'travel',destination:'park:boss-court'}));
   await page.waitForFunction(()=>{
    const self=worldV1Review.stats().self;
    return self?.position.z<-180&&self.action?.kind!=='zone-transit';
   },null,{timeout:20000});
  }
  const rendering=await page.evaluate(()=>{
   const gl=worldV1Review.stage.renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
   return {gpu:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
    browser:navigator.userAgent,visibility:document.visibilityState,
    canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight]};
  });
  async function measure(name){
   const measurement=await page.evaluate(async()=>{
    const frames=[],samples=[],longTasks=[],stage=worldV1Review.stage,renderer=stage.renderer;
    const observer=new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(e=>e.duration)));
    if(PerformanceObserver.supportedEntryTypes.includes('longtask'))observer.observe({entryTypes:['longtask']});
    const originalRender=stage.render,originalAutoReset=renderer.info.autoReset;
    let renderFrames=0,lastCounters=null;
    renderer.info.autoReset=false;
    stage.render=function(...args){
     renderer.info.reset();
     const started=performance.now(),result=originalRender.apply(stage,args);
     renderFrames++;
     lastCounters={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      cpuSubmitMs:performance.now()-started};
     return result;
    };
    const start=performance.now();
    let next=start,prev=start,renderAtLastSample=0;
    try{
     await new Promise(resolve=>{
      function frame(now){
       frames.push(now-prev);prev=now;
       if(now>=next){
        next=now+998;
        const s=worldV1Review.stats();
        samples.push({draw:lastCounters,renderFrames:renderFrames-renderAtLastSample,
         crowd:s.crowd,combatView:s.combatView,effects:s.effects,cpu:s.cpu?.timing,position:s.self?.position,
         nightBlend:s.nightBlend,connection:document.querySelector('#connection')?.textContent});
        renderAtLastSample=renderFrames;
       }
       if(now-start>=16000)resolve();else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
     });
    }finally{observer.disconnect();stage.render=originalRender;renderer.info.autoReset=originalAutoReset;}
    return {frames,samples,longTasks,elapsedMs:prev-start,renderFrames};
   });
   const frames=distribution(measurement.frames);
   const stats=measurement.samples;
   const result={...measurement,frames:undefined,frameMs:frames,fps:measurement.renderFrames*1000/measurement.elapsedMs,
    renderCpuMs:distribution(stats.flatMap(m=>m.draw?[m.draw.cpuSubmitMs]:[])),
    drawCalls:distribution(stats.flatMap(m=>m.draw?[m.draw.calls]:[])),
    triangles:distribution(stats.flatMap(m=>m.draw?[m.draw.triangles]:[]))};
   await page.screenshot({path:resolve(output,name+'.jpg'),type:'jpeg',quality:88});
   return result;
  }
  await wait(3500);
  const third=await measure('crowd-third-person');
  await page.locator('#game').focus();await page.keyboard.press('v');
  await page.waitForFunction(()=>worldV1Review.cameraStats().firstPerson);
  await wait(1500);
  const first=await measure('crowd-first-person');
  return {profile,site,rendering,third,first,errors};
 }finally{await page.close();}
}

async function run(){
 const options=Object.fromEntries(process.argv.slice(2).map(value=>value.split(/=(.*)/s).slice(0,2)));
 const seconds=Number(options['--seconds']??600);
 assert.ok(Number.isFinite(seconds)&&seconds>=6,'Use at least six seconds');
 assert.equal(WORLD_LIMITS.roomCapacity,seats);
 const output=resolve(options['--output']??'output/world-v1-room-50');
 await mkdir(output,{recursive:true});
 const report={startedAt:new Date().toISOString(),targetSeats:seats,secondsRequested:seconds,
  host:{logicalCpu:availableParallelism(),cpu:cpus()[0]?.model,ramGiB:Math.round(totalmem()/2**30)},
  methodology:'Isolated loopback server, in-memory wallet, one room. Socket bytes include WebSocket frames and compression, excluding TCP/TLS; decoded payload is separate. GPU samples use one real game client alongside 49 bots; 600-second transport samples use 50 bots.'};
 const child=fork(fileURLToPath(import.meta.url),['--server-worker'],{stdio:['ignore','inherit','inherit','ipc']});
 const bots=[];
 let browser,driver;
 try{
  const {port}=await expectFrom(child,'ready',120000);
  for(let index=0;index<seats;index++){
   bots.push(await connectBot(port,index));
   if(bots.length%10===0)console.log(`Joined ${bots.length}/${seats}`);
  }
  assert.equal(new Set(bots.map(bot=>bot.id)).size,seats);
  assert.equal(bots.filter(bot=>bot.welcome.hostId===bot.id).length,1);
  await verifyOverflow(port);
  report.overflowRejected=true;
  bots[0].send({type:'host',action:'night'});
  await wait(2500);
  const sampled=expectFrom(child,'sample-started');child.send({type:'sample-start'});await sampled;
  const wireBefore=totals(bots),start=performance.now();
  let phase='close',nextStatus=0;
  const phaseReports=[];
  let phaseStart=start,phaseBaseline=wireBefore;
  const changePhase=(next,at)=>{
   phaseReports.push({phase,seconds:(at-phaseStart)/1000,...wireReport(bots,phaseBaseline,(at-phaseStart)/1000)});
   phase=next;phaseStart=at;phaseBaseline=totals(bots);
   if(next!=='finished')child.send({type:'sample-phase',phase:next});
  };
  driver=setInterval(()=>{
   const now=performance.now(),elapsed=now-start,current=elapsed/(1000*seconds);
   if(current>=2/3&&phase==='spread'){
    changePhase('mixed',now);relocateGroup(bots,['arrival']);
   }else if(current>=1/3&&phase==='close'){
    changePhase('spread',now);relocateGroup(bots,['arrival','ride:carousel','park:boss-court','lake:lake-theatre']);
   }
   if(elapsed>=nextStatus){
    nextStatus+=30000;
    console.log(`Elapsed ${Math.floor(elapsed/1000)}s/${seconds}s, ${phase}, ${bots.filter(bot=>bot.ws.readyState===WebSocket.OPEN).length} open sockets`);
   }
   moveBots(bots,elapsed,phase);
  },100);
  await wait(seconds*1000);
  clearInterval(driver);
  const now=performance.now();
  changePhase('finished',now);
  const wireSeconds=(now-start)/1000;
  report.wire={seconds:wireSeconds,phases:phaseReports,total:wireReport(bots,wireBefore,wireSeconds),
   opened:bots.filter(bot=>bot.ws.readyState===WebSocket.OPEN).length,
   negotiatedExtensions:[...new Set(bots.map(bot=>bot.ws.extensions))],
   loopbackRttMs:distribution(bots.flatMap(bot=>bot.rtt)),
   errors:bots.flatMap(bot=>bot.errors),minimumMovement:Math.min(...bots.map(bot=>bot.maxTravel)),
   casts:bots.reduce((sum,bot)=>sum+bot.casts,0),sampledCastStarts:bots.reduce((sum,bot)=>sum+bot.castStarts,0),
   playerRowsPerSample:[...new Set(bots.flatMap(bot=>[...bot.distanceRows]))].sort((a,b)=>a-b),
   observedRosterMax:Math.max(...bots.map(bot=>bot.rosterCount))};
  const result=expectFrom(child,'sample-result');child.send({type:'sample-end'});
  const {type:unused,...tick}=await result;report.server=tick;
  await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  if(options['--playwright']){
   const last=bots.pop();last.ws.close();
   await wait(800);
   const site=options['--site']==='boss'?'boss':'arrival';
   relocateGroup(bots,[site==='boss'?'park:boss-court':'arrival']);
   await wait(2300);
   const {chromium}=require(resolve(options['--playwright']));
   browser=await chromium.launch({channel:'msedge',headless:options['--headed']!=='yes',
    args:['--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
   driver=setInterval(()=>moveBots(bots,performance.now()-start,'mixed'),100);
   report.browser=await sampleBrowser(browser,port,options['--quality']??'medium',output,site);
  }
 }catch(error){
  report.error=error.stack;throw error;
 }finally{
  clearInterval(driver);
  for(const bot of bots)bot.ws.terminate();
  if(browser)await browser.close();
  if(child.connected)child.send({type:'stop'});
  report.endAt=new Date().toISOString();
  await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
 }
}

if(process.argv[2]==='--server-worker')await worker();
else await run();
