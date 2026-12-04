"""Author the seasonal frontage for the Moon Atelier in surveyed Three.js metres."""
import bpy
import bmesh
import math
import json
from pathlib import Path
from mathutils import Vector
from collections import defaultdict

ROOT=Path(r'C:/Users/ROG/Desktop/507/halloween-park')
BLEND=ROOT/'assets/production/main-park-v5/atelier-front-dressing-v6.blend'
GLB=ROOT/'assets/world-v1/main-park-v5/architecture/atelier-front-dressing-v6.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system='METRIC'
bpy.context.preferences.filepaths.save_version=0
TAU=math.tau
def rgb(s):
    def linear(c):
        v=int(c,16)/255
        return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
    return tuple(linear(s[i:i+2]) for i in (0,2,4))+(1,)
specs={'metal':(.69,.43),'wood':(.02,.56),'cloth':(0,.86),'wax':(.08,.41),
       'glass':(.97,.095),'leaf':(0,.73),'glow':(.01,.47)}
materials={}
for key,(metal,rough) in specs.items():
    mat=bpy.data.materials.new('Atelier '+key);bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    col=mat.node_tree.nodes.new('ShaderNodeVertexColor');col.layer_name='Pigment'
    mat.node_tree.links.new(col.outputs['Color'],bs.inputs['Base Color'])
    bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
    if key=='glow':
        bs.inputs['Emission Color'].default_value=rgb('ffbc78')
        bs.inputs['Emission Strength'].default_value=1.65
        mat['night_glow']=True;mat['night_emissive_strength']=1.65
    materials[key]=mat
season='day'; feature=''; ids={}; batches={}
def tag(name):
    global feature
    feature=name
    if name not in ids:ids[name]=len(ids)+1
def geom(material,tone,vertices,faces):
    bucket=batches.setdefault((season,material),[[],[],[],[]]);v,f,col,features=bucket
    ix=len(v);v.extend((pt[0],-pt[2],pt[1]) for pt in vertices)
    f.extend([ix+j for j in face] for face in faces)
    col.extend([rgb(tone)]*len(vertices)); features.extend([ids[feature]]*len(faces))
def box(m,s,c,dim):
    x,y,z=c;w,h,d=(n/2 for n in dim)
    vs=[(x+i*w,y+j*h,z+k*d)for i,j,k in [(-1,-1,-1),(1,-1,-1),(1,-1,1),(-1,-1,1),(-1,1,-1),(1,1,-1),(1,1,1),(-1,1,1)]]
    geom(m,s,vs,[[0,1,2,3],[7,6,5,4],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]])
def rod(m,s,a,b,r,rt=None,n=10):
    a,b=Vector(a),Vector(b);axis=(b-a).normalized()
    ref=Vector((1,0,0)) if abs(axis.x)<.85 else Vector((0,1,0))
    u=axis.cross(ref).normalized();v=axis.cross(u).normalized();rt=r if rt is None else rt
    vs=[tuple(t+rr*(u*math.cos(TAU*j/n)+v*math.sin(TAU*j/n))) for (t,rr) in ((a,r),(b,rt)) for j in range(n)]
    f=[[j,(j+1)%n,(j+1)%n+n,j+n] for j in range(n)]+[list(reversed(range(n))),list(range(n,2*n))]
    geom(m,s,vs,f)
def vase(m,s,c,rings,n=16,ell=(1,1)):
    x,y,z=c
    vs=[(x+rad*ell[0]*math.cos(TAU*j/n),y+h,z+rad*ell[1]*math.sin(TAU*j/n)) for rad,h in rings for j in range(n)]
    f=[[k*n+j,k*n+(j+1)%n,(k+1)*n+(j+1)%n,(k+1)*n+j] for k in range(len(rings)-1) for j in range(n)]
    total=len(vs);f+=[list(reversed(range(n))),list(range(total-n,total))]
    geom(m,s,vs,f)
