// UI focus/readiness only. The server still owns range checks, qualifications,
// action windup, contact, cancellation and rewards; this module sends nothing.
export const NPC_CONTACT_RANGE_H=1.55;
const ranges={noface:3.2,nyanko:3.2,hagrid:3.5,'hagrid-creature':2.5};
const namedIds=new Set(Object.keys(ranges));
const distance=(a,b)=>a&&b&&[a.x,a.y,a.z,b.x,b.y,b.z].every(Number.isFinite)?Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z):Infinity;
const stateFor=(states,id)=>states instanceof Map?states.get(id):Array.isArray(states)?states.find(s=>s.id===id):states?.[id];
const ownsHagridFeed=player=>player?.npcHeldProp?.characterId==='hagrid'&&player.npcHeldProp.kind==='feed';
const approach=n=>`再走近 ${Math.max(.1,Math.ceil(n*10-1e-8)/10).toFixed(1)} 米`;

/** The E keycap is rendered separately by the existing interaction button. */
export function stripNPCPromptH(value){
 return String(value??'').replace(/(?:按下?|使用)\s*[【\[]?[EeＥ](?![A-Za-z0-9_])[】\]]?(?:键)?\s*/g,'').replace(/^\s*[【\[]?[EeＥ][】\]]?(?:键)?(?:\s+|[·:：])/,'').trim();
}

/** Pure public-state description, also usable for an already chosen NPC. */
export function npcFocusPromptH({player,npc,state,time=0}={}){
 if(!npc)return null;
 const id=npc.id,named=namedIds.has(id),position=state?.position??npc.position,d=distance(player?.position,position),greeting=id==='noface'&&['idle','wander','turn'].includes(state?.phase??'idle'),contactRequired=named&&!greeting,contactReady=d<=NPC_CONTACT_RANGE_H+1e-7,range=ranges[id]??npc.interactionRadius??4.5,additionalDistance=Math.max(0,d-(contactRequired?NPC_CONTACT_RANGE_H:range));
 const base={npc,state,distance:d,distanceSquared:d*d,contactRequired,contactReady,additionalDistance,canInteract:false,reason:null,prompt:stripNPCPromptH(npc.prompt||state?.prompt||(npc.role==='park-activity'?'敲响'+npc.name+'（需要两位同学）':'与'+(npc.name||'工作人员')+'交谈'))};
 const blocked=(prompt,reason)=>({...base,prompt,reason});
 if(!Number.isFinite(d))return blocked('请走近工作人员','invalid-position');
 if(!named)return{...base,canInteract:true};
 if(['depart','parade','return'].includes(state?.phase))return blocked('正在参加巡游，返岗后再来互动','npc-away');
 if(player?.ride)return blocked('先完成登乘，再来互动','player-riding');
 if(player?.fishing)return blocked('先收好鱼竿，再来互动','player-fishing');
 if(player?.giantUntil>time)return blocked('先恢复正常体型，再来互动','player-giant');
 if(player?.mode!=='walk'||player.grounded!==true)return blocked('先平稳落地，再来互动','player-airborne');
 if(player?.action&&time<player.action.endAt)return blocked(player.action.cancelled?'等收势结束，再来互动':'先完成手上的动作，再来互动','player-busy');
 const catJoining=id==='nyanko'&&['greet','snack','guide','wait','arrival'].includes(state?.phase);
 if(state?.ownerId&&state.ownerId!==player?.id&&!catJoining)return blocked(id==='hagrid-creature'?'幼兽正在吃，请等这位同学照料完':'正在招呼另一位同学，请稍等','npc-busy');
 if(id==='hagrid-creature'&&!ownsHagridFeed(player))return blocked('先向旁边的海格领取饲料','feed-required');
 if(id==='hagrid'&&ownsHagridFeed(player))return blocked('已领取饲料，走近旁边的幼兽','feed-already-held');
 if(['recover','receive','feed','happy','care','celebrate','follow-return'].includes(state?.phase))return blocked(stripNPCPromptH(state.prompt)||'正在收势，请稍等','npc-busy');
 if(id==='noface'&&state?.phase==='greet')return blocked('等无脸男回应并递出票','npc-preparing');
 if(id==='hagrid'&&state?.phase==='greet')return blocked('等海格把饲料递到面前','npc-preparing');
 if(id==='noface'&&state?.phase==='offer'&&Number.isFinite(state.clipAt)&&time<state.clipAt+1.2)return blocked('等无脸男把纸票递到面前','npc-preparing');
 const action=id==='hagrid-creature'?'把饲料递给幼兽':id==='hagrid'?'向海格领取饲料':id==='noface'?(greeting?'与无脸男打招呼':'接过无脸男的纸票'):catJoining?'加入猫咪老师的带路队伍':'请猫咪老师带路';
 if(additionalDistance>1e-7)return blocked(`${action} · ${approach(additionalDistance)}`,'approach');
 return{...base,canInteract:true,prompt:action};
}

/**
 * Candidates are existing NPC records. Named positions come from public
 * authoritative state, not a lagging/interpolated avatar. An existing
 * avatar:null record or enabled:false excludes an unloaded actor. Indoor/dynamic interactions are deliberately
 * outside this selector and must retain their later priority in the client.
 */
export function selectNPCFocusH({player,candidates=[],namedStates,time=0,padding=0,feedGuidanceRange=6}={}){
 const hasFeed=ownsHagridFeed(player),hagrid=stateFor(namedStates,'hagrid'),eligible=[];
 for(const npc of candidates){
  if(!npc?.id||npc.enabled===false||npc.visibleNPC===false||npc.visible===false)continue;
  const state=stateFor(namedStates,npc.id),named=namedIds.has(npc.id);
  if(named&&Object.hasOwn(npc,'avatar')&&!npc.avatar)continue;
  if((named&&!state)||(state?.opacity!==undefined&&state.opacity<=.5))continue;
  // Preserve the existing first step: without qualified feed, approaching
  // the nearby cub should still let the visitor receive feed from Hagrid.
  if(npc.id==='hagrid-creature'&&!hasFeed&&hagrid&&distance(player?.position,hagrid.position)<=ranges.hagrid)continue;
  const d=distance(player?.position,state?.position??npc.position),radius=ranges[npc.id]??npc.interactionRadius??4.5,feedTarget=hasFeed&&npc.id==='hagrid-creature';
  // A larger focus envelope gives a walking instruction, never permission
  // to feed: readiness below still uses the unchanged 1.55m contact boundary.
  if(d>(feedTarget?Math.max(radius+padding,feedGuidanceRange):radius+padding))continue;
  eligible.push({npc,state,distance:d,feedTarget});
 }
 eligible.sort((a,b)=>Number(b.feedTarget)-Number(a.feedTarget)||a.distance-b.distance);
 const selected=eligible[0];return selected?npcFocusPromptH({player,npc:selected.npc,state:selected.state,time}):null;
}
