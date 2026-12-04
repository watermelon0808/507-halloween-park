import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {resolveWorldStep} from '../../../.runtime/507-vfx-001-playable/src/world-v1/game-rules.js';
import {completeRoofColliders} from '../overlay/src/world-v1/roof-collision.js';
const live=await fetch('http://127.0.0.1:9031/api/world').then(r=>r.json());
const baseline=await fetch('http://127.0.0.1:9010/api/world').then(r=>r.json());
const extra=completeRoofColliders(live.world),registered=live.worldColliders.filter(c=>c.id.startsWith('vfx-roof:')).length;
const result={registered,sourceTest:registered?'9031 running server /api/world':'candidate review before restart',added:extra.length,tests:[],errors:[]};
const after=registered?live:{...live,worldColliders:[...live.worldColliders,...extra]};
const wardrobe={id:'wardrobe',room:{x:28,y:4.154,z:46},centerNative:[28,-46,4.064],height:6.6,yawNative:0};
for(const r of [...live.world.indoorGamesG.rooms,wardrobe]){
  const {x,y,z}=r.room;
  const offsets=[[0,0],[1,1],[-1,-1]];
  const frame=(u,v,h)=>({x:x+u*Math.cos(r.yawNative)-v*Math.sin(r.yawNative),y:r.centerNative[2]+h,z:z-u*Math.sin(r.yawNative)-v*Math.cos(r.yawNative)});
  if(r.id==='service-common-festival-bakery')offsets.splice(0,3,[0,2],[2,2],[-3,2]);
  for(const [u,v] of offsets){
    const p=frame(u,v,r.height+10),down={...p,y:y+1.95};
    function descend(a){
      let q=p;
      while(q.y>down.y+.01){
        const step=resolveWorldStep(q,{...q,y:Math.max(q.y-.16,down.y)},{mode:'fly',colliders:a.worldColliders,walkSurfaces:a.walkSurfaces});
        if(step.blocked)return {id:step.reason,contactFeet:q.y};
        q=step.position;
      }
      return {id:null,contactFeet:q.y};
    }
    const before=descend(baseline),now=descend(after);
    result.tests.push({id:r.id,u,v,before,after:now});
    if(r.id==='service-common-lakeside-terrace'?!!now.id:!now.id)result.errors.push([r.id,u,v,now]);
    else if(r.id==='main-street-apothecary'||r.id==='main-street-tailor'||r.id==='service-common-festival-bakery'||r.id==='wardrobe'){
      if(!now.id.startsWith('vfx-roof:')||now.contactFeet<before.contactFeet+.5)result.errors.push([r.id,u,v,before,now]);
    }
  }
}
const file=path.join(os.homedir(),'Desktop','507_VFX_001_REVIEW','\u78b0\u649e','roof-survey.json');
fs.writeFileSync(file,JSON.stringify(result,null,2));
console.log(result.added,'added |',result.registered,'registered |',result.tests.length,'actual roof/sky probes | errors:',JSON.stringify(result.errors));
console.log(result.tests.filter(t=>t.u===0&&/apoth|tailor|bakery|terrace/.test(t.id)));