def orb(m,s,c,rad,n=16,rows=10):
    rx,ry,rz=rad
    # Tiny flat poles avoid coincident vertices in the grid.
    rings=[(max(.008,math.cos(-math.pi/2+math.pi*j/rows)),ry*math.sin(-math.pi/2+math.pi*j/rows))for j in range(rows+1)]
    vase(m,s,c,rings,n,(rx,rz))
def hood(m,s,z0,z1):
    sec=12;vs=[];w=z1-z0
    def pos(v,u,h):
        x=24.64-1.28*v;y=6.43-.17*v-.14*v*v+.034*math.sin(math.pi*v)
        return [x,y+h,z0+w*u]
    for h in (0,-.024):
        for i in range(sec+1):
            for j in (0,1):vs.append(pos(i/sec,j,h))
    nt=(sec+1)*2;f=[]
    for i in range(sec):
        a=2*i;b=a+2
        f.extend([[a,b,b+1,a+1],[a+nt,a+1+nt,b+1+nt,b+nt],
                  [a,a+nt,b+nt,b],[a+1,b+1,b+1+nt,a+1+nt]])
    f.extend([[0,1,nt+1,nt],[2*sec,nt+2*sec,nt+2*sec+1,2*sec+1]])
    geom(m,s,vs,f)
    # Each valance is a closed scalloped canvas strip.
    vs=[];f=[];steps=8
    for x in (23.35,23.375):
        for j in range(steps+1):
            u=j/steps; z=z0+w*u
            vs.extend([(x,6.095,z),(x,6.018-.058*math.sin(math.pi*u),z)])
    nt=2*(steps+1)
    for j in range(steps):
        a=j*2;b=a+2
        f.extend([[a,b,b+1,a+1],[a+nt,a+1+nt,b+1+nt,b+nt],
                  [a,a+nt,b+nt,b],[a+1,b+1,b+1+nt,a+1+nt]])
    f.extend([[0,1,nt+1,nt],[nt-2,2*nt-2,2*nt-1,nt-1]])
    geom(m,s,vs,f)

tag('Side window striped canopy')
for i in range(9):hood('cloth','849e93' if i%2==0 else 'eadbbd',48.67+i*.25,48.67+(i+1)*.25-.002)
for z in [48.66,50.91]:
    rod('metal','7c705a',(24.58,5.74,z),(23.38,6.105,z),.023)
    rod('metal','ae8f5f',(24.59,6.41,z),(23.36,6.105,z),.029)
rod('metal','8c7453',(23.38,6.10,48.63),(23.38,6.10,50.94),.025)
def planter(z,tone):
    x=23.25;y=3.974;tag('Flower trough '+str(z))
    # A flared timber case with a real top cavity, terracotta bedding and curved brass strapping.
    box('wood','776852',(x,y+.16,z),(.41,.31,1.19))
    box('leaf','514640',(x,y+.325,z),(.365,.025,1.13))
    for k in [-1,1]:
        box('metal','a99167',(x+k*.206,y+.285,z),(.018,.043,1.23))
        box('wood','93816c',(x,y+.32,z+k*.584),(.425,.055,.035))
    for j in range(15):
        dz=(j-7)*.071;dx=.079*math.sin(j*2.41)
        h=.43+.11*(.5+.5*math.sin(j*1.92))
        base=(x+dx,y+.327,z+dz);top=(x+dx+.033*math.sin(j*1.67),y+h,z+dz+.019*math.cos(j*.88))
        rod('leaf','627f60',base,top,.006,n=6)
        for k in range(3):
            angle=TAU*k/3+.3*j; a=Vector(base).lerp(Vector(top),.25+.10*k)
            b=a+Vector((.067*math.sin(angle),.046,.060*math.cos(angle)))
            rod('leaf',['8c9b68','61866b','a8aa74'][k],a,b,.010,.021,n=5)
        for k in range(5):
            a=TAU*k/5;orb('leaf',tone if j%3 else 'f3dba6',
              (top[0]+.019*math.cos(a),top[1],top[2]+.019*math.sin(a)),(.022,.012,.019),n=8,rows=4)
        orb('leaf','c29851',(top[0],top[1]+.009,top[2]),(.012,.012,.012),8,4)
