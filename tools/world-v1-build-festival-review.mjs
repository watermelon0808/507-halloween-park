import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const output='assets/world-v1/festival-review';
const sources={
 festival:{source:'assets/production/world-v1/festival/editable.blend',report:'assets/production/world-v1/festival/report.json',label:'万圣节布景工程'},
 icons:{source:'assets/production/world-v1/icons/editable.blend',report:'assets/production/world-v1/icons/report.json',label:'八组地标模型工程'},
};
for(const[id,s]of Object.entries(sources)){
 s.data=JSON.parse(fs.readFileSync(s.report,'utf8'));
 s.sourceSha256=hash(fs.readFileSync(s.source));assert.equal(s.sourceSha256,s.data.sourceSha256,`${id} editable source changed after its render report`);
 const unique=new Set(s.data.rendered.map(r=>r.view+':'+(r.mode||(r.night?'night':'day'))));
 assert.equal(unique.size,s.data.rendered.length,`${id} duplicate render records`);
}
assert.equal(sources.festival.data.rendered.length,6);
assert.equal(sources.icons.data.rendered.length,22);
const descriptions=[
 ['festival','boulevard','主街万圣节布置','街景布置','在已有主街建筑中查看南瓜灯、节庆旗幡和悬挂装饰。此处是带建筑背景的布景渲染，没有合并本轮八组地标。'],
 ['festival','street-close','路边装饰近景','街景布置','近看南瓜、收获节道具与夜间幽灵布置。幽灵是氛围模型，其对话和战斗玩法尚未实现。'],
 ['festival','facade','建筑立面装饰','街景布置','查看店铺外墙、檐口与窗边的节庆装饰。场景中的基础建筑保留，立面精修仍需继续。'],
 ['icons','common','公共区 · 月蚀南瓜钟楼','独立地标','巨型镂空南瓜、钟面和月蚀纹章，作为公共游园区的集合与拍照地标。'],
 ['icons','sky','天空城 · 坠月星仪塔','独立地标','月牙、交叠星仪和悬挑支架形成高耸轮廓，区别于地面的街区建筑。'],
 ['icons','ocean','海洋世界 · 潮汐王座','独立地标','海冠、三叉戟、海珠和侵蚀石座，按海底空气穹顶的高度制作。'],
 ['icons','underground','地心城 · 锁魂熔炉','独立地标','镂空巨像、锻造铁链和烟囱组成地心地标；炉光从眼眶与口部透出。'],
 ['icons','forest','森林 · 鹿角噬影古树','独立地标','不对称曲枝、分叉树冠、弯曲盘根与树洞幽光，采用独立的森林轮廓。'],
 ['icons','academy','学院 · 黑月天书台','独立地标','曲面书页、分层书边、石质讲台与月牙，展示魔法学院的知识和仪式主题。'],
 ['icons','ancient','古都 · 百鬼照夜面楼','独立地标','双层瓦檐、兽面、角牙、纸灯和流苏，形成百鬼古都的戏台式地标。'],
 ['icons','anime','动漫城 · 裂界封印门','独立地标','碎裂悬环、斜切立柱与封印符号，呼应常驻结界城市的主题。'],
 ['icons','common-close','南瓜钟楼 · 雕刻近景','模型近景','检查南瓜外壳厚度、真实开孔、切缘和内部灯焰，不以黑色贴片代替孔洞。'],
 ['icons','academy-close','黑月天书 · 书页近景','模型近景','检查曲面页叠、装订、书封边缘与发光符文，观察模型近距离的细节。'],
 ['icons','ancient-close','百鬼面楼 · 面具近景','模型近景','检查凸起眉骨、鼻梁、独立牙齿、檐口和纸灯构件。'],
];
fs.mkdirSync(output,{recursive:true});const evidence=[];
const index={schemaVersion:1,title:'暮光乐园 · 万圣节布景与地标审阅',status:'Actual Blender renders; authored drafts; not final visual approval',sources:Object.entries(sources).map(([id,s])=>({id,label:s.label,sourceSha256:s.sourceSha256})),views:[]};
for(const[sourceId,id,name,group,description]of descriptions){
 const s=sources[sourceId],row={id:sourceId+'-'+id,name,group,kind:sourceId==='festival'?'contextual-scene':'isolated-model',description,context:sourceId==='festival'?'带建筑背景的实际 Blender 布景渲染':'独立模型的实际 Blender 渲染；底面与预览灯光用于检视模型，背景不是完整园区。',dimensions:{}};
 for(const mode of['day','night']){
  const render=s.data.rendered.find(r=>r.view===id&&(r.mode||(r.night?'night':'day'))===mode);assert(render,`Missing ${sourceId}/${id}/${mode}`);
  const bytes=fs.readFileSync(render.path);assert.equal(hash(bytes),render.sha256,`Render bytes changed: ${render.path}`);assert.equal(bytes.subarray(1,4).toString(),'PNG');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);assert(width>=1000&&height>=750);const target=`${output}/${sourceId}-${id}-${mode}.png`;
  fs.copyFileSync(render.path,target);assert.equal(hash(fs.readFileSync(target)),render.sha256,'Copy must be byte-identical');
  row[mode]='/'+target;row.dimensions[mode]={width,height};evidence.push({view:row.id,mode,source:render.path,target,sha256:render.sha256,width,height,byteIdentical:true});
 }
 assert.deepEqual(row.dimensions.day,row.dimensions.night,'Pair must use equal resolution');index.views.push(row);
}
assert.equal(index.views.length,14);assert.equal(evidence.length,28);
fs.writeFileSync(`${output}/index.json`,JSON.stringify(index,null,2)+'\n');
fs.writeFileSync('output/world-v1-festival-review-copy-verification.json',JSON.stringify({checkedAt:new Date().toISOString(),passed:true,scope:'Frozen editable-source hashes, reported actual PNG hashes, dimensions and byte-identical publication copies; not user visual approval',sources:Object.entries(sources).map(([id,s])=>({id,source:s.source,report:s.report,sourceSha256:s.sourceSha256})),views:index.views.length,images:evidence.length,copies:evidence,oldR4ReviewImagesModified:false,visualApproved:false},null,2)+'\n');
console.log(JSON.stringify({passed:true,views:index.views.length,images:evidence.length,index:`${output}/index.json`}));
