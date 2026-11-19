"""Harry's first-year uniform. Run apply() against a copy of the H18 source."""
from pathlib import Path
from math import sin, cos, pi, atan2, sqrt, exp, hypot, copysign
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

T=2*pi
TEXTURES = Path(__file__).resolve().parent/'textures'
PFX='H19 '
def clamp(t): return max(0.,min(1.,t))
def smooth(t):
    t=clamp(t); return t*t*(3-2*t)
def mix(a,b,t): return a*(1-t)+b*t
def table(z, rows):
    if z<=rows[0][0]: return rows[0][1:]
    for l,r in zip(rows,rows[1:]):
        if z<=r[0]:
            t=(z-l[0])/(r[0]-l[0])
            return tuple(mix(x,y,t) for x,y in zip(l[1:],r[1:]))
    return rows[-1][1:]
def weights(a,b,t):
    result={}
    for row,w in ((a,1-t),(b,t)):
        for k,v in row.items(): result[k]=result.get(k,0)+v*w
    return result
def one(k): return {'HARRY_'+k:1.}
def torso(z):
    if z<1.01:return weights(one('Pelvis'),one('Spine'),smooth((z-.83)/.18))
    return weights(one('Spine'),one('Chest'),smooth((z-1.01)/.14))
def panelweight(x,y,z):
    if z>=.855:return torso(z)
    t=smooth((.855-z)/.23)
    side=smooth((x+.055)/.11); front=smooth((y+.055)/.12)
    robe={}
    for name,s in [('R',side),('L',1-side)]:
        for tag,v in [('Front',front),('Back',1-front)]:
            robe['HARRY_Robe'+tag+'.'+name]=s*v
    # Let the front skirt follow the thigh at initiation, with more independent hang at the calf.
    ratio=(.22+.24*exp(-((z-.68)/.16)**2))*front
    leg=weights(one('Thigh.L'),one('Thigh.R'),side)
    return weights(torso(z),weights(robe,leg,ratio),t)
def make_mat(name,color,grain,rough,metal=0.,sheen=0.,base=(.1,.1,.1),uv_scale=1.):
    mat=bpy.data.materials.new(PFX+name); mat.use_nodes=True
    nt=mat.node_tree; p=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    p.inputs['Sheen Weight'].default_value=sheen if name!='Dark calfskin' else 0.
    levels={'Midnight flannel':(.031,.034,.039),'Charcoal marled knit':(.062,.059,.057),
            'Claret cupro':(.065,.019,.024),'Trouser serge':(.038,.038,.044),'Warm cotton poplin':(.12,.115,.108),
            'Woven school silk':(.07,.026,.021),'Wine ribbed braid':(.058,.018,.022),
            'Ochre ribbed braid':(.10,.069,.028),'Bullion lion shield':(.11,.073,.029)}
    p.inputs['Sheen Tint'].default_value=(*levels.get(name,(.022,.019,.018)),1)
    p.inputs['Sheen Roughness'].default_value=.70 if grain in ('flannel','knit') else .43
    p.inputs['Base Color'].default_value=(*base,1)
    mat.diffuse_color=(*base,1)
    for c,(file,target) in enumerate([(color,'Base Color'),(grain+'-normal' if grain else None,'Normal'),(grain+'-rough' if grain else None,'Roughness')]):
        if not file:continue
        im=bpy.data.images.load(str(TEXTURES/(file+'.png')),check_existing=True)
        im.colorspace_settings.name='sRGB' if c==0 else 'Non-Color'
        if not im.packed_file:im.pack()
        tex=nt.nodes.new('ShaderNodeTexImage'); tex.image=im; tex.location=(-650,300-260*c)
        if c==1:
            n=nt.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value=.67
            n.location=(-290,-100); nt.links.new(tex.outputs['Color'],n.inputs['Color']); nt.links.new(n.outputs[0],p.inputs[target])
        else:nt.links.new(tex.outputs['Color'],p.inputs[target])
    return mat
def wardrobe_mats():
    return {k:make_mat(*v) for k,v in {
        'wool':('Midnight flannel','school-wool-color','flannel',.84,0,.21,(.02,.023,.029)),
        'lining':('Claret cupro','wine-facing-color','sateen',.49,0,.20,(.078,.019,.024)),
        'sweater':('Charcoal marled knit','charcoal-knit-color','knit',.89,0,.22,(.072,.071,.073)),
        'pant':('Trouser serge','school-trousers-color','flannel',.80,0,.12,(.043,.044,.05)),
        'white':('Warm cotton poplin','shirt-poplin-color','flannel',.76,0,.08,(.69,.67,.62)),
        'tie':('Woven school silk','regimental-silk-color','sateen',.49,0,.24,(.22,.04,.046)),
        'trimred':('Wine ribbed braid','wine-facing-color','knit',.84,0,.23,(.098,.019,.026)),
        'gold':('Ochre ribbed braid',None,None,.78,0,.22,(.49,.259,.066)),
        'badge':('Bullion lion shield','lion-bullion-badge-color',None,.68,0,.29,(.32,.16,.054)),
        'leather':('Dark calfskin','polished-oxford-color','calfskin',.39,0,.06,(.028,.020,.019)),
        'sole':('Leather welt and sole',None,None,.70,0,0,(.018,.013,.012)),
        'lace':('Waxed cotton cord',None,None,.67,0,.12,(.021,.017,.014))
    }.items()}
