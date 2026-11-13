import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {WORLD_V1_DATA as D,sampleBaseSurface,getWaterFootprint,getRoadSamples,isTerrainHole} from '../src/world-v1/terrain-rules.js';
const root=path.resolve(import.meta.dirname,'..'),dir=path.join(root,'assets/production/world-v1/landscape');fs.mkdirSync(dir,{recursive:true});
const world=JSON.parse(fs.readFileSync(path.join(root,'assets/world-v1/world.json'))),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
let seed=50715;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const boxes=world.regions.flatMap(r=>r.colliders||[]).map(c=>c.gameBounds||c),markers=world.regions.flatMap(r=>r.markers||[]).filter(m=>m.game).map(m=>({x:m.game[0],y:m.game[1],z:m.game[2]}));
const lines=D.roads.flatMap(r=>r.points.slice(1).map((b,i)=>({a:r.points[i],b,width:r.width,layer:r.layer})));
function projection(p,a,b){const x=b.x-a.x,z=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1)));return {distance:Math.hypot(p.x-a.x-x*t,p.z-a.z-z*t),height:a.y+(b.y-a.y)*t};}
function valid(x,z,radius=1.35){
 if(x<D.bounds.minX+8||x>D.bounds.maxX-8||z<D.bounds.minZ+8||z>D.bounds.maxZ-8||isTerrainHole(x,z))return null;
 const p=sampleBaseSurface(x,z);if(!p||p.height<.45||p.normal.y<.92||getWaterFootprint(x,z))return null;
 const point={x,y:p.height,z};
 if(lines.some(l=>{const q=projection(point,l.a,l.b);return Math.abs(q.height-point.y)<5&&q.distance<l.width/2+2+radius;}))return null;
 if(boxes.some(b=>point.y+1.4>b.minY&&point.y<b.maxY&&x>b.minX-2-radius&&x<b.maxX+2+radius&&z>b.minZ-2-radius&&z<b.maxZ+2+radius))return null;
 if(markers.some(m=>Math.abs(m.y-point.y)<4&&Math.hypot(m.x-x,m.z-z)<5.5+radius))return null;
 if(Math.abs(x)<11.5+radius&&z>-104&&z<20)return null;
 // The full ride footprints and all station/stairs remain clear.
 if([[-80,-20,-198,-144],[72,127,-248,-190],[245,295,-242,-203],[-228,-140,-292,-220]].some(([a,b,c,d])=>x>a-radius&&x<b+radius&&z>c-radius&&z<d+radius))return null;
 return point;
}
const candidates=[];
for(const w of D.waters.filter(w=>w.layer==='ground')){
 const count=Math.min(50,Math.ceil((w.radii.x+w.radii.z)*Math.PI/18));
 for(let i=0;i<count;i++){const a=(i+random()*.35)/count*Math.PI*2,offset=5+random()*7;candidates.push({x:w.center.x+(w.radii.x+offset)*Math.cos(a),z:w.center.z+(w.radii.z+offset)*Math.sin(a),kind:w.id.includes('forest')?'wild':w.id.includes('bay')?'rocky':'riparian',angle:a,source:w.id});}
}
for(const c of D.channels.filter(c=>c.layer!=='cave'&&c.layer!=='sky'))for(let i=1;i<c.points.length;i++){
 const a=c.points[i-1],b=c.points[i],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz),n=Math.ceil(l/30);
 for(let j=1;j<n;j++)for(const side of[-1,1]){const t=j/n,s=side*(c.width/2+5+random()*5);candidates.push({x:a.x+dx*t-dz/l*s,z:a.z+dz*t+dx/l*s,kind:'riparian',angle:Math.atan2(-dx,-dz),source:c.id});}
}
for(const r of D.roads.filter(r=>r.layer==='ground')){
 const samples=getRoadSamples(r.id,24);
 for(let i=2;i<samples.length-2;i+=Math.max(1,Math.floor(samples.length/25))){const a=samples[i-1],b=samples[i+1],p=samples[i],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz)||1;
  for(const side of[-1,1]){const s=side*(r.width/2+5.6+random()*4);candidates.push({x:p.x-dz/l*s,z:p.z+dx/l*s,kind:p.x< -180?'wild':'formal',angle:Math.atan2(-dx,-dz),source:r.id});}
 }
}
// Extra landscaped threshold layers around the public entrance and first lake.
for(const side of[-1,1])for(let z=-10;z>=-145;z-=12)candidates.push({x:side*(17+random()*8),z,kind:'formal',angle:0,source:'entrance-public-street'});

const groups={formal:[],riparian:[],wild:[],rocky:[]},clusters=[],plants=[];
for(const c of candidates)if(valid(c.x,c.z,3)&&!Object.values(groups).flat().some(p=>Math.hypot(p.x-c.x,p.z-c.z)<7))groups[c.kind].push(c);
const kinds=Object.keys(groups);
for(let n=0;n<320;n++){
 const kind=kinds[n%kinds.length],c=groups[kind].shift();if(!c){if(kinds.every(k=>!groups[k].length))break;continue;}
 const index=clusters.length,positions=[],count=kind==='formal'?13:kind==='riparian'?9:kind==='wild'?10:7;
 for(let i=0;i<count;i++){
  const angle=i*2.399963+random(),spread=kind==='formal'?.85:1.3,x=c.x+Math.cos(angle)*spread*(.3+random()*.7),z=c.z+Math.sin(angle)*spread*(.3+random()*.7),p=valid(x,z,1.8);
  if(!p)continue;
  const category=kind==='formal'?(i<7?'shrub':'flower'):kind==='riparian'?(i<5?'fern':'flower'):kind==='wild'?(i<3?'shrub':i===3?'fern':'flower'):(i<3?'fern':i===3?'shrub':'flower');
  const template=category==='flower'?`periwinkle_plant_0${1+(i%4)}_LOD0`:category==='fern'?`fern_02_${i%2?'b':'a'}`:`shrub_03_${i%2?'b':'a'}_LOD0`;
  const height=category==='flower'?.28+random()*.22:category==='fern'?.55+random()*.30:.8+random()*.25;
  const entry={id:plants.length,cluster:index,kind,category,template,position:p,height,angle:kind==='formal'?c.angle:random()*Math.PI*2};positions.push(entry.id);plants.push(entry);
 }
 if(positions.length)clusters.push({...c,id:index,plants:positions});
}
const result={schemaVersion:1,coordinateContract:'game X,H,-N; height sampled from frozen exact terrain triangles',sourceDataSHA256:sha(path.join(root,'assets/production/world-v1/terrain/shared-terrain.json')),physicsRulesSHA256:sha(path.join(root,'src/world-v1/terrain-rules.js')),regionCatalogSHA256:sha(path.join(root,'assets/world-v1/world.json')),clusters,plants,clearances:{publicRoadEdge:2,buildingBounds:2,interactionMarkers:5.5,maximumPlantHeight:1.05},collidersRequired:false};
fs.writeFileSync(path.join(dir,'landscape-plan.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({clusters:clusters.length,plants:plants.length,kinds:Object.fromEntries(kinds.map(k=>[k,clusters.filter(c=>c.kind===k).length]))}));
