"""Build the offline entrance review from measured captures. Paths also work unpacked."""
from hashlib import sha256
from html import escape
from pathlib import Path
import json
import os
import re
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
EVIDENCE = ROOT/'evidence'
def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def freeze_check():
    baseline = Path(os.environ['TEMP'])/'507-003-initial-freeze-20261202.json'
    old = read(baseline)['files']
    actual = {name: sha256((REPO/name).read_bytes()).hexdigest() for name in old}
    changed = [name for name in old if old[name] != actual[name]]
    if changed:
        raise ValueError(changed)
    report = {'filesCompared': len(old), 'changed':changed,'sha256':actual}
    (EVIDENCE/'frozen-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')

def source_rows():
    rows=[]
    for cat in ('trees','gardens'):
        for a in read(ROOT/cat/'sources.json'):
            author=a.get('authors',a.get('author'))
            credit='、'.join(author) if isinstance(author,dict) else author
            link=a.get('source') or a['product']
            rows.append(f'<tr><td><a href="{escape(link,quote=True)}">{escape(a["id"])}</a></td>'
                        f'<td>{escape(credit)}</td><td>CC0 1.0</td></tr>')
    return ''.join(rows)

def figure(path,title):
    return f'<figure><a href="{path}"><img loading="lazy" src="{path}" alt="{title}"></a><figcaption>{title}</figcaption></figure>'

def build_page():
    data=read(EVIDENCE/'performance-summary.json')
    sizes=read(EVIDENCE/'run-assets.json')
    b=read(EVIDENCE/'after-bench.json')
    stats=''
    for key,title in [('before','原入口'),('after','合场候选')]:
        for p,label in [('day','白昼'),('night','万圣夜')]:
            m=data['traversal'][key][p]
            gpu=m['gpuP95']
            stats+=f'<tr><td>{title} · {label}</td><td>{m["fps"]:.1f}</td><td>{m["p95"]:.1f} ms</td><td>{gpu:.2f} ms</td><td>{m["callsP50"]:,}</td><td>{m["trisP50"]:,}</td></tr>' if gpu is not None else f'<tr><td>{title} · {label}</td><td>{m["fps"]:.1f}</td><td>{m["p95"]:.1f} ms</td><td>未取得</td><td>{m["callsP50"]:,}</td><td>{m["trisP50"]:,}</td></tr>'
    camera=b['phases']['day']['walk']['conditions']
    mask=data['summerParterreMask']
    shadow=data['dayParterreForcedShadowRefreshIncrementMs']
    sh = '未获得有效计时' if shadow is None else f'{shadow:+.2f} ms'
    extras=''.join(figure('evidence/after-day-'+k+'.jpg',name) for k,name in [('foliage','新树的近景枝叶'),('grass','入口草地边缘'),('flowers','花丘和花瓣')])
    views=''.join(f'<p><b>{label}</b>　'+'　'.join(f'<a href="evidence/{v}-{p}-{k}.jpg">{n}</a>' for v,n in [('before','原入口'),('after','合场')])+'</p>' for k,scene in [('entrance','入口'),('parterre','花坛')] for p,day in [('day','白天'),('night','夜间')] for label in [scene+' · '+day])
    page=f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>507-ART-003｜入口园林审核</title><style>
