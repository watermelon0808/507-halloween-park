import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const file='assets/world-v1/world.json',bytes=fs.readFileSync(file),world=JSON.parse(bytes);assert.equal(world.build,'20261114I');assert.ok(world['shop-books-h2']);
const profile={candelaScale:.4,dayCandelaScale:.4,diffusers:{H2_BOOKS_parchment_lamp:.65,H2_BOOKS_real_glowing_diffuser:.75,H2_BOOKS_backlit_ivory_letters:.5,H2_BOOKS_low_luminance_step_nosing:.35},reason:'Runtime close-up exposure calibration after actual indoor walking. Original Blender lamp markers/materials remain unchanged.'};
world['shop-books-h2'].lightingCalibration=profile;
const output=Buffer.from(JSON.stringify(world,null,2)+'\n');fs.writeFileSync(file,output);
const hash=b=>createHash('sha256').update(b).digest('hex');fs.writeFileSync('output/I-shop-lighting-calibration.json',JSON.stringify({before:hash(bytes),after:hash(output),profile,sourceModified:false,runtimeCloseupRetestPending:true},null,2)+'\n');console.log(JSON.stringify({asset:'shop-books-h2',profile}));
