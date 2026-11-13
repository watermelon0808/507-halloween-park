import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output='assets/world-v1/park-review';
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const read=file=>fs.readFileSync(checkedPath(file));
const json=file=>JSON.parse(read(file));
function checkedPath(file){const absolute=path.resolve(root,file);assert.ok(absolute.startsWith(root+path.sep),'File must stay inside workspace');return absolute;}
const arrival=json('assets/production/world-v1/arrival-landmarks/index.json');
const civic=json('assets/production/world-v1/regional-landmarks-civic/index.json');
const wild=json('assets/production/world-v1/regional-landmarks-wild/staged-catalog.json');
const spirits=json('assets/production/world-v1/spirits-v1/index.json');
const sources=new Map(),copies=[];
function verifyModel(model){
 if(sources.has(model.id))return sources.get(model.id);
 const runtime=model.stagedRuntime;assert.ok(runtime&&model.source&&model.layout);
 assert.equal(hash(read(model.source)),model.sourceSha256,'Frozen Blender source changed: '+model.id);
 assert.equal(hash(read(runtime)),model.runtimeSha256,'Staged GLB changed: '+model.id);
 assert.equal(hash(read(model.layout)),model.layoutSha256,'Layout changed: '+model.id);
 const row={id:model.id,source:model.source,sourceSha256:model.sourceSha256,stagedRuntime:runtime,runtimeSha256:model.runtimeSha256,layout:model.layout,layoutSha256:model.layoutSha256};sources.set(model.id,row);return row;
}
function verifyImage(rendered,model,target){
 assert.ok(rendered,'Missing recorded Blender render');assert.equal(rendered.actualBlenderRender,true);
 const captureSource=rendered.captureSourceSha256??rendered.sourceSha256;
 assert.equal(captureSource,model.sourceSha256,'Render came from another source revision');
 const bytes=read(rendered.path);assert.equal(hash(bytes),rendered.sha256,'Render bytes changed: '+rendered.path);
 assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 if(rendered.width)assert.equal(width,rendered.width);if(rendered.height)assert.equal(height,rendered.height);
 assert.ok(width>=1280&&height>=720,'Expected an actual full-size review render');
 const record={source:rendered.path,target,bytes:bytes.length,sha256:rendered.sha256,captureSourceSha256:captureSource,sourceModelId:model.id,width,height,actualBlenderRender:true,byteIdentical:true,reviewLighting:rendered.reviewLighting??null};copies.push(record);return '/'+target;
}
const common=arrival.models[0];
const regions=new Map([...wild.assets,...civic.models].map(m=>[m.region??m.regionId,m]));
const definitions=[
 ['arrival-gate','迎宾月蚀城堡门廊','公共入口与湖畔',common,'gate',arrival.images,'双塔高拱与门外前庭，结合节庆幡、串灯、园图和换装室，查看抵达乐园的完整门面。'],
 ['arrival-lake','湖畔月蚀观景剧场','公共入口与湖畔',common,'lake',arrival.images,'架空观景回廊、月相冠顶与合照背景；水道从建筑下方穿过，两侧保留步行坡道。'],
 ['sky','天空城 · 跨云双翼空港','七大主题园区',regions.get('sky'),'overall',null,'高空双翼大厅与空港前庭，查看天空城的立体飞行入口。'],
 ['ocean','海洋世界 · 海底王冠神殿','七大主题园区',regions.get('ocean'),'hero',civic.images,'穹顶里的王冠石殿、贝壳曲面与珍珠灯，形成海底王国的公共地标。'],
 ['underground','地心迷城 · 黑曜熔心炉堡','七大主题园区',regions.get('underground'),'overall',null,'黑曜炉堡、熔心装置与矿车主题前庭，以厚重工业结构区分地下世界。'],
 ['forest','幻兽森林 · 鹿冠古树宫','七大主题园区',regions.get('forest'),'overall',null,'树根拱门、鹿冠与古树宫殿，查看森林里可穿行的立体建筑。'],
 ['academy','魔法学院 · 黑月列车城堡','七大主题园区',regions.get('academy'),'hero',civic.images,'列车抵达的高塔城堡与学院庭院，保留门廊、车站和探险的空间层次。'],
 ['ancient','百鬼古都 · 百鬼照夜楼','七大主题园区',regions.get('ancient'),'hero',civic.images,'层叠檐口与照夜楼的日夜气氛，作为百鬼古都的街区门面。'],
 ['anime','动漫主城 · 裂界悬街会馆','七大主题园区',regions.get('anime'),'overall',null,'悬街、错层屋檐与裂界入口，为可扩展的结界地图池提供常驻主城。'],
];
const views=definitions.map(([id,name,group,model,view,images,description])=>{
 assert.ok(model,'Missing source component: '+id);verifyModel(model);
 const rows=images??model.rendered;const selected=rows.filter(r=>r.view===view&&(!r.componentId||r.componentId===model.id));
 const row={id,name,group,description,actualBlenderRender:true,sourceModelId:model.id,sourceSha256:model.sourceSha256,dimensions:{},reviewLighting:{},context:'实际 Blender 建筑渲染，附加现有园区和地形作为背景；游戏灯光与实时效果另行验收。'};
 for(const mode of['day','night']){
  const matches=selected.filter(r=>r.mode===mode);assert.equal(matches.length,1,'Expected one source-matched '+id+'/'+mode);const rendered=matches[0];
  row[mode]=verifyImage(rendered,model,`${output}/${id}-${mode}.png`);const record=copies.at(-1);row.dimensions[mode]={width:record.width,height:record.height};row.reviewLighting[mode]=record.reviewLighting;
 }
 const dayFill=row.reviewLighting.day?.supplementalPhotographicAreaFillWatts,nightFill=row.reviewLighting.night?.supplementalPhotographicAreaFillWatts;
 if(dayFill!==undefined&&nightFill!==undefined)row.context+=` 审阅补光：白天 ${dayFill.toLocaleString('en-US')} W，夜晚 ${nightFill.toLocaleString('en-US')} W；这些补光不代表游戏实时照明。`;
 else row.context+=' 画面包含 Blender 审阅柔光，不能作为实时游戏照明的逐像素对照。';
 return row;
});
const spiritModel=spirits.models[0];verifyModel(spiritModel);assert.equal(spirits.images.length,1);
const spiritImage=spirits.images[0];assert.deepEqual(spiritImage.anglesDegrees,[0,42]);
const contact={name:'八类夜游幽灵模型',image:verifyImage(spiritImage,spiritModel,`${output}/spirits-contact-sheet.png`),description:'实际 Blender 模型审阅图：上排正面，下排 42° 侧面。展示八类原创三维轮廓、面具、灯笼与渐隐衣摆；飞行动画和巡游的游戏实景另行验收。',actualBlenderRender:true,sourceSha256:spiritModel.sourceSha256};
assert.equal(views.length,9);assert.equal(copies.length,19);assert.equal(new Set(copies.map(r=>r.target)).size,19);
// Validate the entire frozen set before touching publication copies.
fs.mkdirSync(checkedPath(output),{recursive:true});
for(const record of copies){fs.copyFileSync(checkedPath(record.source),checkedPath(record.target));assert.equal(hash(read(record.target)),record.sha256,'Publication copy changed bytes');}
const index={schemaVersion:1,title:'暮光乐园 · 九处建筑日夜审阅',status:'Actual source-matched Blender renders; game lighting and real-time effects reviewed separately; user approval pending',images:19,pairedImages:18,views,contact,sources:[...sources.values()],userApproved:false,gameScreenshotClaim:false};
fs.writeFileSync(checkedPath(output+'/index.json'),JSON.stringify(index,null,2)+'\n');
const report={passed:true,checkedAt:new Date().toISOString(),scope:'Frozen source/layout/staged GLB hashes, 18 paired native Blender PNGs and one spirit contact sheet, exact copied bytes; not user visual approval or game screenshot validation',views:9,pairedImages:18,contactSheets:1,copies,sources:index.sources,oldGalleriesModified:false,userApproved:false};
fs.writeFileSync(checkedPath('output/world-v1-park-review-copy-verification.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,views:9,images:19,index:output+'/index.json'}));
