"""Derive genuine thin, planar cabin glazing in the assembled Blender scene.

No source blend is loaded/saved, no material/reflection is hidden, and all
existing parent transforms/pivots remain intact. Root calls after appending.
"""
import bpy
from mathutils import Vector


def refine_cabin_glass(assets, thickness=.004):
    """Replace five curved panes + one door pane per cabin by closed flat solids."""
    if not .002<=thickness<=.006:
        raise ValueError('Cabin glazing thickness must stay between 2 and 6 mm.')
    cache={};records=[];skipped=0
    for obj in list(assets.all_objects):
        if not obj or obj.type!='MESH':continue
        is_door=obj.name.startswith('Cabin_door_glass')
        is_side=obj.name.startswith('Cabin_recessed_glass_panel')
        if not(is_door or is_side):continue
        if obj.get('e2_cabin_glass_revision')=='closed-planar-v1':skipped+=1;continue
        old=obj.data;key=(old.as_pointer(),is_door)
        if key not in cache:
            vertices=[v.co.copy()for v in old.vertices]
            low=min(v.z for v in vertices);high=max(v.z for v in vertices)
            if is_door:
                y=sum(v.y for v in vertices)/len(vertices)
                a=Vector((min(v.x for v in vertices),y,0));b=Vector((max(v.x for v in vertices),y,0))
            else:
                xy=list({(round(v.x,8),round(v.y,8))for v in vertices})
                # Each source arc spans less than pi: its furthest pair is the
                # two frame-side endpoints. A straight chord is genuinely flat.
                pair=max(((p,q)for p in xy for q in xy),key=lambda pq:(pq[0][0]-pq[1][0])**2+(pq[0][1]-pq[1][1])**2)
                a,b=Vector((*pair[0],0)),Vector((*pair[1],0))
            tangent=(b-a).normalized();normal=tangent.cross(Vector((0,0,1))).normalized()
            if not is_door and normal.dot((a+b)*.5)<0:
                a,b=b,a;tangent=-tangent;normal=-normal
            quad=[Vector((a.x,a.y,low)),Vector((b.x,b.y,low)),Vector((b.x,b.y,high)),Vector((a.x,a.y,high))]
            points=[tuple(v+normal*sign*thickness/2)for sign in [1,-1]for v in quad]
            faces=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
            mesh=bpy.data.meshes.new('E2_DERIVED_flat_glass_'+old.name)
            mesh.from_pydata(points,[],faces);mesh.update()
            for polygon in mesh.polygons:polygon.use_smooth=False
            for material in old.materials:mesh.materials.append(material)
            uv=mesh.uv_layers.new(name='UVMap')
            for polygon in mesh.polygons:
                for li,coord in zip(polygon.loop_indices,[(0,0),(1,0),(1,1),(0,1)]):uv.data[li].uv=coord
            mesh['authoring']='Blender assembly-derived mesh'
            mesh['source_mesh']=old.name;mesh['physical_thickness_metres']=thickness
            mesh['geometry']='8 vertices / 6 closed planar quad faces; opposite front/back normals; no curved shading'
            mesh['visual_approval']='pending';cache[key]=mesh
        obj.data=cache[key]
        for mod in list(obj.modifiers):
            if mod.type in {'SOLIDIFY','BEVEL','SUBSURF','WEIGHTED_NORMAL','NORMAL_EDIT'}:obj.modifiers.remove(mod)
        # No bevel is required at this viewing scale. In particular, no rounded
        # face normals are permitted across an optical pane or its thin rim.
        obj['e2_cabin_glass_revision']='closed-planar-v1'
        obj['e2_cabin_glass_source_mesh']=old.name
        obj['e2_cabin_glass_thickness_m']=thickness
        obj['e2_cabin_glass_scope']='Derived only in assembled master; original source pack unchanged.'
        records.append({'object':obj.name,'kind':'door'if is_door else'side','oldMesh':old.name,'newMesh':obj.data.name,'thicknessMetres':thickness})
    bpy.context.view_layer.update()
    return{'helper':'refine_cabin_glass','sourcePackChanged':False,'parentsTransformsMaterialsPreserved':True,'hideOrAlphaOverrideUsed':False,'closedPlanarThicknessMetres':thickness,'replaced':len(records),'sidePanes':sum(r['kind']=='side'for r in records),'doorPanes':sum(r['kind']=='door'for r in records),'newUniqueMeshes':len(cache),'alreadyDerivedSkipped':skipped,'objects':records,'stage':'Blender assembly geometry derivative; actual FP/TP render review remains required.'}
