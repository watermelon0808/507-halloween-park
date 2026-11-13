"""Arrange the actual Blender PNGs without retouching or replacing their pixels."""
from pathlib import Path
import hashlib,json
from PIL import Image,ImageDraw,ImageFont
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[4]
report=json.loads((OUT/'report.json').read_text(encoding='utf-8'))
assert len(report['rendered'])==10
sha=lambda raw:hashlib.sha256(raw).hexdigest()
for item in report['rendered']:assert sha((ROOT/item['path']).read_bytes())==item['sha256']and item['captureSourceSha256']==report['sourceSha256']
font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',22)
for output,views,cols in [('character-contact-sheet.png',['front','side','back','face'],2),('animation-contact-sheet.png',['walk','greet','interact','celebrate','rest','parade'],3)]:
 rows=(len(views)+cols-1)//cols;sheet=Image.new('RGB',(720*cols,760*rows),(23,30,39));draw=ImageDraw.Draw(sheet)
 for i,view in enumerate(views):
  path=OUT/(('review-'if view in['front','side','back','face']else'pose-')+view+'.png');image=Image.open(path).convert('RGB');assert image.size==(720,720);x=i%cols*720;y=i//cols*760;sheet.paste(image,(x,y));draw.text((x+20,y+729),view+' / actual Blender render',font=font,fill=(229,223,211))
 path=OUT/output;sheet.save(path);report.setdefault('contactSheets',[]);report['contactSheets']=[x for x in report['contactSheets']if x.get('path')!=path.relative_to(ROOT).as_posix()];report['contactSheets'].append({'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path.read_bytes()),'captureSourceSha256':report['sourceSha256'],'actualBlenderRenderSources':True,'operation':'Unmodified original render pixels arranged with captions; no new image synthesis','width':sheet.width,'height':sheet.height})
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'contactSheets':len(report['contactSheets']),'rendered':len(report['rendered'])}))
