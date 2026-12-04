import json
from pathlib import Path
from shutil import copyfile
import numpy as np
from PIL import Image, ImageFont, ImageDraw

root = Path.home() / 'Desktop/507_VFX_001_REVIEW/实机画面'
record = json.loads((root/'stills-实测记录.json').read_text(encoding='utf-8'))
rows = {row['name']:row for row in record['records']}
stats = []
font = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 22)
sheet = Image.new('RGB', (1536, (432+40)*3), '#10141a')
draw = ImageDraw.Draw(sheet)
for i, base in enumerate(['01-月蚀门楼','02-暮光大街','03-镜湖与栈道']):
    pair = []
    for j,(tag,flag) in enumerate([('关',False),('开',True)]):
        key=f'{base} · {tag}'
        item=rows[key]
        assert item['volume']['enabled'] is flag
        path=root / (key+'.jpg')
        with Image.open(path) as im:
            assert im.size==(1920,1080)
            pair.append(np.asarray(im.convert('RGB'),dtype=np.float32))
            draw.text((j*768+12,i*472+4),f'{base[3:]} · 体积雾{tag}',font=font,fill='#f6e5cb')
            sheet.paste(im.resize((768,432),Image.Resampling.LANCZOS),(j*768,i*472+40))
    off,on=rows[base+' · 关'],rows[base+' · 开']
    for key in ['camera','rotation','fov']:
        assert np.allclose(off[key],on[key],atol=0.0001), (base,key)
    rgb=np.abs(pair[1]-pair[0]).mean(axis=2)
    stats.append({'scene':base[3:], 'maxCameraDriftM':float(np.linalg.norm(np.subtract(off['camera'],on['camera']))),
                  'fov':off['fov'], 'meanAbsoluteRgb8':round(float(rgb.mean()),2),
                  'proportionChangedBy4OrMore':round(float((rgb>=4).mean()),3),
                  'activeVolumes':on['volume']['activeVolumes'],'activeLights':on['volume']['activeLights']})
sheet.save(root/'三个机位同条件对照.jpg',quality=94)
(root/'同机位核对.json').write_text(json.dumps({'measurements':stats,'note':'相机与FOV固定。像素差包含实时动画、水面和雾的流动。'},ensure_ascii=False,indent=2),encoding='utf-8')
print(stats)

compat=root.parent/'兼容验证'
if (compat/'11f-换装室内墙与门洞开.jpg').exists():
    a,b=[np.asarray(Image.open(compat/f'11f-换装室内墙与门洞{k}.jpg').convert('RGB'),dtype=np.float32) for k in ('关','开')]
    c= np.abs(b-a).mean(axis=2)
    records=[]
    for label,box in [('室内左墙',(730,220,910,460)),('室内右墙',(1460,230,1820,480)),('门洞外地面样区',(1190,633,1250,688))]:
        x1,y1,x2,y2=box;q=c[y1:y2,x1:x2]
        records.append({'sample':label,'pixelBox':box,'meanAbsRgb8':round(float(q.mean()),3),'median':round(float(np.median(q)),3),'fractionAbsChangeAbove4':round(float((q>4).mean()),3)})
    (compat/'11f-室内遮挡像素核对.json').write_text(json.dumps({'resolution':[1920,1080],'source':['11f-换装室内墙与门洞关.jpg','11f-换装室内墙与门洞开.jpg'],'observations':records,'scope':'两个固定不透明墙面小样，排除人物和窗框。室外光照和烟花持续变化，此项仅针对该机位。'},ensure_ascii=False,indent=2),encoding='utf8')

focus=[p for p in ['04-局部散射关.jpg','04-花坛南瓜灯与散射.jpg'] if (root/p).is_file()]
if len(focus)==2:
    sheet=Image.new('RGB',(1536,472),'#15181e'); draw=ImageDraw.Draw(sheet)
    for i,im in enumerate(focus):
        sheet.paste(Image.open(root/im).resize((768,432),Image.Resampling.LANCZOS),(768*i,40))
        draw.text((12+768*i,4),'南瓜灯 · 局部散射'+('关' if i==0 else '开'),fill='#f6e5cb',font=font)
    sheet.save(root/'04-局部散射独立对照.jpg',quality=94)

detail=Path(__file__).parent/'scout/detail'
if (detail/'detail-实测记录.json').is_file():
    source=json.loads((detail/'detail-实测记录.json').read_text(encoding='utf-8'))
    assert source.get('completed') and not source['errors']
    choices={
        '补采-跳楼机西侧':'11i-月坠跳楼机候乘区',
        '补采-玻璃上层窗':'11g-透明窗材近景',
        '补采-玻璃下层窗':'11j-窗口与内部陈设'
    }
    selected=[dict(row,deliverAs=choices[row['name']]+'.jpg') for row in source['records'] if row['name'] in choices]
    assert len(selected)==3
    for row in selected:
        copyfile(detail/(row['name']+'.jpg'),compat/row['deliverAs'])
    (compat/'补采入选机位.json').write_text(json.dumps({'origin':source['origin'],'room':source['room'],'records':selected},ensure_ascii=False,indent=2),encoding='utf8')

