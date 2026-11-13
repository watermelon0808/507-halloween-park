"""Original editable Blender replacements for the coast, sea, lake life and park props.

Uses the existing project's mathematical modelling helpers, never imports the old
runtime meshes. Retains individual construction parts in the .blend source.
"""
from pathlib import Path
import hashlib, json, re, math, struct
BASE = Path(__file__).resolve().parents[1]
DEST = BASE / 'assets/production/world-details-v1'
DEST.mkdir(parents=True, exist_ok=True)
SOURCE_FILE = DEST / 'editable.blend'
REPORT_FILE = DEST / 'report.json'
if SOURCE_FILE.exists() and REPORT_FILE.exists():
    baseline = json.loads(REPORT_FILE.read_text(encoding='utf-8')).get('sourceSha256')
    if baseline and hashlib.sha256(SOURCE_FILE.read_bytes()).hexdigest() != baseline:
        raise RuntimeError('Editable source has manual changes; preserve it before rebuilding.')
helper = Path(__file__).with_name('build-production-submarine.py')
prefix = helper.read_text(encoding='utf-8').split('# Complete new vehicle, authored here')[0]
prefix = prefix.replace("OUT = BASE / 'assets' / 'production' / 'submarines-v1'", "OUT = BASE / 'assets/production/world-details-v1'")
prefix = prefix.replace('ASSET_OCEAN_SUBMARINE', 'ASSET_WORLD_DETAILS').replace('Submarine_', 'WorldDetail_').replace('submarine_', 'worlddetail_')
prefix = re.sub(r'palette = \[.*?\]\ncolor_data', "palette = [('#172126',(.07,.10,.12),.54,.75),('#6d5032',(.35,.23,.11),.62,.72),('#57252e',(.12,.25,.23),.88,0),('#5b3c24',(.25,.16,.085),.86,0),('#777b73',(.33,.37,.32),.95,0),('#c1b28c',(.36,.49,.54),.43,.18)]\ncolor_data", prefix)
exec(compile(prefix, str(helper), 'exec'), globals())
SOURCE_FILE = OUT / 'editable.blend'; REPORT_FILE = OUT / 'report.json'

def pbr(name, color, emission=0, alpha=1):
    m=bpy.data.materials.new(name);m.use_nodes=True;m.use_backface_culling=alpha>=1
    b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=.63
    if emission:b.inputs['Emission Color'].default_value=(*color,1);b.inputs['Emission Strength'].default_value=emission
    if alpha<1:m.surface_render_method='DITHERED';b.inputs['Alpha'].default_value=alpha
    return m
glow=pbr('WorldDetail_Restrained_Seafoam',(.12,.66,.56),.8)
black=pbr('WorldDetail_Deep_Eyes',(.008,.013,.016))
glass=pbr('WorldDetail_Thin_Glass',(.22,.44,.48),alpha=.055)
spectral=pbr('WorldDetail_Spectral_Cloth',(.48,.63,.71),.3,.63)
brass=pbr('WorldDetail_Worn_Gold_Eye',(.61,.39,.14),.25)
groups={}
def asset(key):
    g=empty(key);g['authoring']='Blender';g['assetKey']=key;groups[key]=g;return g

def ellipsoid(name,p,scale,mat,parent,segments=24,rings=12):
    verts=[];faces=[]
    for j in range(rings+1):
        t=j/rings*math.pi
        for i in range(segments):
            a=i/segments*math.tau
            verts.append((p[0]+math.sin(t)*math.cos(a)*scale[0],p[1]+math.cos(t)*scale[1],p[2]+math.sin(t)*math.sin(a)*scale[2]))
    for j in range(rings):
        for i in range(segments):
            k=j*segments+i;n=j*segments+(i+1)%segments;faces.append((k,n,n+segments,k+segments))
    return mesh(name,verts,faces,mat,parent)

