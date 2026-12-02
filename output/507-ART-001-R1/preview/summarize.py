"""Compare browser evidence; run with Pillow installed."""
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root=Path(__file__).resolve().parents[1]
runtime=root/'runtime'
base=root.parent/'507-ART-001'
def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def font(size):
    return ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',size)
def board(filename,rows):
    w,h=900,506
    sheet=Image.new('RGB',(2*w+30,58+len(rows)*(h+44)), '#eeece5')
    draw=ImageDraw.Draw(sheet)
    for col,title in enumerate(('001 · 本轮修改前','001-R1 · 本轮修改后')):
        draw.text((16+col*(w+10),12),title,font=font(25),fill='#303b37')
    for i,(phase,shot,label) in enumerate(rows):
        y=58+i*(h+44)
        for col,v in enumerate(('before','after')):
            image=Image.open(runtime/f'{v}-{phase}-{shot}.jpg')
            sheet.paste(image.resize((w,h),Image.Resampling.LANCZOS),(10+col*(w+10),y))
        draw.text((15,y+h+5),label,font=font(21),fill='#35423e')
    sheet.save(runtime/filename,quality=94,optimize=True)

stills={v:load(runtime/f'{v}-stills.json') for v in ('before','after')}
benches={v:load(runtime/f'{v}-bench.json') for v in ('before','after')}
variants={'before':base/'model/eclipse-gate-art001.glb','after':root/'model/eclipse-gate-art001-r1.glb'}
for v,path in variants.items():
    for run in (stills[v],benches[v]):
        assert not run['errors'] and run['served']==run['modelHash']==sha(path)
comparison={}
for phase in ('day','night'):
    for shot,a in stills['before']['phases'][phase].items():
        b=stills['after']['phases'][phase][shot]
        for key in ('camera','timeSeconds','phase','preset','fovDegrees','lensMM','dayVisible','nightVisible','visibleWrongSeason'):
            assert a['state'][key]==b['state'][key],(phase,shot,key)
        for key in ('canvas','dpr','bloom','exposure','renderer','threeRevision'):
            assert a['conditions'][key]==b['conditions'][key],(phase,shot,key)
        assert b['state']['visibleWrongSeason']==0 and b['state']['population']==0
        assert a['lights']==b['lights']
        assert b['dayProbe']['applied']
        comparison[phase+'-'+shot]={'matched':True,
            'baseDraws':a['state']['drawCalls'],'r1Draws':b['state']['drawCalls'],
            'baseTris':a['state']['triangles'],'r1Tris':b['state']['triangles']}
    old,new=[benches[v]['phases'][phase] for v in ('before','after')]
    assert old['conditions']['routeControls']==new['conditions']['routeControls']
    assert old['conditions']['aimControls']==new['conditions']['aimControls']
    assert old['endPosition']==new['endPosition']
board('entrance-day-night.jpg',[('day','entrance','S01 入口广场 · 白天'),('night','entrance','同一机位 · 万圣夜')])
board('gate-details.jpg',[('day','ringDetail','月环 · 日间近景'),('day','capital','柱头、肩墙与砌缝'),('day','roofDetail','塔顶、屋瓦与檐口'),('night','ringDetail','月环 · 同机位夜间')])
out={'runtimeSha256':{v:sha(path) for v,path in variants.items()},'matchedFrames':comparison,
     'timing':{v:{phase:b['summary'] for phase,b in benches[v]['phases'].items()} for v in variants}}
(runtime/'summary.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
