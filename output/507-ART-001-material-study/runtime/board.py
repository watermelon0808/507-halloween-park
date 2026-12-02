"""Combine ungraded Three.js evidence; source pixel digests are saved by capture.cjs."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parent
data = json.loads((root / "evidence.json").read_text(encoding="utf-8"))
font = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 22)
small = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 16)
board = Image.new("RGB", (1620, 1980), "#17191d")
draw = ImageDraw.Draw(board)
draw.text((12, 8), "507-ART-001　塔身石材实机样片", font=font, fill="#faf3df")
draw.text((12, 45), "A　原门楼 · 石灰岩", font=font, fill="#ddd7c5")
draw.text((822, 45), "B　双塔鼓身 · 白砂岩试样", font=font, fill="#ddd7c5")
for row, (phase, camera) in enumerate([("day","entrance"),("night","entrance"),("day","towerStudy"),("night","towerStudy")]):
    y = 84 + row * 471
    for col, run in enumerate(data["runs"]):
        frame = next(f for f in run["frames"] if f["phase"] == phase and f["camera"] == camera)
        with Image.open(root / frame["filename"]) as image:
            assert image.size == (1920,1080)
            board.paste(image.convert("RGB").resize((800,450),Image.Resampling.LANCZOS),(5+col*810,y))
        label = ("白昼" if phase=="day" else "万圣夜") + " · " + ("S01 入口定稿机位" if camera=="entrance" else "西塔近景")
        draw.text((10+col*810,y+450), label, font=small, fill="#c5c6cc")
board.save(root/"gate-stone-comparison.jpg",quality=92,subsampling=0)