*{{box-sizing:border-box}}body{{margin:0 auto;padding:40px 5vw 72px;max-width:1410px;background:#f6f4ef;color:#182b25;font:16px/1.7 system-ui,"Microsoft YaHei",sans-serif}}h1,h2{{line-height:1.18}}h1{{font-size:clamp(32px,5vw,62px);margin:8px 0}}h2{{font-size:28px;margin:44px 0 12px}}p{{max-width:85ch}}.id,figcaption{{font-size:14px;color:#475b4d}}a{{color:#185044;text-underline-offset:3px}}figure{{margin:10px 0 20px}}img,video{{display:block;width:100%;height:auto;background:#15231c}}.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:12px}}figcaption{{padding-top:6px}}table{{width:100%;border-collapse:collapse}}td,th{{text-align:left;white-space:nowrap;padding:8px 12px 8px 0;border-bottom:1px solid #c7cdc3}}.scroll{{overflow-x:auto}}.mast{{border-bottom:2px solid #27583e;padding-bottom:16px}}details{{margin:18px 0}}summary{{cursor:pointer}}.button{{display:inline-block;margin-right:12px}}</style>
<header class="mast"><div class="id">暮光乐园　/　507-ART-003　/　制作人审片</div><h1>入口广场 · 园林候选</h1>
<p>同一座月蚀双塔门楼，换入暖灰花岗岩、四株阔叶树与昼夜种植。沿广场走向门洞，可以从侧面看到树、草和花坛的实际高度。</p>
<a class="button" href="http://127.0.0.1:8933/?variant=after&amp;view=entrance&amp;time=day">本机白昼候选 ↗</a>
<a href="http://127.0.0.1:8933/?variant=after&amp;view=bed&amp;time=night">本机夜间花坛 ↗</a></header>
<h2>美术定稿与实机</h2><p>两张板各按白昼、万圣夜排两行。每行从左至右为定稿、原入口环境、003 合场。中、右两栏使用同一门楼、同一镜头和曝光。点击可放大。</p>
{figure('evidence/s01-comparison.jpg','S01　入口广场')}{figure('evidence/s02-comparison.jpg','S02　门洞前的圆形花坛')}
<details><summary>打开实机原尺寸图片 · 1920 × 1080</summary>{views}</details>
<h2>沿花坛边缘看</h2>{figure('evidence/after-day-side-garden.jpg','游客眼高 · 西侧实地高 1.65 m，23 mm；这一帧绘制 1,352 次，约 343 万三角形。')}<div class="grid">{figure('evidence/after-day-bed.jpg','白天 · 三层环带与花团')}{figure('evidence/after-night-bed.jpg','夜间 · 南瓜小人与环带灯具')}</div>
<div class="grid">{extras}</div>
<h2>穿过门洞</h2><video controls preload="metadata" poster="evidence/after-day-entrance.jpg" src="evidence/entrance-walk.mp4"></video>
<p>距地 1.65 m，沿广场边经过花坛再穿门，全程约 55.6 m。录制采用连续自由镜头。门洞通行尺寸和植栽遮挡另用几何射线抽检。</p>
<h2>植物样本</h2>{figure('trees/previews/tree-plate.jpg','三种树形与近远细节')}{figure('gardens/previews/garden-plate.jpg','草丛、勋章菊、灌木和酢浆草')}
<h2>合场开销</h2><p>开发机 RTX 5080，Edge {escape(b['browser'])}，WebGL 2 / D3D11，1920 × 1080，DPR 1，阴影图 {camera['shadowMapSize']}。每次预热 5 秒，再沿同一路径移动 14 秒。计时来自单机实时渲染，移动录像另录。</p>
<div class="scroll"><table><thead><tr><th>场景</th><th>平均 FPS</th><th>帧间隔 P95</th><th>GPU P95</th><th>绘制调用中位</th><th>三角形中位</th></tr></thead><tbody>{stats}</tbody></table></div>
<p>新增园林运行资产 {sizes['newFileBytes']/1048576:.2f} MiB。独立计入的园林纹理估算 {data['allocatedTextureEstimateBytes']/1048576:.1f} MiB，几何缓冲 {data['geometryBytes']/1048576:.1f} MiB。白天花坛机位的遮罩有效像素平均覆盖 {mask['meanKeptLayersOnFoliagePixels']:.2f} 层；强制更新阴影时，开关植被投影的整帧 GPU 中位差为 {sh}。该项含测量波动，正常缓存阴影的成本另见连续移动数据。</p>
<p>门前南北接缝实测高差约 1–2 mm。昼夜分别抽检 33 条门洞射线、3 条植栽视线和 360 条步行线路侧向射线。<a href="entry/geometry-checks.json">铺装衔接记录</a>　<a href="evidence/after-profile.json">遮挡、显存和阴影</a>　<a href="evidence/performance-summary.json">性能摘要</a></p>
<p>白天穿行的单帧三角形峰值约 459 万。阴影差值落在计时波动内；密集花叶的重复着色和峰值面数仍值得在学生设备上实测。全工程测试 1,383 项中有 1,382 项通过，旧学院服务用例的既有失败在前两轮审核包有记录。<a href="evidence/regression.json">测试记录</a></p>
<h2>美术复核意见</h2><p>白天的分簇花色和真实叶形已经能从花坛边辨认。花型仍以勋章菊为主，定稿里的深浅花序更丰富。夜景里南瓜小人清楚，外圈花叶主要出现在地灯附近；定稿的外圈南瓜与暖光分布更密。门洞后远处可见上一阶段的主街树。三处差异均保留在对照板上。</p>
<h2>来源及派生</h2><div class="scroll"><table><thead><tr><th>源资产</th><th>作者</th><th>授权</th></tr></thead><tbody>{source_rows()}</tbody></table></div>
<p>八组来源均为 CC0。<a href="trees/sources.json">乔木来源及派生记录</a>　<a href="gardens/sources.json">花草来源记录</a>　<a href="evidence/run-assets.json">运行件尺寸和 SHA-256</a>　<a href="evidence/camera-match.json">同机位校验</a>　<a href="evidence/frozen-check.json">冻结输入校验</a></p>
</html>"""
    (ROOT/'审核入口.html').write_text(page,encoding='utf-8')

def archive():
    from PIL import Image
    from html.parser import HTMLParser
    class Targets(HTMLParser):
        def handle_starttag(self,tag,attrs):
            for k,v in attrs:
                if k in ('src','href') and v and not v.startswith(('https://','http://','#')):
                    targets.add(v)
    targets=set()
    Targets().feed((ROOT/'审核入口.html').read_text(encoding='utf-8'))
    targets.update(['审核入口.html','layout.json','evidence/before-bench.json','evidence/after-bench.json','evidence/before-stills.json','evidence/after-stills.json','trees/qa.json','trees/previews/coverage.json','gardens/blender-check.json','gardens/plant-meshes.json','gardens/resource-budget.json'])
    missing=[k for k in targets if not (ROOT/k).is_file()]
    if missing:
        raise FileNotFoundError(missing)
    out=Path.home()/'Desktop'/'507_ART_003_REVIEW.zip'
    tmp=out.with_suffix('.tmp')
    manifest={}
    with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for k in sorted(targets):
            f=ROOT/k
            if f.suffix=='.jpg':
                with Image.open(f) as im:
                    im.verify()
                if k.startswith(('evidence/after-','evidence/before-')):
                    with Image.open(f) as im: assert im.size==(1920,1080),k
            z.write(f,k)
            manifest[k]=sha256(f.read_bytes()).hexdigest()
        z.writestr('SHA256.json',json.dumps(manifest,ensure_ascii=False,indent=2))
    with zipfile.ZipFile(tmp) as z:
        assert z.testzip() is None and len(z.namelist())==len(manifest)+1
        assert all(sha256(z.read(k)).hexdigest()==h for k,h in manifest.items())
    os.replace(tmp,out)
    print(out,len(manifest)+1,out.stat().st_size,sha256(out.read_bytes()).hexdigest())

if __name__=='__main__':
    freeze_check()
    build_page()
    if '--zip' in sys.argv: archive()

