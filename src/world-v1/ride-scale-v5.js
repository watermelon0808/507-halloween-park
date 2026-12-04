import {getWorldSurface} from './game-rules.js';

const FERRIS_CABINS=8;
// The right-hand place shares the continuous upholstered bench with the
// original central marker. Both hips were ray-tested against the GLB cushion.
const FERRIS_BENCH_SEPARATION=1.12;
// Offsets in metres at the installed size. The rear bench and both side
// benches share one cabin. A positive side faces left into the aisle.
const FERRIS_BENCH_PLACES=[
  {x:.38,z:-.53},{x:-.55,z:-.53},{x:-1.45,z:-.53},
  {x:-2.12,z:-.045,side:-1},{x:-2.12,z:.69,side:-1},{x:-2.12,z:1.425,side:-1},
  {x:2.12,z:-.045,side:1},{x:2.12,z:.69,side:1},
  {x:1.31,z:-.53},{x:2.12,z:1.425,side:1},
];

function ferrisBenchSeats(bench){
  return FERRIS_BENCH_PLACES.map(({x,z,side},index)=>{
    const shift=p=>({...p,x:p.x+x,z:p.z+z});
    const turn=-Math.SQRT1_2*side;
    return {id:`seat-ferris-bench-${index}`,index,samples:bench.samples.map(frame=>{
      const [qx,qy,qz,qw]=frame.rotation, c=Math.SQRT1_2;
      const orientation=side?{
        rotation:[c*qx+turn*qz,c*qy+turn*qw,c*qz-turn*qx,c*qw-turn*qy],
        forward:{x:-side,y:0,z:0},
      }:{};
      return {...frame,...orientation,position:shift(frame.position),foot:shift(frame.foot),eye:shift(frame.eye)};
    })};
  });
}

function ferrisBenchBoarding(boarding,exitPath,dock){
  const deckY=boarding.path.at(-1).y, floorY=dock.y-1.485;
  const point=(x,y,z)=>({x:dock.x+x,y,z:dock.z+z});
  const cabinEntry=[point(0,deckY,3.45),point(0,floorY,2.72)];
  const paths={},exitPaths={};
  for(const [index,{x,z,side}] of FERRIS_BENCH_PLACES.entries()){
    const aisle=side?[point(0,floorY,z),point(x-.7*side,floorY,z)]
      :[point(0,floorY,z+.78),point(x,floorY,z+.78)];
    paths[index]=[...boarding.path.slice(0,-2),...cabinEntry,...aisle];
    exitPaths[index]=[...aisle.slice().reverse(),...cabinEntry.slice().reverse(),...exitPath.slice(2)];
  }
  return {...boarding,boardableSeatIndices:FERRIS_BENCH_PLACES.map((_,index)=>index),paths,exitPaths,
    path:paths[0],exitPath:exitPaths[0],exit:exitPath.at(-1)};
}

// Apply the new gondola orbit after park placement, in the same coordinate
// system as the server's boarding paths and the client camera anchors.
export function getPassengerVehicle(ridePacks, ride, state) {
  if(!ride)return null;
  const scene=ridePacks.get(ride.id)?.gltf.scene;
  if(!scene)return null;
  if(ride.id==='ferris'){
    // The next approaching gondola can be indexed into the original dock.
    const seatCabin=scene.getObjectByName('Ferris_left_bench_cloth_00')?0:ride.seatIndex??0;
    const number=(seatCabin+Math.round((state?.stationOffset??0)/5.25))%FERRIS_CABINS;
    return scene.getObjectByName('cabin_pivot-ferris-'+String(number).padStart(2,'0'))??null;
  }
  if(ride.id==='coaster'){
    const seat=scene.getObjectByName('seat-coaster-'+String(ride.seatIndex).padStart(2,'0'));
    const hasSeparateCars=Boolean(ridePacks.get('coaster')?.cars);
    for(let node=seat;node;node=node.parent){
      if(hasSeparateCars && node.name.startsWith('car-coaster-'))return node;
      if(node.name.startsWith('train-coaster-'))return node;
    }
  }
  return null;
}