def fin(name,points,mat,parent,thickness=.025):
    vertices=[(x+side*thickness,y,z)for side in[-1,1]for x,y,z in points];n=len(points)
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n)for i in range(n)]
    return mesh(name,vertices,faces,mat,parent,.008)

def archway(name,x,y,z,width,height,parent,mat=stone,depth=1.1,axis='x'):
    pos=lambda offset,h:(x+offset,y+h,z)if axis=='x'else(x,y+h,z+offset)
    for side in[-1,1]:
        block(name+'_pier',pos(side*width/2,height*.32),(.62,height*.64,depth)if axis=='x'else(depth,height*.64,.62),mat,parent,.07)
        for h in[.2,height*.6]:block(name+'_capital',pos(side*width/2,h),(.88,.25,depth+.2)if axis=='x'else(depth+.2,.25,.88),copper,parent,.03)
    for i in range(24):
        t0=i/24*math.pi;t1=(i+1)/24*math.pi
        a=pos(math.cos(t0)*width/2,height*.63+math.sin(t0)*height*.37)
        b=pos(math.cos(t1)*width/2,height*.63+math.sin(t1)*height*.37)
        beam(name+'_voussoir',a,b,.34,mat,parent,8)

def lantern(name,p,parent):
    x,y,z=p
    lathe(name+'_foot',[(0,0),(.02,.24),(.11,.24),(.18,.13),(2.3,.07),(2.38,.17)],iron,parent,16).location=P((x,y,z))
    for side in[-1,1]:
        beam(name+'_cage',(x+side*.14,y+2.45,z-.14),(x+side*.14,y+2.98,z-.14),.018,copper,parent,6)
        beam(name+'_cage',(x+side*.14,y+2.45,z+.14),(x+side*.14,y+2.98,z+.14),.018,copper,parent,6)
    ellipsoid(name+'_light',(x,y+2.7,z),(.12,.22,.12),glow,parent,12,6)
    lathe(name+'_cap',[(0,.26),(.05,.26),(.19,.15),(.3,.025)],copper,parent,16).location=P((x,y+3,z))

def ruined_column(name,x,y,z,h,parent):
    lathe(name+'_shaft',[(0,.82),(.18,.82),(.3,.61),(.5,.55),(h-.35,.44),(h-.2,.65),(h,.65)],stone,parent,20).location=P((x,y,z))
    for i in range(12):
        a=i/12*math.tau;beam(name+'_flute',(x+math.cos(a)*.51,y+.55,z+math.sin(a)*.51),(x+math.cos(a)*.43,y+h-.4,z+math.sin(a)*.43),.035,ivory,parent,5)

# Coast architecture and physical boarding decks. Floor levels match ocean-rules.
g=asset('ocean-environment')
lathe('harbor_stone_quay',[(0,0),(0,11.5),(.12,11.5),(.14,0)],stone,g,80).location=P((292,-.14,42))
for i in range(48):
    x=290+i*32/48
    block('pier_individual_weathered_plank',(x,.185,42),(.635,.21,5.98),wood,g,.018)
for i in range(16):block('diving_plank',(312,.185,42+i*10/16),(5.98,.21,.605),wood,g,.016)
for z in[39.5,44.5]:
    for x in[291,297,303,309,315,321]:
        beam('pier_pile',(x,-5,z),(x,.12,z),.21,wood,g,10)
    beam('pier_underbeam',(290,-.16,z),(322,-.16,z),.16,wood,g,8)
for z in[39.15,44.85]:
    for x in[291,294,297,300,303,306,309,318,321]:
        if z>42 and 309<x<318:continue
        beam('pier_baluster',(x,.29,z),(x,1.15,z),.035,iron,g,8)
        ellipsoid('rail_finial',(x,1.17,z),(.065,.08,.065),copper,g,10,6)
    for a,b in([(290,322)]if z<42 else[(290,309),(318,322)]):
        beam('hand_polished_rail',(a,1.12,z),(b,1.12,z),.045,copper,g,10)
