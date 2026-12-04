import {createWorldAction,worldDistance} from './game-rules.js';
export const LAKE_SHOW_CONTROL={x:150,y:8.025,z:-331.8};
export const LAKE_SHOW_ORIGIN=Object.freeze({x:0,y:.12,z:-365});
export function lakeNightFireworks(time,position){
 const duration=48,startAt=Math.floor(time/duration)*duration;
 return {id:'lake-night:'+startAt,startAt,duration,span:188,seed:'moon-lake:'+startAt,position,continuous:true};
}
export function createLakeShow(){return{show:null,pending:null,lastAutomaticSlot:null,serial:0};}
export function publicLakeShow(state,time){const s=state.show;return s&&time<s.startAt+s.duration?{...s}:null;}
export function interactLakeShow(state,id,player,time){
 if(id!=='lake-show:start')return{handled:false};
 if(player.mode!=='walk'||player.ride||player.giantUntil>time||worldDistance(player.position,LAKE_SHOW_CONTROL)>3)return{handled:true,error:'请走到东岸水幕台的铜制开场器旁。'};
 if(player.action&&time<player.action.endAt)return{handled:true,error:'请先完成手上的动作。'};
 if(state.pending||publicLakeShow(state,time))return{handled:true,notice:'水幕正在演出，可在东岸或湖心台观看。'};
 player.action=createWorldAction('contact',time,{windup:.35,active:.35,recovery:.4},{id:player.id+':lake-show:'+time,actorId:player.id,activityId:'lake-waterstage',origin:{...player.position},target:{...LAKE_SHOW_CONTROL,y:9.26}});
 state.pending={playerId:player.id,actionId:player.action.id,epoch:player.travelEpoch??0,effectAt:player.action.effectAt};
 return{handled:true,event:{type:'action',playerId:player.id,action:player.action},notice:'抬手启动铜制开场器；接触后水幕会缓缓升起。'};
}
export function advanceLakeShow(state,{time,players,night,continuous=false}={}){
 const events=[];
 if(!night){state.show=null;state.pending=null;return events;}
 if(continuous){
  const startAt=Math.floor(time/540)*540;
  if(!state.show||state.show.startAt!==startAt)state.show={id:'lake-night-water:'+startAt,startAt,duration:540,origin:{...LAKE_SHOW_ORIGIN},source:'all-night'};
  return events;
 }
 if(state.show&&time>=state.show.startAt+state.show.duration)state.show=null;
 const pending=state.pending;
 if(pending){const p=players.get(pending.playerId);if(!p||(p.travelEpoch??0)!==pending.epoch||p.action?.id!==pending.actionId||worldDistance(p.position,LAKE_SHOW_CONTROL)>3)state.pending=null;else if(time>=pending.effectAt){state.show={id:'lake-manual:'+ ++state.serial,startAt:time+2,duration:72,origin:{...LAKE_SHOW_ORIGIN},source:'shore-control'};state.pending=null;events.push({type:'notice',message:'月幕水庭即将开场，南岸码头与湖心台视野最佳。'});}}
 const slot=Math.floor(time/600),startAt=slot*600+20;
 if(state.lastAutomaticSlot!==slot&&time>=startAt&&time<startAt+72&&!state.show&&!state.pending){state.lastAutomaticSlot=slot;state.show={id:'lake-auto:'+slot,startAt,duration:72,origin:{...LAKE_SHOW_ORIGIN},source:'scheduled'};}
 return events;
}
