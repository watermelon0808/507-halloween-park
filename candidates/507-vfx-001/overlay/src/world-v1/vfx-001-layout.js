import {Color,Vector3} from 'three';
import {getGroundSurface,WORLD_V1_DATA} from './terrain-rules.js';

const riverWind=[-.65,.74], streetWind=[.85,-.33];
const bedBlue='#7185a5', violet='#796d87', waterBlue='#6885a0';
const ground=(x,z)=>getGroundSurface({x,y:5.3,z},{layer:'ground'})?.height??4.064;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));

export function createVfxLayout(world,scene) {
  const volumes=[],lights=[];
  function mist(id,x,z,base,rx,h,rz,density,color,wind,speed,priority=1) {
    volumes.push({id,kind:'mist',center:[x,base+h*.43,z],radius:[rx,h*.63,rz],
      density,color,wind,speed,priority,dayWeight:0});
  }
  function land(id,x,z,rx,h,rz,density,color=bedBlue,speed=.22,priority=1) {
    mist(id,x,z,ground(x,z)+.045,rx,h,rz,density,color,streetWind,speed,priority);
  }
  function beam(id,from,to,width,density,color,priority=1.1) {
    const axis=new Vector3(...to).sub(new Vector3(...from));
    const half=axis.length()*.5;
    const entry={id,kind:'beam',center:from.map((n,i)=>(n+to[i])*.5),direction:axis.normalize().toArray(),
      radius:[width,half,width],density,color,priority,wind:streetWind,speed:.105,dayWeight:0};
    volumes.push(entry);
    return entry;
  }
  // Broad shallow air along the path, with slightly higher banks below the planting.
  land('forecourt-stone',0,60,17,.73,17,.067,'#70859b',.21,1.6);
  land('forecourt-east-border',7.8,47,10,1.12,9,.12,violet,.15,1.25);
  land('forecourt-west-border',-6.5,43,9,.96,11,.11,bedBlue,.24,1.25);
  land('gate-vault',.5,26,7,1.38,13,.105,bedBlue,.24,1.6);
  for (const s of [-1,1]) land('tower-foot-'+s,s*12,27,6.4,1.43,10,.13,violet,.18);
  land('gate-inner-walk',-.5,9,7,.85,20,.065,bedBlue,.24);
  for (let i=0;i<9;i++) {
    const z=-12-i*21;
    land('high-street-'+i,Math.sin(i*1.6)*1.3,z,5.9,.72,20,.062,i%3===1?'#62687e':'#65778e',.22+i%3*.05,1.25);
    const side=i%2===0?-1:1;
    land('shop-threshold-'+i,side*4.45,z-5,2.8,.68+(i%3)*.13,6.3+i%3,.082,'#797987',.14+i%3*.035,1.05);
  }
  land('forum-promenade',1,-203,17,.94,16,.077,bedBlue,.21);
  const lake=WORLD_V1_DATA.waters.find(w=>w.id==='moon');
  const {surface,center,radii}=lake;
  for(const [i,[x,z,rx,rz,h,color]] of [
    [-.35,.56,58,32,1.68,waterBlue],[.25,.66,53,29,1.47,'#82939d'],
    [.60,.18,42,43,1.83,waterBlue],[-.53,-.11,48,48,1.45,'#656f95'],
    [.06,-.08,57,38,1.92,'#7189a8'],[.39,-.52,49,30,1.55,'#747e96'],
    [-.27,-.58,53,30,1.75,waterBlue]
  ].entries()) {
    mist('moon-lake-'+i,center.x+x*radii.x,center.z+z*radii.z,surface+.04,rx,h,rz,.049,color,riverWind,.13+i%3*.027,1.15);
  }
  for (const [i,point] of (world.mainParkPaths?.lakePromenade??[]).entries()) {
    if(i%9===0)mist('boardwalk-'+i,point[0],point[2],point[1],5,1.12,10,.105,waterBlue,riverWind,.16);
  }
  for(const d of world.park?.destinations??[]) {
    if(!d.id.startsWith('exhibit:'))continue;
    const [x,y,z]=d.position;
    mist(d.id,x,z-3,y,10,.84,8,.083,violet,streetWind,.2);
  }
  for(const [id,x,z] of [['carousel',-27,-6],['pirate',-87,-42],['coaster',-80,-122],
    ['drop',-108,-81],['wheel',86,-429]]) land('queue-'+id,x,z,13,1.03,14,.087,bedBlue,.23);

  // Broken shafts cross open space beside the entrance; the vault silhouette stays clear.
  beam('moon-through-west-canopy',[-21,19,22],[-6,4.3,47],2.55,.025,'#93a8c2');
  beam('moon-through-east-canopy',[0,18,25],[13,4.4,49],1.9,.022,'#8793b5');
  const gateUplights=[1,-1].map(s=>beam('gate-bronze-uplight-'+s,[s*16,4.6,32],[s*6.5,12.1,23.8],1.8,.017,'#d0b699',1.4));
  const showBeams=[-1,1].map(s=>beam('lake-performance-'+s,[s*16,.7,-365],[s*25,13,-348],2.4,.056,'#8da2dc'));
  const beamLights=showBeams.map(b=>({id:b.id+'-source',position:[...b.center],color:b.color,range:13,intensity:0,priority:1.2}));
  lights.push(...beamLights);
  let showRoot=null,nextLookup=0;
  const nativeSourceRecords=new Map();
  function fromLight(o,type) {
    let r=nativeSourceRecords.get(o);
    if(!r){r={id:type+o.id,position:[0,0,0],color:new Color(),range:9,intensity:0,priority:type==='wash'?1.1:1.3};
      nativeSourceRecords.set(o,r);lights.push(r);}
    o.position.toArray(r.position);
    r.color.copy(o.color);
    r.visible=o.visible&&o.intensity>.001;
    r.range=type==='wash'?13:clamp(o.distance||9,4.5,15);
    r.intensity=r.visible?clamp(Math.sqrt(o.intensity)*.10,0,1.7):0;
    return r;
  }
  const gardenSources=[],seen=new Set();
  let indexed=0;
  return {volumes,lights,update({time,nightBlend,lights:pool,washLights,authoredLights}){
    if (indexed<(authoredLights?.length??0)) {
      // Use the positions of the installed wicks and diffusers, including emissive-only fixtures.
      for(;indexed<authoredLights.length;indexed++) {
        const l=authoredLights[indexed];
        if(!l.position||!l.id||l.mode==='day'||!/(?:pumpkin|jack-o-lantern|garden-beacon|gate-(?:vault|facade|eclipse)|bed-|moon-walk-lantern|brazier|front wall lantern)/i.test(l.id))continue;
        const {x,y,z}=l.position;
        const cell=[Math.round(x/4),Math.round(y/3),Math.round(z/4)].join(',');
        if(seen.has(cell))continue;
        seen.add(cell);
        const color=new Color();
        if(Array.isArray(l.color))color.fromArray(l.color);else color.set(l.color??'#e99a42');
        const record={id:l.id,position:[x,y,z],color,range:clamp(l.range??7,4,12),intensity:0,priority:1.55};
        const level=clamp(Math.sqrt(l.intensity??25)*.16,.48,1.55);
        gardenSources.push([record,level]);lights.push(record);
        if(/pumpkin|jack-o-lantern|garden-beacon/i.test(l.id) && z<78 && z> -205 && Math.abs(x)<38 && y<8)
          land('wick-bank-'+l.id,x,z,4.6,1.02,4,.12,violet,.17,1.25);
      }
    }
    for(const [r,n] of gardenSources)r.intensity=n*nightBlend;
    for(const l of pool??[])fromLight(l,'lamp');
    for(const l of washLights??[])fromLight(l,'wash');
    for(let i=0;i<gateUplights.length;i++){
      const actual=washLights?.[i];
      gateUplights[i].visible=!!actual?.visible&&actual.intensity>.01&&Math.abs(actual.position.z-32)<.1;
    }
    if(!showRoot&&time>=nextLookup){showRoot=scene.getObjectByName('LAKE_G_SHARED_WATER_SHOW');nextLookup=time+1;}
    for(let i=0;i<showBeams.length;i++){
      const b=showBeams[i],l=beamLights[i],s=i===0?-1:1;
      b.visible=!!showRoot?.visible&&nightBlend>.001;l.visible=b.visible;
      if(!b.visible)continue;
      const q=showRoot.position, age=showRoot.children[0]?.material?.uniforms?.time?.value??0;
      b.center[0]=q.x+s*(20+1.7*Math.sin(age*.43));b.center[1]=q.y+6.5;b.center[2]=q.z+8.5;
      l.position[0]=b.center[0];l.position[1]=b.center[1];l.position[2]=b.center[2];
      l.intensity=nightBlend*(.7+.32*Math.sin(age*.43+i));
    }
  }};
}
