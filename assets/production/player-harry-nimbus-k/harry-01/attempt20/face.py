"""First-year portrait fitting on the final 19 rig. Coordinates and lengths are in metres."""
import math
from pathlib import Path
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
TEX = HERE / 'textures'
EYE_X = .03115
EYE_Z = 1.46735


def smooth(a,b,x):
    t=min(1.,max(0.,(x-a)/(b-a)))
    return t*t*(3.-2.*t)


def bell(x,centre,width):
    return math.exp(-((x-centre)/width)**2)


def face_point(x,y,z):
    """Fitting the lower face, alae, mouth corners, orbital rims and brows together."""
    if z<1.33 or z>1.52:
        return (x,y,z)
    side=1 if x>=0 else -1
    a=abs(x)
    front=smooth(.035,.096,y)
    sidewall=smooth(-.015,.080,y)
    dx=dy=dz=0.
    # Keep the temples and ears stable while tapering the sides of the mid-face.
    jaw=smooth(.006,.093,y)
    dx+=side*.0047*bell(a,.052,.024)*bell(z,1.400,.029)*jaw
    dx+=side*.0050*bell(a,.032,.017)*bell(z,1.384,.018)*jaw
    dx-=side*.0020*bell(a,.061,.019)*bell(z,1.440,.026)*sidewall
    dx-=side*.0058*bell(a,.050,.019)*bell(z,1.36,.028)*(1-smooth(.055,.098,y))
    dz-=.0063*bell(z,1.383,.031)*bell(a,0,.085)*jaw*smooth(1.348,1.373,z)
    dz-=.0040*bell(z,1.387,.016)*bell(a,.034,.020)*jaw
    dx+=side*.0027*bell(a,.022,.013)*bell(z,1.385,.014)*front
    dy+=.0025*bell(a,.022,.016)*bell(z,1.382,.012)*front
    dy-=.0011*bell(a,0,.020)*bell(z,1.397,.006)*front
    # Lower the nasal base relative to the pupils. Widen the lateral alae, not the bridge.
    dz-=.0088*bell(z,1.434,.021)*bell(a,0,.024)*front
    dx+=side*.0027*bell(a,.014,.0065)*bell(z,1.435,.0095)*front
    dy+=.0020*bell(a,.012,.0056)*bell(z,1.435,.0070)*front
    dy+=.0012*bell(a,0,.0065)*bell(z,1.454,.016)*front
    dy-=.0025*bell(a,0,.010)*bell(z,1.439,.011)*front
    # Rounded malar plane, soft tear trough, slight hollow above the corner of the mouth.
    dy+=.0034*bell(a,.044,.022)*bell(z,1.444,.017)*front
    dy-=.0013*bell(a,.033,.018)*bell(z,1.457,.0045)*front
    dy-=.0021*bell(a,.043,.014)*bell(z,1.413,.011)*front
    # Broader smile line and dimples, with a gentler Cupid's bow and fuller lower vermilion.
    dz-=.0039*bell(z,1.409,.014)*bell(a,0,.073)*front
    dx+=side*.0033*bell(a,.024,.012)*bell(z,1.412,.009)*front
    dz-=.0022*bell(a,.025,.011)*bell(z,1.412,.011)*front
    dy-=.0021*bell(a,.029,.007)*bell(z,1.412,.006)*front
    dy+=.0018*bell(a,.012,.008)*bell(z,1.414,.004)*front
    dy+=.0011*bell(a,0,.017)*bell(z,1.403,.004)*front
    dz+=.00075*(1+.45*side)*bell(a,.026,.008)*bell(z,1.412,.007)*front
    dy+=.0013*bell(a,.037,.012)*bell(z,1.423,.013)*front
    dy+=.00085*bell(a,.0042,.0020)*bell(z,1.419,.005)*front
    # Expand the canthi and open upper/lower palpebral edges on their own continuous loops.
    orbital=bell(a,EYE_X,.022)*bell(z,EYE_Z,.013)*smooth(.080,.112,y)
    dx+=side*.28*(a-EYE_X)*orbital
    dz+=orbital*(.00065+.79*(z-EYE_Z)*bell(z,EYE_Z,.0048))
    dz+=.00090*bell(a,.044,.008)*bell(z,EYE_Z,.007)*front
    dz-=.00032*side*orbital
    # Move the hair-bearing ridge a little closer to the orbit; deepen only the lid fold.
    bw=bell(a,.031,.024)*bell(z,1.485,.009)*front
    dz-=.0050*bw
    dy+=.0025*bw
    dy-=.0020*bell(a,.032,.017)*bell(z,1.475,.0018)*front
    dy+=.0010*bell(a,.032,.017)*bell(z,1.464,.0022)*front
    return x+dx,y+dy,z+dz


