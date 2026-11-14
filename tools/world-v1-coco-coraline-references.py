"""Local review-only references; original fan meshes ship without these pixels."""
from pathlib import Path
import urllib.request,json,hashlib,concurrent.futures
from PIL import Image,ImageOps,ImageDraw
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/parade-cast-f/coco-coraline';OUT.mkdir(parents=True,exist_ok=True);CACHE=ROOT/'.git/coco-coraline-references';CACHE.mkdir(parents=True,exist_ok=True)
P='https://images.squarespace-cdn.com/content/v1/60241cb68df65b530cd84d95/'
GROUP='https://media.entertainmentearth.com/assets/images/971cf1f8f4d847e18d167739366ee17dlg.jpg'
ROWS=[('imelda','https://www.pixar.com/coco',P+'99080269-e32e-42e4-863e-86f3b2b152f1/6.jpg','Original studio character portrait'),('dante','https://www.pixar.com/coco',P+'9ca92d10-400a-4299-b2b7-3f26e2c90122/3.jpg','Original studio character portrait'),('pepita','https://www.pixar.com/coco',P+'a54576e0-15a7-422f-b9d9-c4fcae5da1b8/7.jpg','Original studio character portrait'),('ernesto','https://www.pixar.com/coco',P+'28d51038-234d-4f3c-ad99-7d5a788531a1/7.jpg','Original studio character portrait'),('mama-coco','https://www.pixar.com/coco',P+'6325f585-ab75-446e-831d-dd82f1041943/4.jpg','Original studio character portrait'),('coraline','https://shop.laika.com/products/coraline-collectible-figurine','https://shop.laika.com/cdn/shop/files/Coraline_Collectible_Figure_COR-DF-365_Primary.jpg?v=1752006037&width=1000','Official studio figure visual reference; not a runtime mesh'),('other-mother','https://shop.laika.com/products/other-mother-bobblehead','https://shop.laika.com/cdn/shop/files/COR-DF-282_Other_Mother_Bobblehead_Primary.jpg?v=1712863981&width=1000','Official studio figure visual reference; original friendly form'),('wybie','https://www.entertainmentearth.com/product/coraline-best-of-pvc-figure-3pack/nc49567',GROUP,'Licensed NECA product photo shown by retailer; costume reference alongside original studio/distributor identity information'),('coraline-cat','https://www.entertainmentearth.com/product/coraline-best-of-pvc-figure-3pack/nc49567',GROUP,'Licensed NECA product photo shown by retailer; not mislabelled as a studio film still')]
ROWS[-2]=('wybie','https://funko.com/de/pop-wybie-lovat/81169.html','https://funko.com/dw/image/v2/BGTS_PRD/on/demandware.static/-/Sites-funko-master-catalog/default/dw167ae2fe/images/funko/upload/81169_Coraline15th_WybieLovat_POP_GLAM-WEB.png?sh=800&sw=800','Official licensed product used for costume/accessory reference, not giant-head anatomy')
ROWS[-1]=('coraline-cat','https://shop.laika.com/products/coraline-cat-enamel-pin','https://shop.laika.com/cdn/shop/files/COR-PN-16-Enamel_Pin_Cat_Restock_1.jpg?v=1703014909&width=1000','Official studio illustration for silhouette/eye/tail reference; no pin geometry is shipped')
def fetch(row):
 id,page,url,note=row
 if(CACHE/(id+'.jpg')).exists():b=(CACHE/(id+'.jpg')).read_bytes()
 else:
  for attempt in range(3):
   try:
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=30)as r:b=r.read()
    break
   except Exception:
    if attempt==2:raise
 Image.open(__import__('io').BytesIO(b)).verify();(CACHE/(id+'.jpg')).write_bytes(b);return{'id':id,'page':page,'image':url,'referenceSha256':hashlib.sha256(b).hexdigest(),'referenceScope':note,'runtimePixelsIncluded':False}
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:records=list(pool.map(fetch,ROWS))
DETAILS={'ernesto':P+'1718235778700-LXC4XNXRJ1DS5S5TA70V/1.jpg','dante':P+'1718235635949-AZ29NTAWS40XQPGKPFU3/1.jpg','imelda':P+'1718236132466-5NGHUAQHQRIPA56BTMQH/2.jpg'}
for r in records:
 if r['id']in DETAILS:
  extra=fetch((r['id']+'-detail','https://www.pixar.com/coco',DETAILS[r['id']],'Additional actual studio full-character/afterlife design reference'));r['additionalImages']=[extra['image']]
board=Image.new('RGB',(1200,900),'#161a20');d=ImageDraw.Draw(board)
for i,r in enumerate(records):
 im=ImageOps.contain(Image.open(CACHE/(r['id']+'.jpg')).convert('RGB'),(400,265));x=i%3*400;y=i//3*300;board.paste(im,(x+(400-im.width)//2,y));d.text((x+10,y+270),r['id'],fill='white')
board.save(CACHE/'reference-board.jpg');(OUT/'reference-index.json').write_text(json.dumps({'records':records,'scope':'Images reviewed only while creating original editable fan renditions; no downloaded model or reference pixels in GLB.'},ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'references':len(records)}))
