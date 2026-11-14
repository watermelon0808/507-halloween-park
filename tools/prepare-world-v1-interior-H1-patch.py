"""Prepare a lossless H1 registry patch without writing the frozen H world."""
from pathlib import Path
import json,hashlib

ROOT=Path(__file__).resolve().parents[1]
read=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
world_path=ROOT/'assets/world-v1/world.json';world_sha=sha(world_path);world=read(world_path)
compression_path=ROOT/'output/world-v1-interior-stream-h1-01-compression.json';compression=read(compression_path)
out=ROOT/'output/interior-H1';out.mkdir(exist_ok=True)
existing={x['url']:x for x in world.get('externalTextures',[])};assert len(existing)==len(world.get('externalTextures',[]))
merged=dict(existing);added=[]
for image in compression['externalTextures']:
 assert sha(ROOT/image['url'].lstrip('/'))==image['sha256']
 if image['url']in merged:assert merged[image['url']]==image
 else:merged[image['url']]=image;added.append(image)
replacements=[];asset_stats=[]
for record in compression['assets']:
 old=next(x for x in world['assets']if x['id']==record['id']);assert old['sha256']==record['sourceSha256'];assert old['bytes']==record['sourceBytes']
 assert sha(ROOT/record['source'])==record['sourceSha256'];assert sha(ROOT/record['url'].lstrip('/'))==record['sha256']
 asset={**old,'url':record['url'],'sha256':record['sha256'],'bytes':record['bytes'],'deliverySource':record['source'],'deliveryTransform':'byte-verified-lossless-meshopt-and-shared-original-image-files'}
 replacements.append({'id':record['id'],'expectedOldUrl':old['url'],'expectedOldSha256':old['sha256'],'expectedNewSha256':record['sha256'],'asset':asset})
 raw=ROOT/record['source'];raw_gzip=raw.with_suffix('.glb.gz')
 asset_stats.append({'id':record['id'],'originalBytes':record['sourceBytes'],'originalGzipBytes':raw_gzip.stat().st_size if raw_gzip.exists()else None,'runtimeBytes':record['bytes'],'runtimeGzipBytes':record['gzipBytes'],'runtimeSha256':record['sha256']})
textures={x['sha256']:x for x in compression['externalTextures']};prior_shas={x['sha256']for x in existing.values()};common=next(x for x in compression['assets']if x['id']=='interiors-g-common');common_images={x['sourceEncodedSha256']for x in common['externalImages']};new_common=common_images-prior_shas;old_common=next(x['originalGzipBytes']for x in asset_stats if x['id']=='interiors-g-common')
incremental=common['gzipBytes']+sum(textures[x]['bytes']for x in new_common);standalone=common['gzipBytes']+sum(textures[x]['bytes']for x in common_images)
budget={'common':{'originalGzipBytes':old_common,'runtimeGzipBytes':common['gzipBytes'],'uniqueEncodedImages':len(common_images),'uniqueEncodedImageBytes':sum(textures[x]['bytes']for x in common_images),'newToHImages':len(new_common),'newToHImageBytes':sum(textures[x]['bytes']for x in new_common),'incrementalBytesAssumingPriorHSharedImagesCached':incremental,'incrementalSavedBytes':old_common-incremental,'incrementalSavedPercent':round((old_common-incremental)/old_common*100,3),'standaloneColdBytesWithAllImagesUncached':standalone,'standaloneColdSavedBytes':old_common-standalone,'scope':'Exact file-byte budget, not measured HAR/Cloudflare timing. Shared images are already PNG/JPEG; no extra gzip reduction assumed.'},'all8':{'originalBytes':sum(x['originalBytes']for x in asset_stats),'originalGzipBytes':sum(x['originalGzipBytes']for x in asset_stats),'runtimeBytes':sum(x['runtimeBytes']for x in asset_stats),'runtimeGzipBytes':sum(x['runtimeGzipBytes']for x in asset_stats),'uniqueEncodedImages':len(textures),'newToHImages':len(added),'newToHImageBytes':sum(x['bytes']for x in added)},'warnings':['Common alone with every shared image uncached is slightly larger than its old gzip GLB; do not claim an81% cold total saving.','The GLB becomes smaller and exact image caching/reuse improves shared-world totals. It does not prove the CF693-second startup is solved.']}
patch={'schemaVersion':1,'id':'interior-stream-h1-01','status':'candidate; root registration and native browser load pending','baseWorldSha256':world_sha,'worldFileWasNotWritten':True,'assetReplacements':replacements,'expectedAssetIds':[x['id']for x in replacements],'externalTextures':list(merged.values()),'newExternalTextures':added,'preserveOriginalSourceAndPhysics':True,'quantization':False,'compressionReport':'output/world-v1-interior-stream-h1-01-compression.json','transferBudget':budget}
(out/'merge-patch.json').write_text(json.dumps(patch,ensure_ascii=False,indent=2)+'\n',encoding='utf8');(out/'transfer-budget.json').write_text(json.dumps(budget,indent=2)+'\n',encoding='utf8')
assert sha(world_path)==world_sha,'Frozen H world changed during preparation'
print(json.dumps({'patch':'output/interior-H1/merge-patch.json','baseTextures':len(existing),'mergedTextures':len(merged),'newTextures':len(added),'commonIncrementalSavedBytes':old_common-incremental,'commonStandaloneColdSavedBytes':old_common-standalone,'worldUnchanged':True}))
