import test,{before,after} from 'node:test';
import {createParkArchitectureFixture,PARK_ARCHITECTURE_CHECKS} from '../tools/verify-world-v1-park-architecture.mjs';

let fixture;
before(async()=>{fixture=await createParkArchitectureFixture();});
after(async()=>{if(fixture)await fixture.app.close();});
for(const[name,check]of PARK_ARCHITECTURE_CHECKS)test('D park architecture: '+name,{timeout:90_000},async t=>{
 const evidence=await check(fixture);
 t.diagnostic(JSON.stringify(evidence));
});