planter(42.22,'c98278');planter(49.68,'c88f91')
tag('Ogee cheval display mirror')
mx,mz=22.58,40.04;floor=3.955
def mirrorpos(u,h,back=0):
    angle=.17
    return (mx+math.sin(angle)*u+.07*h+math.cos(angle)*back,floor+h,mz+math.cos(angle)*u-math.sin(angle)*back)
def arcwindow(radius,bottom,side,thick,depth):
    poly=[(-radius,bottom),(radius,bottom),(radius,side)]
    poly.extend((radius*math.cos(math.pi*i/20),side+radius*math.sin(math.pi*i/20))for i in range(1,21))
    a=[mirrorpos(u,h,depth)for u,h in poly]
    b=[mirrorpos(u,h,depth+thick)for u,h in poly];n=len(poly)
    faces=[[i,(i+1)%n,(i+1)%n+n,n+i]for i in range(n)]+[list(reversed(range(n))),list(range(n,2*n))]
    return a+b,faces
q,f=arcwindow(.385,.20,1.45,.050,.020);geom('wood','706851',q,f)
q,f=arcwindow(.351,.24,1.45,.023,-.005);geom('metal','c1a474',q,f)
q,f=arcwindow(.324,.268,1.447,.025,-.025);geom('glass','c1d8dc',q,f)
for side in [-1,1]:
    z=mz+side*.41
    rod('wood','786653',(mx+.035,floor+.03,z),(mx+.101,floor+1.12,z),.031,n=12)
    box('wood','887458',(mx+.05,floor+.037,z),(.47,.074,.093))
    orb('metal','b09a6e',(mx+.10,floor+1.12,z),(.048,.048,.048),12,6)
def balloons(x,z):
    tag('Tied balloon spray '+str(z));y=3.941
    vase('metal','a38c64',(x,y,z),[(.104,0),(.128,.026),(.109,.063),(.05,.093)],n=16)
    for i,(dx,dz,h,color) in enumerate([(-.18,-.08,1.12,'c97f71'),(.126,.10,1.38,'d7b77d'),(.018,-.13,1.61,'80a69a')]):
        top=(x+dx,y+h+.22,z+dz)
        rod('cloth','b4a887',(x,y+.08,z),top,.004,n=5)
        rod('wax',color,(top[0],top[1]-.01,top[2]),(top[0],top[1]+.029,top[2]),.012,.02,n=8)
        vase('wax',color,(top[0],top[1]+.02,top[2]),[(.022,0),(.081,.064),(.153,.155),(.168,.235),(.150,.318),(.091,.388),(.019,.409)],20)
balloons(23.38,39.34);balloons(23.28,51.65)

season='night'
def lantern(z,h,r,drop):
    tag('Hanging paper lantern '+str(z))
    x=23.53;attach=24.56;cap=h+r*2.04
    rod('metal','6b635d',(attach,cap+drop,z),(x-.010,cap+drop,z),.021)
    rod('metal','99805e',(attach,cap+drop-.16,z),(x+.12,cap+drop,z),.013)
    rod('metal','9d885d',(x,cap-.003,z),(x,cap+drop,z),.007)
    vase('glow','e4ad79',(x,h,z),
         [(r*.44,0),(r*.73,r*.14),(r*.97,r*.52),(r,r*1.16),(r*.92,r*1.64),(r*.69,r*1.93),(r*.44,r*2.04)],24)
    for j,(rr,hh) in enumerate([(.49,.0),(.91,.40),(1.005,.94),(.94,1.57),(.50,2.01)]):
        vase('metal','987b56',(x,h+hh*r,z),[(rr*r,-.008),(rr*r+.003,0),(rr*r,.009)],24)
    rod('cloth','ab6855',(x,h+.002,z),(x,h-.095,z),.009,n=8)
    vase('cloth','9f5b47',(x,h-.163,z),[(.025,0),(.023,.035),(.008,.076)],10)
