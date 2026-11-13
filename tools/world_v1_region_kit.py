"""New continuous-world regional authoring kit. Native X/east, Y/north, Z/up.

Only new world-v1 sources/runtime derivatives are written. No scene render.
"""
from pathlib import Path
from contextlib import contextmanager
import bpy, bmesh, math, json, hashlib, importlib.util, shutil
from mathutils import Vector, Matrix

BASE=Path(__file__).resolve().parents[1]
PLAN=json.loads((BASE/'docs/masterplan-2026-11-13/masterplan-v1.json').read_text(encoding='utf-8'))
TERRAIN=json.loads((BASE/'assets/production/world-v1/terrain/shared-terrain.json').read_text(encoding='utf-8'))
REFERENCE=json.loads((BASE/'assets/production/world-v1/regions/ground-reference.json').read_text(encoding='utf-8'))
assert REFERENCE['sourceSha256']==hashlib.sha256((BASE/'assets/production/world-v1/terrain/shared-terrain.json').read_bytes()).hexdigest(),'Refresh regional ground reference after shared terrain changes'
assert REFERENCE.get('rulesSha256')==hashlib.sha256((BASE/'src/world-v1/terrain-rules.js').read_bytes()).hexdigest(),'Refresh regional ground reference after shared surface rule changes'
SPEC=importlib.util.spec_from_file_location('w1_photo_library',BASE/'tools/entrance_v2_common.py')
C=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(C)
TAU=math.tau
BOX_FACES=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]