for x in[294,301,319]:
    lathe('mooring_bollard',[(0,.28),(.08,.28),(.16,.12),(.5,.12),(.54,.22),(.63,.22)],iron,g,16).location=P((x,.29,40))
    tube('coiled_mooring_rope',[(x+math.cos(a)*(.4+a*.005),.32,40+math.sin(a)*(.4+a*.005))for a in[i*.2 for i in range(100)]],.035,wood,g)
for x in[291.5,299]:
    for z in[38.7,45.3]:
        beam('harbor_canopy_post',(x,.29,z),(x,4.2,z),.11,copper,g,10)
        for s in[-1,1]:curved('arched_knee_brace',[(x,3.2,z),(x+s*.7,3.7,z),(x+s*1.1,4.05,z)],.055,iron,g,16)
for i in range(32):
    a=i/32*math.pi;b=(i+1)/32*math.pi
    verts=[(x,4.2+math.sin(t)*1.25,42+math.cos(t)*3.8)for x,t in[(290,a),(300,a),(300,b),(290,b)]]
    mesh('copper_barrel_canopy',verts,[(0,1,2,3)],copper,g,smooth=True)
for x in[290,295,300]:tube('canopy_seam',[(x,4.21+math.sin(i/40*math.pi)*1.25,42+math.cos(i/40*math.pi)*3.8)for i in range(41)],.045,iron,g)
for x,z in[(286,38),(285,47),(303,39)]:lantern('harbor_lamp',(x,0,z),g)
for z in[49.5,50.5]:beam('ladder_siderail',(315.2,-3.3,z),(315.2,.86,z),.045,copper,g,10)
for j in range(10):beam('ladder_step',(315.2,-3+j*.4,49.5),(315.2,-3+j*.4,50.5),.04,iron,g,8)
for j in range(35):
    t=j/34;x=172+t*113;z=25+t*17
    block('coastal_causeway_slab',(x,-.01,z),(3.6,.14,8.6),stone,g,.06)
    if j%5==0:lantern('causeway_lamp',(x,0,z+5.5),g)
    for side in[-1,1]:
        if j%3==0:ellipsoid('eroded_coast_outcrop',(x,-.6,z+side*(8+j%4)),(2+j%3,1.7,1.6),stone,g,12,7)

# West airlock: thick structural arches and thin clear panes; no closed door.
for x in[449,458.5,468]:
    archway('airlock_cross_vault',x,-42,-10,10.5,9,g,copper,axis='z')
for z in[-15.2,-4.8]:
    for x0,x1 in[(448,458),(458,469)]:
        block('airlock_side_window',((x0+x1)/2,-37.5,z),(x1-x0,8.6,.045),glass,g,.005)
        beam('airlock_sill',(x0,-41.7,z),(x1,-41.7,z),.09,copper,g,10)
        beam('airlock_head',(x0,-33.4,z),(x1,-33.4,z),.09,copper,g,10)
for i in range(21):block('airlock_floor', (448+i,-42.02,-10),(.98,.12,10),stone,g,.04)
for x,z,w,d in[(478,-16,8,8),(479,-6,10,8)]:block('city_transfer_landing',(x,-42.02,z),(w,.12,d),stone,g,.06)

# Sea floor: authored tessellated dune field, with a level platform below the city.
verts=[(530,-58,-10)];rings=48;sides=160
for j in range(1,rings+1):
    r=j/rings
    for i in range(sides):
        a=i/sides*math.tau;x=530+math.cos(a)*230*r;z=-10+math.sin(a)*190*r
        dune=(math.sin(x*.15+math.cos(z*.11))*math.cos(z*.09)*.65+math.sin(x*.51+z*.18)*.12)*min(1,max(0,(r-.35)*4))
        verts.append((x,-58+dune,z))