def dominant_uv(pts,scale=.16):
    normal=Vector((0,0,0))
    for a,b in zip(pts,pts[1:]+pts[:1]):normal+=a.cross(b)
    dimension=max(range(3),key=lambda i:abs(normal[i])); a,b=[s for s in (0,1,2) if s!=dimension]
    return [(p[a]/scale,p[b]/scale) for p in pts]
class Pattern:
    def __init__(self):
        self.v=[];self.w=[];self.f=[];self.mi=[];self.uv=[]
    def add(self,p,w):
        self.v.append(Vector(p));self.w.append(w);return len(self.v)-1
    def face(self,ids,mat=0,uv=None):
        self.f.append(tuple(ids));self.mi.append(mat);self.uv.append(uv)
    def bridge(self,a,b,mat=0,closed=False):
        for i in range(len(a) if closed else len(a)-1):
            j=(i+1)%len(a); self.face([a[i],a[j],b[j],b[i]],mat)
    def object(self,name,materials,sub=0,thickness=0.,lining=False):
        used=sorted({i for face in self.f for i in face}); lookup={old:new for new,old in enumerate(used)}
        mesh=bpy.data.meshes.new(PFX+name);mesh.from_pydata([self.v[i] for i in used],[],[[lookup[i] for i in f] for f in self.f]);mesh.update()
        obj=bpy.data.objects.new(PFX+name,mesh); COLLECTION.objects.link(obj);obj.parent=RIG
        for mat in materials:mesh.materials.append(mat)
        uv=mesh.uv_layers.new(name='Tailoring UV')
        for p in mesh.polygons:
            p.material_index=self.mi[p.index];p.use_smooth=True
            ids=self.f[p.index]; coords=self.uv[p.index] or dominant_uv([self.v[i] for i in ids])
            for loop,val in zip(p.loop_indices,coords):uv.data[loop].uv=val
        for i in used:
            sel=sorted(((k,v) for k,v in self.w[i].items() if v>.001),key=lambda kv:-kv[1])[:4]
            total=sum(x[1] for x in sel)
            for k,v in sel:
                g=obj.vertex_groups.get(k) or obj.vertex_groups.new(name=k);g.add([lookup[i]],v/total,'REPLACE')
        if name.startswith('Open school gown'):
            # The armscye border winds opposite ways on the left and right pattern.
            # Orient the connected, still-open garment before assigning the inner material.
            b=bmesh.new();b.from_mesh(mesh);bmesh.ops.recalc_face_normals(b,faces=list(b.faces))
            b.normal_update()
            score=sum(f.normal.dot(Vector((q.x,q.y,0))) for f in b.faces
                      for q in [f.calc_center_median()] if .49<q.z<.75)
            if score<0:bmesh.ops.reverse_faces(b,faces=list(b.faces))
            b.to_mesh(mesh);b.free();mesh.update()
        if sub:
            m=obj.modifiers.new('Pressed and relaxed seams','SUBSURF');m.levels=sub;m.render_levels=sub
            apply_mod(obj,m)
        if thickness:
            m=obj.modifiers.new('Turned shell and facing','SOLIDIFY');m.thickness=thickness;m.offset=-1
            if lining:m.material_offset=1;m.material_offset_rim=1
            apply_mod(obj,m)
        # Closed shells use consistent outward winding. Open pieces carry intentional normal direction.
        bm=bmesh.new();bm.from_mesh(mesh)
        if bm.faces and all(e.is_manifold for e in bm.edges):
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);mesh.update()
        bm.free()
        fix_uv(obj)
        # Subdivision interpolates neighbouring bones. Limit the final mesh, including sleeve seams.
        for v in mesh.vertices:
            ranked=sorted(((g.group,g.weight) for g in v.groups),key=lambda q:-q[1])
            total=sum(value for _,value in ranked[:4])
            for index,value in ranked[4:]:obj.vertex_groups[index].remove([v.index])
            for index,value in ranked[:4]:obj.vertex_groups[index].add([v.index],value/total,'REPLACE')
        m=obj.modifiers.new('Harry school rig','ARMATURE');m.object=RIG
        return obj
def apply_mod(obj,m):
    with bpy.context.temp_override(object=obj,active_object=obj,selected_objects=[obj],selected_editable_objects=[obj]):
        result=bpy.ops.object.modifier_apply(modifier=m.name)
        if 'FINISHED' not in result:raise RuntimeError(str(result))
def fix_uv(obj):
    mesh=obj.data
    uv=mesh.uv_layers.active or mesh.uv_layers.new(name='Tailoring UV')
    for p in mesh.polygons:
        u=[uv.data[j].uv.copy() for j in p.loop_indices]
        area=abs(sum(a.x*b.y-b.x*a.y for a,b in zip(u,u[1:]+u[:1]))*.5)
        if area<1e-9:
            coords=dominant_uv([mesh.vertices[i].co for i in p.vertices],.1)
            for j,q in zip(p.loop_indices,coords):uv.data[j].uv=q
