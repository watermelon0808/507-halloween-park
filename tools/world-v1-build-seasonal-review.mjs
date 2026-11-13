import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const sourceDirectory='assets/production/world-v1/seasonal';
const output='assets/world-v1/seasonal-review';
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const reportPath=`${sourceDirectory}/report.json`,reportBytes=fs.readFileSync(reportPath),report=JSON.parse(reportBytes);
for(const[file,expected]of [[report.source,report.sourceSha256],[report.runtime,report.runtimeSha256]]){
 assert.equal(hash(fs.readFileSync(file)),expected,`Asset changed after the render report: ${file}`);
}
const views=[
 ['boulevard','主街 · 日夜总览','主街布景','查看同一条主街白天的彩旗、花篮与夜间的南瓜灯、幽灵和蝙蝠。建筑与街道作为本轮布景的背景。'],
 ['flower-close','沿街 · 花篮与售卖车','主街布景','近看编织花篮、花卉和售卖车，以及相应位置的万圣夜装饰。共享的街具与路面保持原位。'],
 ['landmark','公共区 · 昼夜地标','地标与区域布景','白天气球钟台与夜间南瓜钟楼的实际模型对照，检查外形、材质和装饰替换。'],
 ['underground','地心 · 熔炉模型检查','地标与区域布景','查看地心装置的白昼与万圣夜造型。本组为模型检查，已隐藏上覆地形以便观察结构和材质；游戏中的地形保持原样。'],
 ['forest','森林 · 祭坛布景','地标与区域布景','查看森林祭坛在白昼与万圣夜的装饰变化。固定结构沿用当前森林主题。'],
 ['ancient','古都 · 面楼布景','地标与区域布景','查看百鬼古都面楼的日夜装饰，保留古都建筑的檐口、纸灯和固定结构。'],
];
assert.equal(report.rendered.length,12,'Wait until all 12 final Blender renders are recorded');
const unique=new Set(report.rendered.map(r=>`${r.view}:${r.mode}`));assert.equal(unique.size,12,'Duplicate render records');
const records=[],rows=[];
for(const[id,name,group,description]of views){
 const isolated=id==='underground';
 const row={id,name,group,kind:isolated?'isolated-terrain-model-review':'contextual-dressing-review',description,context:isolated?'实际 Blender 模型检查图 · 上覆地形已隐藏，非完整世界或游戏截图。':'实际 Blender 布景渲染 · 只附加公共街区与地形背景，非完整世界或游戏截图。',actualBlenderRender:true,isolatedTerrainForGeometryReview:isolated,dimensions:{}};
 for(const mode of ['day','night']){
  const rendered=report.rendered.find(r=>r.view===id&&r.mode===mode);assert(rendered,`Missing final render: ${id}/${mode}`);
  assert.equal(rendered.actualBlenderRender,true,'Only actual Blender renders can be published');
  assert.equal(rendered.captureSourceSha256,report.sourceSha256,`Render must come from the frozen source: ${id}/${mode}`);
  assert.equal(rendered.isolatedTerrainForGeometryReview,isolated,`Unexpected terrain-review scope: ${id}/${mode}`);
  const source=path.resolve(rendered.path),expectedSource=path.resolve(sourceDirectory,`${id}-${mode}.png`);
  assert.equal(source,expectedSource,'Unexpected render source path');
  const bytes=fs.readFileSync(source);assert.equal(hash(bytes),rendered.sha256,`Render bytes changed: ${rendered.path}`);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Expected a PNG render');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);assert.equal(width,1400);assert.equal(height,900);
  const target=`${output}/${id}-${mode}.png`;
  row[mode]='/'+target;row.dimensions[mode]={width,height};
  records.push({view:id,mode,source:rendered.path,target,bytes:bytes.length,sha256:rendered.sha256,captureSourceSha256:rendered.captureSourceSha256,width,height,actualBlenderRender:true,isolatedTerrainForGeometryReview:isolated,byteIdentical:true});
 }
 rows.push(row);
}
// Validate the complete frozen set before publishing any copies.
fs.mkdirSync(output,{recursive:true});
for(const record of records){fs.copyFileSync(record.source,record.target);assert.equal(hash(fs.readFileSync(record.target)),record.sha256,'Publication copies must be byte-identical');}
const index={schemaVersion:1,title:'暮光乐园 · 白昼与万圣夜布景审阅',status:'Actual Blender renders; authored draft; visual approval pending',images:12,source:{path:report.source,sha256:report.sourceSha256,report:reportPath,reportSha256:hash(reportBytes)},runtime:{path:report.runtime,sha256:report.runtimeSha256},views:rows};
fs.writeFileSync(`${output}/index.json`,JSON.stringify(index,null,2)+'\n');
fs.writeFileSync('output/world-v1-seasonal-review-copy-verification.json',JSON.stringify({checkedAt:new Date().toISOString(),passed:true,scope:'Frozen Blender source/runtime hashes, all 12 recorded render hashes, PNG dimensions and byte-identical publication copies; not user visual approval or complete-world gameplay verification',source:index.source,runtime:index.runtime,views:rows.length,images:records.length,copies:records,oldFestivalReviewImagesModified:false,visualApproved:false},null,2)+'\n');
console.log(JSON.stringify({passed:true,views:rows.length,images:records.length,index:`${output}/index.json`}));