faces=[]
for i in range(sides):faces.append((0,1+(i+1)%sides,1+i))
for j in range(rings-1):
    for i in range(sides):
        a=1+j*sides+i;b=1+j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
mesh('submerged_rippled_sand',verts,faces,stone,g)
vv=[];ff=[]
for r,y in[(1,-.18),(.995,-5),(.975,-18),(.983,-36),(1,-58)]:
    for i in range(160):
        a=i/160*math.tau;vv.append((530+math.cos(a)*230*r,y,-10+math.sin(a)*190*r))
for j in range(4):
    for i in range(160):a=j*160+i;b=j*160+(i+1)%160;ff.append((a,b,b+160,a+160))
mesh('stratified_submerged_coast',vv,ff,stone,g)
for i in range(48):
    a=i/48*math.tau;r=100+(i%6)*14;x=530+math.cos(a)*r;z=-10+math.sin(a)*r*.8
    for q in range(3):ellipsoid('reef_erosion',(x+q*1.3,-56.8+q*.5,z),(2.7-q*.3,1.5+q*.3,2.4),stone,g,14,8)
    for branch in range(5):
        h=1.1+branch*.25;b=branch*2.4
        curved('branching_sea_fan',[(x,-57.2,z),(x+math.cos(b)*.25,-56.2,z+math.sin(b)*.25),(x+math.cos(b),-57.2+h*1.8,z+math.sin(b))],.09,moss if 'moss' in globals() else wine,g,16)
for x,z in[(405,54),(650,-60),(562,142)]:
    for s in[-1,1]:ruined_column('sunken_gateway',x+s*4.5,-58,z,8,g)
    for i in range(7):block('broken_gateway_entablature',(x+(i-3)*1.45,-49.9+math.sin(i)*.06,z),(1.4,.65,1.65),stone,g,.09)
for i in range(12):
    x=370+i*23;z=90+math.sin(i*2.4)*35
    pot=lathe('amphora',[(0,.15),(.1,.26),(.4,.43),(.72,.37),(.9,.17),(1.04,.17),(1.1,.23)],wood,g,24);pot.location=P((x,-57.8,z));pot.rotation_euler.y=.15*math.sin(i)
    for side in[-1,1]:curved('amphora_handle',[(x+side*.18,-56.85,z),(x+side*.52,-57,z),(x+side*.41,-57.35,z)],.04,copper,g,16)

# Authored dome ribs, preserving the west-side doorway cut.
for meridian in range(24):
    a=meridian/24*math.tau
    pts=[(530+math.cos(a)*math.sin(i/48*math.pi/2)*72,-42+math.cos(i/48*math.pi/2)*30,-10+math.sin(a)*math.sin(i/48*math.pi/2)*72)for i in range(49)]
    for j in range(len(pts)-1):
        p,q=pts[j],pts[j+1]
        if min(p[0],q[0])<469 and abs((p[2]+q[2])/2+10)<6 and (p[1]+q[1])/2<-33:continue
        beam('dome_structural_rib',p,q,.07,copper,g,6)
dg=asset('ocean-dome-carrier');vv=[];ff=[]
for row in range(33):
    theta=row/32*math.pi/2
    for i in range(128):
        a=i/128*math.tau;vv.append((530+math.cos(a)*math.sin(theta)*72,-42+math.cos(theta)*30,-10+math.sin(a)*math.sin(theta)*72))
for row in range(32):
    for i in range(128):
        q=[row*128+i,row*128+(i+1)%128,(row+1)*128+(i+1)%128,(row+1)*128+i]
        centroid=[sum(vv[k][axis]for k in q)/4 for axis in range(3)]
        if centroid[0]<466 and abs(centroid[2]+10)<6 and centroid[1]<-32.8:continue
        ff.append(tuple(q))
mesh('authored_thin_dome',vv,ff,glass,dg)