def body_shell():
    p=Pattern()
    # Stations in metres: calf hem, hip, underarm, armscye and neck seam.
    rows=[(.245,.255,.167,-.009,.60),(.253,.254,.165,-.010,.60),(.273,.250,.163,-.011,.60),
          (.32,.245,.164,-.010,.585),(.38,.238,.163,-.011,.56),(.44,.231,.159,-.012,.53),
          (.50,.226,.154,-.010,.50),(.56,.221,.153,-.010,.48),(.62,.215,.149,-.009,.47),
          (.68,.211,.149,-.008,.46),(.74,.204,.147,-.007,.45),(.80,.195,.144,-.005,.44),
          (.86,.189,.143,-.004,.43),(.92,.176,.140,-.001,.42),(.99,.164,.137,.002,.40),
          (1.055,.165,.139,.003,.40),(1.115,.174,.144,.003,.41),
          (1.15,.177,.145,.004,.405),(1.19,.181,.144,.004,.41),
          (1.235,.186,.137,.007,.41),(1.275,.183,.124,.008,.41),
          (1.301,.171,.114,.009,.42),(1.318,.145,.101,.012,.47),
          (1.333,.109,.084,.015,.57),(1.346,.078,.073,.018,.72),
          (1.352,.069,.070,.019,.75),(1.355,.068,.070,.020,.75)]
    n=84; ix0,ix1=10,26; j0,j1=16,21
    rings=[]
    for j,(z,rx,ry,cy,opening) in enumerate(rows):
        r=[]
        for i in range(n+1):
            a=opening+(T-2*opening)*i/n;s=sin(a);c=cos(a); sgn=1 if s>=0 else -1
            hem=clamp((1.05-z)/.81)
            # Paired lap folds hang from the hip and twist gently toward the hem.
            pan=abs(atan2(s,c)); shift=pan+(.11*hem-.035*sin(z*9))*sgn
            fold=0.
            for at,amp in [(.77,-.014),(1.00,.009),(1.30,-.010),(1.67,.011),(2.02,-.014),(2.30,.012),(2.55,-.016),(2.84,.010)]:
                fold+=amp*exp(-((shift-at)/(.099+hem*.05))**2)
            fold*=hem**.79
            neck_ease=.009*smooth((z-1.315)/.035)
            x=(rx+fold+neck_ease)*s;y=cy+(ry+fold+neck_ease)*c
            # Droop of free lower edge, outer facing roll near the opening.
            zz=z-.003*smooth((z-1.316)/.03)+hem**4*(.010*cos(3*a+.38)+.006*cos(7*a))+.003*sin(10*a+3*z)*hem
            edge=min(i,n-i);roll=exp(-(edge/2.1)**2)
            y+=roll*(.005+.004*sin(4*z));x+=sgn*roll*.004
            w=panelweight(x,y,zz)
            if j>=j0 and j<=j1 and abs(s)>.79:
                w=weights(w,one('Clavicle.'+('R' if x>0 else 'L')),smooth((z-1.14)/.14)*.42)
            r.append(p.add((x,y,zz),w))
        rings.append(r)
    for j in range(len(rows)-1):
        for i in range(n):
            if j0<=j<j1 and (ix0<=i<ix1 or n-ix1<=i<n-ix0):continue
            ids=[rings[j][i],rings[j+1][i],rings[j+1][i+1],rings[j][i+1]]
            coords=[(ii/n*6,rows[jj][0]/.165) for jj,ii in [(j,i),(j+1,i),(j+1,i+1),(j,i+1)]]
            p.face(ids,0,coords)
    for sign,lo,hi,side in [(1,ix0,ix1,'R'),(-1,n-ix1,n-ix0,'L')]:
        border=[rings[j0][i] for i in range(lo,hi+1)]+[rings[j][hi] for j in range(j0+1,j1+1)]+[rings[j1][i] for i in range(hi-1,lo-1,-1)]+[rings[j][lo] for j in range(j1-1,j0,-1)]
        mid=sum((p.v[k] for k in border),Vector())/len(border)
        angles=[atan2((p.v[k].z-mid.z)*.84,(p.v[k].y-mid.y)) for k in border]
        # Cross section tapers under the deltoid, then hangs off the forearm with elbow pleats.
        specs=[(.189,.012,1.218,.073,.078,.16),(.201,.011,1.186,.073,.072,.37),
               (.213,.013,1.15,.070,.069,.59),(.222,.014,1.113,.067,.065,.76),
               (.231,.014,1.075,.065,.065,.92),(.239,.015,1.042,.065,.064,.53),
               (.243,.018,1.017,.066,.066,.42),(.246,.023,.999,.059,.066,.33),
               (.251,.027,.981,.065,.071,.30),(.252,.032,.967,.059,.064,.30),
               (.260,.037,.944,.063,.067,.2),(.268,.041,.916,.062,.066,.11),
               (.279,.049,.88,.064,.066,0),(.291,.061,.838,.065,.064,0),
               (.299,.072,.81,.064,.060,0),(.302,.075,.80,.063,.060,0),
               (.3025,.076,.798,.063,.060,0)]
        prev=border
        for k,(cx,cy,z,ru,rv,dummy) in enumerate(specs):
            r=[]; bend=smooth((1.085-z)/.12)
            w=weights(one('UpperArm.'+side),one('Forearm.'+side),bend)
            if k<2:w=weights(one('Clavicle.'+side),w,.72+.14*k)
            axis=Vector((sign*.32,.13,-.94)).normalized()
            vax=Vector((sign,0,0));vax=(vax-axis*vax.dot(axis)).normalized()
            uax=Vector((0,1,0));uax=(uax-axis*uax.dot(axis)-vax*uax.dot(vax)).normalized()
            for idx,a in enumerate(angles):
                flutter=.0032*sin(3*a+z*3)+.0023*sin(5*a-z*5)+.0015*cos(7*a)
                pp=Vector((sign*cx,cy,z)) + uax*((ru+flutter)*cos(a))+vax*((rv+flutter)*sin(a))
                if k<4:
                    dest=Vector((sign*.231,.014,1.075))+uax*((.065+flutter)*cos(a))+vax*((.065+flutter)*sin(a))
                    t=(k+1)/5
                    pp=p.v[border[idx]].lerp(dest,t)
                    pp.x+=sign*.009*sin(pi*t)*max(0,sin(a))
                ww=weights(p.w[border[idx]],w,smooth((k+1)/4.5)) if k<4 else w
                r.append(p.add(pp,ww))
            p.bridge(prev,r,0,True);prev=r
    return p.object('Open school gown | sleeves and skirt',[M['wool'],M['lining']],1,.0042,True)

