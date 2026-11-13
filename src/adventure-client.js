import * as THREE from 'three';
import { ELEMENTS, LAKE, SITES } from './adventure-rules.js';
import { createAdventureEffects } from './adventure-effects.js';
import { isInOcean,isInOceanCityAir } from './ocean-rules.js';
import { isActionBusy } from './action-rules.js';
import { canUseZoneMagic } from './world-zone-rules.js';
import {createElementAimSender,getLookDirection} from './element-aim.js';

export function createElementFocus(canvas, doc = globalThis.document) {
  return () => {
    canvas.focus({ preventScroll: true });
    if (doc.pointerLockElement !== canvas) {
      try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* Mouse-drag and active-cast aim remain available. */ }
    }
  };
}

export function bindElementButtonInterceptors({ getButton, command, focusAim }) {
  for (const [id, key] of [['fire', 'KeyZ'], ['water', 'KeyX'], ['lightning', 'KeyC']]) {
    getButton(id).addEventListener('click', event => { if (command(key)) { focusAim(); event.stopImmediatePropagation(); } }, true);
  }
}

export function createAdventureClient({scene,renderer,send,toast,getState,getCastOrigin,getActionActors=()=>[],onCue=()=>{},onAimRequested=()=>{}}) {
  const $=id=>document.getElementById(id),effects=createAdventureEffects(scene),fishNames=new Map();
  const aimSender=createElementAimSender(send);
    let photoId='',photoUrl='',pendingPhoto=false,lastEvents={},lastStatus='',photoGeneration=0,queuedElement=null;
  const photoCamera=new THREE.PerspectiveCamera(55,16/9,.1,260);
  photoCamera.position.set(0,8,44);photoCamera.lookAt(0,2,31);
  // Fishing props are authored in Blender and rendered by fishing-view.js.
  const busy=()=>isActionBusy(getState().selfState.action,getState().time);
  function element(id, requestAim = true){
    const s=getState();if(s.inputBlocked){queuedElement=null;return;}
    if(s.dayMode!=='night'&&!s.relicActive&&!canUseZoneMagic(s.player.position,s.zoneMission))return toast('元素技能在万圣夜开放；学院、遗迹与当前元素挑战内全天可用。');
    if(s.player.seated)return toast('请先下车，再施放技能。');
    const wait=(s.selfState.elementReadyAt?.[id]||0)-s.time;if(wait>0)return toast(`技能恢复中，还需 ${Math.ceil(wait)} 秒。`);
    if(queuedElement?.waitForRod && s.time<=queuedElement.expiresAt){queuedElement.id=id;if(requestAim)onAimRequested();return;}
    if(busy()){
      const action=s.selfState.action;
      if(action.kind.startsWith('element-')&&s.time>=action.recoverAt-.08){queuedElement={id,expiresAt:action.endAt+.35};if(requestAim)onAimRequested();return;}
      return toast('正在准备或释放技能，收势时可预输入下一招。');
    }
    if(requestAim)onAimRequested();
    if(s.selfState.fishing){
      queuedElement={id,waitForRod:true,expiresAt:s.time+8};
      if(send({type:'fishing',action:'cancel'})===false){queuedElement=null;return toast('连接已断开，请重新入园后施法。');}
      toast('先收线、收起钓竿，再释放所选元素。');return;
    }
    send({type:'element',element:id,direction:getLookDirection(s.yaw,s.pitch)});
  }
  function mode(id){if(busy())return toast('先完成当前动作。');if(getState().flightBlocked&&id!=='walk')return toast('这个挑战需要步行。按 J 结束挑战后再切换。');send({type:'mode',mode:id});}
  function toggleBroom(){
    const s=getState();
    if(busy())return toast('先完成当前动作。');
    if(s.flightBlocked)return toast('这个挑战需要步行。按 J 结束挑战后再骑扫帚。');
    if(s.player.seated)return toast('先下车，再拿出扫帚。');
    if(isInOceanCityAir(s.player.position))return toast('穹顶城内请步行。回到地面室外后可骑扫帚。');
    if(['swim','dive'].includes(s.player.mode))return toast('先上岸，再骑扫帚。');
    if(s.player.mode==='fly')mode('walk');
    else send({type:'mode',mode:'fly',flightType:'broom'});
  }
  function fishing(){const s=getState();if(busy())return toast('先完成当前动作。');if(s.relicActive)return toast('先返回王城，再去湖畔钓鱼。');send({type:'fishing',action:s.selfState.fishing?'reel':'cast'});}
  function photo(){const s=getState();if(s.relicActive)return toast('先返回王城，再参加湖畔合照。');send({type:'event',event:s.events?.photo&&s.time<s.events.photo.captureAt?'joinPhoto':'photo'});}
  function fireworks(){if(getState().relicActive)return toast('先返回王城，再发起园区烟花。');send({type:'event',event:'fireworks'});}
  for(const id of Object.keys(ELEMENTS))$('element-'+id).onclick=()=>element(id);
  $('flight').onclick=toggleBroom;
  $('dive').onclick=()=>mode(getState().player.mode==='dive'?'swim':'dive');
  $('fish-action').onclick=fishing;$('fish-cancel').onclick=()=>send({type:'fishing',action:'cancel'});
  $('photo-join').onclick=photo;$('fireworks').onclick=fireworks;
  $('photo-close').onclick=()=>$('photo-dialog').close();
  $('collection-open').onclick=()=>{
    const bag=getState().selfState.fishBag||{},list=$('collection-list');list.replaceChildren();
    for(const [id,count] of Object.entries(bag)){const row=document.createElement('p');row.textContent=`${fishNames.get(id)||id} × ${count}`;list.append(row);}
    if(!list.children.length)list.textContent='还没有渔获。去湖边找骨钓师，试着抛出第一竿。';
    document.exitPointerLock?.();$('collection-dialog').showModal();
  };
  $('collection-close').onclick=()=>$('collection-dialog').close();
  function command(key){
    if(key==='KeyF')toggleBroom();
    if(key==='KeyR')mode(getState().player.mode==='dive'?'swim':'dive');
    if(key==='KeyB')fishing();if(key==='KeyP')photo();if(key==='KeyH')fireworks();
    if(key==='KeyZ')element('fire');if(key==='KeyX')element('water');if(key==='KeyC')element('lightning');
  }
  function site(action){if(action==='fishing')fishing();if(['diving','oceanDive','oceanGate'].includes(action))mode('dive');if(action==='photo')photo();}
  function castDirection(msg){
    const s=getState(),action=msg.id===s.myId?s.selfState.action:getActionActors().find(actor=>actor.id===msg.id)?.action;
    if(action?.id!==msg.actionId)return msg.direction;
    if(msg.id===s.myId&&Number.isSafeInteger(action.aimSeq)&&s.time<action.recoverAt&&!s.inputBlocked)return getLookDirection(s.yaw,s.pitch);
    return action.direction??msg.direction;
  }
  function handle(msg){
    const s=getState(),forcedMode=msg.type==='mode'&&(['photo','zone-checkpoint','relic-exit'].includes(msg.reason)||Number.isSafeInteger(msg.travelEpoch)&&Number.isSafeInteger(s.selfState.travelEpoch)&&msg.travelEpoch!==s.selfState.travelEpoch);
    if(['teleport','zone-warp'].includes(msg.type)||forcedMode){queuedElement=null;effects.cancelActor(s.myId,s.selfState.action?.id);}
    if(msg.type==='action'&&!msg.action){effects.cancelActor(msg.id,msg.actionId);if(msg.id===getState().myId&&msg.reason&&msg.reason!=='complete')queuedElement=null;}
    if(msg.type==='aim')effects.aim(msg);
    if(msg.type==='element'){
      const scale=msg.casterScale||1,d=msg.direction;
      const hand=getCastOrigin?.(msg);
      const p=hand&&['x','y','z'].every(axis=>Number.isFinite(hand[axis]))?{x:hand.x,y:hand.y,z:hand.z}:{x:msg.position.x+(d.x*.55-d.z*.38)*scale,y:msg.position.y+1.35*scale,z:msg.position.z+(d.z*.55+d.x*.38)*scale};
      effects.cast({...msg,id:`${msg.id}:${msg.element}:${msg.startAt}`,actorId:msg.id,position:p,getOrigin:()=>getCastOrigin?.(msg),getDirection:()=>castDirection(msg)});
      if(msg.id===getState().myId)onCue(msg.element);
    }
    if(msg.type==='world-feedback'){
      if(msg.source!=='discovery')effects.impact(msg);
      if(msg.playerId===getState().myId)onCue(msg.kind);
    }
    if(msg.type==='catch'&&msg.phase==='stored'&&msg.id===getState().myId){fishNames.set(msg.fish.id,msg.fish.name);toast(`钓到了 ${msg.fish.name}！本次已收集 ${msg.total} 条。`);}
    if(msg.type==='fishing'&&msg.message)toast(msg.message);
  }
  function update(dt,time,events){
    lastEvents=events||{};
    const s=getState(),m=s.player.mode||'walk',inCity=isInOceanCityAir(s.player.position),sea=isInOcean(s.player.position.x,s.player.position.z);
    const hints={walk:'WASD 漫游 · F 拿出扫帚 · 入水自动游泳',fly:s.player.flightType==='broom'?'扫帚飞行 · 空格升 / T 降 · Shift 加速 · F 落地收起':'幽灵飞行 · 空格上升 / T 下降 · F 降落',swim:'水面游泳 · R 潜水 · 游向岸边上岸',dive:'水下探索 · 空格上浮 / T 下潜 · R 回水面'};
    $('movement-status').textContent=inCity?'王城内步行 · 西气闸出城游泳 · 领航员返程':hints[m];$('flight').textContent=m==='fly'?'F · 落地收起':'F · 骑乘扫帚';$('dive').textContent=inCity?'R · 从气闸出城':m==='dive'?'R · 回水面':'R · 潜水';
    $('flight').title=s.flightBlocked?'挑战期间请步行':s.player.seated?'下车后可骑乘':s.player.broomOwned?'入园扫帚已领取，白天夜晚均可在室外骑乘':'正在领取入园扫帚';
    for(const [id,def] of Object.entries(ELEMENTS)){
      const wait=Math.max(0,(s.selfState.elementReadyAt?.[id]||0)-time),b=$('element-'+id);
      b.disabled=(s.dayMode!=='night'&&!s.relicActive&&!canUseZoneMagic(s.player.position,s.zoneMission))||s.player.seated||wait>0||busy()&&!queuedElement?.waitForRod;
      b.textContent=`${{fire:'Z',water:'X',lightning:'C'}[id]} ${def.name}${wait>0?' '+Math.ceil(wait)+'s':queuedElement?.waitForRod&&queuedElement.id===id?' · 收竿后释放':''}`;
    }
    $('flight').disabled=!s.player.broomOwned||inCity||s.player.seated||s.flightBlocked||['swim','dive'].includes(m)||busy();$('dive').disabled=s.player.seated||s.flightBlocked||busy();$('fireworks').disabled=s.relicActive||s.hostId!==s.myId||s.dayMode!=='night'||busy();
    const f=s.selfState.fishing;$('fishing-hud').hidden=!f;
    if(f){
      const biting=time>=f.biteAt&&time<f.escapeAt,status=time<f.releaseAt?'挥竿中…':time<f.releaseAt+.55?'鱼钩飞向水面…':biting?'咬钩了！现在按 B 收竿':time<f.biteAt?'浮漂轻晃，等鱼儿咬钩…':'鱼儿溜走了，按 B 再试一次';
      if(status!==lastStatus){$('fishing-status').textContent=status;lastStatus=status;}
      $('fishing-hud').classList.toggle('biting',biting);$('fish-action').textContent=biting?'B · 收竿！':'B · 收竿';
      $('fish-window').style.width=`${100*Math.max(0,Math.min(1,(f.escapeAt-time)/(f.escapeAt-f.castAt)))}%`;
    }
    const total=Object.values(s.selfState.fishBag||{}).reduce((a,b)=>a+b,0);$('collection-open').textContent=`渔获 ${total}`;
    const event=events?.photo,active=event&&time<event.captureAt;
    $('event-hud').hidden=!active;
    if(active){$('event-countdown').textContent=`湖畔合照 · ${Math.max(1,Math.ceil(event.captureAt-time))} 秒后拍摄`;$('photo-join').textContent=event.participants?.includes(s.myId)?'已入镜，摆个姿势':'P · 加入合照';}
    if(event&&time>=event.captureAt&&photoId!==event.id){photoId=event.id;pendingPhoto=!!event.participants?.includes(s.myId);}
  }
  function afterRender(){
    if(!pendingPhoto)return;pendingPhoto=false;
    const generation=photoGeneration;
    const count=Math.max(1,lastEvents.photo?.participants?.length||1),columns=Math.min(6,count),rows=Math.ceil(count/6),cx=(columns-1)*.75-3.75,cz=30+rows-1;
    photoCamera.position.set(cx,rows>2?7:3.8,cz+Math.max(6,columns*1.25+rows*1.3));photoCamera.lookAt(cx,1.1+(rows-1)*.12,cz);
    const target=new THREE.WebGLRenderTarget(1280,720,{samples:4});target.texture.colorSpace=THREE.SRGBColorSpace;
    const pixels=new Uint8Array(1280*720*4),previous=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(target);renderer.render(scene,photoCamera);renderer.readRenderTargetPixels(target,0,0,1280,720,pixels);
      const out=document.createElement('canvas');out.width=1280;out.height=720;const ctx=out.getContext('2d'),image=ctx.createImageData(1280,720);
      for(let row=0;row<720;row++)image.data.set(pixels.subarray((719-row)*5120,(720-row)*5120),row*5120);
      ctx.putImageData(image,0,0);ctx.fillStyle='#0b2232bb';ctx.fillRect(0,651,1280,69);ctx.fillStyle='#f6e9c8';ctx.font='24px Microsoft YaHei';ctx.fillText('暮光乐园 · 湖畔合照',30,694);
      ctx.font='16px Microsoft YaHei';ctx.textAlign='right';ctx.fillText(new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'short'}).format(new Date(getState().time*1000)),1245,693);
      out.toBlob(blob=>{if(!blob||generation!==photoGeneration)return;if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=URL.createObjectURL(blob);$('photo-preview').src=photoUrl;$('photo-download').href=photoUrl;$('photo-download').download='twilight-park-group-photo.png';document.exitPointerLock?.();if(!$('photo-dialog').open)$('photo-dialog').showModal();},'image/png');
    }catch{toast('合照生成失败，请再试一次。');}finally{renderer.setRenderTarget(previous);target.dispose();}
  }
  function reset(){effects.reset();aimSender.reset();queuedElement=null;photoGeneration++;pendingPhoto=false;photoId='';lastEvents={};lastStatus='';$('fishing-hud').hidden=true;$('event-hud').hidden=true;for(const id of ['photo-dialog','collection-dialog'])if($(id).open)$(id).close();if(photoUrl){URL.revokeObjectURL(photoUrl);photoUrl='';$('photo-preview').removeAttribute('src');$('photo-download').removeAttribute('href');}}
  function afterPose(dt,time){
    const state=getState();aimSender.update(state.selfState.action,time,getLookDirection(state.yaw,state.pitch),state.inputBlocked||state.player.seated);
    if(queuedElement){
      const s=getState();
      if(time>queuedElement.expiresAt||s.inputBlocked||s.player.seated)queuedElement=null;
      else if(!busy()&&(!queuedElement.waitForRod||!s.selfState.fishing)){const queued=queuedElement;queuedElement=null;element(queued.id,false);}
    }
    effects.charge(getActionActors().map(actor=>({...actor,position:getCastOrigin?.(actor)})),time);
    effects.update(dt,time,lastEvents?.fireworks);
  }
  return {command,site,handle,update,afterPose,forgetActor:id=>effects.cancelActor(id),loadArt:()=>effects.loadArt(),prewarm:camera=>effects.prewarm(renderer,camera),afterRender,reset,isModal:()=>$('photo-dialog').open||$('collection-dialog').open,dispose(){reset();effects.dispose();}};
}