# Unit fish: fusiform sections, individual fins, gill plates and proper forked tail.
f=asset('fish')
profile=[(-.59,.012,.025),(-.48,.10,.14),(-.26,.14,.24),(0,.12,.21),(.24,.075,.12),(.39,.035,.06)]
verts=[];faces=[]
for z,w,h in profile:
    for i in range(24):a=i/24*math.tau;verts.append((math.cos(a)*w,math.sin(a)*h,z))
for j in range(len(profile)-1):
    for i in range(24):a=j*24+i;b=j*24+(i+1)%24;faces.append((a,b,b+24,a+24))
mesh('fish_spindle_body',verts,faces,ivory,f)
fin('forked_caudal',[(0,0,.36),(0,.23,.69),(0,.03,.60),(0,-.20,.67)],ivory,f,.012)
fin('dorsal_ray',[(0,.15,-.26),(0,.32,-.07),(0,.15,.20)],wine,f,.012)
for side in[-1,1]:
    fin('pectoral_fin',[(side*.09,-.05,-.28),(side*.32,-.12,-.02),(side*.06,-.13,.03)],ivory,f,.008)
    ellipsoid('fish_eye',(side*.092,.045,-.46),(.025,.032,.032),black,f,12,7)
    curved('gill_cover',[(side*.115,.12,-.3),(side*.14,0,-.32),(side*.1,-.12,-.29)],.009,iron,f,12)

# Four-metre shark with a separate articulated caudal section and shaped fins.
s=asset('shark-body')
ellipsoid('shark_torpedo',(0,0,-.12),(.47,.43,1.68),ivory,s,36,18)
ellipsoid('shark_tapered_snout',(0,-.035,-1.43),(.32,.24,.62),ivory,s,28,12)
ellipsoid('shark_pale_belly',(0,-.19,-.29),(.41,.21,1.46),stone,s,32,12)
fin('shark_dorsal',[(0,.25,-.25),(0,1.08,.17),(0,.35,.6)],ivory,s,.04)
for side in[-1,1]:
    fin('shark_pectoral',[(side*.32,-.14,-.55),(side*1.23,-.25,.43),(side*.32,-.18,.28)],ivory,s,.025)
    ellipsoid('shark_black_eye',(side*.285,.085,-1.48),(.045,.05,.057),black,s,16,9)
    for i in range(5):curved('shark_gill_slit',[(side*(.34+i*.012),.19,-.8+i*.08),(side*(.43+i*.006),-.03,-.79+i*.08),(side*.34,-.21,-.8+i*.08)],.012,iron,s,12)
curved('shark_mouth', [(-.24,-.17,-1.76),(-.13,-.23,-1.87),(0,-.25,-1.91),(.13,-.23,-1.87),(.24,-.17,-1.76)],.017,black,s,25)
for i in range(10):
    x=(i-4.5)*.033;fin('small_shark_tooth',[(x,-.217,-1.89),(x+.014,-.217,-1.89),(x+.007,-.25,-1.89)],ivory,s,.004)
t=asset('shark-tail')
ellipsoid('caudal_peduncle',(0,0,.1),(.19,.18,.58),ivory,t,24,10)
fin('heterocercal_tail',[(0,0,.3),(0,.86,.77),(0,.5,1.02),(0,.05,.70),(0,-.5,.91),(0,-.62,.69)],ivory,t,.035)

# Jelly bell has radial folds and long curved tentacles, not cylinders.
j=asset('jelly')
for ring0 in range(12):
    a0=ring0/12*math.tau;a1=(ring0+1)/12*math.tau
    vv=[];ff=[]
    for r in range(13):
        th=r/12*math.pi/2
        for a in[a0,(a0+a1)/2,a1]:vv.append((math.sin(th)*math.cos(a)*1.55,math.cos(th)*.95,math.sin(th)*math.sin(a)*1.55))
    for r in range(12):
        for q in range(2):a=r*3+q;ff.append((a,a+3,a+4,a+1))
    mesh('jelly_fluted_bell',vv,ff,spectral,j)