def pullover():
    p=Pattern(); n=76
    # Smooth V opening is cut into the garment body and bordered by real welt rows.
    def radius(z):
        return table(z,[(.808,.146,.108,0.),(.855,.153,.116,0.),(.90,.157,.114,.001),(.98,.149,.114,.002),(1.04,.155,.120,.003),(1.15,.161,.122,.006),(1.24,.161,.114,.006),(1.28,.147,.102,.007),(1.31,.118,.091,.012),(1.345,.074,.069,.019)])
    rows = [('body',z,0) for z in [.822,.825,.845,.850,.853,.857,.862,.880,.92,.96,1.03,1.10,1.16]] + [('v',off,mat) for off,mat in [(-.042,0),(-.027,0),(-.018,0),(-.015,0),(-.012,1),(-.010,1),(-.0075,2),(-.005,2),(-.002,1),(0.,1)]]
    rr=[]
    for typ,s,mat in rows:
        r=[]
        for i in range(n):
            a=T*i/n;ca=cos(a);sa=sin(a);angle=abs(atan2(sa,ca))
            neck=1.336-.106*(1-min(1,angle/1.18)) if angle<pi/2 else 1.343
            z=s if typ=='body' else neck+s-.013*smooth((angle-.55)/.65)
            rx,ry,cy=radius(z)
            # Sleeveless knit is covered at the shoulder. Front colour bars are integral faces, no overlay.
            push=.0018*sin(3*a+z*11)+.0014*cos(6*a-z*13)
            if typ=='v':push+=.0035*(1-smooth(abs(s)/.020))
            r.append(p.add(((rx+push)*sa,cy+(ry+push)*ca,z),torso(z)))
        rr.append(r)
    for j in range(len(rr)-1):
        for i in range(n):
            ii=(i+1)%n; mm=rows[j][2]
            if j in (3,5):mm=1
            if j==4:mm=2
            p.face([rr[j][i],rr[j+1][i],rr[j+1][ii],rr[j][ii]],mm)
    return p.object('Charcoal V-neck | knitted neck and waistband',[M['sweater'],M['trimred'],M['gold']],1,.0024)
def shirt_and_tie():
    # Limit the bib to the visible region inside the sweater V.
    p=Pattern(); last=None
    for z,rx,ry,cy in [(1.216,.144,.107,.004),(1.246,.146,.109,.005),(1.27,.143,.105,.006),
                       (1.295,.133,.099,.008),(1.319,.112,.085,.012),
                       (1.336,.085,.072,.017),(1.348,.068,.066,.020),(1.36,.052,.062,.020)]:
        row=[]
        for i in range(41):
            a=mix(-2.02,2.02,i/40)
            shrink=.89-.06*smooth((z-1.29)/.055)
            high=smooth((z-1.295)/.06)
            endz=z-.020*smooth((abs(a)-.70)/.65)*high
            row.append(p.add((rx*sin(a)*shrink,cy+ry*cos(a)*(.95-.036*high),endz),one('Chest')))
        if last:p.bridge(last,row)
        last=row
    p.object('Poplin shirt front',[M['white']],1,.0025)
    # Shaped collar stand and the two separate pointed falls from back neck round to tie.
    p=Pattern();n=48; rings=[]
    for j in range(5):
        r=[]
        for i in range(n+1):
            a=.15+(T-.30)*i/n;c=cos(a);s=sin(a); front=max(0,c)
            t=j/4;radx=mix(.052,.073,t);rady=mix(.058,.083,t)
            z=1.370-.018*t-.002*max(0,-c)
            if front>0:
                die=exp(-((abs(atan2(s,c))-.46)/.27)**2)
                z-=t*(.029*die+.003*front)
            r.append(p.add((radx*s,.020+rady*c,z),one('Chest')))
        rings.append(r)
    for a,b in zip(rings,rings[1:]):p.bridge(a,b)
    p.object('Cotton turn-down collar and points',[M['white']],1,.0027)
    # Silk blade tucks into the V; knot thickens toward its shoulders.
    p=Pattern();last=None
    for z,w,y,dep in [(1.226,.012,.124,.0024),(1.234,.016,.1255,.0028),(1.249,.0158,.125,.0028),(1.265,.0142,.119,.0027),(1.282,.0128,.114,.0025),(1.30,.011,.109,.0023),(1.318,.0098,.102,.0023),(1.326,.0095,.100,.0023)]:
        row=[p.add((w*u,y+.0022*(1-u*u)-dep*abs(u),z),one('Chest')) for u in [-1,-.70,-.20,.0,.25,.70,1]]
        if last:
            for i in range(len(row)-1):
                ids=(last[i],last[i+1],row[i+1],row[i])
                p.face(ids,0,[(p.v[k].x/.041,p.v[k].z/.042) for k in ids])
        last=row
    p.object('Gryffindor tie | tucked blade',[M['tie']],1,.0024)
    p=Pattern();rr=[];n=18
    for z,w,d,y in [(1.322,.007,.005,.102),(1.324,.009,.006,.101),(1.336,.014,.008,.098),(1.345,.0145,.008,.096),(1.348,.0115,.006,.095)]:
        r=[p.add((w*cos(T*i/n),y+.0045+d*sin(T*i/n),z+.001*cos(T*i/n)),one('Chest')) for i in range(n)]
        rr.append(r)
    for a,b in zip(rr,rr[1:]):
        for i in range(n):
            k=(i+1)%n;ids=(a[i],a[k],b[k],b[i]);p.face(ids,0,[(p.v[h].x/.033,p.v[h].z/.028) for h in ids])
    p.face(rr[-1]);p.face(rr[0][::-1]);p.object('Gryffindor tie | four-in-hand knot',[M['tie']],1)
