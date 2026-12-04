import * as THREE from 'three';

const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const FIREWORK_BUDGET=Object.freeze({low:10000,medium:20000,high:36000});
const hash=value=>{let n=2166136261;for(const c of String(value))n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;};
const random=(seed,i)=>{let n=Math.imul(seed^Math.imul(i+1,374761393),668265263);n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296;};
const travel=(age,drag)=>(1-Math.exp(-drag*age))/drag;
const colors=[[1,.27,.08],[.22,.59,1],[1,.10,.30],[.15,1,.51],[.72,.24,1],[1,.72,.25],[.66,.82,1]];
const TYPES=['spherical-shell','willow','ring','palm','double-break'];
const PARADE_SHELLS=['palm','spherical-shell','bat','willow','ring','pumpkin','double-break','crescent'];
const outlines={
 bat:[[-1,.26],[-.87,.43],[-.54,.53],[-.24,.24],[-.19,.46],[-.08,.35],[.08,.35],[.19,.46],[.24,.24],[.54,.53],[.87,.43],[1,.26],[.68,.08],[.53,-.23],[.35,-.18],[.18,-.40],[0,-.53],[-.18,-.40],[-.35,-.18],[-.53,-.23],[-.68,.08]],
 crescent:[[.49,.84],[.16,1],[-.24,.97],[-.63,.75],[-.91,.38],[-.99,0],[-.86,-.48],[-.62,-.77],[-.26,-.94],[.12,-.94],[.48,-.79],[.72,-.49],[.35,-.62],[.02,-.52],[-.21,-.28],[-.30,.05],[-.25,.36],[-.06,.62],[.25,.78]],
};
function contour(points,q){
 const t=q*points.length,i=Math.floor(t),a=points[i],b=points[(i+1)%points.length];
 return [a[0]+(b[0]-a[0])*(t-i),a[1]+(b[1]-a[1])*(t-i)];
}
function figurePoint(type,q){
 if(type!=='pumpkin')return contour(outlines[type],q);
 if(q<.67){
  const angle=q/.67*TAU,r=1+.07*Math.cos(angle*8);
  return [r*Math.cos(angle),r*Math.sin(angle)*.74];
 }
 if(q<.78)return contour([[-.55,.07],[-.36,.35],[-.18,.07]],(q-.67)/.11);
 if(q<.89)return contour([[.18,.07],[.36,.35],[.55,.07]],(q-.78)/.11);
 if(q<.97)return contour([[-.43,-.16],[-.20,-.24],[.18,-.24],[.43,-.16],[.26,-.40],[-.23,-.40]],(q-.89)/.08);
 return contour([[-.12,.71],[-.10,.94],[.19,1.02],[.14,.72]],(q-.97)/.03);
}

/** Fixed show-time ballistics and a reserved budget for EVERY shell, including
 * the finale. A point is one star; its curved luminous trail is drawn by the
 * GPU, rather than chains of delayed 3–6px point sprites. */
