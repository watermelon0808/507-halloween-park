import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {resolveWorldStep} from '../../../.runtime/507-vfx-001-playable/src/world-v1/game-rules.js';
import {WARDROBE_PARTS} from '../../../.runtime/507-vfx-001-playable/src/world-v1/wardrobe.js';
import {createCharacterCollision} from '../../../.runtime/507-vfx-001-playable/src/world-v1/character-collision.js';
const out=path.join(os.homedir(),'Desktop','507_VFX_001_REVIEW','碰撞'),a=await fetch('http://127.0.0.1:9031/api/world').then(r=>r.json());
const rows=[...a.worldColliders,...a.dayColliders,...a.nightColliders];
const r={total:rows.length,invalid:[],miss:[],thin:[],outfits:[],budget:{}};
for(const c of rows){
 const b=c.gameBounds||c;
 if(!['X','Y','Z'].every(k=>Number.isFinite(b['min'+k])&&Number.isFinite(b['max'+k])&&b['min'+k]<=b['max'+k])){r.invalid.push(c.id);continue;}
 const dx=b.maxX-b.minX,dz=b.maxZ-b.minZ,dy=b.maxY-b.minY;
 // Replay the individual registered envelope in the clear sky above the forecourt.
 // Neighbouring scenery is excluded so a second object cannot hide a missed contact.
 const h=20;
 const box={id:c.id,gameBounds:{minX:0,maxX:dx,minZ:68-dz/2,maxZ:68+dz/2,minY:h,maxY:h+dy}};
 const q={x:.03,y:h-.4,z:68};
 const hit=resolveWorldStep({...q,x:-1},q,{mode:'fly',colliders:[box]});
 if(hit.reason!==c.id)r.miss.push({id:c.id,reason:hit.reason});
 if(dy<.025)r.thin.push(c.id);
}
const characters=Object.keys(WARDROBE_PARTS.character??{});characters.push('char001-male','char001-female');
const index=createCharacterCollision();
for(const character of new Set(characters)){
 const a={id:'visitor',appearance:{character},position:{x:0,y:4,z:68}};
 index.update([a],[],[],100);
 r.outfits.push({character,hit:index.hit({x:-2,y:4,z:68},{x:2,y:4,z:68},.35,1.8,'other')==='player:visitor',ownClear:index.hit(a.position,{...a.position,x:.3},.35,1.8,'visitor')===null});
}
const crowd=Array.from({length:50},(_,i)=>({id:String(i),position:{x:i%10*.85,y:4,z:68+Math.floor(i/10)*.85},giantUntil:0}));
const samples=[];
for(let i=0;i<150;i++){
 const t=performance.now();index.update(crowd,[],[],100);for(const p of crowd){index.hit(p.position,{...p.position,x:p.position.x+.5},.35,1.8,p.id);index.setPlayer(p,100);}samples.push(performance.now()-t);
}
samples.sort((a,b)=>a-b);r.budget={description:'CPU microbenchmark only, dense 50-person grid rebuild, 50 movements and 50 authority updates, 150 repetitions without GPU',medianMs:samples[75],p95Ms:samples[142],worstMs:samples.at(-1)};
fs.writeFileSync(path.join(out,'registered-solids-and-outfits.json'),JSON.stringify(r,null,2));
console.log({total:r.total,misses:r.miss.length,invalid:r.invalid.length,thin:r.thin.length,outfits:r.outfits.length,budget:r.budget});