def raytree(obj):
    return BVHTree.FromPolygons([v.co.copy() for v in obj.data.vertices],[list(f.vertices) for f in obj.data.polygons])
def badge(robe):
    surface=raytree(robe);p=Pattern();cx,cz=-.111,1.225; width,height=.045,.058
    outer=[(.08,.04),(.29,.07),(.50,.025),(.71,.07),(.92,.04),(.90,.50),(.84,.67),(.71,.80),(.50,.965),(.29,.80),(.16,.67),(.10,.50)]
    # Rays project each tessellated embroidery row onto the *front* garment panel.
    def point(u,v,puff):
        x=cx-(u-.5)*width;z=cz+(.5-v)*height
        hit=surface.ray_cast((x,.6,z),(0,-1,0))
        if hit[0] is None:raise RuntimeError('Missing crest support')
        return (x,hit[0].y+puff,z)
    prev=None;uv={}
    for r in [1,.979,.86,.63,.35,.09]:
        row=[]
        for u,v in outer:
            u=.5+(u-.5)*r;v=.5+(v-.5)*r
            k=p.add(point(u,v,.0014+.0007*(1-r)),one('Chest'));uv[k]=(u,1-v);row.append(k)
        if prev:
            for i in range(len(row)):
                ii=(i+1)%len(row); ids=(prev[i],prev[ii],row[ii],row[i]);p.face(ids,0,[uv[k] for k in ids])
        prev=row
    center=p.add(point(.5,.5,.0021),one('Chest'));uv[center]=(.5,.5)
    for i,k in enumerate(prev):
        ids=(k,prev[(i+1)%len(prev)],center);p.face(ids,0,[uv[h] for h in ids])
    return p.object('Embroidered rampant lion house badge',[M['badge']],0,.0007)
def hood(robe):
    # A folded soft hood rests against the shoulder blades, with a hollow claret mouth.
    p=Pattern(); n=64; rr=[]
    for z,rx,cy,ry in [(1.122,.013,-.155,.013),(1.143,.029,-.154,.016),
                     (1.169,.062,-.153,.016),(1.201,.094,-.145,.018),
                     (1.241,.122,-.134,.028),(1.276,.143,-.120,.041),(1.30,.142,-.103,.053),
                     (1.321,.133,-.080,.058),(1.336,.117,-.068,.052),
                     (1.339,.110,-.062,.045),(1.344,.098,-.061,.039)]:
        r=[]
        for i in range(n):
            a=T*i/n;s,c=sin(a),cos(a)
            gr=.0028*cos(5*a+8*z)
            y=cy+(ry+gr)*c-.012*smooth((1.236-z)/.075)
            zz=z-.006*s*s*smooth((z-1.2)/.14)+.002*sin(3*a)
            r.append(p.add((rx*s,y,zz),one('Chest')))
        rr.append(r)
    for a,b in zip(rr,rr[1:]):
        for i in range(n):
            j=(i+1)%n;p.face([a[i],b[i],b[j],a[j]])
    p.face(rr[0][::-1])
    return p.object('Draped rear hood with folded mouth',[M['wool'],M['lining']],1,.0019,True)
def cuffs():
    for sign,side in [(1,'R'),(-1,'L')]:
        p=Pattern();rr=[]; axis=Vector((sign*.29,.29,-.912)).normalized()
        xax=Vector((sign,0,0));xax=(xax-axis*axis.dot(xax)).normalized()
        yax=axis.cross(xax)
        for z,rx,ry in [(.816,.041,.048),(.813,.040,.047),(.785,.036,.047),(.782,.035,.046)]:
            x=.30+(.805-z)*.27;y=.0715+(.805-z)*.34
            rr.append([p.add(Vector((sign*x,y,z))+xax*(rx*cos(T*i/48))+yax*(ry*sin(T*i/48)),one('Forearm.'+side)) for i in range(48)])
        for a,b in zip(rr,rr[1:]):p.bridge(a,b,0,True)
        p.object('Cotton cuff '+side,[M['white']],1,.0024)