export function buildFireworkScore({seed='twilight-v2',duration=65,span=270,quality='high',continuous=false}={},target){
 const capacity=FIREWORK_BUDGET[quality]??FIREWORK_BUDGET.medium;duration=clamp(Number.isFinite(duration)?duration:65,12,120);span=clamp(Number.isFinite(span)?span:270,150,300);
 const data=target||{};for(const name of['position','velocity','color','timing','shape']){const length=capacity*(name==='timing'?4:3);if(!(data[name]instanceof Float32Array)||data[name].length!==length)data[name]=new Float32Array(length);else data[name].fill(0);}
 data.count=0;data.duration=duration;data.span=span;data.seed=hash(seed);data.capacity=capacity;data.version='silken-shells-v2';data.shells??=[];data.shells.length=0;
 data.launchSites=Array.from({length:7},(_,i)=>[(i/6-.5)*span*.72,0,Math.sin(i*1.8)*span*.028]);
 const count=Math.min(56,Math.max(8,Math.floor(duration*.65))),budget=Math.floor(capacity/count),finaleCount=Math.max(3,Math.ceil(count*.25));
 for(let s=0;s<count;s++){
  const r=i=>random(data.seed^Math.imul(s+1,4099),i),finale=s>=count-finaleCount,type=continuous?PARADE_SHELLS[s%PARADE_SHELLS.length]:TYPES[s%TYPES.length],ground=data.launchSites[(s*3)%7],dragLaunch=.025;
  const figure=type==='pumpkin'||Object.hasOwn(outlines,type);
  const height=continuous?Math.min(s===0?34:86,span*(.30+.18*r(1))+(figure?7:0)):clamp(span*(.43+.14*r(1)),96,139);
  let lo=2,hi=7;for(let i=0;i<20;i++){const t=(lo+hi)/2,h=9.8*t*(Math.exp(dragLaunch*t)-1)/dragLaunch-4.9*t*t;if(h<height)lo=t;else hi=t;}const flight=(lo+hi)/2,launchVy=9.8*flight*Math.exp(dragLaunch*flight);
  const firstBurst=continuous?2.8:6.25,lastBurst=duration-(continuous?3.2:1.35),mainEnd=Math.max(firstBurst,lastBurst-8);
  const burstAt=duration<20?flight+.12+(s/(count-1))*(lastBurst-flight-.12):finale?mainEnd+(s-(count-finaleCount))/(finaleCount-1)*(lastBurst-mainEnd):firstBurst+s/Math.max(1,count-finaleCount-1)*(mainEnd-firstBurst-1.4);
  const launchAt=Math.max(.10,burstAt-flight),drift=[(r(4)-.5)*2,0,(r(5)-.5)*2],center=[ground[0]+drift[0]*travel(flight,dragLaunch)+.045*flight*flight,height+1.25,ground[2]+drift[2]*travel(flight,dragLaunch)];
  const shell={launchAt,burstAt:launchAt+flight,flight,center,ground,type,finale,phase:finale?'finale':s<count*.22?'opening':'theme',firstParticle:data.count,particleCount:0,firstBirth:Infinity,lastDeath:-Infinity,budget};data.shells.push(shell);
  function add(p,v,color,birth,life,drag,gravity,width,brightness,kind){
   if(shell.particleCount>=budget||data.count>=capacity)throw Error('Firework shell exceeded its reserved budget');const i=data.count++,n=i*3,t=i*4;data.position.set(p,n);data.velocity.set(v,n);data.color.set(color,n);data.timing.set([birth,life,drag,gravity],t);data.shape.set([width,brightness,kind],n);shell.firstBirth=Math.min(shell.firstBirth,data.timing[t]);shell.lastDeath=Math.max(shell.lastDeath,data.timing[t]+data.timing[t+1]);shell.particleCount++;
  }
  // A physically ascending comet reaches its apex at the shell break. Its
  // long, continuous trail samples earlier positions on that SAME trajectory.
  add([ground[0],1.25,ground[2]],[drift[0],launchVy,drift[2]],[1,.72,.32],launchAt,flight+.025,dragLaunch,9.8,.17,1.15,1);
  const color=type==='pumpkin'?[1,.34,.045]:type==='bat'?[.63,.19,1]:type==='crescent'?[.68,.90,1]:type==='willow'?[1,.63,.20]:colors[(s+(finale?2:0))%colors.length],stars=Math.floor((budget-1)*(type==='double-break'?.53:.78)),embers=Math.floor((budget-1)*.15),radius=span*(finale?.22:.19),drag=figure?.75:type==='willow'?.29:.55,speed=radius/travel(2.5,drag),life=figure?3.7:type==='willow'?5.8:3.5+r(7)*1.0;
  for(let j=0;j<stars;j++){
   let yy=1-2*(j+.5)/stars,rr=Math.sqrt(1-yy*yy),a=j*2.399963+r(9)*TAU,v;
   if(figure){
    const [x,y]=figurePoint(type,j/stars);
    v=[speed*(x+(r(j+33)-.5)*.046),speed*(y+(r(j+71)-.5)*.046),speed*(x*.26+(r(j+533)-.5)*.072)];
   }else if(type==='ring'){a=j/stars*TAU;v=[Math.cos(a)*speed,Math.sin(a)*speed*.85,Math.sin(a)*speed*.48];}
   else if(type==='palm'){a=(j%11)/11*TAU+(Math.floor(j/11)%3)*.018;const spread=.72+.22*r(j+31);v=[Math.cos(a)*speed*spread,(.20+.58*r(j+19))*speed,Math.sin(a)*speed*spread];}
   else if(type==='double-break'&&j<7){a=j/7*TAU;v=[Math.cos(a)*speed*.75,Math.sin(a)*speed*.65,Math.sin(a*2)*speed*.45];}
   else v=[Math.cos(a)*rr*speed,yy*speed,Math.sin(a)*rr*speed];
   const tint=finale&&j%9===0?colors[(s+2)%colors.length]:color;
   add(center,v,tint,shell.burstAt+(r(j+800)-.5)*.035,life*(.80+.20*r(j+300)),drag,figure?1.85:type==='willow'?3.8:4.5,figure?.105:.075+(type==='willow'?.016:0),figure?1.35:type==='willow'?.72:1.05,figure?7:type==='willow'?3:type==='palm'?4:type==='ring'?5:0);
  }
  for(let j=0;j<embers;j++){
   const yy=1-2*(j+.5)/embers,rr=Math.sqrt(1-yy*yy),a=j*2.399963;add(center,[Math.cos(a)*rr*speed*.75,yy*speed*.8,Math.sin(a)*rr*speed*.75],[1,.52,.13],shell.burstAt+.18,5.6*(.8+.2*r(j+91)),.48,4.1,.045,.35,2);
  }
  if(type==='double-break'){
   const per=Math.floor((budget-shell.particleCount)/7),delay=.95;
   for(let b=0;b<7;b++){
    const a=b/7*TAU,branchVelocity=[Math.cos(a)*speed*.75,Math.sin(a)*speed*.65,Math.sin(a*2)*speed*.45],p=[center[0]+branchVelocity[0]*travel(delay,drag)+.045*delay*delay,center[1]+branchVelocity[1]*travel(delay,drag)-.5*4.5*delay*delay,center[2]+branchVelocity[2]*travel(delay,drag)];
    for(let j=0;j<per;j++){const yy=1-2*(j+.5)/per,rr=Math.sqrt(1-yy*yy),angle=j*2.399963;add(p,[Math.cos(angle)*rr*16,yy*16,Math.sin(angle)*rr*16],colors[(s+b+1)%colors.length],shell.burstAt+delay,3.1,.6,4.5,.06,.90,6);}
   }
  }
 }
 data.lastDeath=Math.max(...data.shells.map(s=>s.lastDeath));return data;
}
export function fireworkDrawWindow(score,elapsed,out={}){let first=score.count,last=0;for(const shell of score.shells){if(!shell.particleCount||elapsed<shell.firstBirth-.001||elapsed>=shell.lastDeath+.001)continue;first=Math.min(first,shell.firstParticle);last=Math.max(last,shell.firstParticle+shell.particleCount);}out.start=last>first?first:0;out.count=Math.max(0,last-first);return out;}
export function sampleFireworkParticle(score,i,elapsed,out={}){const n=i*3,t=i*4,age=elapsed-score.timing[t],a=Math.max(0,age),d=score.timing[t+2],distance=travel(a,d);out.x=score.position[n]+score.velocity[n]*distance+.045*a*a;out.y=score.position[n+1]+score.velocity[n+1]*distance-.5*score.timing[t+3]*a*a;out.z=score.position[n+2]+score.velocity[n+2]*distance;out.visible=age>=0&&age<score.timing[t+1];return out;}

