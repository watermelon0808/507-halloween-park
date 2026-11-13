"""Original local-space ferris gondola, built with the installed Blender."""
import bpy
import bmesh
import math
import json
from pathlib import Path
from mathutils import Vector

OUT = Path(__file__).resolve().parents[1] / 'assets' / 'park'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
PARTS = []


def point(p): return Vector((p[0], -p[2], p[1]))


def material(name, color, roughness=.6, metal=0, emission=None):
    mat=bpy.data.materials.new(name);mat.use_nodes=True;mat.diffuse_color=(*color,1)
    node=mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value=(*color,1)
    node.inputs['Roughness'].default_value=roughness
    node.inputs['Metallic'].default_value=metal
    if emission:
        node.inputs['Emission Color'].default_value=(*emission,1)
        node.inputs['Emission Strength'].default_value=.12
    return mat


iron=material('Ferris_Blackened_Bronze',(.045,.055,.055),.42,.7)
gold=material('Ferris_Antique_Gold',(.40,.29,.14),.43,.68)
teal=material('Ferris_Deep_Teal',(.035,.135,.125),.54,.16)
wine=material('Ferris_Oxblood_Enamel',(.20,.045,.065),.55,.13)
leather=material('Ferris_Oxblood_Cushion',(.29,.085,.10),.73)
wood=material('Ferris_Walnut_Deck',(.19,.105,.055),.78)
ivory=material('Ferris_Carved_Ivory',(.60,.51,.36),.68)
glow=material('Ferris_Glow_Amber',(.38,.20,.045),.24,.1,(1,.56,.20))
MATERIALS=[iron,gold,teal,wine,leather,wood,ivory,glow]


def register(obj,name,mat,smooth=False):
    obj.name=name;obj.data.materials.append(mat)
    if obj.type=='MESH':
        for polygon in obj.data.polygons:polygon.use_smooth=smooth
    PARTS.append(obj);return obj


def bevel(obj,width=.02,segments=2):
    mod=obj.modifiers.new('Rounded crafted edge','BEVEL');mod.width=width;mod.segments=segments
    return obj


def mesh(name,vertices,faces,mat,edge=0):
    data=bpy.data.meshes.new(name);data.from_pydata([point(p) for p in vertices],[],faces);data.update()
    bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free()
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj);register(obj,name,mat)
    if edge:bevel(obj,edge)
    return obj


