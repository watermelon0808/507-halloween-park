// Space is a jump command on foot. Only flight/diving use held vertical input.
export function worldControlIntent(keys,mode='walk',blocked=false){
 if(blocked)return{forward:0,strafe:0,lift:0,sprint:false};
 return{forward:Number(keys.has('KeyW'))-Number(keys.has('KeyS')),strafe:Number(keys.has('KeyD'))-Number(keys.has('KeyA')),lift:mode==='fly'||mode==='dive'?Number(keys.has('Space'))-Number(keys.has('ControlLeft')||keys.has('ControlRight')||keys.has('KeyT')):0,sprint:keys.has('ShiftLeft')||keys.has('ShiftRight')};
}
