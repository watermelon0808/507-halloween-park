import {getRideTransferState} from './ride-transfer-rules.js';

// Visual attachment follows an authored seat, not a line through the ride shell.
// The relocation between its platform and seat is covered by the safety fade.
export function getRidePassengerView(state,time){
  const transfer=getRideTransferState(state?.action,time),reserved=!!state?.rideId&&(!!state.seated||['boarding','waiting','running','exiting'].includes(state.rideState)||!!transfer);
  const leaveAttached=transfer?.kind==='ride-leave'&&(state.action.wasAttached??state.seated);
  const attached=reserved&&(!!state.seated||['waiting','running'].includes(state.rideState)||transfer?.kind==='ride-board'&&time>=state.action.effectAt||leaveAttached);
  return {reserved,attached,transfer,seatBlend:attached?(transfer?.seatBlend??1):0,standingOffset:attached ? .47*(1-(transfer?.seatBlend??1)) : 0};
}

export function retainRideActionUntilCommit(state,message){
  return message?.action===null&&message.reason==='complete'&&message.actionId===state?.action?.id
    &&['ride-board','ride-leave'].includes(state.action.kind)&&!!state.rideId
    &&['boarding','exiting'].includes(state.rideState);
}
