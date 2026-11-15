import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../dev/k3-native-moving-cast.cjs',import.meta.url),'utf8');
const begin=source.indexOf(' function summarizeCastObservations('),end=source.indexOf(' // K3-CAST-SUMMARY-END',begin);
const summarize=vm.runInNewContext('('+source.slice(begin,end).trim()+')');
const direction=yaw=>({x:-Math.sin(yaw),y:0,z:-Math.cos(yaw)});
const sample=(time,x,yaw,options={})=>({time,label:'moving',self:{mode:'walk',aimYaw:yaw,action:{id:'cast',effectAt:2,direction:direction(yaw)}},controls:{yaw},body:{position:[x,4,0]},renderedProjectiles:[],projectiles:[],...options});
const entry=started=>({label:'moving',actionId:'cast',started});

test('the actual native helper compares aim across the angular wrap without manufacturing a full revolution',()=>{
 const first=sample(1,0,Math.PI-.01);first.self.action.direction=direction(-Math.PI+.01);
 const result=summarize([first],[entry(first)])[0];
 assert.ok(Math.abs(result.actionDirectionVsSelfAimMaxRadians-.02)<1e-10);
 assert.equal(result.windupDisplayedTravelMeters,null);assert.equal(result.authoritativeProjectiles.length,0);
 assert.equal(result.renderSamplesWithSolidProjectileMeshes,0);
});

test('windup motion and turn use only preparation samples; authoritative projectile IDs remain separate from anonymous render roots',()=>{
 const a=sample(1,0,Math.PI-.02),b=sample(1.5,1,-Math.PI+.02),c=sample(2.2,100,1,{projectiles:[{id:'orb',actionId:'cast',element:'fire',direction:direction(1),startAt:2}],renderedProjectiles:[{meshes:4,effectivelyVisible:true}]});
 const result=summarize([a,b,c],[entry(a)])[0];
 assert.equal(result.windupDisplayedTravelMeters,1);assert.ok(Math.abs(result.windupControlTurnRadians-.04)<1e-10);
 assert.equal(result.authoritativeProjectiles.length,1);assert.equal(result.authoritativeProjectiles[0].actionId,'cast');assert.ok(Math.abs(result.authoritativeProjectiles[0].releaseYaw-1)<1e-10);
 assert.equal(result.renderSamplesWithSolidProjectileMeshes,1);assert.match(result.limit,/not an exact/);
});

test('missing action/aim/direction evidence remains unobserved instead of becoming a successful zero-error claim',()=>{
 const result=summarize([sample(1,0,0,{self:{action:null}})],[{label:'empty',actionId:'missing'}])[0];
 assert.equal(result.observedActionSamples,0);assert.equal(result.actionDirectionVsSelfAimMaxRadians,null);assert.equal(result.windupCaught,null);assert.equal(result.mode,null);
});

test('the diagnostic uses actual loopback UI and keyboard controls without replacing game input, time, actor or camera state',()=>{
 assert.match(source,/origin='http:\/\/127\.0\.0\.1:8797'/);assert.match(source,/room='K3_AIM_'/);
 assert.match(source,/#host-controls button\[data-host="night"\]/);assert.match(source,/for\(let i=0;i<4;i\+\+\)/);
 assert.match(source,/keyboard\.down\('ArrowRight'\)/);assert.match(source,/await active\(started\.self\.action\)/);
 assert.match(source,/n\.userData\?\.playerId===initial\.self\.id/);assert.match(source,/n\.getWorldQuaternion/);
 assert.doesNotMatch(source,/worldV1Review\.send\(|setCamera\(|page\.addInitScript\(|new WebSocket\(|self\.position\s*=|controls\.yaw\s*=|waitForTimeout\(/);
});
