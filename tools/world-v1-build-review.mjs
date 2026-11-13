import fs from 'node:fs';
import crypto from 'node:crypto';
const dir='assets/production/world-v1/master',report=JSON.parse(fs.readFileSync(process.argv[2]||`${dir}/lighting-r4-report.json`,'utf8'));
if(!report.gpuRenderPerformed||report.rendered.length!==20)throw new Error('Final twenty actual renders are not complete');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const views=[
 ['entrance','公共入口','铁艺门楼、售票亭与主街轴线。入口和主街的建筑、铺装、植物仍需继续统一精修。'],
 ['park-lake','月蚀湖畔','湖河、桥梁与摩天轮上下客区域。夜景采用真实灯具与冷暖照明；水岸布景仍处于制作阶段。'],
 ['overview','连续世界总览','共享入口与地面环路连接七区及湖河水系。可观察整体空间，空地密度与远景层次仍需完善。'],
 ['sky','坠月天域','空中飞行港与观星平台样板，包含石刃和风环。目前尚缺完整城市建筑密度。'],
 ['ocean','沉冠海国','空气穹顶包裹的海底王城与古殿。冷海色和暖灯引导城内步行，外围海域另供游泳探索。'],
 ['underground','灰烬深城','地下矿站、断层与工坊，使用矿灯与炉火区分路径和机械节点。'],
 ['forest','噬影密林','扭干树林、树根通道与林冠栈道。树冠形态、近景生态与追逐内容仍需继续深化。'],
 ['academy','黑月学院','车站、城堡和魔法教学区域。学院生活场景与完整魁地奇玩法仍在后续制作范围。'],
 ['ancient','灯尽古都','牌坊、瓦檐、水街与戏台，以纸灯暖色引路；巡游、身份推理与更丰富的街巷内容尚待完成。'],
 ['anime','结界之都','都市立面、车站与道场样板。常驻城市和独立地图池的完整玩法仍需继续迁移。'],
];
fs.mkdirSync('assets/world-v1/review',{recursive:true});const manifest={schemaVersion:1,status:'Actual Blender production review; not approved final art',source:report.source,sourceSha256:report.sourceSha256,views:[]};
for(const[id,name,description]of views){const row={id,name,description};for(const mode of ['day','night']){const r=report.rendered.find(r=>r.view===id&&r.night===(mode==='night'));if(!r)throw new Error('Missing image '+id+mode);const b=fs.readFileSync(r.path);if(hash(b)!==r.sha256||b.readUInt32BE(16)!==1600||b.readUInt32BE(20)!==900)throw new Error('Image changed or wrong size: '+r.path);const target=`assets/world-v1/review/${id}-${mode}.png`;fs.copyFileSync(r.path,target);row[mode]='/'+target;}manifest.views.push(row);}
fs.writeFileSync('assets/world-v1/review/index.json',JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify({views:manifest.views.length,images:20,source:report.source,sha256:report.sourceSha256}));
