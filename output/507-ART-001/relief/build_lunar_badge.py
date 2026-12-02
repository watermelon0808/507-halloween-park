"""Build the cast bronze crest in Blender, with the back in the XZ plane (Y = 0).
Run with Blender's official MCP. Write only the asset datablocks to a new blend library.
"""
from pathlib import Path
from math import sin, cos, pi, hypot, sqrt
import bpy
import bmesh
from mathutils import Vector

out = Path(__file__).resolve().parent / 'lunar-badge.blend'
verts, faces, face_mats = [], [], []
def vertex(x, z, depth):
    verts.append((x, -depth, z))
    return len(verts)-1

def face(loop, mat):
    faces.append(tuple(loop))
    face_mats.append(mat)

def loft(rings, mat, closed=True):
    for idx, (a,b) in enumerate(zip(rings, rings[1:])):
        for j in range(len(a) if closed else len(a)-1):
            k=(j+1)%len(a)
            face((a[j],a[k],b[k],b[j]),mat)

def cubic(p0,p1,p2,p3,steps):
    out=[]
    for i in range(steps+1):
        t=i/steps
        out.append(tuple((1-t)**3*a+3*t*(1-t)**2*b+3*t*t*(1-t)*c+t**3*d for a,b,c,d in zip(p0,p1,p2,p3)))
    return out

# A shallow convex cast field. Two brass lips catch light at opposite angles.
path=[(0,.475),(.163,.352),(.300,.293),(.339,.245),(.322,-.056),(.274,-.208),
      (.183,-.331),(0,-.448),(-.183,-.331),(-.274,-.208),(-.322,-.056),
      (-.339,.245),(-.300,.293),(-.163,.352)]
rings=[]
for scale,depth in [(.965,0),(1,.012),(1,.033),(.986,.045),(.944,.053),(.913,.043),(.89,.045)]:
    rings.append([vertex(x*scale,z*scale,depth) for x,z in path])
for i in range(len(rings)-1): loft(rings[i:i+2],0 if i in [0,1,4] else 1)
face(rings[0][::-1],0)
middle=vertex(0,0,.065)
for i,a in enumerate(rings[-1]): face((a,rings[-1][(i+1)%len(path)],middle),2)

def stroke(points, width, depth, mat, taper=False):
    rows=[]
    for i,(x,z) in enumerate(points):
        u=i/(len(points)-1); a=points[max(0,i-1)];b=points[min(len(points)-1,i+1)]
        dx,dz=b[0]-a[0],b[1]-a[1];length=hypot(dx,dz)
        nx,nz=-dz/length,dx/length
        radius=width*(.27+.73*sin(pi*u)**.45) if taper else width
        rows.append([vertex(x+radius*nx*cos(2*pi*k/6), z+radius*nz*cos(2*pi*k/6), depth+radius*.68*sin(2*pi*k/6)) for k in range(6)])
    loft(rows,mat)
    face(rows[0][::-1],mat);face(rows[-1],mat)

# Repoussé leaves have an arched centre vein and undercut edges. Left and right
# stems meet at the bottom bow. Tips taper rather than stacking spheres.
def leaf(ax,az,bx,bz,halfwidth,mat):
    dx,dz=bx-ax,bz-az;length=hypot(dx,dz);nx,nz=-dz/length,dx/length
    base=vertex(ax,az,.064);tip=vertex(bx,bz,.069);rows=[]
    for u in (.14,.38,.60,.82):
        w=halfwidth*sin(pi*u)**.85
        midx=ax+dx*u;midz=az+dz*u
        rows.append([vertex(midx+nx*w,midz+nz*w,.073),vertex(midx,midz,.079+.021*sin(u*pi)),
                     vertex(midx-nx*w,midz-nz*w,.073),vertex(midx,midz,.058)])
    for j in range(4):face((base,rows[0][j],rows[0][(j+1)%4]),mat)
    loft(rows,mat)
    for j in range(4):face((rows[-1][j],tip,rows[-1][(j+1)%4]),mat)

