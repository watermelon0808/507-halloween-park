import subprocess,pathlib,hashlib,json
root=pathlib.Path(r'C:/Users/ROG/Desktop/507/halloween-park')
sha='37e9afd58299cdd63948fde9d2059d46642c25f9'
base='assets/production/player-harry-nimbus-k/harry-01/attempt18-portrait/'
paths=subprocess.check_output(['git','ls-tree','-r','--name-only',sha,'--',base],cwd=root,text=True,encoding='utf-8').splitlines()
objects=[]
for path in paths:
    if pathlib.Path(path).suffix not in ['.png','.blend']:continue
    pointer=subprocess.check_output(['git','show',sha+':'+path],cwd=root,text=True,encoding='utf-8')
    fields=dict(line.split(' ',1) for line in pointer.splitlines())
    oid=fields['oid'].split(':')[1];size=int(fields['size'])
    remote_copy=root/'.git/output/harry18-mcp/remote-lfs-verify/objects'/oid[:2]/oid[2:4]/oid
    assert remote_copy.stat().st_size==size,path
    actual=hashlib.sha256(remote_copy.read_bytes()).hexdigest();assert actual==oid,path
    assert hashlib.sha256((root/path).read_bytes()).hexdigest()==oid,path
    objects.append({'path':path,'sha256':oid,'bytes':size,'freshRemoteDownloadHashMatches':True})
assert len(objects)==12
report={'commit':sha,'remoteMainVerifiedExactCommit':True,'freshLfsStorage':'.git/output/harry18-mcp/remote-lfs-verify','objects':objects,'totalBytes':sum(x['bytes'] for x in objects),'backupPassed':True,'visualAcceptance':False,'gameIntegration':False}
(root/'output/harry18-mcp/backup-verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps({'backupPassed':True,'commit':sha,'objects':len(objects),'bytes':report['totalBytes']}))