def shoes():
    for sign,side in [(1,'R'),(-1,'L')]:
        p=Pattern(); fwd=Vector((.48*sign,.877,0)); across=Vector((.877*sign,-.48,0)); origin=Vector((.13*sign,-.036,0)); w=one('Foot.'+side)
        def vert(u,s,z):return origin+across*u+fwd*s+Vector((0,0,z))
        # A single shell wraps sole, heel, welt, vamp and quarters. No coincident heel blocks.
        # Boots have a toe spring and an instep aperture; the trousers cover the ankle.
        rings=[];n=64
        for scale,zb,top in [(.97,.002,0),(.991,.0025,0),(1.,.006,0),(1.,.012,0),(1.,.017,0),(.972,.019,0),(.96,.024,.04),(.94,.030,.17),(.88,.033,.31),(.76,.034,.53),(.59,.034,.74),(.40,.034,.91),(.33,.035,.98),(.31,.036,1)]:
            rr=[]
            for i in range(n):
                a=T*i/n;c,s=cos(a),sin(a); f=.5+.5*c
                l=(-.059+.221*f)*(scale if top==0 else 1-top)+(-.007+.052*c)*top
                u=s*(.043+.006*smooth((f-.25)/.5)-.008*(1-f))*(scale if top==0 else 1-.38*top)
                heelto=smooth((.40-f)/.24); solearch=.003*(1-heelto)*(1-smooth((f-.62)/.25))
                zz=zb+(.006*f**5+solearch)*(1-top)+top*(.070+.009*(1-f))
                rr.append(p.add(vert(u,l,zz),w))
            rings.append(rr)
        for i,(a,b) in enumerate(zip(rings,rings[1:])):p.bridge(a,b,0 if i<5 else 1,True)
        p.face(rings[0][::-1],0);p.face(rings[-1],1)
        shoe=p.object('Laced school oxford '+side,[M['sole'],M['leather']],1)
        # Each lace is fitted to the already relaxed vamp surface.
        tree=raytree(shoe); lace=Pattern()
        for j in range(4):
            start=.051+j*.010; end=start+.010
            for sg in (-1,1):
                points=[]
                for k in range(12):
                    t=k/11;u=mix(-.015,.015,t)*sg; ss=mix(start,end,t)
                    q=vert(u,ss,.3); h=tree.ray_cast(q,(0,0,-1))[0]
                    if h is None:continue
                    h.z+=.0020+.0014*sin(pi*t)+(sg+1)*.00075
                    points.append(h)
                if len(points)<2:continue
                ring0=None
                for k,v in enumerate(points):
                    tan=(points[min(k+1,len(points)-1)]-points[max(k-1,0)]).normalized()
                    n1=tan.cross(Vector((0,0,1))).normalized(); n2=tan.cross(n1)
                    ring=[lace.add(v+.0013*(n1*cos(T*i/7)+n2*sin(T*i/7)),w) for i in range(7)]
                    if ring0:lace.bridge(ring0,ring,0,True)
                    else:lace.face(ring[::-1])
                    ring0=ring
                lace.face(ring0)
        lace.object('Cross-laced waxed cotton '+side,[M['lace']])
def stockings():
    for sign,side in [(1,'R'),(-1,'L')]:
        p=Pattern();rr=[];n=40
        for z,x,y,rx,ry in [(.081,.145,-.048,.020,.024),(.099,.140,-.052,.020,.022),
                            (.119,.136,-.055,.020,.021),(.135,.134,-.057,.018,.020),
                            (.145,.132,-.058,.018,.020)]:
            w=weights(one('Foot.'+side),one('Shin.'+side),smooth((z-.105)/.047))
            rr.append([p.add((sign*(x+rx*sin(T*j/n)),y+ry*cos(T*j/n),z),w) for j in range(n)])
        for a,b in zip(rr,rr[1:]):p.bridge(a,b,0,True)
        p.object('Oxford sock '+side,[M['sweater']],1,.0016)
def trousers():
    obj=bpy.data.objects['Harry_Loose_Charcoal_Trousers']
    obj.data.materials.clear();obj.data.materials.append(M['pant'])
    for v in obj.data.vertices:
        x,y,z=v.co;sg=1 if x>0 else -1
        if z>.58:continue
        x0=sg*(.135-.055*smooth((z-.16)/.62)); y0=mix(-.034,.012,smooth((z-.16)/.62))
        t=smooth((.55-z)/.31)
        v.co.x=x0+(x-x0)*(1+.19*t)
        v.co.y=y0+(y-y0)*(1+.27*t)
        hem=smooth((.18-z)/.075)
        v.co.x=x0+(v.co.x-x0)*(1-.17*hem)
        v.co.y=(-.040)+(v.co.y+.040)*(1-.20*hem)+.005*hem
        v.co.z+=.020*smooth((.22-z)/.12)
        # Broad, shallow breaks above each shoe.
        a=atan2(v.co.x-x0,v.co.y-y0)
        wave=.005*sin(20*z+2*a)*exp(-((z-.19)/.085)**2)
        v.co.x+=wave*sin(a);v.co.y+=wave*cos(a)
    fix_uv(obj)
    # Give the twill its material-space metric UVs instead of the unrelated old atlas tile.
    uv=obj.data.uv_layers.active
    for f in obj.data.polygons:
        coords=dominant_uv([obj.data.vertices[i].co for i in f.vertices],.155)
        for j,co in zip(f.loop_indices,coords):uv.data[j].uv=co
    return obj
