// Other visitors need animation and pose, not a copy of our private challenge
// graphs or collision-tested routes. Shared badges/photo participation remain
// visible so cooperative feedback and old visitor clients keep working.
export function remoteWorldPlayer(p){
 const out={};for(const k of['id','name','accent','position','velocity','yaw','pitch','aimYaw','aimPitch','mode','action','giantUntil','ride','fishing','arena','quidditch','grounded','updatedAt','travelEpoch','npcHeldProp','indoorGHeld','lastSeq','souvenirs','paradeVisit','paradePhoto','lastParadeRewardShow'])if(p[k]!==undefined)out[k]=p[k];return out;
}
// The socket owns this binding. Never infer self from player order or the host.
export function playerStateForViewer(message,viewerId){if(!Array.isArray(message.players))return message;return{...message,selfId:viewerId,isHost:typeof message.hostId==='string'&&message.hostId===viewerId,players:message.players.map(p=>p.id===viewerId?p:remoteWorldPlayer(p))};}
