"""Read the baseline GLB bytes and emit checkable geometry/material facts."""
import argparse
import hashlib
import json
import math
import struct
from collections import defaultdict
from pathlib import Path


ROOT=Path(__file__).resolve().parents[2]
TYPE={5121:'B',5123:'H',5125:'I',5126:'f'}
WIDTH={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}


def dimensions(payload,kind):
    if kind=='image/png': return struct.unpack_from('>II',payload,16)
    if kind!='image/jpeg': return None
    i=2
    while i+4<len(payload):
        marker=payload[i+1]
        if marker in (0xc0,0xc1,0xc2,0xc3):
            return struct.unpack_from('>H',payload,i+7)[0],struct.unpack_from('>H',payload,i+5)[0]
        i+=2+struct.unpack_from('>H',payload,i+2)[0]
    return None


def glb_stats(path):
    data=path.read_bytes()
    jsize=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+jsize]); binary=memoryview(data)[28+jsize:]
    def read(index):
        acc=doc['accessors'][index]
        view=doc['bufferViews'][acc['bufferView']]
        form='<'+WIDTH[acc['type']]*TYPE[acc['componentType']]
        start=view.get('byteOffset',0)+acc.get('byteOffset',0)
        step=view.get('byteStride',struct.calcsize(form))
        return [struct.unpack_from(form,binary,start+i*step) for i in range(acc['count'])]
    objects=[]
    for node in doc['nodes']:
        if 'mesh' not in node: continue
        mesh=doc['meshes'][node['mesh']]
        row={'node':node['name'],'skin':node.get('skin'),'primitives':[]}
        for p in mesh['primitives']:
            attrs=p['attributes']
            vertices=read(attrs['POSITION']); inds=[i[0] for i in read(p['indices'])]
            uv=read(attrs['TEXCOORD_0']) if 'TEXCOORD_0' in attrs else None
            weights=read(attrs['WEIGHTS_0']) if 'WEIGHTS_0' in attrs else None
            def seams(ids):
                positions=defaultdict(set)
                for i in ids:
                    positions[tuple(round(c,5) for c in vertices[i])].add(tuple(round(c,6) for c in uv[i]) if uv else None)
                return {'sitesRounded10Micrometres':len(positions),'splitUVSites':sum(len(s)>1 for s in positions.values())}
            def degenerate(a,b,c):
                u=[a[i]-b[i] for i in range(3)]; v=[a[i]-c[i] for i in range(3)]
                area2=sum((u[i]*v[j]-u[j]*v[i])**2 for i,j in [(0,1),(0,2),(1,2)])
                return area2<1e-18
            r={'material':doc['materials'][p['material']]['name'],'attributes':list(attrs),'triangles':len(inds)//3,
                'vertices':len(vertices),'bounds':{'min':[round(min(v[i] for v in vertices),4) for i in range(3)],'max':[round(max(v[i] for v in vertices),4) for i in range(3)]},
                'uvSeams':seams(range(len(vertices))), 'headUVSeams':seams(i for i,(x,y,z) in enumerate(vertices) if y>=1.48 and z>.015),
                'morphTargets':len(p.get('targets',[])),
                'degenerateTriangles':sum(degenerate(vertices[a],vertices[b],vertices[c]) for a,b,c in zip(inds[0::3],inds[1::3],inds[2::3]))}
            if weights:
                r['skinWeights']={'allZero':sum(sum(w)<1e-8 for w in weights),
                    'maxNonzeroInfluences':max(sum(v>1e-6 for v in w) for w in weights),
                    'maxWeightSumError':round(max(abs(sum(w)-1) for w in weights),8)}
            row['primitives'].append(r)
        objects.append(row)
    images=[]
    for image in doc.get('images',[]):
        view=doc['bufferViews'][image['bufferView']]; length=view['byteLength']; offset=view.get('byteOffset',0)
        images.append({'name':image.get('name'),'type':image['mimeType'],'bytes':length,'dimensions':dimensions(binary[offset:offset+length],image['mimeType'])})
    return {'path':path.as_posix().replace(ROOT.as_posix()+'/',''),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),
        'skeletonJointCounts':[len(s['joints']) for s in doc.get('skins',[])],
        'actions':[a['name'] for a in doc.get('animations',[])],'materials':doc.get('materials',[]),'images':images,'objects':objects}


if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.parse_args()
    runtime=ROOT/'assets/world-v1/day-visitor'
    rows={role:glb_stats(runtime/name) for role,name in [('male-current','player.glb'),('female-current','female-player.glb'),('shared-authored-reference','action-reference-03.glb')]}
    Path(__file__).with_name('现状模型测量.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
