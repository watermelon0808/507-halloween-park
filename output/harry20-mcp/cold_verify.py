from pathlib import Path
import hashlib,json,subprocess,sys
p,d,cold=map(Path,sys.argv[1:4])
commit='d670e1ccf53f8bdd9c6cc9e82a861a1e4da4aa7c'
tag='harry20-portrait-review-20261119'
rel=d.relative_to(p).as_posix()
def git(*args):
    return subprocess.check_output(['git','-c','core.quotepath=false',*args],cwd=p,encoding='utf8').strip()
refs=git('ls-remote','origin','refs/heads/main','refs/tags/'+tag).splitlines()
assert len(refs)==2 and all(r.startswith(commit) for r in refs),refs
rows=git('lfs','ls-files','-l','--include='+rel+'/**',commit).splitlines()
assert rows
objs={}
for row in rows:
    sha,_,file=row.split(' ',2)
    if sha not in objs:
        path=cold/'objects'/sha[:2]/sha[2:4]/sha
        assert hashlib.sha256(path.read_bytes()).hexdigest()==sha,path
        objs[sha]=path.stat().st_size
print(json.dumps({'remoteCommit':commit,'tag':tag,'lfsPointers':len(rows),'coldObjectsVerified':len(objs),'coldBytes':sum(objs.values())}))