def apply():
    global M,RIG,COLLECTION
    RIG=bpy.data.objects['HARRY_PLAYER_RIG']; COLLECTION=RIG.users_collection[0]
    if any(o.name.startswith(PFX+'Open school gown') for o in COLLECTION.objects):raise ValueError('Uniform already installed')
    remove_prefix=('Harry_White_Shirt_','Harry_White_Cuff_','Harry_V_Neck_','Harry_Tie_Knot',
                   'Harry_Red_Gold_School_Tie','Harry_Gray_V_Neck','Harry_Folded_Collar_',
                   'Harry_Folded_Back_Hood','Harry_Fitted_Shoe_','Harry_Fitted_Leather_Shoe_',
                   'Harry_Crest_Edge_','Harry_Connected_Tailored_Robe','Harry_Chest_Crest_')
    for obj in list(bpy.context.scene.objects):
        if obj.name.startswith(remove_prefix):bpy.data.objects.remove(obj,do_unlink=True)
    body=bpy.data.objects['Harry_Continuous_Body']
    keep=body.vertex_groups.new(name='Uniform exposed skin')
    for v in body.data.vertices:
        x,y,z=v.co
        if (z>1.321 and abs(x)<.078) or z>1.34 or (abs(x)>.245 and z<.79):
            keep.add([v.index],1.,'REPLACE')
    mask=body.modifiers.new('Fully dressed | reversible skin cutaway','MASK')
    mask.vertex_group=keep.name;mask.threshold=.5
    M=wardrobe_mats()
    robe=body_shell();pullover();shirt_and_tie();badge(robe);hood(robe);cuffs();shoes();trousers();stockings()
    bpy.context.view_layer.update()
    return [o for o in COLLECTION.objects if o.name.startswith(PFX)]

