const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const directory = path.join(os.homedir(), 'Desktop/507_VFX_001_REVIEW/兼容验证');
const record = JSON.parse(fs.readFileSync(path.join(directory, 'compat-实测记录.json'), 'utf8'));
const name = '11f-换装室内墙与门洞';
const on = record.records.find(r => r.name === name + '开');
const off = record.records.find(r => r.name === name + '关');
for (const key of ['camera', 'rotation', 'fov']) assert.deepEqual(on[key], off[key]);
const read = label => execFileSync('ffmpeg', ['-v','error','-i',path.join(directory,name+label+'.jpg'),
  '-f','rawvideo','-pix_fmt','rgb24','-'], { maxBuffer: 12 * 1024 * 1024 });
const a = read('关'), b = read('开');
const [width, height] = record.viewport;
assert.equal(a.length, width * height * 3);
assert.equal(b.length, a.length);
// Regions located in the full frame, measured as display-space sRGB byte differences.
const regions = [
  ['right-interior-wall', [1584,106,1824,446]],
  ['upper-left-interior-wall', [90,143,480,318]],
  ['exterior-visible-through-door', [1150,578,1380,643]],
];
const samples = regions.map(([id, [x0,y0,x1,y1]]) => {
  let sum = 0, count = 0;
  for(let y=y0; y<y1; y++) for(let x=x0; x<x1; x++) for(let i=0; i<3; i++){
    const offset=(y*width+x)*3+i;
    sum += Math.abs(a[offset]-b[offset]);
    count++;
  }
  return { id, pixelBounds:[x0,y0,x1,y1], meanRgb8Difference:Number((sum/count).toFixed(4)) };
});
const data = { method:'Same camera/FOV from real game screenshots; includes JPEG compression, moving light sources and effects.',
  source:record.origin, room:record.room, viewport:record.viewport, camera:on.camera, rotation:on.rotation, fov:on.fov,
  on:name+'开.jpg', off:name+'关.jpg', selection:on.volume, samples };
fs.writeFileSync(path.join(__dirname,'interior-occlusion.json'),JSON.stringify(data,null,2));
console.log(samples);
