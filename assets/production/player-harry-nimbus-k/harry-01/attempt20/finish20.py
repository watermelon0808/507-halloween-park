"""Smooth the jaw silhouette and fit the tear film and cotton neckline."""
import bpy, math
from mathutils import Vector

def apply():
    scene=bpy.context.scene
    if scene.get('H20_surface_finish'):raise ValueError('Surface finish already applied')
    body=scene.objects['Harry_Continuous_Body']
    # Retain the original editable base and sculpt levels. The fitted cage has
    # coarse contour edges under the chin and at the rim of the ear.
    sub=body.modifiers.new('Portrait | smooth jaw and ear contour','SUBSURF')
    sub.levels=1
    sub.render_levels=1
    body.modifiers.move(len(body.modifiers)-1,1)
    for side in ['L','R']:
        ob=scene.objects['Harry_Official_Eye_'+side]
        pupil=ob.data.vertices[0].co.copy()
        for v in ob.data.vertices:
            p=v.co
            rho=math.hypot(p.x-pupil.x,p.z-pupil.z)
            if rho>=.0102 or p.y<pupil.y-.006:continue
            # A common forward-facing optical axis replaces the asymmetrical
            # reflections from the faceted projection used on the base mesh.
            weight=min(1.,max(0.,(.0102-rho)/.0056))
            weight=weight*weight*(3-2*weight)
            radius=.0119
            depth=pupil.y-.00105-radius+math.sqrt(radius*radius-rho*rho)
            v.co.y=p.y+weight*(depth-p.y)
        ob.data.update()
    iris=bpy.data.materials['H19_Iris_Blue_Grey']
    sh=next(n for n in iris.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    sh.inputs['Specular IOR Level'].default_value=.42
    sh.inputs['Coat Weight'].default_value=.34
    sh.inputs['Coat Roughness'].default_value=.115
    shirt=scene.objects['H19 Poplin shirt front']
    for v in shirt.data.vertices:
        x,y,z=v.co
        if z<1.342 or y<.030:continue
        t=min(1.,(z-1.342)/.016)
        dip=.0103*math.exp(-(x/.032)**2)*t*t*(3-2*t)
        v.co.z-=dip
        v.co.y-=dip*.20
    shirt.data.update()
    scene['H20_surface_finish']=True
    bpy.context.view_layer.update()
