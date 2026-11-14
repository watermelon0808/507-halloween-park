import test from 'node:test';
import assert from 'node:assert/strict';
import {indoorGInteractionAt} from '../src/world-v1/indoor-games-g.js';

test('inside a walk-in room, an eligible workbench wins over optional greetings and exit',()=>{
 const room={id:'books',available:true,width:8,depth:8,yawNative:0,room:{x:0,y:4,z:0}};
 const p={position:{x:0,y:4,z:0},mode:'walk'},option=(op,x)=>({id:'indoor-g:books:'+op,roomId:'books',role:'indoor-game-g',position:{x,y:4,z:0},interactionRadius:2.4});
 const work=option('pick-1',1.5),exit=option('exit',.1),greet={id:'guest:luna',position:{x:.2,y:4,z:0},interactionRadius:3.2};
 assert.equal(indoorGInteractionAt([room],p,[greet,exit,work]),work);
 assert.equal(indoorGInteractionAt([room],p,[exit,greet]),null);
 assert.equal(indoorGInteractionAt([room],{...p,position:{x:0,y:7,z:0}},[work]),null);
 assert.equal(indoorGInteractionAt([room],{...p,mode:'fly'},[work]),null);
 assert.equal(indoorGInteractionAt([room],{...p,position:{x:4.01,y:4,z:0}},[work]),null);
 assert.equal(indoorGInteractionAt([{...room,available:false}],p,[work]),null);
 assert.equal(indoorGInteractionAt([room],p,[option('pick-0',2.401)]),null);
});
