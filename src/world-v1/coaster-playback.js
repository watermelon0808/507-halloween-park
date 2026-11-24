import {Matrix4, Quaternion, Vector3} from 'three';

const STATION = [-180,9,-250];
const REAR_START = [-173.7117157,8.7046099,-250.8405457];
export const MAIN_COASTER_OFFSET = Object.freeze({x:126.5,y:-1,z:107});
const FRONT_STATION_ROTATION = [0.0191535782,0.7316306829,-0.0205739234,0.6811214685];
const platformDirection = new Vector3(0,0,-1).applyQuaternion(new Quaternion().fromArray(FRONT_STATION_ROTATION));
const vertical = new Vector3(0,1,0);
const right = new Vector3(),up = new Vector3(),back = new Vector3(),matrix = new Matrix4();
const ease = t => t*t*(3-2*t);
const radians = degrees => degrees*Math.PI/180;

// The numbers after each waypoint describe banking in degrees and target
// speed in metres per second. These are train-pivot positions in game space.
const departure = [
  [...STATION,0,0],[-193,9.7,-249.1,0,15],[-226,15,-239,8,24],
  [-260,33,-229,17,27],[-296,52,-242,17,23],[-321,66,-271,14,16],
  [-321,67,-299,6,14],[-307,56,-319,-12,23],[-285,32,-339,-12,34],
  [-258,16,-351,-10,35],[-229,16,-356,0,33],
];
const transfer = [
  [-191,17,-369,-24,33],[-175,23,-385,-52,29],[-175,24,-403,-25,26],
  [-180,17,-420,0,31],
];
const highTurn = [
  [-206,19,-465,-38,32],[-240,27,-471,-43,28],[-278,33,-453,-54,26],
  [-300,21,-429,9,31],[-307,16,-410,38,29],
];
const brakeRun = [
  [-321,13.5,-366,-32,36],[-305,14.5,-346,-56,36],[-276,19,-324,-42,32],
  [-239,27,-303,12,26],[-200,22,-283,38,23],[-173,14,-268,39,17],
  [-163.5,10,-258.5,28,10],[-164,8.8,-253,-5,7],
  [...REAR_START,0,5],[...STATION,0,0],
];

function connector(route, rows, startTangent, endTangent, section) {
  const points=rows.map(row=>new Vector3().fromArray(row));
  const tangents=points.map((p,index)=>{
    if(index===0)return startTangent;
    if(index===points.length-1)return endTangent;
    return points[index+1].clone().sub(points[index-1]).normalize();
  });
  for(let index=0;index<points.length-1;index++){
    const a=points[index],b=points[index+1],length=a.distanceTo(b),steps=Math.ceil(length/.46);
    const start=rows[index],end=rows[index+1],m0=tangents[index],m1=tangents[index+1];
    for(let j=0;j<steps;j++){
      const t=j/steps,t2=t*t,t3=t2*t,w=ease(t);
      const position=a.clone().multiplyScalar(2*t3-3*t2+1).addScaledVector(b,-2*t3+3*t2)
        .addScaledVector(m0,length*(t3-2*t2+t)).addScaledVector(m1,length*(t3-t2));
      route.push({position,bank:radians(start[3]+(end[3]-start[3])*w),
        speed:Math.sqrt(start[4]**2+(end[4]**2-start[4]**2)*t),section});
    }
  }
}

function inversion(route,start,tangent,tilt,radius,lead,gap,section) {
  const base=new Vector3().fromArray(start),axis=vertical.clone().applyAxisAngle(tangent,radians(tilt));
  const side=tangent.clone().cross(vertical),steps=Math.ceil(2*Math.PI*radius/.4);
  for(let j=0;j<steps;j++){
    const t=j/steps,angle=2*Math.PI*t,s=Math.sin(angle),c=Math.cos(angle),fraction=ease(t);
    const position=base.clone().addScaledVector(tangent,radius*s+lead*fraction)
      .addScaledVector(axis,radius*(1-c)).addScaledVector(side,gap*fraction);
    const normal=axis.clone().multiplyScalar(c).addScaledVector(tangent,-s);
    const speed=Math.sqrt(start[4]**2-(start[4]**2-(section==='inclined'?19:20)**2)*Math.sin(Math.PI*t)**2);
    route.push({position,normal,speed,section});
  }
  const end=base.addScaledVector(tangent,lead).addScaledVector(side,gap);
  return [...end.toArray(),tilt,start[4]];
}