for i in range(12):
    a=i/12*math.tau;pts=[]
    for q in range(25):
        p=q/24;pts.append((math.cos(a)*(.95-p*.6)+math.sin(p*8+i)*.16,-p*(2.3+i%3*.45),math.sin(a)*(.95-p*.6)+math.cos(p*6+i)*.16))
    tube('jelly_trailing_tentacle',pts,.032,glow,j,6)

def ghost_body(parent,face=False):
    if face:
        for side in[-1,1]:ellipsoid('ghost_hollow_eye',(side*.17,1.26,.49),(.078,.115,.033),black,parent,16,8)
        ellipsoid('ghost_mouth',(0,1.03,.535),(.056,.077,.027),black,parent,14,8)
        return
    n=48;rows=18;vv=[];ff=[]
    for r in range(rows+1):
        q=r/rows
        for i in range(n):
            a=i/n*math.tau
            if q<.45:
                th=q/.45*math.pi/2;rad=math.sin(th)*.53;y=1.19+math.cos(th)*.61
            else:
                t=(q-.45)/.55;rad=.53+t*.1+math.sin(a*7+t*2)*.035*t;y=1.19-t*.96+math.sin(a*6)*.09*t*t
            vv.append((math.cos(a)*rad,y,math.sin(a)*rad))
    for r in range(rows):
        for i in range(n):a=r*n+i;b=r*n+(i+1)%n;ff.append((a,b,b+n,a+n))
    mesh('scalloped_spectral_cloth',vv,ff,spectral,parent)
for kind in['air','land','water']:
    gh=asset('ghost-'+kind);ghost_body(gh);ghost_body(gh,True)
    if kind=='land':
        lathe('antique_hat',[(0,0),(0,.73),(.08,.73),(.1,.35),(.55,.31),(.58,0)],iron,gh,32).location=P((0,1.72,0))
        ring('hat_ribbon',.35,1.85,0,copper,gh,.035,48).rotation_euler.x=math.pi/2
    if kind=='air':
        for side in[-1,1]:fin('spectral_wing',[(side*.35,1.2,0),(side*1.03,1.5,-.12),(side*.88,.98,.06),(side*.58,.94,.04)],spectral,gh,.014)
    if kind=='water':
        for i in range(8):
            a=i/8*math.tau;curved('ghost_ribbon_tentacle',[(math.cos(a)*.45,.35,math.sin(a)*.45),(math.cos(a)*.52,-.05,math.sin(a)*.52),(math.cos(a)*.32,-.46,math.sin(a)*.32)],.025,glow,gh,20)
ghost_body(asset('background-ghost-body'));ghost_body(asset('background-ghost-face'),True)

# Lake wreck, reliquary and sunken arch at the same exploration coordinates.
l=asset('lake-environment')
for x in[-5,-1]:ruined_column('lake_ruin_pier',x,-9,3,3,l)
archway('lake_ruin_arch',-3,-9,3,4,4,l,stone,.6)
for side in[-1,1]:
    for i in range(13):
        z=12+(i-6)*.28;x=-4+side*(.25+math.sin(i/12*math.pi)*.6)
        block('wreck_hull_plank',(x,-8.7+side*.06,z),(.16,.18,.53),wood,l,.025)
for i in range(6):
    z=10.6+i*.5;curved('wreck_rib',[(-4.8,-8.3,z),(-4.4,-8.75,z),(-3.6,-8.75,z),(-3.2,-8.3,z)],.075,wood,l,20)
beam('broken_wreck_mast',(-4,-8.65,12),(-3.3,-6.4,12.2),.085,wood,l,10)
for x in[2.42,3.58]:
    block('lake_chest_strap',(x,-8.4,8),(.09,.7,1.03),copper,l,.02)