class RegionKit:
    def __init__(self,id):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.id=id;self.zone=next(z for z in PLAN['zones']if z['id']==id)
        shared_zone=next(z for z in TERRAIN['zones']if z['id']==id);p=shared_zone['origin'];self.origin=Vector((p['x'],-p['z'],p['y']));self.frames=[Matrix.Identity(4)]
        self.col=C.reset('ASSET_W1_REGION_'+id.upper());self.active=self.col
        self.library=bpy.data.collections.new('EDITABLE_COMPONENT_LIBRARY_'+id.upper());bpy.context.scene.collection.children.link(self.library);self.library.hide_render=True
        self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.features=[];self.reused=[];self.paths=[]
        self.out=BASE/'assets/production/world-v1/regions'/id;self.out.mkdir(parents=True,exist_ok=True)
        self.mat=C.make_materials(prefer_baked=True)
        self.mat['redwood']=self.tint('redwood','wood',(.62,.25,.22))
        self.mat['teal_metal']=self.tint('teal_metal','bronze',(.20,.57,.53))
        self.mat['rock']=self.photo('rock','rock_boulder_dry')
        self.mat['sky_cloth']=self.mat['cloth'].copy();self.mat['sky_cloth'].name='W1_navy_airport_canvas';self.mat['sky_cloth'].node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.055,.10,.17,1)
        for key,m in self.mat.items():m['w1_material_key']=key
        self.marker('region-arrival',(0,0,0),'arrival',10)
        self.marker('region-host',(0,-4,0),'npc',4)
        self.marker('core-play-entrance',(0,12,0),'core-play',6)

    def tint(self,name,source,mult):
        m=self.mat[source].copy();m.name='W1_'+name;m['w1_material_key']=name
        n=m.node_tree.nodes.get('Principled BSDF');link=n.inputs['Base Color'].links
        if link and link[0].from_node.type=='TEX_IMAGE':
            src=link[0].from_node.image;import numpy as np
            values=np.empty(len(src.pixels),dtype=np.float32);src.pixels.foreach_get(values);values=values.reshape((-1,4))
            for i,factor in enumerate(mult):values[:,i]*=factor
            image=bpy.data.images.new('W1_'+name+'_baked_color',width=src.size[0],height=src.size[1]);image.pixels.foreach_set(values.ravel());image.filepath_raw=str(self.out/(name+'-basecolor.png'));image.file_format='PNG';image.save();image.pack()
            link[0].from_node.image=image
        else:n.inputs['Base Color'].default_value=(*mult,1)
        return m

    def photo(self,name,asset):
        m=C.pbr('W1_'+name,(.26,.27,.24),.94);nodes=m.node_tree.nodes;links=m.node_tree.links;bs=nodes.get('Principled BSDF')
        source=BASE/'assets/production/seven-zones-v3/materials'/asset/'game_512'
        for file,socket,space in [('Diffuse.png','Base Color','sRGB'),('Rough.png','Roughness','Non-Color'),('nor_gl.png','Normal','Non-Color')]:
            path=source/file
            if not path.exists():raise FileNotFoundError(path)
            image=bpy.data.images.load(str(path),check_existing=True);image.colorspace_settings.name=space;image.pack();node=nodes.new('ShaderNodeTexImage');node.image=image
            if socket=='Normal':normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.7;links.new(node.outputs['Color'],normal.inputs['Color']);links.new(normal.outputs['Normal'],bs.inputs[socket])
            else:links.new(node.outputs['Color'],bs.inputs[socket])
        m['w1_photo_source']=asset;return m

    def point(self,p):return self.origin+self.frames[-1]@Vector(p)

    @contextmanager
    def frame(self,p=(0,0,0),yaw=0):
        self.frames.append(self.frames[-1]@Matrix.Translation(Vector(p))@Matrix.Rotation(yaw,4,'Z'))
        try:yield
        finally:self.frames.pop()

    @contextmanager
    def component(self):
        old=(self.active,self.origin,self.frames);self.active=self.library;self.origin=Vector((0,0,0));self.frames=[Matrix.Identity(4)]
        try:yield
        finally:self.active,self.origin,self.frames=old

    def mesh(self,name,vertices,faces,mat='stone',smooth=False,bevel=0,solid=False):
        verts=[self.point(v)for v in vertices];data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
        material=self.mat[mat]if isinstance(mat,str)else mat;data.materials.append(material)
        bm=bmesh.new();bm.from_mesh(data)
        if bm.faces and not any(e.is_boundary for e in bm.edges):
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
            if bm.calc_volume(signed=True)<0:bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
            bm.to_mesh(data)
        bm.free()
        obj=bpy.data.objects.new(name,data);self.active.objects.link(obj);obj['authoring']='Blender';obj['w1_region']=self.id
        obj['w1_occluder']=not(mat in ['glass','leaf_green','leaf_gold','leaf_rust','flower'])
        obj['w1_role']='environment';obj['visual_approval']='under-review'
        for face in data.polygons:face.use_smooth=smooth
        C.uv_project(obj,2.0)
        if bevel:
            mod=obj.modifiers.new('Authored softened physical edges','BEVEL');mod.width=bevel;mod.segments=2
        if self.active==self.library:obj['w1_library']=True;obj.hide_render=True
        else:self.objects.append(obj)
        if solid:self.record_solid(name,verts)
        return obj

    def box(self,name,p,size,mat='stone',bevel=.04,solid=False):
        x,y,z=p;a,b,c=[v/2 for v in size]
        return self.mesh(name,[(x+i*a,y+j*b,z+k*c)for i,j,k in[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]],BOX_FACES,mat,bevel=bevel,solid=solid)

    def tube(self,name,points,radius,mat='iron',sides=8,solid=False):
        pts=[Vector(p)for p in points];radii=[radius]*len(pts)if isinstance(radius,(int,float))else radius;v=[];f=[]
        for i,p in enumerate(pts):
            axis=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized();reference=Vector((0,0,1))if abs(axis.z)<.9 else Vector((0,1,0));a=axis.cross(reference).normalized();b=axis.cross(a).normalized()
            for j in range(sides):v.append(p+radii[i]*(a*math.cos(j/sides*TAU)+b*math.sin(j/sides*TAU)))
        for i in range(len(pts)-1):
            for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
        f.extend([tuple(range(sides-1,-1,-1)),tuple((len(pts)-1)*sides+j for j in range(sides))])
        obj=self.mesh(name,v,f,mat,True)
        if solid:
            for i in range(len(pts)-1):
                r=max(radii[i:i+2]);self.record_solid(name+'-'+str(i),[self.point(p+Vector((sx*r,sy*r,sz*r)))for p in pts[i:i+2]for sx in[-1,1]for sy in[-1,1]for sz in[-1,1]])
        return obj

    def lathe(self,name,p,profile,mat='trim',sides=24,solid=False):
        v=[];f=[]
        for r,z in profile:
            for j in range(sides):a=j/sides*TAU;v.append((p[0]+r*math.cos(a),p[1]+r*math.sin(a),p[2]+z))
        for i in range(len(profile)-1):
            for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
        f.extend([tuple(range(sides-1,-1,-1)),tuple((len(profile)-1)*sides+j for j in range(sides))])
        return self.mesh(name,v,f,mat,True,solid=solid)

    def torus(self,name,p,major,minor,mat='bronze',axis='Y',segments=40,sides=8):
        v=[];f=[]
        for i in range(segments):
            a=i/segments*TAU
            for j in range(sides):
                b=j/sides*TAU;q=((major+minor*math.cos(b))*math.cos(a),(major+minor*math.cos(b))*math.sin(a),minor*math.sin(b))
                if axis=='Y':q=(q[0],q[2],q[1])
                elif axis=='X':q=(q[2],q[0],q[1])
                v.append(tuple(p[k]+q[k]for k in range(3)))
        for i in range(segments):
            for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;c=((i+1)%segments)*sides;f.append((a,b,c+(j+1)%sides,c+j))
        return self.mesh(name,v,f,mat,True)

    def column(self,name,p,h,r=.5,mat='trim'):
        return self.lathe(name,p,[(r*1.5,0),(r*1.5,.25),(r,.55),(r*.82,h-.7),(r*1.25,h-.45),(r*1.5,h-.30),(r*1.5,h)],mat,20,True)

    def arch(self,name,p,width,height,depth,mat='trim',thickness=.4,steps=20,solid=True):
        x,n,z=p;spring=height*.56
        for side in[-1,1]:self.box(name+' reveal pier',(x+side*(width+thickness)/2,n,z+spring/2),(thickness,depth,spring),mat,.025,solid)
        def a(t,outer=False):return(x-(width/2+(thickness if outer else 0))*math.cos(t*math.pi),z+spring+(height-spring+(thickness if outer else 0))*math.sin(t*math.pi)**.8)
        for j in range(steps):
            aa,bb=j/steps,(j+1)/steps;v=[]
            for yy in[n-depth/2,n+depth/2]:
                for t,outer in[(aa,False),(bb,False),(bb,True),(aa,True)]:q=a(t,outer);v.append((q[0],yy,q[1]))
            self.mesh(name+' voussoir '+str(j),v,BOX_FACES,mat,bevel=.012,solid=solid)

    def window(self,name,p,w,h,arched=True):
        x,n,z=p
        if arched:self.arch(name+' thick tracery',p,w,h,.24,'trim',.15,14,False)
        else:
            for s in[-1,1]:self.box(name+' side frame',(x+s*(w+.14)/2,n,z+h/2),(.14,.24,h+.2),'wood_dark',.025)
            for q in[0,h]:self.box(name+' sill frame',(x,n,z+q),(w+.3,.26,.15),'wood_dark',.025)
        hh=h*.56 if arched else h
        v=[(x-w/2+.08,n+.04,z+.08),(x+w/2-.08,n+.04,z+.08),(x+w/2-.08,n+.04,z+hh),(x-w/2+.08,n+.04,z+hh)]
        if arched:
            v=v[:3]+[(x+(w/2-.08)*math.cos(j/16*math.pi),n+.04,z+hh+(h-hh-.08)*math.sin(j/16*math.pi)**.8)for j in range(1,17)]
        self.mesh(name+' recessed clear glass',v,[tuple(range(len(v)))],'glass')
        for dx in[-w*.22,0,w*.22]:self.tube(name+' slender mullion',[(x+dx,n-.06,z+.08),(x+dx,n-.06,z+hh)],.035,'bronze',6)
        self.box(name+' returned stone sill',(x,n-.16,z-.10),(w+.5,.58,.20),'trim',.04)

    def roof(self,name,p,w,d,h,mat='slate',style='gable'):
        x,n,z=p;count=18
        for j in range(count):
            a=-w/2+w*j/count;b=-w/2+w*(j+1)/count
            def rise(q):return h*(1-abs(q)/(w/2))**(.65 if style=='swept'else 1)
            v=[(x+a,n-d/2,z+rise(a)),(x+b,n-d/2,z+rise(b)),(x+b,n+d/2,z+rise(b)),(x+a,n+d/2,z+rise(a))]
            self.mesh(name+' thick roof strip '+str(j),v+[(vx,vy,vz-.18)for vx,vy,vz in v],BOX_FACES,mat,solid=True)
        self.tube(name+' ridge cap',[(x,n-d/2-.14,z+h+.07),(x,n+d/2+.14,z+h+.07)],.16,'bronze',10)
        for end in[-1,1]:self.tube(name+' thick verge',[(x-w/2,n+end*d/2,z),(x,n+end*d/2,z+h),(x+w/2,n+end*d/2,z)],.16,'trim',8)

    def deck(self,name,p,w,d,mat='paving',thickness=.25):
        obj=self.box(name,(p[0],p[1],p[2]-thickness/2),(w,d,thickness),mat,.025)
        corners=[self.point((p[0]+sx*w/2,p[1]+sn*d/2,p[2]))for sx,sn in[(-1,-1),(1,-1),(1,1),(-1,1)]]
        self.surfaces.append({'id':name,'kind':'walkable-polygon','nativeVertices':[list(v)for v in corners],'gameVertices':[[v.x,v.z,-v.y]for v in corners]});obj['w1_walk_surface']=True;return obj

    def foundation_deck(self,name,p,w,d,mat='stone'):
        """A real retaining foundation, with a top surface, not a floating floor."""
        depths=[]
        for sx in[-1,0,1]:
            for sn in[-1,0,1]:
                q=self.point((p[0]+sx*w/2,p[1]+sn*d/2,p[2]));h=self.ground_height(q.x-self.origin.x,q.y-self.origin.y)
                if h is not None:depths.append(q.z-self.origin.z-h+.28)
        thickness=max([.25]+depths)
        obj=self.deck(name,p,w,d,mat,thickness);self.record_solid(name+' bearing base',[v.co for v in obj.data.vertices]);return obj

    def stairs(self,name,p,w,depth,height,steps,mat='stone'):
        for i in range(steps):self.deck(name+' tread '+str(i),(p[0],p[1]+depth*(i+.5)/steps,p[2]+height*(i+1)/steps),w,depth/steps+.025,mat,height*(i+1)/steps+.12)
        self.surfaces.append({'id':name,'kind':'stairs','nativeFoot':list(self.point(p)),'width':w,'depth':depth,'rise':height,'steps':steps})

    def marker(self,name,p,role='npc',radius=3):
        # Canonical marker IDs must resolve to their final authored location.
        for existing in list(self.col.objects):
            if existing.name=='W1_'+self.id+'_'+name:bpy.data.objects.remove(existing,do_unlink=True)
        self.markers[:]=[item for item in self.markers if item['id']!=name]
        point=self.point(p);obj=bpy.data.objects.new('W1_'+self.id+'_'+name,None);self.col.objects.link(obj);obj.location=point;obj.empty_display_size=.5;obj['w1_marker']=role;obj['radius']=radius
        self.markers.append({'id':name,'role':role,'native':list(point),'game':[point.x,point.z,-point.y],'clearRadius':radius});return obj

    def text(self,name,string,p,size=.6,mat='bronze'):
        curve=bpy.data.curves.new(name,'FONT');curve.body=string;curve.size=size;curve.align_x='CENTER';curve.extrude=.018;curve.bevel_depth=.006;curve.bevel_resolution=1;curve.resolution_u=3
        temp=bpy.data.objects.new(name,curve);self.col.objects.link(temp);temp.matrix_world=Matrix.Translation(self.origin)@self.frames[-1]@Matrix.Translation(Vector(p))@Matrix.Rotation(math.pi/2,4,'X');bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();data=bpy.data.meshes.new_from_object(temp.evaluated_get(deps),depsgraph=deps);obj=bpy.data.objects.new(name+' mesh',data);self.col.objects.link(obj);obj.matrix_world=temp.matrix_world.copy();data.materials.append(self.mat[mat]);bpy.data.objects.remove(temp,do_unlink=True);C.uv_project(obj);obj['authoring']='Blender built-in font converted to authored solid lettering';obj['w1_region']=self.id;self.objects.append(obj);return obj

    def lamp(self,name,p):
        x,n,z=p
        self.lathe(name+' plinth',(x,n,z),[(.32,0),(.32,.12),(.16,.24),(.10,2.15),(.17,2.28)],'iron',12)
        for dz in[2.28,2.95]:self.box(name+' cap',(x,n,z+dz),(.62,.62,.12),'bronze',.035)
        for a in range(4):
            t=a/4*TAU+math.pi/4;self.tube(name+' cage rail',[(x+.29*math.cos(t),n+.29*math.sin(t),z+2.3),(x+.29*math.cos(t),n+.29*math.sin(t),z+2.94)],.028,'iron',6)
        self.lathe(name+' flame diffuser',(x,n,z+2.40),[(.06,0),(.16,.22),(.04,.45)],'window_glow',12)
        point=self.point((x,n,z+2.6));self.lights.append({'id':name,'native':list(point),'game':[point.x,point.z,-point.y],'color':'#e6ab65','candela':140})
        self.marker('light-'+name,(x,n,z+2.6),'light_socket',0)

    def record_solid(self,name,points):
        a=[min(p[i]for p in points)for i in range(3)];b=[max(p[i]for p in points)for i in range(3)]
        self.solids.append({'id':'w1:'+self.id+':'+name+':'+str(len(self.solids)),'nativeBounds':{'minX':a[0],'maxX':b[0],'minN':a[1],'maxN':b[1],'minH':a[2],'maxH':b[2]},'gameBounds':{'minX':a[0],'maxX':b[0],'minY':a[2],'maxY':b[2],'minZ':-b[1],'maxZ':-a[1]}})

    def instance(self,source,name,p,scale=(1,1,1),yaw=0):
        obj=bpy.data.objects.new(name,source.data);self.col.objects.link(obj);obj.matrix_world=Matrix.Translation(self.origin)@self.frames[-1]@Matrix.Translation(Vector(p))@Matrix.Rotation(yaw,4,'Z')@Matrix.Diagonal((*scale,1));obj['w1_region']=self.id;obj['authoring']='Blender';obj['w1_occluder']=source.get('w1_occluder',True)
        if source.get('w1_assembly'):obj['w1_assembly']=source['w1_assembly']
        self.objects.append(obj);return obj

    def clear(self,p,radius=1,height=35):
        q=self.point(p)
        if self.id not in ['sky','underground','ocean'] and p[2]==0:
            floor_offset=self.height(p[0],p[1])
            if floor_offset is None:return False
            q.z=self.origin.z+floor_offset
        if math.hypot(q.x-self.origin.x,q.y-self.origin.y)<radius+12:return False
        for edge in REFERENCE['sampledRoads']:
            points=[(a['x'],-a['z'],a['y'])for a in edge['points']]
            for a,b in zip(points,points[1:]):
                dx,dn=b[0]-a[0],b[1]-a[1];t=max(0,min(1,((q.x-a[0])*dx+(q.y-a[1])*dn)/(dx*dx+dn*dn or 1)));h=a[2]+t*(b[2]-a[2])
                if q.z<h+2 and q.z+height>h-.3 and math.hypot(q.x-a[0]-dx*t,q.y-a[1]-dn*t)<radius+edge['width']/2+3:return False
        for path in self.paths:
            if not path.get('clearWidth'):continue
            for a,b in zip(path['nativePoints'],path['nativePoints'][1:]):
                dx,dn=b[0]-a[0],b[1]-a[1];t=max(0,min(1,((q.x-a[0])*dx+(q.y-a[1])*dn)/(dx*dx+dn*dn or 1)))
                if math.hypot(q.x-a[0]-dx*t,q.y-a[1]-dn*t)<radius+path['clearWidth']/2+1:return False
        for marker in self.markers:
            if marker['role'] in ['arrival','npc','core-play'] and math.hypot(q.x-marker['native'][0],q.y-marker['native'][1])<radius+marker['clearRadius']:return False
        return True

    def height(self,x,n):
        """Relative shared-terrain height at an untransformed regional XY point."""
        if self.id in ['sky','underground','ocean']:return 0
        return self.ground_height(x,n)

    def ground_height(self,x,n):
        """Actual ground-layer height, also usable for reefs outside the city."""
        g=REFERENCE['grid'];xx=self.origin.x+x;zz=-self.origin.y-n;tx=(xx-g['minX'])/g['step'];tz=(zz-g['minZ'])/g['step'];ix,iz=math.floor(tx),math.floor(tz);a,b=tx-ix,tz-iz;nx=REFERENCE['columns']
        def at(dx,dz):
            i=(iz+dz)*nx+ix+dx
            return REFERENCE['heights'][i]if 0<=i<len(REFERENCE['heights'])else None
        h00,h10,h11,h01=at(0,0),at(1,0),at(1,1),at(0,1)
        if None in [h00,h10,h11,h01]:return None
        h=h00+(h10-h00)*a+(h01-h00)*b if a+b<=1 else h11+(h01-h11)*(1-a)+(h10-h11)*(1-b)
        return h-self.origin.z

    def dry(self,x,n,radius=1):
        h=self.height(x,n)
        if h is None:return False
        wx,wn=self.origin.x+x,self.origin.y+n
        for w in TERRAIN['waters']:
            if w['layer']!='ground':continue
            if math.hypot((wx-w['center']['x'])/(w['radii']['x']+radius),(wn+w['center']['z'])/(w['radii']['z']+radius))<1:return False
        for c in TERRAIN['channels']:
            for a,b in zip(c['points'],c['points'][1:]):
                dx,dn=b['x']-a['x'],-b['z']+a['z'];t=max(0,min(1,((wx-a['x'])*dx+(wn+a['z'])*dn)/(dx*dx+dn*dn or 1)))
                if math.hypot(wx-a['x']-dx*t,wn+a['z']-dn*t)<radius+c['width']/2:return False
        return True

    def finish(self):
        bpy.context.view_layer.update()
        for image in bpy.data.images:
            if image.source=='FILE':image.pack()
        source=self.out/'editable.blend';bpy.context.preferences.filepaths.save_version=0
        if source.exists():
            previous=hashlib.sha256(source.read_bytes()).hexdigest();report_path=self.out/'report.json'
            if report_path.exists() and json.loads(report_path.read_text(encoding='utf-8')).get('sourceSha256')!=previous:
                raise RuntimeError('Source changed outside this generator; preserve manual edits: '+str(source))
            history=self.out/'history';history.mkdir(exist_ok=True)
            archive=history/(previous+'-editable.blend')
            if not archive.exists():shutil.copy2(source,archive)
        bpy.ops.wm.save_as_mainfile(filepath=str(source))
        layout={'id':self.id,'nativeOrigin':list(self.origin),'gameOrigin':[0,0,0],'units':'metres','nativeToGame':'(X,N,H)->(X,H,-N); already applied by glTF export','colliders':self.solids,'walkSurfaces':self.surfaces,'markers':self.markers,'lightMarkers':self.lights,'authoredPaths':self.paths,'worldRoadsAndWaterOwnedByRoot':True,'sharedTerrainSha256':REFERENCE['sourceSha256'],'sharedSurfaceRulesSha256':REFERENCE['rulesSha256']}
        (self.out/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2),encoding='utf-8')
        # Preserve full-resolution packed originals in editable.blend. Runtime maps
        # are independent lower-resolution derivatives, never edits of their files.
        texture_dir=self.out/'runtime-textures';texture_dir.mkdir(exist_ok=True)
        used_images={node.image for obj in self.objects for material in obj.data.materials if material and material.use_nodes for node in material.node_tree.nodes if node.type=='TEX_IMAGE' and node.image}
        texture_report=[]
        for image in used_images:
            before=list(image.size);is_normal='normal' in image.name.lower() or 'nor_gl' in image.name.lower()
            limit=512 if is_normal or image.colorspace_settings.name=='Non-Color' else 1024
            if max(before)>limit:
                ratio=limit/max(before);image.scale(max(1,round(before[0]*ratio)),max(1,round(before[1]*ratio)))
                if is_normal:
                    import numpy as np
                    pixels=np.empty(len(image.pixels),dtype=np.float32);image.pixels.foreach_get(pixels);pixels=pixels.reshape((-1,4));norm=pixels[:,:3]*2-1;norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-8);pixels[:,:3]=(norm+1)/2;image.pixels.foreach_set(pixels.ravel())
            file=texture_dir/(bpy.path.clean_name(image.name)+'.png');image.filepath_raw=str(file);image.file_format='PNG';image.save()
            # The exporter prefers a packed image's original payload. Reload the
            # authored derivative so that no old 2K packed payload is reused.
            derivative=bpy.data.images.load(str(file),check_existing=False);derivative.colorspace_settings.name=image.colorspace_settings.name;derivative.pack()
            for material in bpy.data.materials:
                if material.use_nodes:
                    for node in material.node_tree.nodes:
                        if node.type=='TEX_IMAGE' and node.image==image:node.image=derivative
            texture_report.append({'name':image.name,'sourceSize':before,'runtimeSize':list(image.size),'normalRenormalized':is_normal and max(before)>limit})
        # Evaluate once, then spatially batch by material. Editable source is saved first.
        snapshots=[];assemblies={};deps=bpy.context.evaluated_depsgraph_get()
        for obj in self.objects:
            if obj.get('w1_assembly'):
                for slot,material in enumerate(obj.data.materials):
                    if not material:continue
                    key=(obj['w1_assembly'],material.name);group=assemblies.setdefault(key,{'parts':{},'poses':{},'occluder':obj['w1_occluder'],'material':material})
                    group['parts'][(obj.data.as_pointer(),slot)]=(obj.data,slot);group['poses'][tuple(round(value,6)for row in obj.matrix_world for value in row)]=obj.matrix_world.copy()
                continue
            data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps);data.transform(obj.matrix_world);snapshots.append((obj,data))
        runtime=bpy.data.collections.new('RUNTIME_W1_'+self.id.upper());bpy.context.scene.collection.children.link(runtime);buckets={}
        for obj,data in snapshots:
            if not data.polygons:continue
            center=sum((v.co for v in data.vertices),Vector())/len(data.vertices);mat=data.materials[0];key=(mat.name,math.floor(center.x/64),math.floor(center.y/64),obj.get('w1_role','environment'))
            buckets.setdefault(key,[]).append((obj,data))
        merged=[];triangles=0
        for key,parts in buckets.items():
            data=bpy.data.meshes.new('W1 material cell');bm=bmesh.new()
            for obj,part in parts:bm.from_mesh(part)
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(parts[0][1].materials[0])
            for face in data.polygons:face.material_index=0
            obj=bpy.data.objects.new('W1_'+self.id+'__'+key[0]+'__'+str(key[1])+'_'+str(key[2])+'__'+key[3],data);runtime.objects.link(obj);obj['w1_region']=self.id;obj['w1_occluder']=parts[0][0].get('w1_occluder',True);obj['w1_role']=key[3];merged.append(obj);data.calc_loop_triangles();triangles+=len(data.loop_triangles)
        selections=list(merged);instance_count=0
        for key,group in assemblies.items():
            data=bpy.data.meshes.new('Authored shared '+key[0]+' '+key[1]);bm=bmesh.new()
            for part,slot in group['parts'].values():
                sub=bmesh.new();sub.from_mesh(part);bmesh.ops.delete(sub,geom=[f for f in sub.faces if f.material_index!=slot],context='FACES');filtered=bpy.data.meshes.new('Runtime material-only source part');sub.to_mesh(filtered);sub.free();bm.from_mesh(filtered);bpy.data.meshes.remove(filtered)
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(group['material'])
            for face in data.polygons:face.material_index=0
            data.calc_loop_triangles();triangles+=len(data.loop_triangles)*len(group['poses'])
            parent=bpy.data.objects.new('W1_'+key[0]+'__'+key[1]+'__GPU',None);runtime.objects.link(parent);parent['w1_region']=self.id;parent['w1_occluder']=group['occluder'];parent['w1_role']='instanced-forest';selections.append(parent)
            for i,matrix in enumerate(group['poses'].values()):
                obj=bpy.data.objects.new('Shared grove assembly '+str(i),data);runtime.objects.link(obj);obj.parent=parent;obj.matrix_world=matrix;selections.append(obj);instance_count+=1
        bpy.ops.object.select_all(action='DESELECT')
        for obj in selections:obj.select_set(True)
        target=BASE/'assets/world-v1/regions'/(self.id+'.glb');target.parent.mkdir(parents=True,exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_texcoords=True,export_normals=True,export_gpu_instances=True)
        report={'id':self.id,'status':'authored-v1-under-review; export produced; not game integrated','directionApproved':True,'userApprovedAsset':False,'gameIntegrated':False,'collection':self.col.name,'source':source.relative_to(BASE).as_posix(),'runtime':target.relative_to(BASE).as_posix(),'sourceSha256':hashlib.file_digest(source.open('rb'),'sha256').hexdigest(),'runtimeSha256':hashlib.file_digest(target.open('rb'),'sha256').hexdigest(),'bytes':target.stat().st_size,'sourceMeshObjects':len(self.objects),'runtimeMeshes':len(merged),'triangles':triangles,'meshUVCount':sum(bool(o.data.uv_layers)for o in self.objects),'solids':len(self.solids),'walkSurfaces':len(self.surfaces),'markers':len(self.markers),'features':self.features,'reusedComponents':self.reused,'materials':[m.name for m in set(o.data.materials[0]for o in self.objects)],'materialSources':['assets/production/entrance-lake-v2/textures/sources.json','assets/production/entrance-lake-v2/textures/baked/material-bake-report.json','assets/production/seven-zones-v3/materials/sources.json'],'rendered':False,'remaining':['Root scene composition and actual day/night/close rendering','Runtime material, physical-route and multi-player validation','User art review'],'scope':'New representative regional scenes and authored environment; no old whole-region transplant or common road/water replacement.'}
        report['runtimeTextureDerivatives']=texture_report;report['sharedTerrainSha256']=REFERENCE['sourceSha256'];report['sharedSurfaceRulesSha256']=REFERENCE['rulesSha256']
        report['runtimeMeshes']=len(merged)+len(assemblies);report['gpuInstanceGroups']=len(assemblies);report['gpuInstances']=instance_count
        (self.out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('WORLD_REGION_READY '+json.dumps(report,ensure_ascii=False),flush=True)
        return report