const BALLISTICS=`vec3 ballistic(vec3 origin,vec3 velocity,vec4 timing,float age){float t=max(0.,age);float travel=(1.-exp(-timing.z*t))/timing.z;return origin+velocity*travel+vec3(.045*t*t,-.5*timing.w*t*t,0.);}`;
export const fireworkCoreVertex=`
 attribute vec3 aVelocity;attribute vec4 aTiming;attribute vec3 aShape;
 uniform float uTime,uScale,uGain;varying vec3 vColor;varying float vAlpha;
 ${BALLISTICS}
 void main(){float age=uTime-aTiming.x,life=aTiming.y;vec4 mv=modelViewMatrix*vec4(ballistic(position,aVelocity,aTiming,age),1.);gl_Position=projectionMatrix*mv;
 float fade=smoothstep(0.,.025,age)*(1.-smoothstep(life*.64,life,age));float flicker=.88+.12*sin(age*26.+aVelocity.x*4.);
 vAlpha=fade*aShape.y*flicker*uGain;vColor=color;if(age<0.||age>=life||mv.z>=0.)vAlpha=0.;
 gl_PointSize=clamp(aShape.x*uScale*3.8/max(1.,-mv.z),.82,aShape.z==1.?3.4:aShape.z==7.?3.1:2.5);}`;