export function createCoasterRoute(){
  const route=[],east=new Vector3(1,0,0),north=new Vector3(0,0,-1),south=new Vector3(0,0,1);
  const {x,y,z}=MAIN_COASTER_OFFSET;
  connector(route,departure,platformDirection,east,'launch-and-drop');
  const first=inversion(route,departure.at(-1),east,0,20,14,-12,'vertical-1');
  connector(route,[first,...transfer],east,north,'banked-transfer');
  const second=inversion(route,transfer.at(-1),north,0,19,17,-13,'vertical-2');
  connector(route,[second,...highTurn],north,south,'high-turn');
  const third=inversion(route,highTurn.at(-1),south,38,19,18,13,'inclined');
  connector(route,[third,...brakeRun],south,platformDirection,'low-sweep-and-brakes');

  let distance=0,seconds=0,prior=null;
  const frames=route.map((row,index)=>{
    const previous=route[(index+route.length-1)%route.length],next=route[(index+1)%route.length];
    const forward=next.position.clone().sub(previous.position).normalize();
    const normal=row.normal??vertical.clone().applyAxisAngle(forward,row.bank);
    back.copy(forward).negate();
    right.crossVectors(normal,back).normalize();
    up.crossVectors(back,right).normalize();
    const rotation=new Quaternion().setFromRotationMatrix(matrix.makeBasis(right,up,back));
    if(prior){
      const step=row.position.distanceTo(previous.position);
      distance+=step;
      seconds+=2*step/(previous.speed+row.speed);
      if(rotation.dot(prior)<0)rotation.set(-rotation.x,-rotation.y,-rotation.z,-rotation.w);
    }
    prior=rotation;
    return {position:[row.position.x+x,row.position.y+y,row.position.z+z],quaternion:rotation.toArray(),distance,seconds,section:row.section};
  });
  const finalDistance=route.at(-1).position.distanceTo(route[0].position);
  frames.push({...frames[0],distance:distance+finalDistance,seconds:seconds+2*finalDistance/route.at(-1).speed});
  return frames;
}

export const MAIN_COASTER_CARS = ['car-coaster-00-00','car-coaster-00-01'];
export function removeOriginalCoasterTrack(scene){
  const discard=[];
  scene.traverse(object=>{
    if(object.name.startsWith('W1_ride-coaster__E2_')||object.name==='train-coaster-01')discard.push(object);
  });
  for(const object of discard)object.removeFromParent();
}

let course=null;
function mainCoasterCourse(){
  if(course)return course;
  const frames=createCoasterRoute(),end=frames.at(-1);
  const {x,y,z}=MAIN_COASTER_OFFSET;
  const rearPosition=[REAR_START[0]+x,REAR_START[1]+y,REAR_START[2]+z];
  const rear=frames.find(frame=>frame.position.every((coordinate,index)=>coordinate===rearPosition[index]));
  return course={frames,duration:end.seconds,length:end.distance,carSpacing:end.distance-rear.distance};
}

export function withCoasterPlayback(def){
  if(!def?.trackAssetId)return def;
  const {duration}=mainCoasterCourse();
  const seats=def.seats.filter(seat=>seat.index<4).map(({samples,...seat})=>seat);
  return {...def,coasterRoute:true,duration,period:duration,seats};
}

function sampleBetween(frames,value,key){
  let left=0,right=frames.length-1;
  while(left+1<right){
    const middle=(left+right)>>1;
    if(frames[middle][key]<=value)left=middle;
    else right=middle;
  }
  const a=frames[left],b=frames[right];
  return {a,b,t:(value-a[key])/(b[key]-a[key])};
}

const nextPosition=new Vector3(),nextRotation=new Quaternion();
export function sampleCoasterCarPose(elapsed,carIndex,position,rotation){
  const {frames,carSpacing,length,duration}=mainCoasterCourse();
  const timed=sampleBetween(frames,Math.max(0,Math.min(duration,elapsed)),'seconds');
  const distance=timed.a.distance+(timed.b.distance-timed.a.distance)*timed.t-carIndex*carSpacing;
  const segment=sampleBetween(frames,distance<0?distance+length:distance,'distance');
  position.fromArray(segment.a.position).lerp(nextPosition.fromArray(segment.b.position),segment.t);
  rotation.fromArray(segment.a.quaternion).slerp(nextRotation.fromArray(segment.b.quaternion),segment.t);
}

const carPosition=new Vector3(),carRotation=new Quaternion(),seatFoot=new Vector3(),seatEye=new Vector3();
const seatForward=new Vector3(),seatUp=new Vector3();
const xyz=({x,y,z})=>({x,y,z});
export function getCoasterSeatPose(def,seatIndex,elapsed){
  const seat=def.seats.find(row=>row.index===seatIndex||row.id===seatIndex);
  if(!seat||!Number.isFinite(elapsed))return null;
  sampleCoasterCarPose(elapsed,Math.floor(seat.index/2),carPosition,carRotation);
  const side=seat.index%2===0?-.33:.33;
  seatFoot.set(side,.78-.94,.10).applyQuaternion(carRotation).add(carPosition);
  seatEye.set(side,.78+.67,.10).applyQuaternion(carRotation).add(carPosition);
  seatForward.set(0,0,-1).applyQuaternion(carRotation);
  seatUp.set(0,1,0).applyQuaternion(carRotation);
  return {position:xyz(seatFoot),foot:xyz(seatFoot),eye:xyz(seatEye),rotation:carRotation.toArray(),
    forward:xyz(seatForward),up:xyz(seatUp),yaw:Math.atan2(-seatForward.x,-seatForward.z),seatIndex:seat.index,
    elapsed:Math.max(0,Math.min(def.duration,elapsed))};
}