for sign in (-1,1):
    stem=cubic((sign*.035,-.333),(sign*.27,-.25),(sign*.325,.015),(sign*.236,.203),24)
    stroke(stem,.012,.079,1,True)
    for i in (4,8,12,16,20):
        x,z=stem[i]
        leaf(x,z,x+sign*.074,z+.055,.022,3)
        leaf(x,z,x-sign*.043,z+.079,.020,1)
    x,z=stem[22];leaf(x,z,sign*.191,.262,.021,3)

# Upturned crescent cast as a continuous tapering ribbon, matching the crown.
chords=36
rows=[]
for i in range(1,chords):
    t=i/chords;theta=pi*(1+t)
    x=.171*cos(theta); outer=.143+.215*sin(theta)
    inner=.143+.148*sin(theta)-.004*sin(theta)**2
    rows.append([vertex(x,outer,.079),vertex(x,outer*.67+inner*.33,.107),
                 vertex(x,inner,.085),vertex(x,inner,.064),vertex(x,outer,.064)])
loft(rows,1)
for row,x in ((rows[0],-.171),(rows[-1],.171)):
    end=vertex(x,.143,.076)
    for i,a in enumerate(row):face((a,row[(i+1)%len(row)],end),1)

def jewel(x,z,r,depth,mat):
    outer=[vertex(x+(r if i%2==0 else r*.30)*sin(i*pi/4), z+(r if i%2==0 else r*.30)*cos(i*pi/4),depth) for i in range(8)]
    # Each riveted motif has a flush foot seated inside the enamel plate.
    peak=vertex(x,z,depth+r*.23); bottom=vertex(x,z,.038)
    for i,a in enumerate(outer):
        b=outer[(i+1)%8];face((a,b,peak),mat);face((b,a,bottom),mat)
jewel(0,.222,.071,.076,3)
jewel(0,-.301,.038,.075,3)
jewel(0,.389,.026,.055,1)
jewel(0,-.380,.021,.055,1)

mesh=bpy.data.meshes.new('507 cast relief tooling')
mesh.from_pydata(verts,[],faces);mesh.update()
obj=bpy.data.objects.new('ART001_LunarBadge',mesh)
materials=[]
for name,col,m,r in [('Aged brass edge',(.235,.116,.035),.82,.37),
                     ('Lathe polished brass',(.58,.30,.086),.83,.31),
                     ('Midnight enamel',(.021,.048,.086),.16,.31),
                     ('Pale burnished brass',(.72,.47,.17),.81,.34)]:
    mat=bpy.data.materials.new('507 badge - '+name);mat.use_nodes=True
    bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value=(*col,1)
    bsdf.inputs['Roughness'].default_value=r;bsdf.inputs['Metallic'].default_value=m
    mat.diffuse_color=(*col,1);mesh.materials.append(mat);materials.append(mat)
for poly,mat in zip(mesh.polygons,face_mats): poly.material_index=mat
bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(mesh);bm.free()
# Scale only the horizontal die to the 760 mm seat. Geometry and normals are baked.
for v in mesh.vertices: v.co.x*=.76/(2*.339)
uv=mesh.uv_layers.new(name='Cast face planes')
for p in mesh.polygons:
    n=p.normal
    for i in p.loop_indices:
        co=mesh.vertices[mesh.loops[i].vertex_index].co
        if abs(n.y)>=max(abs(n.x),abs(n.z)):
            u,v=co.x,co.z
        elif abs(n.x)>abs(n.z):
            u,v=co.y,co.z
        else:
            u,v=co.x,co.y
        uv.data[i].uv=(u+.5,v+.5)
mesh.update()
obj['source']='507-ART-001 original Blender cast detail, S01 scrollwork and banner motif'
obj['mount']='Facing -Y. Back at Y=0. Width 760 mm.'
bpy.data.libraries.write(str(out),{obj},fake_user=True,compress=True)
mesh.calc_loop_triangles()
result={'file':str(out),'vertices':len(mesh.vertices),'triangles':len(mesh.loop_triangles),'materials':len(mesh.materials),'bytes':out.stat().st_size}
bpy.data.objects.remove(obj)
bpy.data.meshes.remove(mesh)
for mat in materials: bpy.data.materials.remove(mat)

