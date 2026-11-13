import fs from 'node:fs/promises';
const root=new URL('../',import.meta.url),read=async p=>JSON.parse(await fs.readFile(new URL(p,root),'utf8')),manifest=await read('assets/production/manifest.json');
manifest.version='0.16.0';manifest.updatedOn='2026-11-12';manifest.releaseState='staged-for-playtest';manifest.userApproved=false;
manifest.policy.future='七区与两池已有可完成的代表流程与独立见闻。正式20角色、自定义换装、更多建筑内容和完整候乘通路仍有后续工作；先完成地图内容验收，再逐区确认新美术。当前公开操作修正版为0.15.2，0.16含两池功能派生包正在最终验收。';
for(const a of manifest.assets){
  for(const id of ['trial','expedition']){
    const old=`assets/production/seven-zones-v3/${id}/${id}.blend`,next=`assets/production/pool-content-v4/${id}/${id}.blend`;
    if(!a.sourceFiles?.includes(old))continue;
    a.legacySourceFiles=[...new Set([...(a.legacySourceFiles||[]),old])];a.sourceFiles=a.sourceFiles.map(p=>p===old?next:p);
    a.sourceReports=(a.sourceReports||[]).map(p=>p===`assets/production/seven-zones-v3/${id}/report.json`?`assets/production/pool-content-v4/${id}/report.json`:p);
    a.stagedRuntimeFiles=(a.stagedRuntimeFiles||[]).map(p=>p===`assets/production/seven-zones-v3/runtime/${id}.glb`?`assets/production/pool-content-v4/runtime/${id}.glb`:p);
    a.verificationFiles=[...new Set([...(a.verificationFiles||[]),'output/pool-content-v4-verification.json','output/zone16-primary-browser-verification.json'])];
    a.reviewBatch='pool-content-v4';a.styleReview='pending';a.userApproved=false;a.stage='integrated-under-review';a.integrationStatus='Blender功能派生包已在独立浏览器验证；新美术仍待按区域确认。';
    if(a.id==='map-pool:'+id){a.name=id==='trial'?'镜廊显影与校准试炼地图总成':'荒垣双印考古远征地图总成';a.currentRepresentation='blender-authored-v3-scene-with-v4-functional-mechanisms';a.functionalMechanisms=(await read(`assets/production/pool-content-v4/${id}/report.json`)).newTemplates;}
  }
}
manifest.productionBatches.push({id:'pool-content-v4',status:'browser-verified-under-review',userApproved:false,sourceParent:'seven-zones-v3',scope:'two full derived pool scenes, eight functional templates, original architecture/ecology/discovery pivots preserved',reports:['assets/production/pool-content-v4/trial/report.json','assets/production/pool-content-v4/expedition/report.json'],verification:['output/pool-content-v4-verification.json','output/zone16-primary-browser-verification.json']});
Object.assign(manifest.runtimeIntegration,{gameIntegrated:true,published:false,previousPublicVersion:'0.15.2',sourceGeneration:'seven-zones-v3 plus pool-content-v4 functional derivatives'});
manifest.workflow={contentBeforeNextArtReview:true,scopeDocument:'docs/全地图内容验收与美术确认.md',artApproval:'pending',existingPrototypeKeptPlayable:true};
await fs.writeFile(new URL('output/manifest16-staged.json',root),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify({version:manifest.version,assets:manifest.assets.length,userApproved:false,staged:true}));
