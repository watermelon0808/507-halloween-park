"""Read-only Hagrid/cub artifact hygiene; retain normal source provenance."""
from pathlib import Path
import datetime,json

# The shared audit implementation only reads the component selected below.
# No-Face source, export, reports and images are not opened or rewritten.
ROOT=Path(__file__).resolve().parents[1]
source=(ROOT/'tools/audit-world-v1-noface-npc.py').read_text(encoding='utf-8')
source=source.replace("OUT=ROOT/'assets/production/world-v1/named-npcs/noface'", "OUT=ROOT/'assets/production/world-v1/named-npcs/hagrid'")
source=source.replace("ROOT/'.git/noface-reader-prose.txt'", "ROOT/'.git/hagrid-reader-prose.txt'")
source=source.replace('Only this new No-Face source/export, its 12 embedded textures', 'Only this new Hagrid/cub source/export, its 18 embedded textures')
exec(compile(source, str(Path(__file__)), 'exec'), {'__file__':str(Path(__file__))})
out=ROOT/'assets/production/world-v1/named-npcs/hagrid'
report=json.loads((out/'report.json').read_text(encoding='utf-8'))
render=json.loads((out/'render-index.json').read_text(encoding='utf-8'))
cpu=json.loads((out/'cpu-verification.json').read_text(encoding='utf-8'))
assert render['sourceSha256']==report['sourceSha256']==cpu['sourceSha256']
report.update(stage='authored-draft-source-and-export-reviewed-awaiting-runtime-review',actualBlenderRenders=render['images'],cpuVerification={'path':'cpu-verification.json','passed':cpu['passed'],'checks':len(cpu['checks'])},hygieneVerification='hygiene-verification.json',reviewedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),visualReview={'actuallyViewed':['contact-day.png','contact-night.png','interact-keyframes.png'],'findings':['Friendly broad body, organic nose/eyes/brows, long curly hair and beard are legible from front/profile/back.','Actual crown locks now sit outside the real scalp profiles; the first helmet-like cap and floating cropped coat triangles were corrected.','Continuous upper-to-forearm sleeve weights replace visibly separated armour bands.','Crouch/reach/recover sequence keeps ankles planted; independent cub remains on the floor.'],'limits':['Stylized fan character, not a photorealistic actor likeness.','Subtle source scalp surface remains visible between irregular curls in close-up.','Runtime lighting, player-to-mouth contact alignment and multiplayer experience still require main-engine review.'],'userApproved':False},visualApproval=False)
(out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