def fit_eyes(obj):
    # The exposed far sclera follows the wider canthus. Keep the iris diameter close to 19.
    for v in obj.data.vertices:
        x,y,z=v.co
        cx=math.copysign(EYE_X,x)
        dx=x-cx
        dz=z-1.46767
        r=math.hypot(dx,dz)
        scale=.32-.115*smooth(.005,.011,r)
        v.co.x+=dx*scale
        v.co.z+=.00042+dz*(scale-.035)
        v.co.y+=.00035
    obj.data.update()


def fit_spectacles(scene,body):
    # Camera-facing rim is lower on the bridge, with the arms still supported above the ears.
    drop=.0049
    for obj in scene.objects:
        if not obj.name.startswith(('Harry_Round_Spectacle_Frame','Harry_Spectacle_Bridge',
                'Harry_Spectacle_Temple','Harry_Clear_Lens','H19_Spectacle_Pad_Arms','H19_Spectacle_Nose_Pads')):
            continue
        mw=obj.matrix_world; inv=mw.inverted()
        for v in obj.data.vertices:
            point=mw @ v.co
            blend=smooth(.012,.114,point.y) if 'Temple' in obj.name else 1.
            point.z-=drop*blend
            v.co=inv @ point
        obj.data.update()
    # Re-seat bridge pads on the sculpted nasal wall, maintaining the welded arm connection.
    bpy.context.view_layer.update()
    tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
    pads=scene.objects['H19_Spectacle_Nose_Pads']
    arm=scene.objects['H19_Spectacle_Pad_Arms']
    for side in [-1,1]:
        pts=[v for v in pads.data.vertices if v.co.x*side>0]
        centre=sum((v.co for v in pts),Vector())/len(pts)
        hit=tree.ray_cast((centre.x,.25,centre.z),(0,-1,0))[0]
        if hit is None:continue
        off=hit.y+.0007-centre.y
        for v in pts:v.co.y+=off
        for v in arm.data.vertices:
            if v.co.x*side>0:
                v.co.y+=off*(1-smooth(centre.z+.0008,centre.z+.0095,v.co.z))
    pads.data.update();arm.data.update()


def install_maps(mat,pairs):
    for node in mat.node_tree.nodes:
        if node.type!='TEX_IMAGE':continue
        name=Path(node.image.filepath).name
        if name not in pairs:continue
        file,space=pairs[name]
        im=bpy.data.images.load(str(TEX/file),check_existing=True)
        im.colorspace_settings.name=space
        im.pack()
        node.image=im


