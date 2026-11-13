"""Read-only CPU inspection of the existing lighting master; never save/render."""
from pathlib import Path
import bpy, json, math, hashlib, datetime
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'assets/production/world-v1/master/world-v1-lighting-v2.blend'
OUT=ROOT/'output/world-v1-r4-existing-light-inspection.json'
def native(p):return {'x':float(p.x),'n':float(p.y),'h':float(p.z)}
def game(p):return {'x':float(p.x),'y':float(p.z),'z':float(-p.y)}
def custom(o):
    result={}
    for k in o.keys():
        v=o[k]
        if isinstance(v,(str,int,float,bool)):result[k]=v
    return result
def corners(o):return [o.matrix_world@Vector(v)for v in o.bound_box]
def center(o):return sum(corners(o),Vector())/8
def box(points):return {'min':[float(min(p[i]for p in points))for i in range(3)],'max':[float(max(p[i]for p in points))for i in range(3)]}
def materials(o):
    out=[]
    for m in o.data.materials:
        if not m:continue
        entry={'name':m.name,'properties':custom(m),'diffuseColor':list(m.diffuse_color),'principled':[]}
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type!='BSDF_PRINCIPLED':continue
                inputs={}
                for k in ['Base Color','Metallic','Roughness','Transmission Weight','Alpha','Emission Color','Emission Strength']:
                    s=n.inputs.get(k)
                    if s:
                        v=s.default_value
                        inputs[k]={'linked':s.is_linked,'value':list(v)if hasattr(v,'__len__')else float(v)}
                entry['principled'].append(inputs)
        out.append(entry)
    return out

print('R4_LIGHT_INSPECTION_READ_ONLY_BEGIN',flush=True)
scene=bpy.context.scene
meshes=[o for o in scene.objects if o.type=='MESH']
lamps=[o for o in meshes if any(w in o.name.lower()for w in ['lantern','lamp','furnace','banked embers'])]
regions={'ocean','underground'}
lights=[o for o in scene.objects if o.type=='LIGHT'and o.name.startswith('M2_')and o.get('region')in regions]
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':str(SOURCE.relative_to(ROOT)).replace('\\','/'),'sourceSha256':None,'mode':'Read-only Blender CPU data/geometry inspection; no save, render or GPU work.','coordinates':'Native world X,N,H (Z-up); gameWorldPos=X,H,-N.','method':'World matrices/bounds and raw authored mesh BVH rays. Bevel modifiers are recorded, not expanded in ray BVH; direct center rays through flat cap faces are unaffected. Shadow-disabled diffusers are reported but excluded from shadow blockers.','sceneFrame':scene.frame_current,'regionCounts':{},'lights':[],'objects':{},'limitations':['No rendered brightness or complete-scene indirect-light evaluation.','Point lights emit in all directions; their local -Z is diagnostic, not a spotlight direction.','Near-fixture rays test related/nearby lamp geometry only, not all region buildings.']}
bvhs={}
def bvh(o):
    if o.name not in bvhs:
        vs=[o.matrix_world@v.co for v in o.data.vertices]
        bvhs[o.name]=BVHTree.FromPolygons(vs,[list(p.vertices)for p in o.data.polygons],all_triangles=False)
    return bvhs[o.name]
def record(o):
    if o.name in report['objects']:return
    cs=corners(o)
    report['objects'][o.name]={'name':o.name,'data':o.data.name,'worldCenter':native(center(o)),'boundsNativeXNH':box(cs),'boundsGameXYZ':box([Vector((p.x,p.z,-p.y))for p in cs]),'worldMatrixRowMajor':[list(row)for row in o.matrix_world],'visibleShadow':bool(o.visible_shadow),'hideRender':bool(o.hide_render),'properties':custom(o),'materials':materials(o),'meshVertices':len(o.data.vertices),'meshFaces':len(o.data.polygons),'modifiers':[{'name':m.name,'type':m.type,'showRender':m.show_render,**({'width':float(m.width)}if m.type=='BEVEL'else{})}for m in o.modifiers]}
def cast(p,d,objects,length=12):
    hits=[]
    for o in objects:
        if not o.visible_shadow or o.hide_render:continue
        q,n,index,distance=bvh(o).ray_cast(p+d*.0001,d,length)
        if q is not None:
            hits.append({'object':o.name,'distance':float(distance),'pointNative':native(q),'normalNative':native(n),'faceIndex':index,'material':o.data.materials[o.data.polygons[index].material_index].name if o.data.materials else None})
    return min(hits,key=lambda x:x['distance'])if hits else None

for light in sorted(lights,key=lambda o:(o['region'],o.name)):
    region=light['region'];report['regionCounts'][region]=report['regionCounts'].get(region,0)+1
    p=light.matrix_world.translation.copy();source=str(light.get('source_object',''));source_obj=scene.objects.get(source)
    related=[]
    if source_obj:
        if source_obj.type=='MESH':related.append(source_obj)
        related.extend(o for o in source_obj.children_recursive if o.type=='MESH')
    related.extend(o for o in lamps if (source and o.name.startswith(source)or(center(o)-p).length<2.7))
    related=list({o.name:o for o in related}.values())
    for o in related:record(o)
    caps=[o for o in related if 'cap'in o.name.lower()and(center(o)-p).length<2]
    downward=[]
    for polar in [0,20,35,50,65,80]:
        for azimuth in ([0]if polar==0 else range(0,360,45)):
            t=math.radians(polar);a=math.radians(azimuth);d=Vector((math.sin(t)*math.cos(a),math.sin(t)*math.sin(a),-math.cos(t)))
            downward.append({'degreesFromDown':polar,'azimuth':azimuth,'firstShadowHit':cast(p,d,related)})
    direction=(light.matrix_world.to_3x3()@Vector((0,0,-1))).normalized()
    item={'region':region,'name':light.name,'dataName':light.data.name,'type':light.data.type,'currentEnergy':float(light.data.energy),'dayEnergy':float(light.get('day_energy',light.data.energy)),'nightEnergy':float(light.get('night_energy',light.data.energy)),'color':list(light.data.color),'worldPos':native(p),'gameWorldPos':game(p),'source_object':source,'sourceObjectExists':source_obj is not None,'parent':light.parent.name if light.parent else None,'properties':custom(light),'directionNative':native(direction)if light.data.type!='POINT'else None,'directionGame':game(direction)if light.data.type!='POINT'else None,'directionMeaning':'omnidirectional point'if light.data.type=='POINT'else'actual local -Z emission normal','relatedObjects':[o.name for o in related],'capObjects':[o.name for o in caps],'downwardRays':downward,'forwardRay':cast(p,direction,related)if light.data.type!='POINT'else None}
    if light.data.type=='POINT':item['shadowSoftSize']=float(light.data.shadow_soft_size)
    if light.data.type=='AREA':item['area']={'shape':light.data.shape,'size':float(light.data.size),'sizeY':float(light.data.size_y)}
    report['lights'].append(item)
    print('R4_LIGHT',light.name,'pos',list(p),'down',downward[0]['firstShadowHit'],'caps',[o.name for o in caps],flush=True)

with SOURCE.open('rb')as f:report['sourceSha256']=hashlib.file_digest(f,'sha256').hexdigest()
OUT.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('R4_LIGHT_INSPECTION_COMPLETE',OUT,len(report['lights']),len(report['objects']),flush=True)