block('lake_chest_planks',(3,-8.5,8),(1.5,.65,1),wood,l,.06)
for i in range(12):
    a=i/12*math.pi;b=(i+1)/12*math.pi
    mesh('lake_chest_vault',[(x,-8.12+math.sin(t)*.28,8+math.cos(t)*.52)for x,t in[(2.2,a),(3.8,a),(3.8,b),(2.2,b)]],[(0,1,2,3)],wood,l)
block('lake_chest_lock',(3,-8.25,8.54),(.21,.28,.07),copper,l,.025)
for i in range(27):
    a=i*2.399;r=7+(i%4)*.8;x=math.cos(a)*r;z=8+math.sin(a)*r
    for b in range(3):curved('lake_coral_branch',[(x,-8.8,z),(x+math.cos(b*2.1)*.15,-8.4,z+math.sin(b*2.1)*.15),(x+math.cos(b*2.1)*.4,-7.7+b*.1,z+math.sin(b*2.1)*.4)],.045,wine,l,14)

# Park modular entrance and photo/garden props: keep their original anchor points.
d=asset('district-gate');archway('district_stone_arch',0,0,0,12,9,d,stone,.9)
for side in[-1,1]:
    for j in range(9):block('gateway_masonry',(side*6, .5+j*.65,0),(1.15,.6,1.2),stone,d,.05)
    lathe('gate_copper_cap',[(0,.7),(.15,.7),(.4,.5),(1.5,0)],copper,d,24).location=P((side*6,6.4,0))
    lantern('gate_lantern',(side*7,0,0),d)
p=asset('photo-set')
archway('photo_moon_frame',0,0,0,6,4.8,p,copper,.35)
for side in[-1,1]:
    block('photo_plinth',(side*3.9,.2,0),(1.2,.4,1.2),stone,p,.07)
    for i in range(8):
        a=i/8*math.tau;ellipsoid('photo_pumpkin_lobe',(side*3.9+math.cos(a)*.18,.75,math.sin(a)*.18),(.24,.31,.24),copper,p,12,7)
c=asset('cemetery')
for i in range(8):
    x=(i%4-1.5)*2.1;z=(i//4)*3
    block('grave_kerb',(x,.08,z),(1.5,.16,2.35),stone,c,.045)
    archway('memorial_stone',x,.12,z-.9,.7,1.1,c,stone,.25)
    block('grave_nameplate',(x,.65,z-.73),(.46,.24,.05),iron,c,.025)

# UVs are authored after applied bevels. Source keeps individual modelling parts.
for obj in parts:
    bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    if obj.type=='CURVE':bpy.ops.object.convert(target='MESH')
    for mod in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=mod.name)
    for other in bpy.context.selected_objects:
        if other!=obj:other.select_set(False)
    if obj.data.users>1:obj.data=obj.data.copy()
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free()
    if not obj.data.uv_layers:obj.data.uv_layers.new(name='UV_Authored_Metres')
    uv=obj.data.uv_layers.active.data;index=obj.active_material.get('atlas_tile')
    for face in obj.data.polygons:
        n=face.normal;axis=max(range(3),key=lambda k:abs(n[k]));axes=[k for k in range(3)if k!=axis]
        for li in face.loop_indices:
            v=obj.data.vertices[obj.data.loops[li].vertex_index].co
            u0=(v[axes[0]]/2.4)%1;v0=(v[axes[1]]/2.4)%1
            uv[li].uv=((index%3+.015+u0*.97)/3,(index//3+.015+v0*.97)/2)if index is not None else(u0,v0)
    obj.select_set(False)
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE_FILE))

