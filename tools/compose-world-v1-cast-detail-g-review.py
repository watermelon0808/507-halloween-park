"""Contact sheets from actual current source images, never substitute references."""
from pathlib import Path
from PIL import Image,ImageDraw
import json,sys
ROOT=Path(__file__).resolve().parents[1]
for folder in sys.argv[1:]:
    base=ROOT/'assets/production/world-v1/cast-detail-g'/folder
    layout=json.loads((base/'layout.json').read_text(encoding='utf8'))
    for start in range(0,len(layout['characters']),4):
        rows=layout['characters'][start:start+4]
        sheet=Image.new('RGB',(1200,len(rows)*390+45),'#262a31')
        draw=ImageDraw.Draw(sheet)
        draw.text((12,12),folder+' | actual neutral-light source | AUTHOR REVISION, NOT USER ACCEPTED',fill='white')
        for j,row in enumerate(rows):
            for k,label in enumerate(['front','back','profile','face']):
                file=base/(row['id']+'-'+label+'.png')
                im=Image.open(file).convert('RGB');im.thumbnail((300,350))
                x=k*300+(300-im.width)//2;y=45+j*390
                sheet.paste(im,(x,y+26));draw.text((k*300+10,y+5),row['id']+' / '+label,fill='white')
        sheet.save(base/('source-sheet-'+str(start//4+1)+'.jpg'),quality=92)
        print(base.name,'sheet',start//4+1)