def block(name,p,size,mat,edge=.02):
    bpy.ops.mesh.primitive_cube_add(size=1,location=point(p));obj=bpy.context.object
    obj.scale=(size[0],size[2],size[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    register(obj,name,mat)
    if edge:bevel(obj,edge)
    return obj


def ball(name,p,scale,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=1,location=point(p));obj=bpy.context.object
    obj.scale=(scale[0],scale[2],scale[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return register(obj,name,mat,True)


def tube(name,points,radius,mat):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.resolution_u=3;data.bevel_depth=radius;data.bevel_resolution=1
    spline=data.splines.new('BEZIER');spline.bezier_points.add(len(points)-1)
    for vertex,p in zip(spline.bezier_points,points):
        vertex.co=point(p);vertex.handle_left_type=vertex.handle_right_type='AUTO'
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj)
    return register(obj,name,mat)


def outline(a,b,r=.25,n=5):
    vertices=[]
    for cx,cz,start in [(a-r,b-r,0),(-a+r,b-r,90),(-a+r,-b+r,180),(a-r,-b+r,270)]:
        for i in range(n):
            angle=math.radians(start+i/(n-1)*90)
            vertices.append((cx+math.cos(angle)*r,cz+math.sin(angle)*r))
    return vertices


def loft(name,levels,mat,r=.25,edge=.01,caps=(True,True)):
    vertices=[]
    for y,a,b in levels:
        vertices += [(x,y,z) for x,z in outline(a,b,min(r,a*.5,b*.5))]
    count=len(vertices)//len(levels);faces=[tuple(range(count))] if caps[0] else []
    for row in range(len(levels)-1):
        for i in range(count):faces.append((row*count+i,(row+1)*count+i,(row+1)*count+(i+1)%count,row*count+(i+1)%count))
    if caps[1]:faces.append(tuple((len(levels)-1)*count+i for i in range(count-1,-1,-1)))
    return mesh(name,vertices,faces,mat,edge)


def band(name,y,a,b,mat,r=.25,thickness=.025):
    outer=outline(a,b,r);inner=outline(a-.06,b-.06,max(.05,r-.03));n=len(outer)
    vertices=[(x,py,z) for py in [y-thickness/2,y+thickness/2] for x,z in outer+inner]
    faces=[]
    for i in range(n):
        j=(i+1)%n
        faces += [(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),(i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)]
    return mesh(name,vertices,faces,mat,.009)


def turned_post(x,z):
    profile=[(-.64,.09),(-.48,.09),(-.42,.065),(-.23,.065),(-.17,.048),(.85,.045),(1.13,.055),(1.24,.085),(1.43,.085)]
    vertices=[];sides=10
    for y,radius in profile:
        for i in range(sides):
            a=i/sides*math.tau;vertices.append((x+math.cos(a)*radius,y,z+math.sin(a)*radius))
    faces=[]
    for row in range(len(profile)-1):
        for i in range(sides):faces.append((row*sides+i,row*sides+(i+1)%sides,(row+1)*sides+(i+1)%sides,(row+1)*sides+i))
    mesh('Turned bronze frame pillar',vertices,faces,iron)
    for y in [-.4,1.22,1.39]:
        tube('Pillar gilded collar',[(x+math.cos(i/12*math.tau)*.087,y,z+math.sin(i/12*math.tau)*.087) for i in range(13)],.014,gold)


# A shaped, thick platform with a separate carved apron and visible wooden deck.
loft('Scalloped heavy gondola plinth',[(-.87,1.37,1.08),(-.82,1.49,1.20),(-.75,1.49,1.20),(-.68,1.38,1.09)],iron,.32,.025,(True,False))
band('Plinth lower bronze moulding',-.80,1.48,1.19,gold,.31,.035)
apron=loft('Teal curved apron',[(-.72,1.34,1.04),(-.26,1.30,1.01),(-.18,1.25,.98)],teal,.32,.018,(False,False))
wall=apron.modifiers.new('Hollow carved skirt thickness','SOLIDIFY');wall.thickness=.045
band('Apron sculpted upper lip',-.18,1.28,1.02,gold,.28,.045)
# A solid deck backs the plank joints so there are no visual holes beneath the feet.
block('Solid walnut floor',(0,-.745,0),(2.50,.07,1.86),wood,.025)
for i in range(8):block('Inset deck plank',(0,-.708,(i-3.5)*.225),(2.44,.016,.215),wood,.006)
for side in [-1,1]:
    tube('Sculpted apron front wave',[(side*.08,-.34,1.057),(side*.35,-.26,1.078),(side*.72,-.43,1.078),(side*1.14,-.30,1.045)],.025,gold)
    tube('Apron acanthus leaf',[(side*.37,-.51,1.08),(side*.57,-.38,1.095),(side*.81,-.56,1.072)],.018,ivory)
    for x in [.22,.54,.88,1.12]:ball('Apron bronze rivet',(side*x,-.61,1.074),(.022,.022,.012),gold)
    for z in [-.62,0,.62]:
        ball('Side apron medallion',(side*1.33,-.43,z),(.025,.11,.12),wine)
        tube('Side apron curl',[(side*1.345,-.54,z-.17),(side*1.345,-.30,z),(side*1.345,-.5,z+.17)],.018,gold)

# The original seat plane is unchanged: cushion top -.15 and back near z-.76.
loft('Walnut bench foundation',[(-.63,.96,.28),(-.34,.94,.27)],wood,.12,.025)
for obj in PARTS[-1:]:obj.location+=point((0,0,-.51))
block('Deep wine seat cushion',(0,-.25,-.51),(1.86,.20,.52),leather,.085)
block('Tufted low back cushion',(0,.08,-.805),(1.84,.62,.17),leather,.095)
for x in [-.58,0,.58]:
    for y in [-.04,.19]:ball('Cushion covered button',(x,y,-.704),(.023,.023,.014),gold)
tube('Backrest carved crest',[(-.97,.27,-.83),(-.61,.47,-.85),(0,.51,-.85),(.61,.47,-.85),(.97,.27,-.83)],.039,gold)
for side in [-1,1]:
    block('Carved walnut arm support',(side*.98,-.20,-.44),(.10,.47,.42),wood,.035)
    tube('Curled armrest',[(side*.96,.02,-.72),(side*1.01,.09,-.48),(side*1.01,.08,-.12),(side*.98,-.04,-.06)],.048,gold)
    tube('Side safety rail',[(side*1.11,.06,-.79),(side*1.18,.11,-.25),(side*1.18,.11,.44),(side*1.09,.08,.84)],.038,iron)
    tube('Low side scroll',[ (side*1.16,-.08,-.05),(side*1.18,.08,.15),(side*1.18,-.05,.39),(side*1.16,-.12,.18)],.023,gold)
block('Front clear-view sill',(0,.10,.91),(2.20,.10,.12),gold,.025)
block('Low front burgundy skirt',(0,-.045,.96),(2.19,.19,.075),wine,.03)
tube('Footrest bronze rail',[(-.85,-.57,.40),(0,-.57,.43),(.85,-.57,.40)],.033,gold)

# Slender turned supports flow into arched crowns instead of meeting a flat box roof.
for x in [-1.13,1.13]:
    for z in [-.84,.84]:turned_post(x,z)
for z in [-.84,.84]:
    tube('Grand front and rear ogive arch',[(-1.13,1.23,z),(-1.03,1.48,z),(-.62,1.68,z),(0,1.80,z),(.62,1.68,z),(1.03,1.48,z),(1.13,1.23,z)],.053,gold)
for x in [-1.13,1.13]:
    tube('Side arched crown',[(x,1.26,-.84),(x,1.53,-.47),(x,1.63,0),(x,1.53,.47),(x,1.26,.84)],.040,iron)

# A six-course curved canopy with ribs and a small open crown; underside >=1.55.
roof_levels=[(1.55,1.38,1.10),(1.63,1.47,1.18),(1.77,1.28,1.04),(1.93,.91,.74),(2.04,.49,.40),(2.08,.17,.14)]
canopy=loft('Curved teal canopy shell',[(y+.06,a,b) for y,a,b in roof_levels],teal,.32,.014,(False,True))
wall=canopy.modifiers.new('Curved interior ceiling thickness','SOLIDIFY');wall.thickness=.05
band('Canopy copper rolled eave',1.61,1.48,1.19,gold,.33,.035)
band('Burgundy scalloped canopy fascia',1.65,1.43,1.14,wine,.30,.045)
for xside,zside in [(-1,-1),(-1,1),(1,-1),(1,1),(0,-1),(0,1)]:
    pts=[]
    for y,a,b in roof_levels:
        pts.append((xside*a*.86,y+.085,zside*b*.94))
    tube('Canopy curved gilded rib',pts,.018,gold)
for side in [-1,1]:
    for x in [.35,.78,1.13]:
        tube('Raised canopy scroll',[(side*(x-.13),1.72,1.13),(side*x,1.83,1.04),(side*(x+.13),1.72,1.13)],.017,gold)
    # Lamps sit outside the central front viewing box and below the side cornice.
    ball('Warm side lantern',(side*1.18,1.29,.27),(.095,.12,.095),glow)
    for z in [.19,.35]:tube('Lantern protective cage',[(side*1.18,1.15,z),(side*1.18,1.43,z)],.014,iron)
    tube('Crown curled finial',[(side*.29,2.08,0),(side*.30,2.24,0),(side*.13,2.29,0),(side*.12,2.19,0)],.018,gold)
ball('Canopy crown pearl',(0,2.20,0),(.065,.09,.065),ivory)

# Native source retains individual pieces and curves for later editing.
source=bpy.data.collections.new('SOURCE_EDITABLE_unhide_to_edit');bpy.context.scene.collection.children.link(source)
source.hide_render=True;source.hide_viewport=True
for obj in PARTS:
    copy=obj.copy();copy.data=obj.data.copy();copy.name='SOURCE__'+obj.name;source.objects.link(copy)
for obj in list(PARTS):
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
    if obj.type=='CURVE':bpy.ops.object.convert(target='MESH')
    for mod in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=mod.name)

merged=[]
for mat in MATERIALS:
    objects=[obj for obj in bpy.context.scene.objects if not obj.name.startswith('SOURCE__') and obj.type=='MESH' and obj.data.materials and obj.data.materials[0]==mat]
    if not objects:continue
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();obj=bpy.context.object
    obj.name='Cabinet__'+mat.name;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    for polygon in obj.data.polygons:polygon.use_smooth=True
    weighted=obj.modifiers.new('Weighted crafted normals','WEIGHTED_NORMAL');weighted.keep_sharp=True
    bpy.ops.object.modifier_apply(modifier=weighted.name)
    merged.append(obj)

bpy.ops.object.empty_add(type='PLAIN_AXES',location=(0,0,0));cabinet=bpy.context.object;cabinet.name='cabinet'
for obj in merged:obj.parent=cabinet
triangles=0
for obj in merged:obj.data.calc_loop_triangles();triangles+=len(obj.data.loop_triangles)
if triangles>19500:
    ratio=19000/triangles
    for obj in merged:
        bpy.context.view_layer.objects.active=obj
        reduction=obj.modifiers.new('Cabinet delivery detail limit','DECIMATE');reduction.ratio=ratio;reduction.use_collapse_triangulate=True
        bpy.ops.object.modifier_apply(modifier=reduction.name)
    triangles=0
    for obj in merged:obj.data.calc_loop_triangles();triangles+=len(obj.data.loop_triangles)
bpy.ops.object.select_all(action='DESELECT');cabinet.select_set(True)
for obj in merged:obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'ferris-cabinet.glb'),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=False,export_normals=True,export_cameras=False,export_lights=False)

