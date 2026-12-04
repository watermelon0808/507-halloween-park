import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,Vector3} from 'three';
import {createGroundAbilityView,giantPresentationScale} from '../src/world-v1/ground-ability-view.js';
import {WORLD_GIANT} from '../src/world-v1/game-rules.js';

test('giant grows from the accepted start and eases out at its original expiry',()=>{
 const expiry=40,start=expiry-WORLD_GIANT.duration;
 assert.equal(giantPresentationScale(start-.2,expiry),1);
 assert.ok(giantPresentationScale(start+.2,expiry)>1&&giantPresentationScale(start+.2,expiry)<3);
 assert.equal(giantPresentationScale(start+1,expiry),3);
 assert.ok(giantPresentationScale(expiry+.3,expiry)>1&&giantPresentationScale(expiry+.3,expiry)<3);
 assert.equal(giantPresentationScale(expiry+.8,expiry),1);
});
test('a landing cue uses the actual ground contact and respects reduced motion',()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),v=createGroundAbilityView(scene);
 const action={kind:'broom-land',groundContact:false,effectAt:12,target:new Vector3(3,4,5)};
 const actors=new Map([['player',{frame:{p:{action}}}]]),root=scene.getObjectByName('ground-ability-accents');
 v.update(actors,12.2,camera,800,false);assert.equal(root.visible,false);
 action.groundContact=true;v.update(actors,12.2,camera,800,false);
 assert.ok(root.visible);assert.deepEqual(root.children[0].position.toArray(),[3,4,5]);
 v.update(actors,12.2,camera,800,true);assert.equal(root.visible,false);
 v.dispose();assert.equal(scene.children.length,0);
});