runtime=bpy.data.collections.new('RUNTIME_WORLD_DETAILS');scene.collection.children.link(runtime)
export_groups={};report_parts=[]
for key,parent in groups.items():
    parent.name='source-world-detail-'+key
    target=bpy.data.objects.new(key,None);runtime.objects.link(target);target['authoring']='Blender';export_groups[key]=target
    by_mat={}
    for obj in parent.children:
        if obj.type!='MESH':continue
        dup=obj.copy();dup.data=obj.data.copy();runtime.objects.link(dup);dup.parent=target;by_mat.setdefault(obj.active_material.name,[]).append(dup)
    for name,items in by_mat.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in items:obj.select_set(True)
        bpy.context.view_layer.objects.active=items[0]
        if len(items)>1:bpy.ops.object.join()
        obj=bpy.context.view_layer.objects.active;obj.name=key+'--'+name;obj.parent=target;obj.data.calc_loop_triangles()
    report_parts.append({'key':key,'draws':len(target.children),'triangles':sum(len(o.data.loop_triangles)for o in target.children)})
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.all_objects:obj.select_set(True)
public=BASE/'assets/park/world-details.glb'
bpy.ops.export_scene.gltf(filepath=str(public),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_lights=False,export_cameras=False,export_animations=False)
raw=public.read_bytes();doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
assert all('NORMAL'in q['attributes'] and'TEXCOORD_0'in q['attributes']for m in doc['meshes']for q in m['primitives'])
report={'stage':'authored-runtime-under-review','source':'assets/production/world-details-v1/editable.blend','sourceSha256':hashlib.sha256(SOURCE_FILE.read_bytes()).hexdigest(),'runtime':'assets/park/world-details.glb','sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'parts':report_parts,'images':len(doc.get('images',[])),'sourceParts':len(parts),'notes':['Original new Blender models, no unchanged runtime placeholders imported.','Water waves and the transparent dome remain engine shaders; their source carriers are separately audited.','Screenshots and actual day/night integration remain required.']}
REPORT_FILE.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('WORLD_DETAILS_READY',json.dumps(report_parts),flush=True)

# Same authored data, isolated review sets. No lights/cameras enter the GLB.
runtime.hide_render=True;runtime.hide_viewport=True
review=bpy.data.collections.new('REVIEW_ONLY');scene.collection.children.link(review)
bpy.ops.object.camera_add();camera=bpy.context.object;scene.camera=camera
for c0 in list(camera.users_collection):c0.objects.unlink(camera)
review.objects.link(camera);lamps=[]
for name,col in[('Key',(1,.83,.64)),('Fill',(.4,.7,1)),('Rim',(.55,1,.83))]:
    data=bpy.data.lights.new('REVIEW_'+name,'AREA');data.energy=2500;data.size=12;data.color=col;obj=bpy.data.objects.new(data.name,data);review.objects.link(obj);lamps.append(obj)
scene.world.use_nodes=True;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=True;scene.render.resolution_x=1500;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
for name,key,pos,target,scale in[('harbor','ocean-environment',(310,17,66),(296,2,42),35),('ecology','shark-body',(7,4,-8),(0,0,-.3),6),('lake','lake-environment',(12,3,24),(-1,-6,8),22),('ghost','ghost-land',(4,3,-5),(0,1,0),4)]:
    for k0,group in groups.items():
        group.hide_render=k0!=key
        for child in list(group.children):child.hide_render=group.hide_render
    camera.location=P(pos);camera.rotation_euler=(P(target)-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=scale
    for lamp,delta in zip(lamps,[(5,10,6),(-7,5,-4),(5,7,-8)]):
        lamp.location=P(tuple(target[i]+delta[i]for i in range(3)));lamp.rotation_euler=(P(target)-lamp.location).to_track_quat('-Z','Y').to_euler()
    for night in[False,True]:
        scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.06,.10,.15,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.10 if night else.5
        for lamp in lamps:lamp.data.energy=900 if night else 2500
        scene.render.filepath=str(OUT/(name+('-night'if night else'-day')+'.png'));bpy.ops.render.render(write_still=True)
print('WORLD_DETAILS_REVIEW_READY',flush=True)
