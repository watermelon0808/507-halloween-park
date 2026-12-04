import {BOSS_COLUMNS} from './boss-collision-columns.js';
import {getParadePose,WORLD_PARADE} from './parade-rules.js';
import {getGroundSurface} from './terrain-rules.js';
import {paradeBodyOffset} from './spirit-motion.js';

// Positions are foot-centred world metres. The 2D grid only visits nearby bodies;
// the narrow phase intersects horizontal circle and vertical intervals simultaneously.
const CELL = 8;
const EPS = 1e-6;
function finitePosition(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}
function gridCells(minX, maxX, minZ, maxZ, visit, cell=CELL) {
  for (let z = Math.floor(minZ / cell); z <= Math.floor(maxZ / cell); z++)
    for (let x = Math.floor(minX / cell); x <= Math.floor(maxX / cell); x++)
      visit(x + ',' + z);
}
function intersects(body, from, to, radius, height) {
  const x = from.x - body.x, z = from.z - body.z;
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
  const r = (body.radius + radius) - EPS;
  const bottom = body.y - height + EPS, top = body.y + body.height - EPS;
  const startInside = x*x + z*z < r*r && from.y > bottom && from.y < top;
  const dot = x*dx + z*dz, a = dx*dx + dz*dz;
  if (startInside) {
    // A changed outfit, spawn or remote snapshot may place two bodies together.
    // Let the player leave on the same side, but never traverse through the centre.
    if ((a > EPS*EPS && dot >= 0) ||
        (a < EPS*EPS && (from.y - (bottom+top)/2)*dy >= 0 && Math.abs(dy)>EPS)) return false;
    return true;
  }
  let lo=0, hi=1;
  if (Math.abs(dy)<EPS) {
    if (from.y <= bottom || from.y >= top) return false;
  } else {
    const t0=(bottom-from.y)/dy, t1=(top-from.y)/dy;
    lo=Math.max(lo,Math.min(t0,t1)); hi=Math.min(hi,Math.max(t0,t1));
  }
  if (a<EPS*EPS) return lo<hi && x*x+z*z<r*r;
  const disc=dot*dot-a*(x*x+z*z-r*r);
  if (disc<=0) return false;
  const root=Math.sqrt(disc);
  return Math.max(lo,(-dot-root)/a) < Math.min(hi,(-dot+root)/a);
}
class BodyGrid {
  constructor(cell=CELL) { this.cell=cell; this.cells=new Map(); this.bodies=new Map(); }
  clear() { this.cells.clear(); this.bodies.clear(); }
  set(id,p,radius,height) {
    if (!finitePosition(p)) return;
    const old=this.bodies.get(id);
    const keys=[];
    gridCells(p.x-radius,p.x+radius,p.z-radius,p.z+radius,k=>keys.push(k),this.cell);
    if (old && old.keys.length===keys.length && old.keys.every((k,i)=>k===keys[i])) {
      Object.assign(old,p,{radius,height});
      return;
    }
    if(old) for(const k of old.keys){ const list=this.cells.get(k);list.delete(old);if(!list.size)this.cells.delete(k); }
    const body={id,x:p.x,y:p.y,z:p.z,radius,height,keys};
    this.bodies.set(id,body);
    for (const key of keys) {
      let bucket=this.cells.get(key);
      if(!bucket)this.cells.set(key,bucket=new Set());
      bucket.add(body);
    }
  }
  keepGhostAboveVisitors(p,r,height) {
    // A moving parade member yields to a stationary visitor by floating above them.
    // A 1.2m approach band raises it gradually before the two silhouettes touch.
    const band=r+1.2, originalY=p.y;
    gridCells(p.x-band,p.x+band,p.z-band,p.z+band,key=>{
      for(const b of this.cells.get(key)??[]){
        if(!b.id.startsWith('player:')||originalY+height<=b.y||originalY>=b.y+b.height+.08)continue;
        const clearance=Math.hypot(p.x-b.x,p.z-b.z)-r-b.radius;
        const u=Math.max(0,Math.min(1,1-clearance/1.2)), smooth=u*u*(3-2*u);
        p.y=Math.max(p.y,originalY+(b.y+b.height+.08-originalY)*smooth);
      }
    });
  }
  hit(from,to,r,h,skip) {
    let hit=null;
    gridCells(Math.min(from.x,to.x)-r, Math.max(from.x,to.x)+r,
              Math.min(from.z,to.z)-r, Math.max(from.z,to.z)+r,key=>{
      if(hit)return;
      for(const b of this.cells.get(key)??[])if(b.id!==skip && intersects(b,from,to,r,h)){hit=b.id;break;}
    },this.cell);
    return hit;
  }
}
export function createCharacterCollision(world={}, npcs=[]) {
  const fixed=new BodyGrid(), boss=new BodyGrid(.65), live=new BodyGrid();
  const definitions=new Map([...(world.parkServiceCast?.characters??[]),...(world.paradeCast?.characters??[]),...(world.namedNPCs?.characters??[])].map(d=>[d.id,d]));
  const dimensions=(d,fallback=1.8)=>({height:d?.height||fallback,radius:d?.radius||.35});
  for (const npc of npcs) {
    if(npc.role==='named-character'||(!npc.serviceAvatar&&npc.visibleNPC===false))continue;
    const size=dimensions(definitions.get(npc.serviceCastId),npc.height);
    fixed.set('npc:'+npc.id,npc.displayPosition??npc.position,npc.serviceAvatar==='slime-alchemist'?.48:size.radius,size.height);
  }
  const court=world.parkMarket?.court;
  if(court?.statueSocket&&court.statueHeight) {
    const foot=court.statueSocket, unit=court.statueHeight/32;
    const cos=Math.cos(court.statueYaw??0),sin=Math.sin(court.statueYaw??0);
    for(let i=0;i<BOSS_COLUMNS.length;i++){
      const [cx,cz,lower,upper]=BOSS_COLUMNS[i],x=(cx+.5)*unit,z=(cz+.5)*unit;
      boss.set('boss:'+i,{x:foot.x+x*cos+z*sin,y:foot.y+lower*unit,z:foot.z-x*sin+z*cos},
               unit*Math.SQRT1_2,(upper-lower)*unit);
    }
  }
  const motion={}, paradePosition={};
  const templates=world.spirits?.templates??[];
  const sampleGround=p=>getGroundSurface(p)?.height;
  function sampleParader(route,parade,time,index,out={}){
    const offset=paradeBodyOffset(time,parade.seed,index,motion), def=templates[route.typeIndex];
    if(!def)return null;
    const scale=.88+(index%4)*.055, outline=def.silhouette;
    out.x=route.position.x+offset.x;
    out.y=route.position.y+offset.y;
    out.z=route.position.z+offset.z;
    out.height=scale*def.height;
    out.radius=scale*Math.max(outline?.width??.9,outline?.depth??.9)/2;
    live.keepGhostAboveVisitors(out,out.radius,out.height);
    return out;
  }
  function setPlayer(player,time) {
    if(!player?.id)return;
    const scale=player.giantUntil>time?3:1;
    live.set('player:'+player.id,player.position,.35*scale,1.8*scale);
  }
  return {
    setPlayer,sampleParader,
    update(players,named,cast,time,parade){
      live.clear();
      for(const player of players)setPlayer(player,time);
      for (const group of [named,cast])for(const actor of group){
        if(!actor?.id||actor.opacity<=.001)continue;
        const size=dimensions(definitions.get(actor.characterId??actor.id),actor.isCreature?.65:1.8);
        live.set('actor:'+actor.id,actor.position,size.radius,size.height);
      }
      if(parade&&!parade.castIds?.length&&templates.length){
        for(let index=0;index<WORLD_PARADE.participantCount;index++){
          const route=getParadePose(parade,index,time,{sampleGround});
          if(!route||route.opacity<=.001)continue;
          const p=sampleParader(route,parade,time,index,paradePosition);
          if(p)live.set('parade:'+index,p,p.radius,p.height);
        }
      }
    },
    hit(from,to,r,h,id) {
      return fixed.hit(from,to,r,h,null) || boss.hit(from,to,r,h,null) || live.hit(from,to,r,h,'player:'+id);
    },
    inventory(){return [...fixed.bodies.values(),...boss.bodies.values()].map(({keys,...data})=>({...data}));}
  };
}