def finish_interfaces():
    """Resolve duplicate brow plantings and fit the wire temple behind the actual helix."""
    import bmesh
    scene=bpy.context.scene
    brow=scene.objects['H19_Brow_and_Lash_Fibres']
    if brow.get('year_one_face_contacts'):
        return
    # Each entry is the first vertex of a nine-vertex planted strand whose sidewall
    # has a near-coplanar overlap with a retained strand. Both upper lash lines remain.
    starts=(585,720,729,747,801,873,918,945,954,999,1026,1071,1116,1161,1560,
            1596,1605,1623,1677,1749,2028,2145,2217,2325,2550,2658,2685,2703,2730,2757)
    bm=bmesh.new()
    bm.from_mesh(brow.data)
    bm.verts.ensure_lookup_table()
    drop=[bm.verts[i] for start in starts for i in range(start,start+9)]
    bmesh.ops.delete(bm,geom=drop,context='VERTS')
    bm.to_mesh(brow.data)
    bm.free()
    brow.data.update()
    tree=BVHTree.FromObject(scene.objects['Harry_Continuous_Body'],bpy.context.evaluated_depsgraph_get())
    for sign in (-1,1):
        ob=scene.objects['Harry_Spectacle_Temple_'+str(sign)]
        vs=ob.data.vertices
        start=sum((v.co for v in vs[56:64]),Vector())/8
        guide=[
            (start.y,start.z),(.0460,1.4719),(.0386,1.4751),(.0320,1.4757),
            (.0260,1.4738),(.0221,1.4696),(.0192,1.4636),(.0174,1.4567),(.0166,1.4497),
        ]
        for ring in range(8,25):
            t=(ring-7)/17*8
            k=min(7,int(t))
            a=t-k
            p0,p1,p2,p3=[Vector(guide[max(0,min(8,i))]) for i in (k-1,k,k+1,k+2)]
            y,z=.5*(2*p1+(-p0+p2)*a+(2*p0-5*p1+4*p2-p3)*a*a+(-p0+3*p1-3*p2+p3)*a**3)
            hit=tree.ray_cast((sign*.18,y,z),(-sign,0,0))[0]
            if hit is None:
                raise ValueError('Cannot locate the temporal surface')
            centre=Vector((hit.x+sign*(.00056+.00041*(1-a) if k==0 else .00056),y,z))
            row=vs[ring*8:ring*8+8]
            old=sum((v.co for v in row),Vector())/8
            for v in row:
                v.co+=centre-old
        ob.data.update()
    brow['year_one_face_contacts']=True
    bpy.context.view_layer.update()


def apply():
    scene=bpy.context.scene
    body=scene.objects['Harry_Continuous_Body']
    if body.get('year_one_face_20'):
        raise ValueError('The 20 portrait fitting is already present.')
    for name in ('Harry_Continuous_Body','H19_Brow_and_Lash_Fibres'):
        ob=scene.objects[name]
        for v in ob.data.vertices:v.co=face_point(*v.co)
        ob.data.update()
    for name in ('Harry_Official_Eye_R','Harry_Official_Eye_L'):
        fit_eyes(scene.objects[name])
    fit_spectacles(scene,body)
    skin=bpy.data.materials['H19_Skin_Portrait']
    install_maps(skin,{'portrait-skin-color.png':('face20-albedo.png','sRGB'),
                       'portrait-skin-normal.png':('face20-normal.png','Non-Color'),
                       'portrait-skin-roughness.png':('face20-roughness.png','Non-Color')})
    skin_bs=next(n for n in skin.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    skin_bs.inputs['Subsurface Weight'].default_value=.088
    skin_bs.inputs['Subsurface Scale'].default_value=.0027
    skin_bs.inputs['Specular IOR Level'].default_value=.34
    next(n for n in skin.node_tree.nodes if n.type=='NORMAL_MAP').inputs['Strength'].default_value=.23
    iris=bpy.data.materials['H19_Iris_Blue_Grey']
    install_maps(iris,{'portrait-iris.png':('face20-iris.png','sRGB')})
    ip=next(n for n in iris.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    ip.inputs['Roughness'].default_value=.19
    ip.inputs['Coat Weight'].default_value=.15
    ip.inputs['Specular IOR Level'].default_value=.23
    sclera=bpy.data.materials['H19_Sclera_Warm']
    sp=next(n for n in sclera.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    im=bpy.data.images.load(str(TEX/'face20-sclera.png'),check_existing=True)
    im.colorspace_settings.name='sRGB'
    im.pack()
    tex=sclera.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image=im
    tex.label='Conjunctiva'
    sclera.node_tree.links.new(tex.outputs['Color'],sp.inputs['Base Color'])
    sp.inputs['Roughness'].default_value=.26
    sm=bpy.data.materials['H19_Oxidised_Wire']
    wire=next(n for n in sm.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    wire.inputs['Base Color'].default_value=(.044,.038,.033,1)
    wire.inputs['Roughness'].default_value=.32
    body['year_one_face_20']=True
    bpy.context.view_layer.update()
    finish_interfaces()
