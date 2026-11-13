// Sharing a loopback/private host would send classmates to their own computer.
// This validates an origin's shape; publication still checks real HTTPS/WSS.
export function publicInviteOrigin(value){
 try{
  const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;
  const h=u.hostname.toLowerCase().replace(/^\[|\]$/g,'');
  if(h==='localhost'||/\.(localhost|local|internal|lan|home)$/.test(h))return null;
  if(h.includes(':')){if(!/^[23][0-9a-f]{0,3}:/.test(h))return null;}
  else if(/^\d+\.\d+\.\d+\.\d+$/.test(h)){const[a,b]=h.split('.').map(Number);if(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19))return null;}
  else if(!h.includes('.'))return null;
  return u.origin;
 }catch{return null;}
}

export function getInviteDetails(config,currentOrigin,room='CLASS507'){
 const configured=publicInviteOrigin(config?.publicOrigin),origin=configured||publicInviteOrigin(currentOrigin);
 if(!origin)return{url:null,qr:null,room};
 const url=new URL('/public/world-v1.html',origin);url.searchParams.set('room',room);
 let qr=null;
 if(configured===origin&&config?.qrRoom===room&&typeof config.qrUrl==='string'){
  try{const image=new URL(config.qrUrl,origin);if(image.origin===origin&&image.pathname.startsWith('/assets/world-v1/preview/')&&!image.search&&!image.hash)qr=image.href;}catch{}
 }
 return{url:url.href,qr,room};
}
