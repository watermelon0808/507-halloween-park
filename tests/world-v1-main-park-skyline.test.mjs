import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import {Scene, PerspectiveCamera} from 'three';
import {skyDragonPose} from '../src/world-v1/main-park-sky-dragon.js';
import {createParkNightMist} from '../src/world-v1/park-night-mist.js';

const folder = new URL('../assets/world-v1/',import.meta.url);
function model(name) {
  const bytes = fs.readFileSync(new URL(name,folder));
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  return {bytes,doc:JSON.parse(bytes.subarray(20,jsonEnd)),binary:bytes.subarray(jsonEnd+8)};
}
function stream(model,index) {
  const accessor=model.doc.accessors[index],view=model.doc.bufferViews[accessor.bufferView];
  const physical=view.extensions?.EXT_meshopt_compression??view;
  const start=physical.byteOffset??0;
  return model.binary.subarray(start,start+physical.byteLength);
}

test('the scenic cliffs are shallow with an irregular base while original town streams and shared images are preserved',()=>{
  const initial=model('sky-stream-h-01/sky-district-lod-H-08.glb');
  const next=model('main-park-skyline/isles.glb');
  const layout=JSON.parse(fs.readFileSync(new URL('main-park-skyline/layout.json',folder)));
  assert.equal(createHash('sha256').update(next.bytes).digest('hex'),layout.asset.sha256);
  assert.equal(layout.asset.bytes,next.bytes.length);
  assert.ok(next.bytes.length<initial.bytes.length);
  assert.deepEqual(next.doc.nodes,initial.doc.nodes);
  assert.deepEqual(next.doc.materials,initial.doc.materials);
  assert.deepEqual(next.doc.images,initial.doc.images);
  let rockBatches=0;
  for(const {mesh} of initial.doc.nodes.filter(n=>n.mesh!==undefined)) {
    const before=initial.doc.meshes[mesh].primitives[0],after=next.doc.meshes[mesh].primitives[0];
    assert.equal(next.doc.meshes[mesh].primitives.length,1);
    const material=next.doc.materials[after.material].name;
    if(['H_rock','H_fracture'].includes(material)){
      const bounds=next.doc.accessors[after.attributes.POSITION];
      assert.ok(bounds.min[1]>48 && bounds.max[1]>99);
      if(material==='H_rock'){
        const coords=stream(next,after.attributes.POSITION),low=[];
        for(let i=0;i<bounds.count;i++){
          const y=coords.readFloatLE(i*12+4);
          if(y<bounds.min[1]+6)low.push([coords.readFloatLE(i*12),coords.readFloatLE(i*12+8)]);
        }
        assert.ok(Math.max(...low.map(p=>p[0]))-Math.min(...low.map(p=>p[0]))>15);
      }
      rockBatches++;
    }else{
      assert.deepEqual(stream(next,after.indices),stream(initial,before.indices),material);
      for(const [key,idx] of Object.entries(before.attributes))assert.deepEqual(stream(next,after.attributes[key]),stream(initial,idx),material);
    }
  }
  assert.equal(rockBatches,2);
});

test('the playable skyline adds one model with paired wing pivots and an orbit outside player flight',()=>{
  const {asset,skyDragon}=JSON.parse(fs.readFileSync(new URL('main-park-skyline/dragon.layout.json',folder)));
  const dragon=model('main-park-skyline/sky-dragon.glb');
  assert.equal(dragon.bytes.length,asset.bytes);
  assert.equal(createHash('sha256').update(dragon.bytes).digest('hex'),asset.sha256);
  assert.deepEqual(dragon.doc.nodes.filter(node=>node.mesh===undefined).map(node=>node.name).sort(),
    ['DressingDragon','DressingDragonWingL','DressingDragonWingR']);
  const triangles=dragon.doc.meshes.flatMap(mesh=>mesh.primitives).reduce((count,primitive)=>count+dragon.doc.accessors[primitive.indices].count/3,0);
  assert.equal(triangles,skyDragon.triangles);
  assert.ok(skyDragon.center[1]-skyDragon.rise>140);
  assert.deepEqual(skyDragonPose(5,skyDragon,false),skyDragonPose(95,skyDragon,false));
  assert.notEqual(skyDragonPose(1,skyDragon,false).wing,skyDragonPose(2,skyDragon,false).wing);
  assert.deepEqual(skyDragonPose(1,skyDragon,true),skyDragonPose(2,skyDragon,true));
});

test('light lake mist survives daylight while night adds ground mist with the same four batches',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera();
  const mist=createParkNightMist({scene});
  const group=scene.getObjectByName('ParkNightMist');
  camera.position.set(39,6.3,-225);
  mist.update({camera,time:3,nightBlend:0,quality:'medium'});
  assert.ok(group.children.slice(0,3).every(layer=>layer.visible&&layer.count>0));
  const daylight=group.children[0].material.opacity;
  assert.equal(group.children[3].visible,false);
  mist.update({camera,time:3,nightBlend:1,quality:'medium'});
  assert.equal(group.children.length,4);
  assert.ok(group.children[3].visible&&group.children[3].count>0);
  assert.ok(group.children[0].material.opacity>daylight);
  mist.update({camera,time:3,nightBlend:1,enabled:false});
  assert.equal(group.visible,false);
  mist.dispose();
  assert.ok(!scene.getObjectByName('ParkNightMist'));
});
