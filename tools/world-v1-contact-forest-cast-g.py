"""Compose traceable QA contact sheets from this task's real Blender renders.

No synthetic image generation, retouching, source-image deletion or overwrite.
The sheet is a derived review aid, not final artwork or a game screenshot.
"""
from pathlib import Path
import argparse,json,hashlib
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--batch',required=True);P.add_argument('--pairs',action='store_true');args=P.parse_args()
folder=ROOT/'assets/production/world-v1/cast-detail-g'/args.batch
assert folder.name.startswith('forest-') and folder.is_relative_to(ROOT/'assets/production/world-v1/cast-detail-g')
layout=json.loads((folder/'layout.json').read_text(encoding='utf-8'))
records=json.loads((folder/'render-index.json').read_text(encoding='utf-8'))['records']
if args.pairs:
    ready=[]
    for character in layout['characters']:
        views={row['view']:row for row in records if row['id']==character['id'] and row['view'] in ['front','face'] and row['sourceSha256']==layout['sourceSha256']}
        if len(views)==2:ready.append((character,views))
    for start in range(0,len(ready),2):
        sheet=Image.new('RGB',(1536,1838),'#1c262d');draw=ImageDraw.Draw(sheet)
        for rowIndex,(character,views) in enumerate(ready[start:start+2]):
            for col,viewname in enumerate(['front','face']):
                view=views[viewname];file=ROOT/view['path'];assert hashlib.sha256(file.read_bytes()).hexdigest()==view['sha256']
                image=Image.open(file).convert('RGB');image.thumbnail((768,878));x=col*768;y=rowIndex*919+30;sheet.paste(image,(x+(768-image.width)//2,y));draw.text((x+6,y-23),character['id']+' / '+viewname+' / actual G source / pending original likeness',fill='white')
        target=folder/('pair-review-'+str(start//2+1)+'.png');sheet.save(target);print(target,flush=True)
    raise SystemExit(0)
for character in layout['characters']:
    views=[row for row in records if row['id']==character['id'] and row['view'] in ['front','back','side','face'] and row['sourceSha256']==layout['sourceSha256']]
    if len(views)<4:continue
    sheet=Image.new('RGB',(1600,1840),'#1c262d');draw=ImageDraw.Draw(sheet)
    for index,view in enumerate(sorted(views,key=lambda row:['front','back','side','face'].index(row['view']))):
        file=ROOT/view['path'];assert hashlib.sha256(file.read_bytes()).hexdigest()==view['sha256']
        image=Image.open(file).convert('RGB');image.thumbnail((788,870))
        x=(index%2)*800+6;y=(index//2)*920+34
        sheet.paste(image,(x+(788-image.width)//2,y));draw.text((x,y-24),character['id']+' / '+view['view']+' / actual G source / '+str(view.get('width',image.width))+'px',fill='white')
    draw.text((10,1823),'Source SHA '+layout['sourceSha256']+'; candidate, not original-likeness or user approval',fill='white')
    sheet.save(folder/(character['id']+'-review-sheet.png'))
    print(character['id'],flush=True)