export const fireworkCoreFragment=`
 varying vec3 vColor;varying float vAlpha;
 void main(){vec2 q=gl_PointCoord*2.-1.;float d=dot(q,q);if(d>1.||vAlpha<.001)discard;float core=exp(-d*9.),halo=pow(max(0.,1.-d),2.);gl_FragColor=vec4(vColor*(2.0+core*2.8),vAlpha*(core*.8+halo*.26));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`;
export const fireworkTrailVertex=`
 attribute vec3 aOrigin,aVelocity,aColor,aShape;attribute vec4 aTiming;
 uniform float uTime,uScale,uGain;uniform vec2 uViewport;varying vec3 vColor;varying vec2 vTrail;varying float vAlpha;
 ${BALLISTICS}
 void main(){float age=uTime-aTiming.x,life=aTiming.y;float duration=aShape.z==1.?1.0:aShape.z==3.?1.65:aShape.z==4.?1.1:aShape.z==2.?.32:.62;
 float lag=position.y*duration;float t=max(0.,age-lag);vec3 p=ballistic(aOrigin,aVelocity,aTiming,t);vec3 previous=ballistic(aOrigin,aVelocity,aTiming,max(0.,t-.025));
 vec4 mv=modelViewMatrix*vec4(p,1.),a=projectionMatrix*mv,b=projectionMatrix*modelViewMatrix*vec4(previous,1.);
 vec2 direction=(a.xy/max(.001,a.w)-b.xy/max(.001,b.w))*uViewport;float len=length(direction);direction=len>.001?direction/len:vec2(0.,1.);
 vec2 across=vec2(-direction.y,direction.x);float pixels=clamp(aShape.x*uScale/max(1.,-mv.z),.60,aShape.z==1.?1.6:1.05);
 a.xy+=across*position.x*pixels*2./uViewport*a.w;gl_Position=a;vTrail=vec2(position.x,position.y);vColor=aColor;
 float fade=smoothstep(0.,.03,age)*(1.-smoothstep(life*.60,life,age));float taper=pow(1.-position.y,.8);float spawned=smoothstep(0.,.08,age-lag);
 vAlpha=fade*taper*spawned*aShape.y*uGain;if(age<0.||age>=life||mv.z>=0.)vAlpha=0.;}`;
export const fireworkTrailFragment=`
 varying vec3 vColor;varying vec2 vTrail;varying float vAlpha;
 void main(){float edge=1.-smoothstep(.24,1.,abs(vTrail.x));float filament=exp(-vTrail.x*vTrail.x*8.);if(vAlpha<.001||edge<.001)discard;
 gl_FragColor=vec4(vColor*(1.65+filament*1.1),vAlpha*(filament*.43+edge*.16));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`;

export function createFireworkTrails(capacity){
 const geometry=new THREE.InstancedBufferGeometry(),vertices=[],uv=[],indices=[];
 for(let i=0;i<=4;i++){vertices.push(-1,i/4,0,1,i/4,0);uv.push(0,i/4,1,i/4);if(i<4){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
 for(const[name,size]of[['aOrigin',3],['aVelocity',3],['aColor',3],['aTiming',4],['aShape',3]])geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(capacity*size),size).setUsage(THREE.DynamicDrawUsage));
 geometry.instanceCount=0;return geometry;
}
export function updateFireworkTrailWindow(geometry,score,window){
 if(geometry.userData.windowStart===window.start&&geometry.userData.windowCount===window.count&&geometry.userData.showSeed===score.seed&&geometry.userData.showDuration===score.duration&&geometry.userData.showSpan===score.span&&geometry.userData.showCount===score.count)return false;
 const names={position:'aOrigin',velocity:'aVelocity',color:'aColor',timing:'aTiming',shape:'aShape'};
 for(const[key,name]of Object.entries(names)){const attribute=geometry.attributes[name],start=window.start*attribute.itemSize,count=window.count*attribute.itemSize;attribute.array.set(score[key].subarray(start,start+count));attribute.clearUpdateRanges();if(count)attribute.addUpdateRange(0,count);attribute.needsUpdate=true;}
 geometry.instanceCount=window.count;Object.assign(geometry.userData,{windowStart:window.start,windowCount:window.count,showSeed:score.seed,showDuration:score.duration,showSpan:score.span,showCount:score.count});return true;
}
