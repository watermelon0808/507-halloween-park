// The server identifies a guest on each connection. A nickname, room query or
// previous WebSocket's identity can never establish ownership of a new session.
export function createWorldSessionIdentity(){
 let active=null,generation=0;
 const isCurrent=token=>!!token&&active===token&&!token.closed;
 const reject=(reason,fatal=true)=>({accepted:false,reason,fatal});
 function begin(socket,room,{onSuperseded}={}){
  if(!socket||typeof room!=='string'||!room)throw new TypeError('A socket and room are required');
  const previous=active,token={socket,room,generation:++generation,closed:false,welcomed:false,ownId:null,hostId:null,isHost:false,serverInstanceId:null,roomInstanceId:null,lastSnapshotTime:-Infinity,onSuperseded,roster:null,actors:new Map(),playerCount:0};
  active=token;
  if(previous&&!previous.closed){previous.closed=true;previous.ownId=previous.hostId=null;previous.isHost=false;previous.onSuperseded?.();}
  return token;
 }
 function close(token){if(!isCurrent(token))return false;token.closed=true;token.ownId=token.hostId=null;token.isHost=false;active=null;return true;}
 function acceptSnapshot(token,message){
  if(!isCurrent(token))return reject('stale-connection',false);
  if(!message||!['welcome','state'].includes(message.type))return reject('not-a-snapshot',false);
  const welcome=message.type==='welcome';
  if(welcome&&token.welcomed)return reject('duplicate-welcome',false);
  if(!welcome&&!token.welcomed)return reject('state-before-welcome',false);
  if(message.room!==undefined&&message.room!==token.room)return reject('wrong-room');
  const ownId=welcome?message.id:token.ownId;
  if(typeof ownId!=='string'||!ownId)return reject('missing-own-id');
  if(message.selfId!==undefined&&message.selfId!==ownId)return reject('wrong-self-id');
  const updatedPlayers=Array.isArray(message.players)?message.players:message.players&&typeof message.players==='object'?Object.values(message.players):[];
  if(updatedPlayers.some(p=>!p||typeof p.id!=='string')||new Set(updatedPlayers.map(p=>p.id)).size!==updatedPlayers.length)return reject('invalid-player-identities');
  const player=updatedPlayers.find(p=>p.id===ownId);if(!player)return reject('own-player-missing');
  for(const key of ['serverInstanceId','roomInstanceId']){
   if(message[key]!==undefined&&(typeof message[key]!=='string'||!message[key]||token[key]!==null&&token[key]!==message[key]))return reject('wrong-'+key);
  }
  const time=message.time??message.serverTime;
  if(!welcome&&Number.isFinite(time)&&time<token.lastSnapshotTime)return reject('older-snapshot',false);
  const sparse=!!message.aoi,removed=message.aoi?.removed??[];
  let roster=updatedPlayers,rosterById=null;
  if(sparse){
   if(message.roster!==undefined){
    if(!Array.isArray(message.roster)||message.roster.some(row=>!row||typeof row.id!=='string'||typeof row.name!=='string'))return reject('invalid-roster');
    rosterById=new Map(message.roster.map(row=>[row.id,row]));
    if(rosterById.size!==message.roster.length)return reject('duplicate-roster-id');
   }else rosterById=token.roster;
   if(!rosterById||rosterById.size!==message.playerCount||!updatedPlayers.every(row=>rosterById.has(row.id)))return reject('inconsistent-roster');
   if(!Array.isArray(removed)||removed.some(id=>typeof id!=='string'||id===ownId))return reject('invalid-actor-removal');
   roster=Array.from(rosterById.values());
  }
  const hostId=message.hostId??null,isHost=typeof hostId==='string'&&hostId===ownId;
  if(hostId!==null&&(typeof hostId!=='string'||!roster.some(p=>p.id===hostId)))return reject('unknown-host');
  if(message.isHost!==undefined&&(typeof message.isHost!=='boolean'||message.isHost!==isHost))return reject('inconsistent-host-role');
  token.ownId=ownId;token.hostId=hostId;token.isHost=isHost;token.welcomed=true;
  for(const key of ['serverInstanceId','roomInstanceId'])if(message[key]!==undefined)token[key]=message[key];
  if(Number.isFinite(time))token.lastSnapshotTime=time;
  let players=updatedPlayers;
  if(sparse){
   for(const id of removed)token.actors.delete(id);
   if(token.roster!==rosterById){for(const id of token.actors.keys())if(!rosterById.has(id))token.actors.delete(id);token.roster=rosterById;}
   for(const row of updatedPlayers)token.actors.set(row.id,row);
   players=Array.from(token.actors.values());
  }
  token.playerCount=roster.length;
  return{accepted:true,welcome,ownId,hostId,isHost,players,player,updatedPlayers,roster,playerCount:token.playerCount};
 }
 return{begin,close,isCurrent,acceptSnapshot,current:()=>active,stats:()=>({connected:!!active?.welcomed,generation:active?.generation??generation,ownId:active?.ownId??null,hostId:active?.hostId??null,isHost:active?.isHost??false,room:active?.room??null,serverInstanceId:active?.serverInstanceId??null,roomInstanceId:active?.roomInstanceId??null})};
}
