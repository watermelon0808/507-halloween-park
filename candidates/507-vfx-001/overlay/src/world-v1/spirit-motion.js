const TAU=Math.PI*2;
const STYLES={drift:{speed:.55,lag:.30,lead:.18},wisp:{speed:.72,lag:.36,lead:.22},heavy:{speed:.36,lag:.46,lead:.12},swoop:{speed:.68,lag:.28,lead:.24}};
const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));
const wrap=value=>((value%TAU)+TAU)%TAU;
const angle=value=>Math.atan2(Math.sin(value),Math.cos(value));
const vector=(target,key)=>target[key]??=( {x:0,y:0,z:0} );

function seedUnit(seed,index){
 const text=String(seed??'spirit')+':'+finite(index,0);let hash=2166136261;
 for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
 return(hash>>>0)/4294967296;
}

function configure(options,out,parade){
 const p=out.parameters??={},style=STYLES[options.style]??STYLES.drift,u=seedUnit(options.seed,options.index),v=seedUnit(options.seed,finite(options.index,0)+71);
 p.speed=clamp(finite(options.speed,style.speed*(.85+.3*u)),.05,1.5);p.omega=p.speed/4;p.period=TAU/p.omega;
 p.phase=wrap(finite(options.phase,0)+u*TAU);p.driftPhase=v*TAU;p.heightPhase=wrap(u*TAU+v*3);
 p.radius=parade?clamp(finite(options.radius,.32),0,.36):clamp(finite(options.radius,2.8+1.7*v),0,5);
 p.height=parade?clamp(finite(options.height,.5),0,.6):clamp(finite(options.height,3+u),0,4);
 p.baseHeight=parade?0:finite(options.baseHeight,0);p.lag=style.lag;p.lead=style.lead;
 return p;
}

// All harmonics are integer multiples of one wrapped phase. Position, tangent
// and acceleration therefore agree across loop seams, even at epoch seconds.
function curve(time,p,point,velocity,acceleration){
 const a=wrap((time%p.period)*p.omega+p.phase),b=p.driftPhase,c=p.heightPhase,r=p.radius,h=p.height/2,w=p.omega;
 point.x=r*(.70*Math.sin(4*a)+.10*Math.sin(a+b));
 point.z=r*(.46*Math.sin(8*a+b*.3)+.14*Math.cos(2*a+b));
 point.y=p.baseHeight+h*(.68*Math.sin(3*a+c)+.32*Math.sin(5*a+b));
 if(velocity){velocity.x=r*w*(2.8*Math.cos(4*a)+.10*Math.cos(a+b));velocity.z=r*w*(3.68*Math.cos(8*a+b*.3)-.28*Math.sin(2*a+b));velocity.y=h*w*(2.04*Math.cos(3*a+c)+1.6*Math.cos(5*a+b));}
 if(acceleration){acceleration.x=-r*w*w*(11.2*Math.sin(4*a)+.10*Math.sin(a+b));acceleration.z=-r*w*w*(29.44*Math.sin(8*a+b*.3)+.56*Math.cos(2*a+b));acceleration.y=-h*w*w*(6.12*Math.sin(3*a+c)+8*Math.sin(5*a+b));}
 return a;
}

function sample(time,options,out,parade){
 const p=configure(options,out,parade),t=options.reducedMotion?finite(options.freezeAt,0):finite(time,0);
 const offset=vector(out,'offset'),velocity=vector(out,'velocity'),acceleration=vector(out,'acceleration'),future=vector(out,'anticipationPosition'),heading=vector(out,'headingVelocity'),futureAcceleration=vector(out,'anticipationAcceleration'),past=vector(out,'trailingPosition'),pastVelocity=vector(out,'trailingVelocity'),tail=vector(out,'tailWind');
 const phase=curve(t,p,offset,velocity,acceleration);curve(t+p.lead,p,future,heading,futureAcceleration);curve(t-p.lag,p,past,pastVelocity);
 out.phase=phase;out.tailPhase=wrap(4*phase+p.driftPhase);out.sampledTime=t;
 const speed=Math.hypot(velocity.x,velocity.z),futureSpeed=Math.hypot(heading.x,heading.z);out.yaw=futureSpeed>.00001?Math.atan2(-heading.x,-heading.z):p.phase;
 const turnRate=(heading.z*futureAcceleration.x-heading.x*futureAcceleration.z)/(futureSpeed*futureSpeed+.04);
 out.pitch=-.20*Math.tanh(heading.y/Math.max(.4,futureSpeed));out.roll=.30*Math.tanh(turnRate*.45);
 out.torsoYaw=p.radius>.00001?.22*Math.tanh(angle(Math.atan2(-pastVelocity.x,-pastVelocity.z)-out.yaw)):0;
 const dx=past.x-offset.x,dz=past.z-offset.z,cy=Math.cos(out.yaw),sy=Math.sin(out.yaw);
 tail.x=.50*Math.tanh((cy*dx-sy*dz)/.5);tail.z=.65*Math.tanh((sy*dx+cy*dz)/.65);tail.y=.22*Math.tanh((past.y-offset.y)/.22);
 out.tailStrength=.30+.25*Math.tanh(speed*.5);out.routeYaw=0;
 if(parade){
  const v=options.pathVelocity??{},a=options.pathAcceleration??{},vx=finite(v.x,0),vz=finite(v.z,0),vy=finite(v.y,0),ax=finite(a.x,0),az=finite(a.z,0),pathSpeed=Math.hypot(vx,vz);
  out.routeYaw=pathSpeed>.0001?Math.atan2(-vx,-vz):finite(options.routeYaw,0);
  // Local pose only: the route owner applies routeYaw to the 3D actor root.
  out.yaw=.055*Math.sin(2*phase+p.driftPhase)+.025*Math.sin(5*phase);out.torsoYaw=.055*Math.sin(2*phase+p.driftPhase-.35);
  const rate=(vz*ax-vx*az)/(pathSpeed*pathSpeed+.04),localAccelerationX=Math.cos(out.routeYaw)*ax-Math.sin(out.routeYaw)*az;
  out.roll=.28*Math.tanh(rate*.55)+.018*Math.sin(3*phase);out.pitch=-.10*Math.tanh(vy)+.025*Math.sin(3*phase+p.heightPhase);
  tail.x=.22*Math.tanh(-localAccelerationX*.30-velocity.x*.5);tail.z=.18+.22*Math.tanh(pathSpeed*.18)+.07*Math.sin(4*phase-.4);tail.y=.12*Math.tanh(-velocity.y);
  out.tailStrength=.28+.18*Math.tanh(pathSpeed*.3);
 }
 return out;
}

