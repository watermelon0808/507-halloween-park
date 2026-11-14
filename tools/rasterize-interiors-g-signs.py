"""Rasterize original Blender glyph triangles; no font substitution or AI image."""
from pathlib import Path
import json,sys,math
from PIL import Image,ImageDraw
p=Path(sys.argv[1]);data=json.loads(p.read_text(encoding='utf-8'));out=p.parent/'sign-atlases';out.mkdir(exist_ok=True);items=[]
for page in range(math.ceil(len(data)/16)):
 image=Image.new('RGBA',(4096,2048),(0,0,0,0));draw=ImageDraw.Draw(image)
 for n,row in enumerate(data[page*16:(page+1)*16]):
  col=n%2;line=n//2;lo=row['min'];hi=row['max'];span=[max(1e-5,hi[i]-lo[i])for i in range(2)];scale=min(1984/span[0],224/span[1]);cx=col*2048+1024;cy=line*256+128
  for tri in row['triangles']:draw.polygon([(cx+(v[0]-(hi[0]+lo[0])/2)*scale,cy-(v[1]-(hi[1]+lo[1])/2)*scale)for v in tri],fill=(241,227,196,255))
  # UV bounds correspond to the exact centered physical glyph rectangle.
  width=span[0]*scale/2;height=span[1]*scale/2;items.append({'name':row['name'],'page':page,'pixelRect':[(cx/2-width/2),(cy/2-height/2),(cx/2+width/2),(cy/2+height/2)],'imageSize':[2048,1024]})
 image=image.resize((2048,1024),Image.Resampling.LANCZOS);image.save(out/(f'g-actual-glyph-atlas-{page:02}.png'))
(p.parent/'sign-atlas-index.json').write_text(json.dumps({'items':items,'pages':math.ceil(len(data)/16),'method':'2x supersampled orthographic rasterization of original Blender font-mesh triangles; the editable 3D source glyphs are preserved.'},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
