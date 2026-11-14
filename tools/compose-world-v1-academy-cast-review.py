"""Contact sheets combine actual existing source images; never concept renders."""
from PIL import Image,ImageDraw
from pathlib import Path
import json,math
BASE=Path(__file__).resolve().parents[1]/'assets/production/world-v1/parade-cast-f'
for batch,cols,w in [('academy-cast',5,250),('coco-coraline',3,350)]:
 p=BASE/batch;rows=json.loads((p/'layout.json').read_text(encoding='utf-8'))['characters']
 out=Image.new('RGB',(cols*w,math.ceil(len(rows)/cols)*(w+20)),'#20272d');draw=ImageDraw.Draw(out)
 for i,row in enumerate(rows):
  id=row['id'];x=(i%cols)*w;y=(i//cols)*(w+20)
  out.paste(Image.open(p/(id+'-source-review.png')).convert('RGB').resize((w,w)),(x,y))
  draw.text((x+10,y+w+1),id,fill='white')
 out.save(p/'review-contact-sheet.png')
