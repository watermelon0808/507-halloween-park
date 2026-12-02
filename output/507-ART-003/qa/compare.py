from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

job = Path(__file__).resolve().parents[1]
evidence = job / 'evidence'
concepts = job.parent / 'main-park-v5' / 'concepts'
font = ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc',29)
body = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',22)
pad = 14
width, height = 880, 495
for id, view, label in [('s01','entrance','入口广场'),('s02','parterre','花坛')]:
    size = (width*3 + pad*4, 2*height + 134)
    board = Image.new('RGB',size,'#f3f0e8')
    painter = ImageDraw.Draw(board)
    for column,title in enumerate([id.upper()+' '+label+' · 美术定稿','原入口 · 锁定门楼','003 候选 · 锁定门楼 + A 铺装 + 园林']):
        painter.text((pad+(width+pad)*column,9),title,font=font,fill='#293a30')
    for row,phase in enumerate(['day','night']):
        top=54+row*(height+38)
        paths=[concepts/(id+'-'+phase+'.png'),evidence/('before-'+phase+'-'+view+'.jpg'),evidence/('after-'+phase+'-'+view+'.jpg')]
        for col,path in enumerate(paths):
            im=Image.open(path).convert('RGB')
            if im.width*9 != im.height*16: raise ValueError(f'Unexpected aspect: {path}')
            im=im.resize((width,height),Image.Resampling.LANCZOS)
            board.paste(im,(pad+(width+pad)*col,top))
        painter.text((pad,top+height+3),'白昼' if row==0 else '万圣夜',font=body,fill='#31483a')
    board.save(evidence/(id+'-comparison.jpg'),quality=93,subsampling=0,optimize=True)

