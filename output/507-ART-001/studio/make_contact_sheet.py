"""Create a labelled overview of the full-resolution neutral studio photographs."""
from pathlib import Path
import argparse
import hashlib
import json
import os
from PIL import Image, ImageDraw, ImageFont

parser=argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("--font", type=Path, default=Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"/"msyh.ttc")
args=parser.parse_args()
root=args.directory
report=json.loads((root/"neutral-cameras.json").read_text(encoding="utf8"))
labels=[
    ("01-front","正面"), ("02-right","右侧"), ("03-rear","背面"),
    ("04-three-quarter","斜前方"), ("05-eclipse-ring","月蚀环"), ("06-column","石柱"),
    ("07-limestone","墙体与灰缝"), ("08-carving","雕花"), ("09-lamp","建筑灯具"),
]
canvas=Image.new("RGB",(1920,1242),"#17191d")
draw=ImageDraw.Draw(canvas)
font=ImageFont.truetype(str(args.font),24)
small=ImageFont.truetype(str(args.font),17)
for i,(key,label) in enumerate(labels):
    path=root/(key+".png")
    if hashlib.sha256(path.read_bytes()).hexdigest()!=report["frames"][key]["sha256"]:
        raise ValueError("Image differs from camera manifest: "+key)
    with Image.open(path) as source:
        if source.size!=(1920,1080): raise ValueError("Expected 1920×1080: "+key)
        thumb=source.convert("RGB").resize((620,349),Image.Resampling.LANCZOS)
    x=14+(i%3)*638
    y=14+(i//3)*410
    canvas.paste(thumb,(x,y))
    draw.text((x,y+357),label,fill="#f1efed",font=font)
    draw.text((x+620,y+367),key,anchor="ra",fill="#a7a5a5",font=small)
canvas.save(root/"neutral-contact-sheet.jpg",quality=92,subsampling=0)
