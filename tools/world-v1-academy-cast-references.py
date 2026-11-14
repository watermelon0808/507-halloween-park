"""Read official fact-file galleries for modeling reference, never runtime art."""
from pathlib import Path
import urllib.request,re,json,html,concurrent.futures,hashlib,time
from PIL import Image,ImageOps,ImageDraw
ROOT=Path(__file__).resolve().parents[1];DEST=ROOT/'.git/academy-cast-references';DEST.mkdir(parents=True,exist_ok=True)
OUT=ROOT/'assets/production/world-v1/parade-cast-f/academy-cast';OUT.mkdir(parents=True,exist_ok=True)
slugs={'harry':'harry-potter','hermione':'hermione-granger','ron':'ron-weasley','dumbledore':'albus-dumbledore','mcgonagall':'minerva-mcgonagall','snape':'severus-snape','luna':'luna-lovegood','dobby':'dobby','nearly-headless-nick':'nearly-headless-nick','peeves':'peeves','dementor':'dementor','hedwig':'hedwig','buckbeak':'buckbeak','fawkes':'fawkes','mandrake':'mandrake'}
SELECT={'harry':'harry-potter_4_','dumbledore':'albus-dumbledore_4_','dobby':'Dobby_2_','nearly-headless-nick':'nearly-headless-nick_2_','hedwig':'hedwig_2_','fawkes':'phoenix_2_','mandrake':'mandrakes_2_'}
def fetch(url):
 for attempt in range(3):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=25)as r:return r.read()
  except Exception:
   if attempt==2:raise
   time.sleep(.25)
def row(item):
 id,slug=item;category='creatures'if id=='dementor'else'plants-and-potions'if id=='mandrake'else'characters-and-pets';url='https://www.harrypotter.com/fact-file/'+category+'/'+slug;page=fetch(url).decode();urls=list(dict.fromkeys(html.unescape(s).replace('\\u0026','&').split('?')[0]for s in re.findall(r'https://contentful\.harrypotter\.com/[^\s"<>\\]+',page)));matching=[s for s in urls if slug in s.split('/')[-1].lower()and not any(word in s.lower()for word in['cursed-child','logo','portrait-card'])]
 if not matching:matching=[s for s in urls if ('phoenix'if id=='fawkes'else id)in s.split('/')[-1].lower()]
 matching.sort(key=lambda s:(0 if '_1_'in s else 1,0 if s.lower().endswith(('.jpg','.png','.webp'))else 1,len(s)))
 if id in SELECT:matching.sort(key=lambda s:0 if SELECT[id]in s else 1)
 if not matching:raise RuntimeError('No actual official gallery image for '+id)
 image=matching[0]+'?w=900&q=85&fm=jpg';data=fetch(image);p=DEST/(id+'.jpg');p.write_bytes(data);return{'id':id,'page':url,'image':image,'allOfficialImageCandidates':matching,'referenceSha256':hashlib.sha256(data).hexdigest(),'reviewStatus':'Official gallery obtained; visual modeling comparison pending','localReviewOnly':True}
with concurrent.futures.ThreadPoolExecutor(max_workers=5)as pool:records=list(pool.map(row,slugs.items()))
board=Image.new('RGB',(1200,5*290),'#171b20');draw=ImageDraw.Draw(board)
for i,r in enumerate(records):
 im=Image.open(DEST/(r['id']+'.jpg')).convert('RGB');im=ImageOps.contain(im,(400,260));x=(i%3)*400;y=(i//3)*290;board.paste(im,(x+(400-im.width)//2,y));draw.text((x+12,y+264),r['id'],fill='white')
board.save(DEST/'official-review-board.jpg');(OUT/'reference-index.json').write_text(json.dumps({'records':records,'scope':'Official images viewed only to model original fan rendition meshes. No reference image is shipped in the runtime GLB.'},ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps([{'id':r['id'],'image':r['image']}for r in records],indent=2))
