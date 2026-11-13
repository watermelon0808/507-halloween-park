"""Read the frozen corrected source and include its original motion knots."""
import bpy,sys,json,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_common_support import ride_contract
OUT=ROOT/'assets/production/world-v1/common/coaster-motion-r2';build=json.loads((OUT/'build-report.json').read_text(encoding='utf-8'));source=ROOT/build['source']
def sha(p):
 with p.open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert Path(bpy.data.filepath).resolve()==source.resolve();assert sha(source)==build['sourceSha256']
contract=ride_contract({'coaster':bpy.data.objects['ride-coaster']});contract['source']=build['source'];contract['sourceSha256']=build['sourceSha256']
(OUT/'native-seat-poses.json').write_text(json.dumps(contract,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
assert sha(source)==build['sourceSha256'];print('COASTER_KNOT_SAMPLES '+json.dumps(contract['rides']['coaster']['sampling']),flush=True)
