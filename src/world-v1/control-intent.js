export const WORLD_SPRINT_CODE='KeyY';
export const WORLD_DESCEND_CODE='KeyT';

export function isWorldShortcut(event){
 return event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||event.isComposing||event.key==='Process'||
  ['Control','Alt','Meta','Shift','AltGraph'].includes(event.key);
}

// Space is a jump command on foot. Only flight/diving use held vertical input.
export function worldControlIntent(keys,mode='walk',blocked=false){
 if(blocked)return{forward:0,strafe:0,lift:0,sprint:false};
 return{forward:Number(keys.has('KeyW'))-Number(keys.has('KeyS')),strafe:Number(keys.has('KeyD'))-Number(keys.has('KeyA')),lift:mode==='fly'||mode==='dive'?Number(keys.has('Space'))-Number(keys.has(WORLD_DESCEND_CODE)):0,sprint:keys.has(WORLD_SPRINT_CODE)};
}
