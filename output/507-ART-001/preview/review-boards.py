"""Build review contact sheets from verified 1080p original captures and check projection equality."""
from pathlib import Path
import json
import hashlib
from PIL import Image, ImageDraw, ImageFont

runtime = Path(__file__).resolve().parent.parent / "runtime"
font = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 30)
small = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 21)
rows = []
for phase, phase_label in (("day","白昼"),("night","万圣夜")):
    left = json.loads((runtime/f"before-{phase}-stills.json").read_text())
    right = json.loads((runtime/f"after-{phase}-stills.json").read_text())
    for view, label in (("entrance","S01 入口"),("parterre","S02 花坛视角"),("wholeGate","双塔全貌"),("eye","游客眼高")):
        b, a = (report["stills"][view] for report in (left,right))
        assert not left["errors"] and not right["errors"]
        assert b["state"]["camera"] == a["state"]["camera"]
        assert b["state"]["fovDegrees"] == a["state"]["fovDegrees"]
        for key in ("canvas","dpr","bloom","exposure","renderer"):
            assert b["conditions"][key] == a["conditions"][key]
        board = Image.new("RGB",(3840,1150),(20,24,29))
        draw = ImageDraw.Draw(board)
        frames = []
        for index, (variant,text) in enumerate((("before","冻结 v5"),("after","507-ART-001 候选"))):
            f=runtime/f"{variant}-{phase}-{view}.png"
            with Image.open(f) as shot:
                assert shot.size == (1920,1080)
                board.paste(shot,(index*1920,70))
            draw.text((index*1920+25,12),text + "    " + label + "  ·  " + phase_label,font=font,fill="#eee9e1")
            frames.append({"file":f.name,"sha256":hashlib.sha256(f.read_bytes()).hexdigest()})
        lens = b["state"]["lensMM"]
        caption = f"同机位 · {lens} mm · 1920 × 1080 / 视图"
        for x in (1400,3320): draw.text((x,19),caption,font=small,fill="#d2c4ac")
        board.save(runtime/f"compare-{phase}-{view}.jpg",quality=93,subsampling=0)
        rows.append({"phase":phase,"view":view,"camera":b["state"]["camera"],
                     "lensMM":lens,"verticalFov":b["state"]["fovDegrees"],"frames":frames})
(runtime/"fixed-camera-verification.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding="utf8")

