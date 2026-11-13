import test from 'node:test';
import assert from 'node:assert/strict';
import {publicInviteOrigin,getInviteDetails} from '../src/world-v1/invite.js';

test('invites never publish loopback, LAN or private IPv6 addresses',()=>{
 for(const origin of ['http://127.0.0.1:8790','https://127.1','https://localhost','https://host.local','https://192.168.1.3','https://10.1.2.3','https://172.16.0.2','https://172.31.255.1','https://169.254.1.1','https://100.64.2.3','https://[::1]','https://[fd01::2]','https://[fe80::1]','https://[::ffff:127.0.0.1]','file:///C:/game.html']){assert.equal(publicInviteOrigin(origin),null,origin);assert.equal(getInviteDetails(null,origin,'CLASS507').url,null,origin);}
 for(const origin of ['https://user:pass@park.example.com','https://park.example.com/path','https://park.example.com?secret=1','https://park.example.com#room'])assert.equal(publicInviteOrigin(origin),null);
});

test('verified publication origin beats the local browser and room names roundtrip through URLSearchParams',()=>{
 const config={publicOrigin:'https://park.example.com',qrRoom:'CLASS507',qrUrl:'/assets/world-v1/preview/join.png'},room='七班 同学 & 朋友';
 const invite=getInviteDetails(config,'http://127.0.0.1:8790',room),url=new URL(invite.url);assert.equal(url.origin,config.publicOrigin);assert.equal(url.pathname,'/public/world-v1.html');assert.equal(url.searchParams.get('room'),room);assert.equal(url.searchParams.size,1);assert.equal(invite.qr,null);
 assert.equal(getInviteDetails(config,'http://127.0.0.1:8790','CLASS507').qr,'https://park.example.com/assets/world-v1/preview/join.png');
});

test('missing configuration falls back only to a public browser origin and cannot show another room QR',()=>{
 assert.equal(getInviteDetails(null,'https://park.example.com','ROOM2').url,'https://park.example.com/public/world-v1.html?room=ROOM2');assert.equal(getInviteDetails(null,'https://park.example.com','ROOM2').qr,null);
 const invite=getInviteDetails({publicOrigin:'https://localhost',qrRoom:'ROOM2',qrUrl:'/assets/world-v1/preview/join.png'},'https://park.example.com','ROOM2');assert.equal(new URL(invite.url).origin,'https://park.example.com');assert.equal(invite.qr,null);
 assert.equal(getInviteDetails({publicOrigin:'https://park.example.com',qrRoom:'ROOM2',qrUrl:'https://other.example.com/join.png'},'https://park.example.com','ROOM2').qr,null);
});
