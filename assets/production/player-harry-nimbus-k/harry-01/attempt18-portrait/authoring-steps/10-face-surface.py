import bpy,math,json,random
from mathutils import Vector
from pathlib import Path
s=bpy.context.scene;body=s.objects['Harry_Continuous_Body']
assert not body.get('h18_face_surface_second_pass')
def g(v,c,w):return math.exp(-((v-c)/w)**2)
def warp(co):
    x,y,z=co;ax=abs(x);front=max(0,min(1,(y-.025)/.06))
    if z<1.32:return Vector(co)
    # Preserve the interocular width while reshaping only lower cheeks/jaw.
    lower=(.085*g(z,1.389,.024)+.060*g(z,1.433,.022))*front
    x*=1-min(.10,lower)
    z-=.0038*g(z,1.374,.022)*front
    # Move nose/lips together slightly, avoiding a pinched nasal tip.
    z-=.0018*g(ax,0,.039)*g(z,1.418,.026)*front
    mouth=g(z,1.402,.010)*g(x,0,.039)*front
    x*=1-.035*mouth
    z+=.0016*g(ax,.027,.010)*g(z,1.400,.010)*front
    # Neck gets a distinct youthful taper, not a wide straight cylinder.
    neck=g(z,1.327,.024)*(1-g(z,1.38,.04))
    x*=1-.07*neck
    return Vector((x,y,z))
for ob in s.objects:
    if ob==body or ob.name.startswith(('Harry_Subtle_Lightning','Harry_Official_Eye_','Harry_Iris_')):
        for v in ob.data.vertices:v.co=warp(v.co)
        ob.data.update()
# Paint spatially coherent flesh/lip variation into an explicit vertex layer.
attr=body.data.color_attributes.new(name='Harry18_Face_Color',type='FLOAT_COLOR',domain='CORNER')
for poly in body.data.polygons:
    for li in poly.loop_indices:
        x,y,z=body.data.vertices[body.data.loops[li].vertex_index].co;ax=abs(x)
        col=Vector((.46,.295,.225));front=max(0,min(1,(y-.05)/.055))
        lip=g(z,1.398,.0034)*g(x,0,.028)*front
        blush=g(z,1.431,.020)*g(ax,.045,.022)*front*.18
        nasal=g(z,1.428,.011)*g(x,0,.018)*front*.11
        col=col.lerp(Vector((.44,.175,.155)),lip*.56)
        col=col.lerp(Vector((.51,.245,.205)),min(.3,blush+nasal))
        # Small tonal variance at anatomical scale, not painted-in lighting.
        freckles=(math.sin(x*1600+z*430)*math.sin(z*1700+y*870))**10 if 1.41<z<1.45 else 0
        col*=1-freckles*.022*front
        attr.data[li].color=(*col,1)
mat=body.data.materials[0];nodes=mat.node_tree.nodes;links=mat.node_tree.links
p=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
for l in list(p.inputs['Base Color'].links):links.remove(l)
v=nodes.new('ShaderNodeVertexColor');v.layer_name=attr.name;links.new(v.outputs['Color'],p.inputs['Base Color'])
p.inputs['Subsurface Weight'].default_value=.07;p.inputs['Subsurface Scale'].default_value=.003
p.inputs['Roughness'].default_value=.52
rough=nodes.new('ShaderNodeTexNoise');rough.inputs['Scale'].default_value=170;rough.inputs['Detail'].default_value=2
r=nodes.new('ShaderNodeMapRange');r.inputs['From Min'].default_value=0;r.inputs['From Max'].default_value=1;r.inputs['To Min'].default_value=.44;r.inputs['To Max'].default_value=.60
links.new(rough.outputs['Fac'],r.inputs['Value']);links.new(r.outputs['Result'],p.inputs['Roughness'])
# Iris is lifted clear of the eyeball to remove coplanar flicker.
for ob in s.objects:
    if ob.name.startswith('Harry_Iris_'):
        for vtx in ob.data.vertices:vtx.co.y+=.00045
        ob.data.update()
body['h18_face_surface_second_pass']=True
report={'secondFacePass':True,'skinColorLayer':attr.name,'skinRequiresBake':True,'irisClearanceMeters':.00045,'eyebrows':{}}
for ob in s.objects:
    if ob.name.startswith('Harry_Eyebrow_'):
        pts=[v.co for v in ob.data.vertices]
        report['eyebrows'][ob.name]={'min':[min(v[i] for v in pts) for i in range(3)],'max':[max(v[i] for v in pts) for i in range(3)]}
Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01/attempt18-portrait/face-second-pass-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
result=report