for z,h,r,d in [(41.42,5.63,.208,.34),(42.56,5.81,.177,.23),(49.44,5.79,.194,.24),(50.63,5.56,.206,.32)]:lantern(z,h,r,d)
def hanger(z):
    tag('Hanger shaped lantern '+str(z));x=23.60;h=5.72
    path=[(0,.13),(-.34,-.02),(-.38,-.085),(-.33,-.12),(.33,-.12),(.38,-.085),(.34,-.02),(0,.13),(0,.21),(.045,.25),(.075,.30),(.033,.345),(-.026,.325)]
    for a,b in zip(path,path[1:]):
        rod('metal','c0a16b',(x,h+a[1],z+a[0]),(x,h+b[1],z+b[0]),.017,n=10)
    rod('metal','8f795a',(x,h+.315,z),(x,h+.47,z),.008,n=8)
    rod('metal','766650',(x,h+.47,z),(24.59,h+.47,z),.024)
    for dz in [-.21,0,.21]:orb('glow','e3aa73',(x-.018,h-.111,z+dz),(.029,.033,.031),12,6)
hanger(43.69);hanger(48.35)
def header(z):
    tag('Brass sign downlight '+str(z))
    h=6.96
    rod('metal','8f795b',(24.54,h+.08,z),(23.8,h+.08,z),.030)
    rod('metal','8f795b',(23.80,h+.08,z),(23.68,h-.005,z),.028)
    vase('metal','a18861',(23.67,h-.082,z),[(.111,0),(.108,.034),(.057,.10),(.031,.126)],16)
    vase('glow','f3cda2',(23.67,h-.096,z),[(.071,0),(.103,.011),(.102,.018)],16)
header(43.47);header(48.54)
def display(label,center,along_z,length):
    tag('Display valance light '+label)
    x,y,z=center
    if along_z: dim=(.073,.095,length); dim2=(.052,.026,length-.07)
    else:dim=(length,.095,.073);dim2=(length-.07,.026,.052)
    box('metal','967951',center,dim)
    box('glow','f0c795',(x,y-.0505,z),dim2)
display('north window',(24.56,6.14,42.24),True,1.14)
display('south window',(24.55,6.14,49.70),True,1.14)
display('return window',(26.75,5.98,50.46),False,1.10)

for (mode,key),(verts,faces,colors,feature_ids) in batches.items():
    mesh=bpy.data.meshes.new('S11 '+mode+' '+key)
    mesh.from_pydata(verts,[],faces);mesh.update()
    attr=mesh.color_attributes.new('Pigment','BYTE_COLOR','POINT')
    flat=[f for q in colors for f in q];attr.data.foreach_set('color',flat)
    mesh.color_attributes.active_color=attr
    layer=mesh.attributes.new('feature_id','INT','FACE');layer.data.foreach_set('value',feature_ids)
    # Correct winding per solid and triangulate non-planar, hard-surface cuts.
    bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4]);bm.to_mesh(mesh);bm.free()
    uv=mesh.uv_layers.new(name='Surface')
    for face in mesh.polygons:
        ix=max(range(3),key=lambda i:abs(face.normal[i]));axis=[n for n in range(3) if n!=ix]
        for j in face.loop_indices:
            v=mesh.vertices[mesh.loops[j].vertex_index].co;uv.data[j].uv=(v[axis[0]]*.38,v[axis[1]]*.38)
    mesh.materials.append(materials[key])
    ob=bpy.data.objects.new('S11 | '+mode+' | '+key,mesh);bpy.context.collection.objects.link(ob)
    ob['season']=mode;ob['authored_features']=', '.join(k for k,num in ids.items() if num in set(feature_ids))
    ob['source']='S11 surveyed atelier frontage';ob['cast_shadow']=True
bpy.context.scene['feature_index_json']=json.dumps(ids)
bpy.context.view_layer.update();bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',export_extras=True,export_all_vertex_colors=True)
print('@@FRONT@@',BLEND,GLB,GLB.stat().st_size,len(ids))