# Preview objects are excluded from the exported template.
bpy.ops.mesh.primitive_plane_add(size=200,location=point((0,-.88,0)));ground=bpy.context.object;ground.name='PREVIEW_ground'
preview_mat=bpy.data.materials.new('PREVIEW_ground_material');preview_mat.diffuse_color=(.035,.045,.06,1);ground.data.materials.append(preview_mat)
bpy.ops.object.camera_add(location=point((5.4,2.8,6.5)));camera=bpy.context.object;camera.name='PREVIEW_camera';camera.data.lens=52
camera.rotation_euler=(point((0,.55,0))-camera.location).to_track_quat('-Z','Y').to_euler()
scene=bpy.context.scene;scene.camera=camera
for name,p,power,size,color in [('Key',(1,6,5),550,5,(1,.79,.53)),('Fill',(-5,3,1),420,4,(.32,.57,1)),('Rim',(2,4,-5),650,3,(.35,.75,1))]:
    data=bpy.data.lights.new('PREVIEW_'+name,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=color
    obj=bpy.data.objects.new('PREVIEW_'+name,data);scene.collection.objects.link(obj);obj.location=point(p);obj.rotation_euler=(point((0,.5,0))-obj.location).to_track_quat('-Z','Y').to_euler()
try:scene.render.engine='BLENDER_EEVEE'
except TypeError:scene.render.engine='BLENDER_EEVEE_NEXT'
scene.render.resolution_x=1280;scene.render.resolution_y=960;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
scene.world.color=(.045,.06,.10);scene.view_settings.view_transform='AgX'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'ferris-cabinet.blend'))
scene.render.filepath=str(OUT/'ferris-preview-exterior-day.png');bpy.ops.render.render(write_still=True)
glow.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=2.22
for obj in scene.objects:
    if obj.type=='LIGHT':obj.data.energy*=.35