export function applyRideScaleV5(data, world) {
  const wheel = data.rideDefs?.ferris;
  if (!wheel?.radialScaleV5) return data;
  const factor = wheel.radialScaleV5;
  const dock = wheel.seats[0].samples[0].position;
  // Each upright gondola keeps its original hip-to-hinge offset. Expanding
  // the hip orbit about its lowest point raises the axle while fixing the dock.
  const seats = wheel.seats.map(seat => ({...seat, samples: seat.samples.map(frame => {
    const dx = (frame.position.x - dock.x) * (factor - 1);
    const dy = (frame.position.y - dock.y) * (factor - 1);
    const move = p => ({...p, x:p.x + dx, y:p.y + dy});
    return {...frame, position:move(frame.position), eye:move(frame.eye), foot:move(frame.foot)};
  })}));
  const bottomLight = world.practicals?.lightMarkers?.find(light => light.id === 'fixture-ferris-cabin-0');
  for (const key of ['practicals', 'corrections']) {
    const layout = world[key];
    if (!layout?.lightMarkers) continue;
    const lightMarkers = layout.lightMarkers.map(light => {
      const anchor = light.binding;
      if (anchor?.ride !== 'ferris') return light;
      const p = light.position;
      let dx, dy, binding = anchor;
      if (anchor.node === 'rotor') {
        const local = anchor.localPosition;
        binding = {...anchor, localPosition:{...local, x:local.x * factor, y:local.y * factor}};
        if (anchor.localNative) binding.localNative = [anchor.localNative[0]*factor, anchor.localNative[1], anchor.localNative[2]*factor];
        const mountScale = world.parkScope?.rideOffsets?.ferris?.scale ?? wheel.radialInstallScale;
        dx = local.x * mountScale * (factor - 1);
        dy = (local.y + wheel.sourceHingeRadius) * mountScale * (factor - 1);
      } else if (bottomLight && anchor.node.startsWith('Ferris_cabin_body')) {
        dx = (p.x - bottomLight.position.x) * (factor - 1);
        dy = (p.y - bottomLight.position.y) * (factor - 1);
      } else return light;
      return {...light, binding, position:{...p,x:p.x+dx,y:p.y+dy},
        game:[p.x+dx,p.y+dy,p.z], native:[p.x+dx,-p.z,p.y+dy]};
    });
    world[key] = {...layout, lightMarkers};
  }
  // The inherited exit route simply retraces the entrance to the ticket host.
  // Follow the thirteen real treads down, then use the clear eastern aisle
  // to the authored exit marker instead of dropping the guest inside the host.
  const b=wheel.boarding;
  const exitPath=b.exitPath.slice(0,-1);
  const landing=exitPath.at(-1);
  // The eastern aisle climbs from the station paving onto the 8 m bank.
  // Read the support continuously from the last waypoint. A single query at
  // the old marker's 4 m elevation picks the paving under the embankment.
  const bankX=b.exit.x+.5*wheel.radialInstallScale;
  for(const end of [{x:bankX,z:landing.z},{x:bankX,z:b.exit.z+wheel.radialInstallScale},b.exit]){
    const from=exitPath.at(-1);
    const steps=Math.max(1,Math.ceil(Math.hypot(end.x-from.x,end.z-from.z)/.25));
    const samples=[from];
    for(let i=1;i<=steps;i++){
      const t=i/steps, p={x:from.x+(end.x-from.x)*t,z:from.z+(end.z-from.z)*t,y:samples.at(-1).y};
      p.y=getWorldSurface(p,data.environment)?.height??p.y;
      samples.push(p);
    }
    // Only bends and changes of grade need to travel over the wire.
    exitPath.push(...samples.slice(1).filter((p,i)=>i===steps-1||
      Math.abs(samples[i].y+samples[i+2].y-2*p.y)>.00001));
  }
  if(wheel.expandedBenches){
    const ferris={...wheel,seats:ferrisBenchSeats(seats[0]),boarding:ferrisBenchBoarding(b,exitPath,dock)};
    const rideDefs={...data.rideDefs,ferris};
    return {...data,rideDefs,environment:{...data.environment,rides:rideDefs}};
  }
  // The gondolas stay upright throughout the orbit. Their bench axes remain
  // parallel to world X; adding one passenger must not advance the door index.
  const rightOf = p => ({...p,x:p.x+FERRIS_BENCH_SEPARATION});
  const bench=seats[0];
  seats.push({id:'seat-ferris-00-right',index:FERRIS_CABINS,samples:bench.samples.map(frame=>({
    ...frame,position:rightOf(frame.position),foot:rightOf(frame.foot),eye:rightOf(frame.eye),
  }))});
  // Walk through the shared door before turning down the bench. Reverse only
  // that interior step on exit, then follow the verified stair and bank route.
  const rightAisle=rightOf(b.path.at(-1));
  const boarding={...b,boardableSeatIndices:[...b.boardableSeatIndices,FERRIS_CABINS],
    paths:{...b.paths,[FERRIS_CABINS]:[...b.path,rightAisle]},
    exit:exitPath.at(-1),exitPath,exitPaths:{...b.exitPaths,0:exitPath,[FERRIS_CABINS]:[rightAisle,...exitPath]}};
  const rideDefs = {...data.rideDefs, ferris:{...wheel,seats,boarding}};
  return {...data, rideDefs, environment:{...data.environment,rides:rideDefs}};
}
