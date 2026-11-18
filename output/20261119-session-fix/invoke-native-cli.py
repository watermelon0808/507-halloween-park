"""Pinned Playwright CLI invocation; no global packages or browser interception."""
from pathlib import Path
import json,subprocess,sys,hashlib,urllib.request
root=Path(__file__).resolve().parent
node=r'C:\Users\ROG\Desktop\GPT SKILL LIST\_runtimes\remotion\node-v24.22.1-win-x64\node.exe'
cli=r'C:\Users\ROG\Desktop\GPT SKILL LIST\_runtimes\playwright\node_modules\@playwright\cli\playwright-cli.js'
mode=sys.argv[1]
if mode=='open':
    args=['open','about:blank','--browser','chrome']
elif mode in ('run','run-baseline'):
    ready=json.loads((root/'native-ready.json').read_text(encoding='utf-8'))
    ready['outputRoot']=str(root)
    if mode=='run':
        frozen=root.parent.parent/'.runtime'/'world-v1-published'/ready['build']
        publication_bytes=(frozen/'publication.json').read_bytes()
        assert hashlib.sha256(publication_bytes).hexdigest()==ready['frozenPublicationSha256']
        publication=json.loads(publication_bytes)
        files={entry['file']:entry for entry in publication['files']}
        paths=['public/world-v1.html','src/world-v1/client.js','src/world-v1/session-identity.js','src/world-v1/player-wire.js','src/world-v1/network-transport.js','src/world-v1/world.css']
        pins=[]
        for relative in paths:
            expected=files[relative]['sha256']
            local=hashlib.sha256((frozen/relative).read_bytes()).hexdigest()
            response=urllib.request.urlopen(ready['gameOrigin']+'/'+relative,timeout=30)
            observed=hashlib.sha256(response.read()).hexdigest()
            pins.append(dict(file=relative,expected=expected,local=local,served=observed,passed=expected==local==observed))
        server='world-v1-server.mjs'
        pins.append(dict(file=server,expected=files[server]['sha256'],local=hashlib.sha256((frozen/server).read_bytes()).hexdigest(),importedFrozenEntry=True,passed=files[server]['sha256']==hashlib.sha256((frozen/server).read_bytes()).hexdigest()))
        ready['hashPins']=dict(build=ready['build'],publicationSha256=ready['frozenPublicationSha256'],passed=all(pin['passed'] for pin in pins),files=pins)
        (root/'native-hash-pins.json').write_text(json.dumps(ready['hashPins'],indent=2),encoding='utf-8')
        assert ready['hashPins']['passed'], 'Frozen served files changed'
    script='native-browser-check.cjs' if mode=='run' else 'native-browser-baseline.cjs'
    code=(root/script).read_text(encoding='utf-8').replace('__QA_CONFIG_JSON__',json.dumps(ready,ensure_ascii=True))
    args=['run-code',code]
else:
    args=[mode]
result=subprocess.run([node,cli,'-s=identity-native-20261119',*args],cwd=root.parent.parent,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=540)
(root/('playwright-'+mode+'.log')).write_text(result.stdout+'\nSTDERR\n'+result.stderr,encoding='utf-8')
if '### Result' in result.stdout:
    print(result.stdout.split('### Result',1)[1].split('### Ran Playwright code',1)[0].strip()[:7000])
else:
    print(result.stdout[-3000:])
if result.stderr:print(result.stderr[-2000:])
sys.exit(result.returncode)
