"""Finalize measurements from original browser logs. Raw captures remain available for review."""
import json, math, statistics
import hashlib, re
from pathlib import Path

r=Path(__file__).resolve().parent.parent/'runtime'
rows=[]
for name in ('before','after'):
    for phase in ('day','night'):
        d=json.loads((r/f'{name}-{phase}-bench.json').read_text('utf8'))
        gpu=d['result']['gpuQuery']
        gpu_ms=sorted(s[1] for s in gpu['samples'])
        frames=d['result']['frames']; ms=sorted(f[1] for f in frames)
        s=d['summary'].copy()
        s.update({'model':name,'light':phase,'sha256':d['sha256'],'headed':d['headed'],
                  'completedRafIntervals':len(ms),'over16_8ms':sum(t>16.8 for t in ms),
                  'gpuSamples':len(gpu_ms),'gpuDisjoints':gpu['disjoints'],
                  'gpuMsP50':statistics.median(gpu_ms) if gpu_ms else None,
                  'gpuMsP95':gpu_ms[math.ceil(len(gpu_ms)*.95)-1] if gpu_ms else None})
        assert d['headed'] and d['result']['conditions']['canvas']==[1920,1080] and not d['errors']
        if name=='after':
            current=hashlib.sha256((r.parent/'model'/'eclipse-gate-art001.glb').read_bytes()).hexdigest()
            assert d['sha256']==current==d['servedSha256']
        assert d['result']['endPosition'] == [0,5.714,11] or max(abs(a-b) for a,b in zip(d['result']['endPosition'],[0,5.714,11]))<1e-6
        rows.append(s)
(r/'performance-summary.json').write_text(json.dumps(rows,indent=2),encoding='utf8')
for s in rows:
    print(s['model'],s['light'],'fps',round(s['avgFps'],1),'p95',s['p95Ms'],
          'worst',s['worstMs'],'over 16.8',s['over16_8ms'],'calls',s['medianCalls'],'tris',s['medianTris'],
          'GPU p95',round(s['gpuMsP95'],2) if s['gpuMsP95'] else None)

report=r/'实机取证.md'
if report.exists():
    body=report.read_text('utf8')
    short=lambda digest: digest[:8]+'…'+digest[-5:]
    body=re.sub(r'候选为 `[^\x60]+`', f"候选为 `{short(rows[2]['sha256'])}`",body)
    for s in rows:
        variant='v5' if s['model']=='before' else '候选'
        label=variant+(' 白昼' if variant=='v5' and s['light']=='day' else ' 万圣夜' if variant=='v5' else '白昼' if s['light']=='day' else '万圣夜')
        cells=[label,f"{s['avgFps']:.1f}",f"{s['p50Ms']:.1f} / {s['p95Ms']:.1f} / {s['worstMs']:.1f}",f"{s['gpuMsP95']:.2f}",f"{s['medianCalls']:,}",f"{s['medianTris']:,}"]
        body=re.sub(r'^\| '+label+r' \|.*$', '| '+' | '.join(cells)+' |',body,flags=re.M)
    candidate=rows[2:]
    detail=f"候选白昼与夜间的帧时 P99 分别为 {candidate[0]['p99Ms']:.1f} 和 {candidate[1]['p99Ms']:.1f} ms。超过 16.8 ms 的间隔分别有 {candidate[0]['over16_8ms']} 和 {candidate[1]['over16_8ms']} 个。"
    body=re.sub(r'候选(?:两段|白昼与夜间)的帧时 P99.*?样段在本机',detail+'样段在本机',body)
    body=re.sub(r'每组有效 GPU 样本 \d+ 至 \d+ 个',f"每组有效 GPU 样本 {min(s['gpuSamples'] for s in rows)} 至 {max(s['gpuSamples'] for s in rows)} 个",body)
    for phase,label in (('day','白昼 MP4 为 H.264、'),('night','夜间为 H.264、')):
        media=json.loads((r/f'after-{phase}-walk.media.json').read_text('utf-8-sig'))['streams'][0]
        body=re.sub(re.escape(label)+r'\d+ (?:个实际视频帧|帧)、[\d.]+ 秒',
                    label+f"{media['nb_read_frames']} 帧、{float(media['duration']):.2f} 秒",body)
    report.write_text(body,encoding='utf8')

