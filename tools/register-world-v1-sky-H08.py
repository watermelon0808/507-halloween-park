"""Register the H08 engineering candidate without altering source/F/G packages."""
from pathlib import Path
import json,hashlib,copy

ROOT=Path(__file__).resolve().parents[1]
base=ROOT/'assets/production/world-v1/sky-world-H-08'
world_path=ROOT/'assets/world-v1/world.json'
sha=lambda b:hashlib.sha256(b).hexdigest()
read=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
write=lambda p,v:Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
world=read(world_path);layout=read(base/'layout.json');compression=read(ROOT/'output/world-v1-sky-stream-h-01-compression.json')
original_assets=copy.deepcopy(world['assets']);original_textures=copy.deepcopy(world.get('externalTextures',[]));cast_before=copy.deepcopy(world.get('paradeCast'))
before=sha(world_path.read_bytes())
ids={'sky-island-H-08','sky-landmark-H-08','sky-district-lod-H-08'}
assert {a['id']for a in compression['assets']}==ids
for row in compression['assets']:
 assert sha((ROOT/row['source']).read_bytes())==row['sourceSha256']
 assert sha((ROOT/row['url'].lstrip('/')).read_bytes())==row['sha256']
 old=next((a for a in world['assets']if a['id']==row['id']),None)
 entry={'id':row['id'],'url':row['url'],'bytes':row['bytes'],'sha256':row['sha256'],'kind':'distant-district'if'lod'in row['id']else'authored-sky-environment','authoringSource':layout['source'],'authoringSourceSha256':layout['sourceSha256'],'uncompressedRuntime':row['source'],'uncompressedRuntimeSha256':row['sourceSha256'],'compression':'EXT_meshopt_compression; NONE filters; no quantization','sourceImageBytesPreserved':True,'visualApproval':False}
 if old:assert old==entry,'Unexpected pre-existing H08 registration'
 else:world['assets'].append(entry)
textures={x['url']:x for x in original_textures}
for image in compression['externalTextures']:
 if image['url']in textures:assert textures[image['url']]==image
 else:world.setdefault('externalTextures',[]).append(image);textures[image['url']]=image
assert len(world['externalTextures'])==len(textures),'Duplicate texture URLs must be deduplicated before registration'

replacement=read(base/'legacy-visual-replacements.json')
disabled=['landmark-sky','sky-landmark-lod-g','sky-landmark-lod-g-02']
world['skyWorld']={
 'id':layout['id'],'source':layout['source'],'sourceSha256':layout['sourceSha256'],
 'bootstrapAssets':['sky-district-lod-H-08'],'nearAssets':['sky-island-H-08','sky-landmark-H-08'],
 'disabledAssetIds':disabled,'hiddenLegacyNodes':[{'assetId':'terrain-structures','nodes':replacement['nodes']}],
 'replaceLegacySkyEllipse':True,'sharedNodes':layout['sharedNodes'],'nightNodes':layout['nightNodes'],
 'lod':{**layout['lod'],'nearAssetIds':['sky-island-H-08','sky-landmark-H-08','sky'],'position':[100,100,-820]},
 'physicsHelper':'src/world-v1/sky-world-collision-h.js','physicsData':'src/world-v1/sky-shape-h-data.js',
 'sourceVisualReviewed':True,'sourceVisualAccepted':False,'userApproved':False,
 'notes':['Engineering candidate: three separated inverted peaks and actual support gaps.','Observed remaining art issues: cone-like regular crags, stretched vertical rock mapping, sparse skyline/operating street detail, and dark source preview night lighting.','Existing terminal rooms/stairs/visible decks and their baseline authored physics are retained. Do not register whole exact-solid bounds as ordinary AABBs.']}
world['distantLandmarks']=[x for x in world.get('distantLandmarks',[])if x.get('regionId')!='sky'and x.get('assetId')not in disabled]
world['park']['components']=['sky-landmark-H-08'if x=='landmark-sky'else x for x in world['park'].get('components',[])]
changed_refs=[]
def redirect(value,path):
 if isinstance(value,dict):
  for key,child in value.items():
   if key=='assetId'and child=='landmark-sky':value[key]='sky-landmark-H-08';changed_refs.append(path+[key])
   else:redirect(child,path+[key])
 elif isinstance(value,list):
  for i,child in enumerate(value):redirect(child,path+[i])
redirect(world,[])
for asset in layout['assets']:
 id=asset['id'];stream=next(a for a in compression['assets']if a['id']==id)
 # Preserve terminal room semantic metadata in the replacement near package.
 metadata=copy.deepcopy(world.get('landmark-sky',{}))if id=='sky-landmark-H-08'else{}
 metadata.update({'id':id,'source':layout['source'],'sourceSha256':layout['sourceSha256'],'runtime':stream['url'],'runtimeSha256':stream['sha256'],'bytes':stream['bytes'],'triangles':asset['triangles'],'drawCalls':asset['drawCalls'],'sharedNodes':[asset['rootNode']],'nightNodes':['WILD_SKY_NIGHT_ROOT']if id!='sky-island-H-08'else[],'userApproved':False,'sourceVisualReviewed':True,'sourceVisualAccepted':False})
 world[id]=metadata
for old in original_assets:assert next(x for x in world['assets']if x['id']==old['id'])==old
assert world['externalTextures'][:len(original_textures)]==original_textures
assert world.get('paradeCast')==cast_before
assert not any(x.get('regionId')=='sky'for x in world.get('distantLandmarks',[]))
temp=world_path.with_suffix('.json.H08-tmp');write(temp,world)
try:temp.replace(world_path)
except PermissionError:
 # Some Windows snapshots permit content writes but deny replacing the open
 # file handle. Do not change ACLs or overwrite a concurrent registry update.
 assert sha(world_path.read_bytes())==before,'World changed during registration'
 with world_path.open('wb')as f:f.write(temp.read_bytes())
report={'passed':True,'scope':'H08-only runtime registry and shared exact encoded images; scene/physics source untouched.','worldBeforeSha256':before,'worldAfterSha256':sha(world_path.read_bytes()),'priorAssetCount':len(original_assets),'assetCount':len(world['assets']),'priorExternalTextureCount':len(original_textures),'externalTextureCount':len(world['externalTextures']),'priorAssetRecordsPreserved':True,'priorExternalTextureRecordsPreserved':True,'paradeCastUnchanged':True,'redirectedRuntimeAssetRefs':changed_refs,'disabledAssetIds':disabled,'newAssets':[x for x in world['assets']if x['id']in ids],'sourceVisualAccepted':False}
write(ROOT/'output/sky-H-01/H08-runtime-registration.json',report)
print(json.dumps({k:report[k]for k in ['passed','priorAssetCount','assetCount','priorExternalTextureCount','externalTextureCount','paradeCastUnchanged']}))
