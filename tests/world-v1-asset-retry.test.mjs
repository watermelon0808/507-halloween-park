import test from'node:test';import assert from'node:assert/strict';import{loadModelWithRetry}from'../src/world-v1/asset-retry.js';
test('an interrupted tunnel transfer retries the actual model URL and returns the successfully decoded GLB',async()=>{
 const calls=[],progress=()=>{},result={scene:{name:'native-model'}};const loader={async loadAsync(url,callback){calls.push([url,callback]);if(calls.length<3)throw new TypeError('Failed to fetch');return result;}};
 assert.equal(await loadModelWithRetry(loader,'/scene.glb?sha=actual',progress,{wait:async()=>{}}),result);assert.equal(calls.length,3);assert.equal(calls[1][0],'/scene.glb?sha=actual&transferRetry=1');assert.ok(calls.every(c=>c[1]===progress));
});
test('corrupt model data fails explicitly and repeated network failures have a hard three-attempt limit',async()=>{
 let calls=0;await assert.rejects(()=>loadModelWithRetry({async loadAsync(){calls++;throw Error('Invalid GLB magic');}},'/bad.glb',null,{wait:async()=>{}}),/magic/);assert.equal(calls,1);
 calls=0;await assert.rejects(()=>loadModelWithRetry({async loadAsync(){calls++;throw new TypeError('Failed to fetch');}},'/large.glb',null,{wait:async()=>{}}),/fetch/);assert.equal(calls,3);
});