/** Absolute seconds; offsets/wind in metres, angles in radians, height is the
 * full vertical sweep. Reuse out per actor to avoid per-frame result objects.
 * No camera input or integration state: matching time/seed gives matching pose.
 * Reduced motion samples freezeAt exactly, preserving its decorative phase. */
export function sampleSpiritMotion(time,options={},out={}){return sample(time,options,out,false);}

/** The parade owner supplies the real route velocity/acceleration and applies
 * routeYaw itself. This adds <0.6m local float, a small glance, corner banking
 * and lagging cloth. Route movement remains authoritative when float freezes. */
// Body centres are gameplay coordinates shared by rendering and movement.
export function paradeBodyOffset(time,seed,index,out){
 const params=configure({seed,index,style:'drift'},out,true);
 const offset=vector(out,'offset');
 curve(time,params,offset);
 return offset;
}
export function sampleParadeSpiritMotion(time,options={},out={}){return sample(time,options,out,true);}

/** Faster closed 3D figure-eight with analytic tangent and acceleration.
 * A smooth time warp alternates gliding and darts without stop/teleport frames.
 * It intentionally ignores building collision: this is a flying ghost path. */
export function sampleAmbientSpiritMotion(time,options={},out={}){
 const t=options.reducedMotion?finite(options.freezeAt,0):finite(time,0),u=seedUnit(options.seed,options.index),v=seedUnit(options.seed,finite(options.index,0)+37);
 const p=out.parameters??={};p.period=clamp(finite(options.period,17+v*11),8,50);p.radius=clamp(finite(options.radius,12+u*8),0,28);p.height=clamp(finite(options.height,4+v*5),0,14);p.phase=u*TAU;
 const w=TAU/p.period,a=wrap((t%p.period)*w+p.phase),phase=a/TAU,width=.045,centres=options.index%3===0?[.43]:[.30,.73],amplitude=7;
 let integral=0,pulse=0,slope=0;
 for(const centre of centres){const x=phase-centre;if(x>=width)integral+=width;else if(x>-width){integral+=(x+width)*.5+width/(2*Math.PI)*Math.sin(Math.PI*x/width);pulse+=(1+Math.cos(Math.PI*x/width))*.5;slope-=Math.PI/(2*width)*Math.sin(Math.PI*x/width);}}
 const base=1-amplitude*width*centres.length,q=TAU*(base*phase+amplitude*integral),dq=w*(base+amplitude*pulse),ddq=w*w/TAU*amplitude*slope,r=p.radius,h=p.height*.5,c=u*3;
 const point=vector(out,'offset'),velocity=vector(out,'velocity'),acc=vector(out,'acceleration');
 point.x=r*Math.sin(q);point.z=r*.62*Math.sin(2*q+c);point.y=finite(options.baseHeight,0)+h*Math.sin(3*q+c);
 velocity.x=r*Math.cos(q)*dq;velocity.z=r*1.24*Math.cos(2*q+c)*dq;velocity.y=h*3*Math.cos(3*q+c)*dq;
 acc.x=r*(-Math.sin(q)*dq*dq+Math.cos(q)*ddq);acc.z=r*1.24*(-2*Math.sin(2*q+c)*dq*dq+Math.cos(2*q+c)*ddq);acc.y=h*3*(-3*Math.sin(3*q+c)*dq*dq+Math.cos(3*q+c)*ddq);
 const speed=Math.hypot(velocity.x,velocity.z),yaw=speed>.00001?Math.atan2(-velocity.x,-velocity.z):p.phase,turn=(velocity.z*acc.x-velocity.x*acc.z)/(speed*speed+.1);
 out.yaw=yaw;out.pitch=-.35*Math.tanh(velocity.y/Math.max(1,speed));out.roll=.34*Math.tanh(turn*.45);out.torsoYaw=0;out.phase=a;out.tailPhase=wrap(a*4);out.tailStrength=.45+.4*Math.tanh(speed*.15);out.speed=Math.hypot(speed,velocity.y);out.sampledTime=t;
 const tail=vector(out,'tailWind');tail.x=.34*Math.tanh(-turn);tail.y=-.16*Math.tanh(velocity.y);tail.z=.28+.32*Math.tanh(speed*.15);
 out.breath=.5+.5*Math.sin(a*3+c);out.tailLeft=Math.max(0,-tail.x)*2;out.tailRight=Math.max(0,tail.x)*2;
 return out;
}