def add_ride_corrective():
    """Measure this actor in the full riding pose, then bake a pose-space cloth correction."""
    import numpy as np
    from mathutils import Matrix
    scene=bpy.context.scene;rig=scene.objects['HARRY_PLAYER_RIG']
    coat=scene.objects[PFX+'Open school gown | sleeves and skirt']
    if coat.data.shape_keys:raise RuntimeError('Ride corrective already attached')
    active=rig.animation_data.action
    frm=scene.frame_current
    rig.animation_data.action=bpy.data.actions['ride'];scene.frame_set(43)
    deps=bpy.context.evaluated_depsgraph_get()
    def points(obj):
        ob=obj.evaluated_get(deps);mesh=ob.to_mesh()
        pts=[v.co.copy() for v in mesh.vertices];ob.to_mesh_clear()
        return pts
    trousers=np.array(points(scene.objects['Harry_Loose_Charcoal_Trousers']))
    posed=points(coat)
    def hull(points):
        pts=sorted(set(points))
        def turn(o,a,b):
            return (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
        def chain(pp):
            h=[]
            for q in pp:
                while len(h)>1 and turn(h[-2],h[-1],q)<=0:h.pop()
                h.append(q)
            return h[:-1]
        return chain(pts)+chain(reversed(pts))
    # Convex horizontal sections of the two trouser legs, softened by the width of the cloth.
    # A support oval fills the otherwise hollow spaces between seat, hip and calves.
    angles=np.linspace(-pi,pi,181);dx,dy=np.sin(angles),np.cos(angles)
    levels=np.linspace(.30,.88,117);envelope=[]
    for z in levels:
        rx,ry,cy=table(z,[(.30,.180,.145,-.055),(.45,.209,.145,-.038),(.56,.215,.146,-.010),
                               (.68,.202,.138,0),(.81,.185,.135,0),(.88,.174,.134,0)])
        sample=trousers[np.abs(trousers[:,2]-z)<.017]
        ellipse=[(rx*sin(T*i/52),ry*cos(T*i/52)+cy) for i in range(52)]
        boundary=hull(ellipse+[tuple(q[:2]) for q in sample])
        bounds=np.full(len(angles),100.)
        for a,b in zip(boundary,boundary[1:]+boundary[:1]):
            ex,ey=b[0]-a[0],b[1]-a[1]
            # For CCW hull nx,ny point outward. Intersect all half spaces.
            nx,ny=ey,-ex
            val=nx*a[0]+ny*a[1]; denom=nx*dx+ny*dy
            mask=denom>1.e-9
            bounds[mask]=np.minimum(bounds[mask],val/denom[mask])
        envelope.append(bounds)
    import bisect
    env=np.array(envelope)
    def clearance(z,a):
        zz=max(0.,min(float(len(levels)-1)-.00001,(z-levels[0])/(levels[1]-levels[0])))
        aa=max(0.,min(float(len(angles)-1)-.00001,(a+pi)/(angles[1]-angles[0])))
        iz,ia=int(zz),int(aa);tz=zz-iz;ta=aa-ia
        return mix(mix(env[iz,ia],env[iz,ia+1],ta),mix(env[iz+1,ia],env[iz+1,ia+1],ta),tz)
    lining=set(i for f in coat.data.polygons if f.material_index==1 for i in f.vertices)
    mats={b.name:(b.matrix@b.bone.matrix_local.inverted()).to_3x3() for b in rig.pose.bones}
    coat.shape_key_add(name='Basis');key=coat.shape_key_add(name='Seat | lift and drape over bent knees')
    for v in coat.data.vertices:
        x,y,z=v.co
        if z>=.857 or any('arm' in coat.vertex_groups[g.group].name.lower() for g in v.groups):continue
        az=atan2(x,y);u=clamp((.856-z)/.613)
        # Front hem rises onto the thighs. Back hem hangs behind the saddle.
        front=cos(az)*.5+.5
        rise=(.123+.170*front+.016*sin(3*az)**2)*u**1.38
        targetz=z+rise
        r=clearance(targetz,az)
        contact=.012+.006*u+.004*cos(7*az+.9)*u+.003*sin(15*targetz+5*az)*u
        # Compressed bottom folds, retaining differential between face fabric and its lining.
        if v.index in lining:contact-=.0042
        target=Vector(((r+contact)*sin(az),(r+contact)*cos(az),targetz))
        amount=smooth((.856-z)/.12)
        delta=(target-posed[v.index])*amount
        skin=Matrix(((0,0,0),(0,0,0),(0,0,0)))
        for g in v.groups:
            name=coat.vertex_groups[g.group].name
            if name in mats:skin+=mats[name]*g.weight
        key.data[v.index].co=v.co+skin.inverted_safe()@delta
    # One rig property drives the optional editable key. The glTF exporter samples
    # the child mesh driver into the matching skeletal clip's morph-weight track.
    prop='school_gown_seated'
    for name in ('idle','walk','run','turn','cast','ride'):
        act=bpy.data.actions[name];rig.animation_data.action=act
        final=round(act.frame_range[1])
        for f in ([1,final] if name!='ride' else sorted(set(range(1,final+1,2))|{final})):
            t=(f-1)/(final-1)
            val=(smooth(t/.30) if t<.30 else smooth((1-t)/.25) if t>.75 else 1.) if name=='ride' else 0.
            rig[prop]=val;rig.keyframe_insert(data_path='["'+prop+'"]',frame=f,group='Wardrobe')
    fcurve=key.driver_add('value');driver=fcurve.driver;driver.type='AVERAGE'
    v=driver.variables.new();v.name='seat';v.type='SINGLE_PROP';v.targets[0].id=rig;v.targets[0].data_path='["'+prop+'"]'
    rig.animation_data.action=active;scene.frame_set(frm)
    return key.name

def finish_lower_hem():
    """Ease the measured right rear calf seam and clear the under-sleeve at idle."""
    coat=bpy.context.scene.objects['H19 Open school gown | sleeves and skirt']
    if coat.get('calf_and_sleeve_ease_v1'):
        return 0
    blocks=coat.data.shape_keys.key_blocks
    basis=blocks[0];drape=blocks['Seat | lift and drape over bent knees']; count=0
    for v in coat.data.vertices:
        pos=basis.data[v.index].co.copy()
        x,y,z=pos
        delta=Vector((0,0,0));preserve_ride=False
        if x>0 and y<0 and z<.44:
            # Positive X rear panel. In the neutral export the trouser's calf
            # crossed this fold by up to 2.1 mm over roughly 9 cm in height.
            fade=smooth((.44-z)/.087)
            delta.y=-.013*exp(-((x-.149)/.043)**4)*smooth((-y-.055)/.044)*fade
            preserve_ride=True
        elif .91<z<1.19 and abs(y)<.12:
            # Only the lateral torso panel moves. The sleeve and its cut edge
            # stay on the authored arm landmark. Apply this ease to both keys.
            arm=max((g.weight for g in v.groups if 'arm' in coat.vertex_groups[g.group].name.lower()),default=0)
            if arm<.08:
                side=1 if x>0 else -1
                delta.x=-side*.017*exp(-((z-1.058)/.069)**4)*exp(-(y/.064)**4)*smooth((abs(x)-.115)/.041)
        if delta.length<.000001:continue
        sculpt=drape.data[v.index].co.copy()
        v.co=pos+delta;basis.data[v.index].co=pos+delta
        drape.data[v.index].co=sculpt if preserve_ride else sculpt+delta
        count+=1
    coat.data.update();coat['calf_and_sleeve_ease_v1']=True
    bpy.context.view_layer.update()
    return count


def finish_underarm_knit():
    knit=bpy.context.scene.objects['H19 Charcoal V-neck | knitted neck and waistband']
    if knit.get('hidden_sides_fitted_v1'):
        return 0
    def smooth(value):
        t=max(0.,min(1.,value))
        return t*t*(3.-2.*t)
    count=0
    for vertex in knit.data.vertices:
        x,y,z=vertex.co
        if abs(y)>=.103 or abs(x)<=.090 or not .919<z<1.195:
            continue
        side=smooth((abs(x)-.090)/.045)
        depth=smooth((.103-abs(y))/.045)
        height=smooth((z-.919)/.060)*smooth((1.195-z)/.057)
        vertex.co.x-=copysign(.035*side*depth*height,x)
        count+=1
    knit.data.update()
    knit['hidden_sides_fitted_v1']=True
    bpy.context.view_layer.update()
    return count
