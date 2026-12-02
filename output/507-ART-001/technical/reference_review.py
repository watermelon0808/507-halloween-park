"""Make reference comparison sheets and report fixed-region display luminance on ungraded Three.js captures."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json
import numpy as np
here=Path(__file__).resolve().parents[1]
repo=here.parents[1]
out=here/'technical'
font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',25)
small=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',19)
for shot,view,name in [('s01','entrance','S01 · 入口'),('s02','parterre','S02 · 花坛看向门洞')]:
    sheets=Image.new('RGB',(1980,844),'#191c20')
    draw=ImageDraw.Draw(sheets)
    for i,phase in enumerate(['day','night']):
        for j,source in enumerate(['concept','before','after']):
            f=(repo/f'output/main-park-v5/concepts/{shot}-{phase}.png' if source=='concept'
                 else here/f'runtime/{source}-{phase}-{view}.png')
            with Image.open(f) as im:
                image=im.convert('RGB').resize((648,365),Image.Resampling.LANCZOS)
            x=660*j+6;y=i*422
            label=['美术定稿','冻结 v5 · 实机','507-ART-001 · 实机'][j]
            draw.text((x+6,y+7),label,font=font,fill='#eee8df')
            draw.text((x+647,y+12),name+'　'+('白昼' if i==0 else '万圣夜'),anchor='ra',font=small,fill='#c9beac')
            sheets.paste(image,(x,y+46))
    sheets.save(out/f'{shot}-art-reference.jpg',quality=93,subsampling=0)

# Masks are fixed image-space rectangles chosen on S01. Sample true 1080p pixels.
# Rec.709 coefficients are used on display-encoded RGB (luma, not physical luminance).
rects={'west_drum_facing_plaza':(55,153,228,240),
       'east_drum_facing_plaza':(812,153,985,240),
       'west_drum_near_plinth':(57,304,230,381),
       'east_drum_near_plinth':(810,304,983,381),
       'arch_vault_centre':(501,197,539,213)}
outdata={}
for phase in ('day','night'):
 for variant in ('before','after'):
    img=np.asarray(Image.open(here/f'runtime/{variant}-{phase}-entrance.png').convert('RGB'))
    stats={}
    for key,(x0,y0,x1,y1) in rects.items():
        a=img[round(y0*1080/585):round(y1*1080/585),round(x0*1920/1040):round(x1*1920/1040)]
        y=a@np.array([.2126,.7152,.0722])
        stats[key]={'median_display_luma_8bit':round(float(np.median(y)),2),
                    'p95_display_luma_8bit':round(float(np.percentile(y,95)),2),
                    'all_channels_at_least_245_percent':round(float(100*np.mean(a.min(axis=2)>=245)),3)}
    outdata[variant+'-'+phase]=stats
(out/'s01-surface-samples.json').write_text(json.dumps({'input':'fixed camera S01 PNG, no grading or reprojection','roi_1040x585_coordinates':rects,'values':outdata},indent=2),encoding='utf-8')