scene.world.color=(.008,.012,.03)
scene.render.filepath=str(OUT/'ferris-preview-exterior-night.png');bpy.ops.render.render(write_still=True)
# A true seat-eye preview, with distant studio markers used only for checking the opening.
camera.location=point((0,.51,-.34));camera.data.lens=16;scene.render.resolution_y=720
camera.rotation_euler=(point((0,.51,8))-camera.location).to_track_quat('-Z','Y').to_euler()
for x in [-2.5,2.5]:
    bpy.ops.mesh.primitive_cube_add(size=1,location=point((x,.4,7)));obj=bpy.context.object;obj.name='PREVIEW_distant_marker';obj.scale=(.6,.8,2);obj.data.materials.append(preview_mat)
scene.render.filepath=str(OUT/'ferris-preview-first-person.png');bpy.ops.render.render(write_still=True)
report={'asset':'ferris-cabinet.glb','triangles':triangles,'materials':len(merged),'draws_per_cabin':len(merged),'file_bytes':(OUT/'ferris-cabinet.glb').stat().st_size,'blender':bpy.app.version_string,'local_origin':[0,0,0],'first_person_eye':[0,.51,-.34],'forward':[0,0,1],'window_clear_box':{'x':[-.6,.6],'y':[.2,1.05]},'seat_top':-.15,'floor_top':-.7,'textures':'None; original geometry and glTF PBR factors'}
(OUT/'ferris-build-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('FERRIS_ART_BUILD',json.dumps(report))
