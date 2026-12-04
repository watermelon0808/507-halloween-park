// Other visitors need animation and pose, not a copy of our private challenge
// graphs or collision-tested routes. Shared badges/photo participation remain
// visible so cooperative feedback and old visitor clients keep working.
export function remoteWorldPlayer(p){
 const out={};for(const k of['id','name','accent','appearance','position','velocity','yaw','pitch','aimYaw','aimPitch','mode','action','giantUntil','ride','fishing','arena','quidditch','grounded','updatedAt','travelEpoch','npcHeldProp','indoorGHeld','lastSeq','souvenirs','paradeVisit','paradePhoto','lastParadeRewardShow'])if(p[k]!==undefined)out[k]=p[k];return out;
}

const NEAR_METRES=50,MID_METRES=100,MID_INTERVAL=.2;
const CROWDED_ROOM_SIZE=20,CROWDED_NEAR_INTERVAL=.1;
const distanceSquared=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
export const withinWorldView=(a,b)=>!!a&&!!b&&distanceSquared(a,b)<=MID_METRES**2;

function visiblePlayerRows(players,time,viewerId,presence,remotePlayers){
 const self=players.find(p=>p.id===viewerId),visible=new Set(),rows=[],removed=[];
 const crowded=players.length>=CROWDED_ROOM_SIZE;
 for(const p of players){
  if(p===self){rows.push(p);continue;}
  const distance=distanceSquared(self.position,p.position);
  if(distance>MID_METRES**2)continue;
  const near=distance<=NEAR_METRES**2,previous=presence.actors.get(p.id);
  const interval=near?(crowded?CROWDED_NEAR_INTERVAL:0):MID_INTERVAL;
  const changed=!previous||previous.near!==near||previous.travelEpoch!==p.travelEpoch||previous.appearance!==p.appearance||
    previous.actionId!==p.action?.id||previous.mode!==p.mode||previous.rideId!==p.ride?.id||previous.ridePhase!==p.ride?.phase;
  visible.add(p.id);
  // Keep own acknowledgements at server tick rate. Smooth spectators from
  // fewer samples when crowded, but publish action and pose changes at once.
  if(!changed&&time-previous.at<interval-1e-6)continue;
  rows.push(remotePlayers.get(p.id));
  presence.actors.set(p.id,{near,at:time,travelEpoch:p.travelEpoch,appearance:p.appearance,
    actionId:p.action?.id,mode:p.mode,rideId:p.ride?.id,ridePhase:p.ride?.phase});
 }
 for(const id of presence.actors.keys())if(!visible.has(id)){presence.actors.delete(id);removed.push(id);}
 return {rows,removed};
}

// The socket owns this binding. Never infer self from player order or the host.
export function playerStateForViewer(message,viewerId,{presence,roster,remotePlayers}={}){
 if(!Array.isArray(message.players))return message;
 const common={...message,selfId:viewerId,isHost:typeof message.hostId==='string'&&message.hostId===viewerId};
 remotePlayers??=new Map(message.players.map(p=>[p.id,remoteWorldPlayer(p)]));
 if(!presence)return {...common,players:message.players.map(p=>p.id===viewerId?p:remotePlayers.get(p.id))};
 const {rows,removed}=visiblePlayerRows(message.players,message.time,viewerId,presence,remotePlayers);
 const rosterChanged=presence.roster!==roster;
 presence.roster=roster;
 return {...common,players:rows,playerCount:roster.length,aoi:removed.length?{removed}:{},...(rosterChanged?{roster}:{})};
}