rides=['幻夜木马','幽灵海盗船','暗林过山车','月坠跳楼机','月蚀摩天轮']
if all((compat/f'11i-{name}候乘区.jpg').is_file() for name in rides):
    sheet=Image.new('RGB',(1536,666),'#10141a');draw=ImageDraw.Draw(sheet)
    for i,name in enumerate(rides):
        x=(i%3)*512; y=(i//3)*333
        draw.text((x+12,y+6),name,font=font,fill='#f6e5cb')
        im=Image.open(compat/f'11i-{name}候乘区.jpg')
        sheet.paste(im.resize((512,288),Image.Resampling.LANCZOS),(x,y+41))
    draw.multiline_text((1040,450),'五处可乘设施\n夜间候乘区实拍',font=font,fill='#f6e5cb',spacing=9)
    sheet.save(compat/'11i-五处候乘区合览.jpg',quality=95)

aerial=Path(__file__).parent/'scout/aerial'
if (aerial/'aerial-实测记录.json').is_file():
    audit=json.loads((aerial/'aerial-实测记录.json').read_text(encoding='utf8'))
    assert audit.get('completed') and not audit['errors']
    tag='南侧全园'
    records={r['name']:r for r in audit['records']}
    off,on=records[tag+'关'],records[tag+'开']
    for key in ['camera','rotation','fov']:
        assert off[key]==on[key]
    positions=records['地标投影-'+tag]
    assert all(abs(p[0])<1 and abs(p[1])<1 for p in positions['landmarks'].values())
    name='06b-入口至镜湖全园高空'
    rgb=[]
    sheet=Image.new('RGB',(1536,472),'#10141a');draw=ImageDraw.Draw(sheet)
    for i,(state,enabled) in enumerate([('关',False),('开',True)]):
        assert records[tag+state]['volume']['enabled'] is enabled
        copyfile(aerial/(tag+state+'.jpg'), root/(name+' · '+state+'.jpg'))
        im=Image.open(aerial/(tag+state+'.jpg'))
        rgb.append(np.asarray(im.convert('RGB'),dtype='float32'))
        sheet.paste(im.resize((768,432),Image.Resampling.LANCZOS),(i*768,40))
        draw.text((i*768+12,4),'入口至镜湖 · 局部雾'+state,font=font,fill='#f6e5cb')
    sheet.save(root/'06b-全园高空同机位对照.jpg',quality=95)
    diff=np.abs(rgb[1]-rgb[0]).mean(axis=2)
    selection=positions['selection']
    def area(r):
        code=r['id']
        if code.startswith(('moon-lake-','boardwalk-','lake-performance-')) or code=='queue-wheel': return 'lake'
        if code.startswith(('queue-','exhibit:')): return 'rides'
        if code.startswith('forum-'): return 'forum'
        return 'entrance' if r['center'][2]>=0 else 'street'
    counts={}
    for item in selection['selected']:
        if item['fade']>0: counts[area(item)]=counts.get(area(item),0)+1
    assert counts.get('lake',0)>0 and counts.get('street',0)>0 and counts.get('entrance',0)>0
    qa={'origin':audit['origin'],'room':audit['room'],'name':name,'viewport':audit['viewport'],
        'camera':on['camera'],'rotation':on['rotation'],'aim':positions['aim'],'fov':on['fov'],
        'cameraDriftMetres':0,'nightBlendOff':off['night'],'nightBlendOn':on['night'],
        'ndcLandmarks':positions['landmarks'],'volumeWhenDisabled':off['volume'],'volumeWhenEnabled':on['volume'],
        'liveVisibleVolumeDistribution':counts,'liveVisibleVolumeRangeM':selection['distance'],'liveVolumeSelection':selection['selected'],
        'absoluteRgb8MeanIncludingMovingEffects':round(float(diff.mean()),3),
        'comment':'南侧上空朝镜湖俯视，近处是花坛和双塔，中轴道路通向镜湖，摩天轮位于远岸。雾区分布读取正在绘制这张图的实时体积雾通道。实时像素差也包含烟火和水幕。'}
    (root/'06b-全园高空同机位.json').write_text(json.dumps(qa,ensure_ascii=False,indent=2),encoding='utf8')
    copyfile(aerial/'主街原机位开.jpg',root/'06-入口到湖岸的高空雾层.jpg')
    (root/'06-高空机位记录.json').write_text(json.dumps({'room':audit['room'],'source':audit['origin'],'image':'06-入口到湖岸的高空雾层.jpg','frame':records['主街原机位开'],'cameraAndLiveVolumes':records['地标投影-主街原机位']},ensure_ascii=False,indent=2),encoding='utf8')
