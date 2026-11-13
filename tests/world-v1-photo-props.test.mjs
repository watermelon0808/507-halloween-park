import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {validatePhotoProps,placePhotoProp,nearbyPhotoPropIds,syncPhotoPropVisibility} from '../src/world-v1/photo-props.js';

const world=()=>({assets:[{id:'user-photo-figure',url:'/assets/world-v1/user-photo/figure.glb'},{id:'user-photo-sofa',url:'/assets/world-v1/user-photo/sofa.glb'}],photoProps:{center:[40,4,-300],models:[{id:'user-photo-figure',url:'/assets/world-v1/user-photo/figure.glb',position:[41,4,-302],rotationY:1.2,scale:.03},{id:'user-photo-sofa',url:'/assets/world-v1/user-photo/sofa.glb',position:[40,4,-300],rotationY:-.3,scale:1.4}]}});

test('only the exact two user-photo ids receive configured root placement; child source transforms are retained',()=>{
 const data=world(),root=new THREE.Group(),child=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());child.position.set(1,2,3);root.add(child);validatePhotoProps(data);
 assert.equal(placePhotoProp(root,'user-photo-figure',data),true);assert.deepEqual(root.position.toArray(),[41,4,-302]);assert.equal(root.rotation.y,1.2);assert.deepEqual(root.scale.toArray(),[.03,.03,.03]);assert.deepEqual(child.position.toArray(),[1,2,3]);
 const ordinary=new THREE.Group();ordinary.position.set(3,5,7);assert.equal(placePhotoProp(ordinary,'common',data),false);assert.deepEqual(ordinary.position.toArray(),[3,5,7]);
});

test('nearby streaming is absent without metadata and begins only strictly inside 75 world metres',()=>{
 const data=world();assert.deepEqual(nearbyPhotoPropIds({},new THREE.Vector3()),[]);assert.deepEqual(nearbyPhotoPropIds(data,new THREE.Vector3(40,4,-80)),[]);assert.deepEqual(nearbyPhotoPropIds(data,new THREE.Vector3(115,4,-300)),[]);assert.deepEqual(nearbyPhotoPropIds(data,new THREE.Vector3(114.9,4,-300)),['user-photo-figure','user-photo-sofa']);assert.deepEqual(nearbyPhotoPropIds(data,new THREE.Vector3(40,80,-300)),[]);
});

test('invalid placement, duplicate ids and mismatched asset urls fail instead of silently loading the wrong model',()=>{
 validatePhotoProps({});for(const mutate of [w=>w.photoProps.center=[1,2],w=>w.photoProps.models[0].scale=0,w=>w.photoProps.models[0].position[0]=NaN,w=>w.photoProps.models[0].rotationY=Infinity,w=>w.photoProps.models[1].id='user-photo-figure',w=>w.photoProps.models[0].url='/wrong.glb',w=>w.photoProps.models.pop()]){const data=world();mutate(data);assert.throws(()=>validatePhotoProps(data));}
});

test('the seated figure and sofa appear together only after both exact packs are ready',()=>{
 const packs=new Map(),figure={scene:new THREE.Group()},sofa={scene:new THREE.Group()},common={scene:new THREE.Group()},state={near:false},data=world(),position=new THREE.Vector3(...data.photoProps.center);packs.set('common',common);packs.set('user-photo-figure',figure);
 assert.equal(syncPhotoPropVisibility(packs,data,position,state).visible,false);assert.equal(figure.scene.visible,false);assert.equal(common.scene.visible,true);
 packs.set('user-photo-sofa',sofa);assert.equal(syncPhotoPropVisibility(packs,data,position,state).visible,true);assert.equal(figure.scene.visible,true);assert.equal(sofa.scene.visible,true);assert.equal(common.scene.visible,true);
});

test('only photo props use 75m entry and 130m exit hysteresis, including completion after leaving the entry radius',()=>{
 const data=world(),state={near:false},packs=new Map(),figure={scene:new THREE.Group()},sofa={scene:new THREE.Group()},landmark={scene:new THREE.Group()};packs.set('common',landmark);
 const position=distance=>new THREE.Vector3(40+distance,4,-300),update=distance=>syncPhotoPropVisibility(packs,data,position(distance),state);
 update(74);assert.equal(state.near,true);assert.equal(state.visible,false);packs.set('user-photo-figure',figure);update(85);assert.equal(figure.scene.visible,false);packs.set('user-photo-sofa',sofa);update(85);assert.equal(state.visible,true);
 update(129.9);assert.equal(state.visible,true);update(130);assert.equal(state.visible,false);assert.equal(figure.scene.visible,false);assert.equal(sofa.scene.visible,false);assert.equal(landmark.scene.visible,true);
 update(100);assert.equal(state.visible,false);update(75);assert.equal(state.visible,false);update(74.9);assert.equal(state.visible,true);assert.equal(figure.scene.visible,true);assert.equal(sofa.scene.visible,true);
});
