// The server identifies a guest on each connection. A nickname, room query or
// previous WebSocket's identity can never establish ownership of a new session.
export function createWorldSessionIdentity(){
 let active=null,generation=0;
 const isCurrent=token=>!!token&&active===token&&!token.closed;
 const reject=(reason,fatal=true)=>({accepted:false,reason,fatal});
 function begin(socket,room,{onSuperseded}={}){
  if(!socket||typeof room!=='string'||!room)throw new TypeError('A socket and room are required');
  const previous=active,token={socket,room,generation:++generation,closed:false,welcomed:false,ownId:null,hostId:null,isHost:false,serverInstanceId:null,roomInstanceId:null,lastSnapshotTime:-Infinity,onSuperseded};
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
  const players=Array.isArray(message.players)?message.players:message.players&&typeof message.players==='object'?Object.values(message.players):[];
  if(players.some(p=>!p||typeof p.id!=='string')||new Set(players.map(p=>p.id)).size!==players.length)return reject('invalid-player-identities');
  const player=players.find(p=>p.id===ownId);if(!player)return reject('own-player-missing');
  for(const key of ['serverInstanceId','roomInstanceId']){
   if(message[key]!==undefined&&(typeof message[key]!=='string'||!message[key]||token[key]!==null&&token[key]!==message[key]))return reject('wrong-'+key);
  }
  const time=message.time??message.serverTime;
  if(!welcome&&Number.isFinite(time)&&time<token.lastSnapshotTime)return reject('older-snapshot',false);
  const hostId=message.hostId??null,isHost=typeof hostId==='string'&&hostId===ownId;
  if(hostId!==null&&(typeof hostId!=='string'||!players.some(p=>p.id===hostId)))return reject('unknown-host');
  if(message.isHost!==undefined&&(typeof message.isHost!=='boolean'||message.isHost!==isHost))return reject('inconsistent-host-role');
  token.ownId=ownId;token.hostId=hostId;token.isHost=isHost;token.welcomed=true;
  for(const key of ['serverInstanceId','roomInstanceId'])if(message[key]!==undefined)token[key]=message[key];
  if(Number.isFinite(time))token.lastSnapshotTime=time;
  return{accepted:true,welcome,ownId,hostId,isHost,players,player};
 }
 return{begin,close,isCurrent,acceptSnapshot,current:()=>active,stats:()=>({connected:!!active?.welcomed,generation:active?.generation??generation,ownId:active?.ownId??null,hostId:active?.hostId??null,isHost:active?.isHost??false,room:active?.room??null,serverInstanceId:active?.serverInstanceId??null,roomInstanceId:active?.roomInstanceId??null})};
}
