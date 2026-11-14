import test from'node:test';import assert from'node:assert/strict';
import{LAKE_SHOW_CONTROL,createLakeShow,interactLakeShow,advanceLakeShow,publicLakeShow}from'../src/world-v1/lake-show.js';
test('water show starts at real hand contact, shares the same timeline and cancels a departed operator',()=>{
 const state=createLakeShow(),p={id:'a',mode:'walk',position:{...LAKE_SHOW_CONTROL},travelEpoch:0},players=new Map([[p.id,p]]),time=100;
 assert.equal(interactLakeShow(state,'lake-show:start',p,time).handled,true);advanceLakeShow(state,{time:100.2,players,night:true});assert.equal(publicLakeShow(state,100.2),null);
 advanceLakeShow(state,{time:p.action.effectAt+.01,players,night:true});const shared=publicLakeShow(state,101);assert.equal(shared.source,'shore-control');assert.ok(shared.startAt>101);assert.deepEqual(publicLakeShow(state,101),shared);
 advanceLakeShow(state,{time:101,players,night:false});assert.equal(state.show,null);
 p.action=null;interactLakeShow(state,'lake-show:start',p,200);p.travelEpoch++;advanceLakeShow(state,{time:201,players,night:true});assert.equal(state.show,null);assert.equal(state.pending,null);
});
test('night schedule and daytime visibility do not depend on frame rate or the viewer',()=>{
 const a=createLakeShow(),b=createLakeShow(),players=new Map();for(let t=0;t<=630;t+=.05)advanceLakeShow(a,{time:t,players,night:true});advanceLakeShow(b,{time:630,players,night:true});assert.deepEqual(publicLakeShow(a,630),publicLakeShow(b,630));advanceLakeShow(a,{time:631,players,night:false});assert.equal(publicLakeShow(a,631),null);
});
