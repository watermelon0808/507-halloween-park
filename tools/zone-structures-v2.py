"""V2 authored structural vocabulary. Executed inside the Blender batch globals.

Nine different building programs; the pure layout supplies their actual solids.
All source meshes retain metre UVs and editable named component construction.
This file intentionally contains no transport/common/arcade modifications.
"""
FACES_BOX=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
_legacy_material=material
def material(name,color,kind='stone',metal=0,emission=False,alpha=1):
    # Natural rock, bark, paint and metal never inherit the old brick normal.
    if ZONE['id']=='forest' and name in ['ground','paving']:
        color=(46,42,30) if name=='ground' else (73,61,40);kind='ground'
    mat=_legacy_material(name,color,kind,metal,emission,alpha)
    if not emission and alpha==1:
        size=256;data=bytearray(size*size*3)
        for v in range(size):
            for u in range(size):
                n=math.sin(u*127.1+v*311.7)*43758.5453;n-=math.floor(n)
                natural=name in ['ground','leaves','accent'] or kind in ['metal','ground']
                if natural:variation=.9+.12*n+.07*math.sin(u*.09+math.sin(v*.04))*math.sin(v*.06)
                elif kind=='wood':variation=.82+.16*n+.12*math.sin(u*.6+math.sin(v*.02)*3)
                else:
                    fx=(u/size*7+(int(v/size*10)%2)*.5)%1;fy=v/size*10%1
                    seam=min(1,min(fx,1-fx,fy,1-fy)/.025);variation=(.9+.1*n)*(.78+.22*seam)
                i=(v*size+u)*3
                for c in range(3):data[i+c]=max(0,min(255,round(color[c]*variation)))
        path=OUT/ZONE['id']/'textures'/f'{name}-color.png';png(path,size,size,data)
        for node in mat.node_tree.nodes:
            if node.type=='TEX_IMAGE' and node.image and '-color.png' in node.image.filepath:
                node.image.reload();node.image.pack()
    if not emission and alpha==1:
        normal_source='wood' if kind=='wood' else 'slate' if kind=='roof' else 'copper' if kind in ['ground','metal'] or name in ['leaves','accent'] else 'stone'
        for node in mat.node_tree.nodes:
            if node.type=='TEX_IMAGE' and node.image and node.image.name.endswith('normal.png'):
                image=bpy.data.images.load(str(OLD_TEX/f'{normal_source}-normal.png'),check_existing=True);image.colorspace_settings.name='Non-Color';image.pack();node.image=image
            if node.type=='NORMAL_MAP':node.inputs['Strength'].default_value=.12 if normal_source=='stone' else .24
    if (ZONE['id']=='forest' and kind=='ground' or name=='asphalt') and not emission and alpha==1:
        # Dedicated organic soil maps: no inherited masonry/plate joints.
        for role in ['normal','roughness']:
            size=128;data=bytearray(size*size*3)
            for vv in range(size):
                for uu in range(size):
                    i=(vv*size+uu)*3
                    if role=='normal':data[i:i+3]=bytes([128+round(3*math.sin(uu*.63+vv*.47)),128+round(3*math.cos(vv*.71-uu*.39)),255])
                    else:
                        v=(231 if ZONE['id']=='forest' else 207)+round(7*math.sin(uu*.12)*math.sin(vv*.17));data[i:i+3]=bytes([v,v,v])
            path=OUT/ZONE['id']/'textures'/f'{name}-organic-{role}.png';png(path,size,size,data);image=bpy.data.images.load(str(path),check_existing=True);image.colorspace_settings.name='Non-Color';image.pack()
            for node in mat.node_tree.nodes:
                if node.type=='TEX_IMAGE' and node.image and role in node.image.filepath:node.image=image
    return mat

def ring(name,p,r,material,vertical=False,thickness=.12,n=40):
    x,y,z=p
    pts=[(x+r*math.cos(i/n*TAU),y+(r*math.sin(i/n*TAU) if vertical else 0),z+(0 if vertical else r*math.sin(i/n*TAU))) for i in range(n+1)]
    return tube(name,pts,thickness,material,7)

def column(name,p,h,r=.55,mat=None):
    mat=mat or MAT['trim']
    return lathe(name,p,[(r*1.35,0),(r*1.35,.3),(r,.6),(r*.82,h-.8),(r*1.2,h-.65),(r*1.45,h-.4),(r*1.45,h)],mat,14)

def rectangular_window(name,p,w,h,kind='industrial',sign=1):
    x,y,z=p
    for side in [-1,1]:block(name+' deep reveal',(x+side*(w/2+.1),y+h/2,z),(.19,h+.3,.38),MAT['trim'],.025)
    for dy in [0,h]:block(name+' thick transom',(x,y+dy,z),(w+.3,.19,.42),MAT['metal'],.025)
    glass=MAT['glass'] if kind=='industrial' else MAT['glow']
    if ZONE['id']=='anime' and int(abs(x*13+y*7+z*5))%20<3:glass=MAT['warm-window']
    block(name+' recessed glazing',(x,y+h/2,z-.22*sign),(w-.15,h-.15,.055),glass,0)
    for side in [-1,1]:tube(name+' narrow mullion',[(x+side*w*.16,y,z),(x+side*w*.16,y+h,z)],.045,MAT['metal'],5)

def facade_apertures(part,h,wood=False,urban=False,back=False):
    b=part['bounds'];x0,x1,y0,y1,z0,z1=[b[k] for k in ['minX','maxX','minY','maxY','minZ','maxZ']]
    w=x1-x0;H=y1-y0
    count=max(1,round(w/4.5));cell=w/count;ww=min(2.1,cell-1.0);wh=min(2.7,H-2.2)
    wall=MAT['wood'] if wood else MAT['stone']
    for i in range(count):
        cx=x0+cell*(i+.5);sill=1.1
        for edge in [-1,1]:block(h['id']+' solid window pier',(cx+edge*(ww/2+(cell-ww)/4),y0+H/2,(z0+z1)/2),((cell-ww)/2,H,z1-z0),wall,.025)
        # Several actual holes on taller facades, not bright stickers on a box.
        rows=max(1,int((H-1)/5.8));cursor=0
        for row in range(rows):
            bottom=1.1+row*5.8;top=bottom+wh
            if bottom>cursor:block(h['id']+' horizontal masonry',(cx,y0+(cursor+bottom)/2,(z0+z1)/2),(ww,bottom-cursor,z1-z0),wall,.015)
            if urban or wood:rectangular_window(h['id']+' square aperture',(cx,y0+bottom,z0-.05 if back else z1+.05),ww,wh,'wood' if wood else 'industrial',-1 if back else 1)
            else:window(h['id']+' actual pointed aperture',cx,y0+bottom,z1+.05,ww,wh)
            cursor=top
        if H>cursor:block(h['id']+' window head course',(cx,y0+(cursor+H)/2,(z0+z1)/2),(ww,H-cursor,z1-z0),wall,.015)

def structural_shell(h,wallmat=None,roofmat=None):
    wallmat=wallmat or MAT['stone'];roofmat=roofmat or MAT['roof'];name=h['architecture'];p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height']
    parts=next(a['parts'] for a in LAYOUT['buildingParts'][ZONE['id']] if a['id']==h['id'])
    block(h['id']+' walkable finished floor',(x,y-.09,z),(w,.18,d),MAT['paving'],.015)
    for part in parts:
        if part['role']=='metal':use=MAT['metal']
        elif part['role']=='roof':
            if 'greenhouse' in name or 'seed-conservatory' in name:use=MAT['glass']
            elif 'tree' in name:use=MAT['wood']
            else:use=roofmat
        else:use=wallmat
        if not h['round'] and part['id'].endswith(('front-left','front-right')) and not h['open']:
            facade_apertures(part,h,wood=ZONE['id'] in ['ancient','forest'],urban=ZONE['id'] in ['underground','anime','trial'])
        elif ZONE['id']=='anime' and part['id'].endswith(':back'):
            facade_apertures(part,h,urban=True,back=True)
        elif 'greenhouse' in name and part['role']=='wall' and not part['id'].endswith('door-lintel'):
            mesh(part['id']+' glass wall',part['vertices'],FACES_BOX,MAT['glass'],0)
            b=part['bounds'];cx=(b['minX']+b['maxX'])/2;cz=(b['minZ']+b['maxZ'])/2
            if b['maxX']-b['minX']>1:
                for j in range(7):xx=b['minX']+(b['maxX']-b['minX'])*j/6;tube('Greenhouse glazing mullion',[(xx,y,cz),(xx,y+H,cz)],.09,MAT['metal'],7)
            else:
                for j in range(6):zz=b['minZ']+(b['maxZ']-b['minZ'])*j/5;tube('Greenhouse glazing mullion',[(cx,y,zz),(cx,y+H,zz)],.09,MAT['metal'],7)
        elif h['round'] and part['role']=='wall' and 'curved-wall' in part['id'] and ZONE['id'] not in ['forest']:
            vs=part['vertices'];windowlow=y+2.2;windowhigh=y+min(H-1.2,6.0)
            if windowhigh>windowlow:
                bottom=[(q[0],windowlow,q[2]) for q in vs[4:]]
                top=[(q[0],windowhigh,q[2]) for q in vs[:4]]
                mesh(part['id']+' lower stone spandrel',vs[:4]+bottom,FACES_BOX,use)
                mesh(part['id']+' upper stone spandrel',top+vs[4:],FACES_BOX,use)
                mesh(part['id']+' genuine recessed curved window',[(q[0],windowlow+.12,q[2]) for q in vs[:4]]+[(q[0],windowhigh-.12,q[2]) for q in vs[4:]],FACES_BOX,MAT['glass'])
                for k in [0,1]:tube('Curved facade continuous vertical reveal',[(vs[k][0],windowlow,vs[k][2]),(vs[k][0],windowhigh,vs[k][2])],.1,MAT['trim'],7)
            else:mesh(part['id'],vs,FACES_BOX,use)
        else:mesh(part['id'],part['vertices'],FACES_BOX,use,0)
    # No low fixture or furnishing in the central doorway/room aisle.
    for side in [-1,1]:
        block(h['id']+' weathered plinth',(x+side*(w/2-.1),y+.22,z),(.8,.44,d+.2),wallmat,.09)
    if not h['round'] and ZONE['id'] not in ['anime','underground','ancient','forest','trial']:
        arch(h['id']+' open deep portal',x,y,z+d/2+.12,h['doorWidth'],h['doorHeight'],MAT['trim'],.85)
    elif not h['round']:
        for side in [-1,1]:block(h['id']+' portal post',(x+side*(h['doorWidth']/2+.15),y+h['doorHeight']/2,z+d/2+.1),(.3,h['doorHeight'],.6),MAT['wood'] if ZONE['id'] in ['ancient','forest'] else MAT['metal'])
        block(h['id']+' open door header',(x,y+h['doorHeight']+.13,z+d/2+.1),(h['doorWidth']+.6,.26,.65),MAT['metal'])
    LIGHT_MARKERS.append({'id':h['id']+'-interior','position':{'x':x,'y':y+min(6,H-1),'z':z},'color':'#c5a16c','intensity':110})

def gothic_buttresses(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height']
    for side in [-1,1]:
        for dz in [-d*.35,d*.27]:
            tube('Sculpted flying buttress',[(x+side*(w/2-.05),y+H*.78,z+dz),(x+side*(w/2+.8),y+H*.56,z+dz),(x+side*(w/2+1.35),y+.6,z+dz)],.4,MAT['trim'],8)
            block('Buttress carved foot',(x+side*(w/2+1.1),y+.35,z+dz),(1.25,.7,1.6),MAT['trim'])
    for yy in [H*.46,H-.15]:
        for side in [-1,1]:block('Deep articulated cornice',(x+side*w/2,y+yy,z),(.4,.28,d+.4),MAT['trim'])

def arched_roof_ribs(h,mat=None,rows=6):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];mat=mat or MAT['metal']
    for j in range(rows):
        zz=z-d/2+j*d/max(1,rows-1)
        tube(h['architecture']+' continuous transverse rib',[(x+(w/2+.45)*math.cos(i/18*math.pi),y+H+h['roofHeight']*math.sin(i/18*math.pi)+.12,zz) for i in range(19)],.14,mat,8)
        for side in [-1,1]:tube('Rib bearing column',[(x+side*w/2,y+.4,zz),(x+side*w/2,y+H,zz)],.14,mat,8)

def tall_crown(h,height=12):
    p=h['position'];x,y,z=p['x'],p['y']+h['height'],p['z'];r=min(h['width'],h['depth'])*.26
    lathe('Articulated upper lantern tower',(x,y,z),[(r,0),(r,.6),(r*.72,1.1),(r*.72,height*.55),(r*.9,height*.59),(r*.9,height*.62)],MAT['trim'],16)
    lathe('Curved narrow slate spire',(x,y+height*.6,z),[(r*.98,0),(r,.2),(r*.8,.7),(r*.56,height*.2),(r*.3,height*.4),(.08,height*.6)],MAT['roof'],24)

def v2_building(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];kind=h['architecture'];id=ZONE['id'];start=len(OBJECTS)
    if id=='anime' and 'warm-window' not in MAT:MAT['warm-window']=material('warm-window',(90,57,30),emission=True)
    structural_shell(h,MAT['wood'] if id=='forest' or id=='ancient' else MAT['stone'])
    if id=='sky':
        if 'observatory' in kind:
            for i in range(10):
                a=i/10*TAU
                if math.sin(a)>.8:continue
                xx=x+math.cos(a)*w*.54;zz=z+math.sin(a)*d*.55
                column('Observatory radial silver fin',(xx,y,zz),H+.7,.38)
                if i%2==0:window('Observatory deep lunar lancet',xx,y+H*.52,zz+.25,1.3,3.3)
            # Offset double-height lunar instrument, not the former square house.
            lathe('Observatory roof oculus',(x,y+H+h['roofHeight']-.7,z),[(3,0),(3,.35),(2.2,.7),(2.2,1.1)],MAT['metal'],28)
            ellipsoid('Suspended astronomical moon',(x,y+H+h['roofHeight']+2.4,z),(1.8,1.8,1.8),MAT['accent'],20,12)
            for tilt in [0,.9]:tube('Great lunar armillary',[(x+4*math.cos(i/48*TAU),y+H+h['roofHeight']+2.4+4*math.sin(i/48*TAU)*math.cos(tilt),z+4*math.sin(i/48*TAU)*math.sin(tilt)) for i in range(49)],.12,MAT['metal'],8)
        elif 'hangar' in kind or 'cloister' in kind:arched_roof_ribs(h,MAT['trim'])
        elif 'tower' in kind:tall_crown(h,17)
        else:
            for side in [-1,1]:
                for j in range(5):column('Sky dock silver bollard',(x+side*(w/2-.8),y,z-d*.4+j*d*.2),1.2,.16,MAT['metal'])
                tube('Air dock hanging anchor chain',[(x+side*w*.42,y+H,z),(x+side*w*.42,y+3,z+.6),(x+side*w*.42,y+1,z)],.09,MAT['metal'],6)
        if not h['round']:gothic_buttresses(h)
    elif id=='ocean':
        # A peristyle, layered stone capitals and broken architraves make an
        # actual classical sea kingdom rather than the former blue Gothic house.
        for side in [-1,1]:
            for j in range(5):
                zz=z-d*.4+j*d*.2;column('Eroded limestone peristyle',(x+side*(w/2+.85),y,zz),H*.94,.48)
        for j in [-2,-1,1,2]:
            xx=x+j*w*.19
            if abs(xx-x)>h['doorWidth']/2+.5:column('Sea temple front colonnade',(xx,y,z+d/2+.3),min(H,10),.5)
        if h['round']:
            for yy,r in [(H-.7,1.02),(H+.25,1.07)]:
                tube('Circular eroded stone entablature',[(x+w*.5*r*math.cos(i/48*TAU),y+yy,z+d*.5*r*math.sin(i/48*TAU)) for i in range(49)],.24,MAT['trim'],9)
        else:
            for side in [-1,1]:block('Sea temple deep stone architrave',(x+side*w*.52,y+min(H,10)+.3,z),(.8,.6,d+1.3),MAT['trim'])
        for side in [-1,1]:
            coral((x+side*(w/2+1.8),y,z-d*.35),.8)
            for j in range(3):block('Salt eroded broken foundation course',(x+side*(w/2-.3),y+.2+j*.18,z-d*.28+j*.4),(1.4,.25,1.5),MAT['trim'],.12)
        if 'pump' in kind:
            for side in [-1,1]:tube('Temple tidal pressure pipe',[(x+side*w*.38,y,z-d/2),(x+side*w*.38,y+6,z-d/2),(x+side*w*.2,y+7,z-d/2)],.35,MAT['metal'],12)
    elif id=='underground':
        for side in [-1,1]:
            for zz in [-d*.4,d*.38]:
                tube('Riveted iron main upright',[(x+side*w*.46,y,z+zz),(x+side*w*.46,y+H+1,z+zz)],.3,MAT['metal'],8)
                tube('Mine structural diagonal',[(x+side*w*.46,y+.5,z+zz),(x-side*w*.46,y+H-1,z+zz)],.16,MAT['metal'],8)
        if 'headframe' in kind:
            for xx in [-w*.25,w*.25]:
                ring('Headframe mine sheave',(x+xx,y+H+4,z),3,MAT['metal'],True,.25)
                for a in range(8):tube('Sheave radial spoke',[(x+xx,y+H+4,z),(x+xx+3*math.cos(a/8*TAU),y+H+4+3*math.sin(a/8*TAU),z)],.1,MAT['metal'],7)
                tube('Mine lift cable',[(x+xx,y+H+7,z),(x+xx,y+1,z)],.055,MAT['metal'],6)
        elif 'barrel' in kind or 'gallery' in kind:arched_roof_ribs(h,MAT['metal'],8)
        elif 'forge' in kind:
            for j in range(4):
                zz=z-d*.35+j*d*.23
                mesh('Factory raised sawtooth skylight',[(x-w*.4,y+H+.2,zz),(x+w*.4,y+H+4,zz),(x+w*.4,y+H+.2,zz+1.5),(x-w*.4,y+H+.2,zz+1.5)],[(0,1,2,3)],MAT['glass'])
            for side in [-1,1]:lathe('Forge tapered flue',(x+side*w*.3,y+H,z-d*.25),[(1.25,0),(1.1,1),(1.0,9),(1.25,9.4)],MAT['metal'],16)
        else:
            for j in range(4):tube('Exposed horizontal industrial pipe',[(x-w*.44,y+H*.7+j*.45,z+d/2+.25),(x+w*.44,y+H*.7+j*.45,z+d/2+.25)],.14,MAT['metal'],8)
        for side in [-1,1]:
            for j in range(6):block('Bolted steel gusset',(x+side*w*.44,y+1+j*1.3,z+d*.4),(.7,.15,.32),MAT['metal'])
    elif id=='forest':
        if h['round']:
            for i in range(14):
                a=i/14*TAU
                if math.sin(a)>.7 and abs(math.cos(a)*w/2)<h['doorWidth']/2+1:continue
                xx=x+w*.54*math.cos(a);zz=z+d*.54*math.sin(a)
                tube('Sculpted hollow tree bark buttress',[(xx,y,zz),(xx+.5*math.sin(a),y+H*.4,zz-.3),(x+w*.44*math.cos(a+.08),y+H+.3,z+d*.44*math.sin(a+.08))],.5,MAT['wood'],9)
            for side in [-1,1]:tube('Great root entrance surround',[(x+side*(h['doorWidth']/2+.6),y,z+d/2),(x+side*(h['doorWidth']/2+.3),y+4,z+d/2+.2),(x+side*1.1,y+6,z+d/2+.1),(x,y+6.3,z+d/2)],.4,MAT['wood'],10)
            for i in range(9):
                a=i/9*TAU;tx=x+math.cos(a)*w*.65;tz=z+math.sin(a)*d*.65;hy=y+H+8+(i%3)*1.2
                tube('Living roof branch',[(x,y+H-1,z),(x+math.cos(a)*w*.25,y+H+5,z+math.sin(a)*d*.25),(tx,hy,tz)],.65,MAT['wood'],9)
                ellipsoid('Dense irregular layered canopy',(tx,hy,tz),(w*.31,3.3,d*.32),MAT['leaves'],14,8)
            if 'hermitage' in kind:
                lathe('Overhanging asymmetrical mushroom cap',(x,y+H,z),[(w*.66,0),(w*.68,.4),(w*.57,1.4),(w*.38,3.7),(.2,5.4)],MAT['roof'],32)
        else:
            arched_roof_ribs(h,MAT['wood'])
            for side in [-1,1]:
                for j in range(3):ellipsoid('Root grotto moss mantle',(x+side*w*.45,y+H+1,z-d*.3+j*d*.3),(3,1.2,3.1),MAT['leaves'],10,5)
    elif id=='academy':
        gothic_buttresses(h)
        if 'greenhouse' in kind:
            arched_roof_ribs(h,MAT['metal'],9)
            for side in [-1,1]:
                for j in range(4):
                    xx=x+side*w*.3;zz=z-d*.3+j*d*.2
                    lathe('Conservatory terracotta planter',(xx,y,zz),[(.9,0),(1.1,1.1),(.95,1.3)],MAT['wood'],12)
                    ellipsoid('Conservatory rare fern',(xx,y+2.1,zz),(1.4,1.6,1.2),MAT['leaves'],10,6)
        elif 'tower' in kind:tall_crown(h,20)
        elif 'court' in kind:
            for side in [-1,1]:
                tx=x+side*(w/2-3);tz=z-d*.3
                lathe('Castle corner tower continuous courses',(tx,y+H-.1,tz),[(3.1,0),(3.1,1),(2.6,1.4),(2.6,9),(3.2,9.3),(3.2,10),(2.6,10.5)],MAT['stone'],20)
                lathe('Castle curved lead spire',(tx,y+H+10,tz),[(3.5,0),(3.5,.4),(2.6,1.5),(1.5,5),(.6,9),(.05,12)],MAT['roof'],24)
            # Cloister screen is high above the open main doorway.
            for j in range(7):arch('Academy high courtyard arcade',x+(j-3)*3.5,y+H*.58,z+d/2+.5,2.7,3.7,MAT['trim'],.7)
        elif 'library' in kind:
            for side in [-1,1]:
                for j in range(5):
                    xx=x+side*(w/2-1.3);zz=z-d*.35+j*d*.17
                    block('Library carved cabinet',(xx,y+1.5,zz),(1.1,3,2),MAT['wood'])
                    for k in range(6):block('Library individual bound volume',(xx,y+2.6+(k%2)*.12,zz-.7+k*.25),(.7,.8,.18),MAT['accent'],.015)
        else:arched_roof_ribs(h,MAT['trim'],5)
    elif id=='ancient':
        # Timber construction, dougong brackets, scroll ends and lattice panels.
        for side in [-1,1]:
            for zz in [-d*.4,d*.4]:
                column('Chinese timber column',(x+side*w*.45,y,z+zz),H,.25,MAT['wood'])
                for tier in range(3):block('Layered interlocking dougong',(x+side*w*.45,y+H-.8+tier*.26,z+zz),(1.0+tier*.32,.2,.75+tier*.34),MAT['wood'])
        for j in range(9):
            xx=x+(j-4)*w/9
            for side in [-1,1]:tube('Individual curved ceramic ridge tile',[(xx,y+H+h['roofHeight'],z),(xx,y+H+2,z+side*d*.28),(xx,y+H+.85,z+side*(d/2+.4))],.07,MAT['trim'],6)
        for side in [-1,1]:
            tube('Upturned dragon eave finial',[(x+side*w*.44,y+H+.8,z+d/2+.5),(x+side*w*.53,y+H+1.7,z+d/2+.65),(x+side*w*.58,y+H+2.9,z+d/2+.5)],.14,MAT['metal'],8)
            lathe('Paper lantern deep red silk',(x+side*(h['doorWidth']/2+1.6),y+H-1.5,z+d/2+1),[(.2,0),(.45,.25),(.5,.7),(.45,1.15),(.2,1.4)],MAT['glow'],16)
        if 'opera' in kind:
            for side in [-1,1]:mesh('Opera stage heavy side curtain',[(x+side*w*.44,y+.1,z+d*.12),(x+side*w*.25,y+.1,z+d*.12),(x+side*w*.25,y+H-1,z+d*.12),(x+side*w*.44,y+H-1,z+d*.12)],[(0,1,2,3)],MAT['accent'])
            block('Stage painted rear scenic panel',(x,y+3.5,z-d*.34),(w*.7,6,.3),MAT['wood'])
        else:
            for side in [-1,1]:
                for j in range(7):tube('Timber diagonal lattice',[(x+side*w*.27+(j-3)*.35,y+1.5,z+d/2+.25),(x+side*w*.27+(j-3)*.35+.8,y+3.5,z+d/2+.25)],.04,MAT['wood'],5)
    elif id=='anime':
        # Genuine modern street-wall hierarchy: setbacks, curtain wall modules,
        # service zones, projecting canopies and non-Gothic rectangular portals.
        for tier in range(1,max(2,int(H/5))):
            yy=y+tier*5
            for side in [-1,1]:block('City tower horizontal slab',(x+side*w*.49,yy,z),(.35,.24,d+.4),MAT['trim'])
            if tier>1:
                for j in range(7):
                    xx=x+(j-3)*w*.115
                    glass=MAT['warm-window'] if (tier*7+j*3+int(abs(x)))%20<3 else MAT['glass']
                    block('City upper curtain-wall glazing',(xx,yy+1.8,z+d/2+.07),(w*.095,3.2,.12),glass,.01)
                    block('City glazing mullion',(xx+w*.054,yy+1.8,z+d/2+.17),(.08,3.4,.2),MAT['metal'],.01)
        if 'office' in kind:
            for i in range(3):block('Office sculptural skyline setback',(x+(i-1)*w*.17,y+H+2+i*2,z-d*.18),(w*(.55-i*.12),4,d*.55),MAT['stone'],.16)
        if 'station' in kind:
            for side in [-1,1]:
                tube('Transit canopy cantilever',[(x+side*w*.4,y,z+d/2+1),(x+side*w*.4,y+6,z+d/2+1),(x+side*w*.3,y+7,z+d/2+4)],.17,MAT['metal'],8)
            block('Station long folded canopy',(x,y+7,z+d/2+1.6),(w+.8,.22,5),MAT['metal'],.05)
        for side in [-1,1]:
            block('City rooftop plant housing',(x+side*w*.24,y+H+2.7,z),(w*.21,1.8,d*.25),MAT['metal'])
            for j in range(6):block('Plant actual vent louvre',(x+side*w*.24,y+H+2.2+j*.16,z+d*.13),(w*.2,.05,.08),MAT['trim'],0)
        for j in range(3):block('Restrained vertical warning inset',(x+w*.36,y+2+j*.9,z+d/2+.3),(.18,.55,.05),MAT['glow'],.01)
        if h['kind']=='street-module' and H<25:
            front=-1 if 'south' in h['id'] else 1;zz=z+front*(d/2+.35)
            for side in [-1,1]:
                block('Street shop painted sign surround',(x+side*w*.25,y+4.8,zz),(w*.39,.8,.2),MAT['metal'],.06)
                text('Small original street identity',['NOCTURNE','LAST TRAIN','REPAIR','BOOKS'][int(w+H)%4],(x+side*w*.25,y+4.65,zz+front*.15),.3,MAT['accent'])
                block('Wall mounted real air-conditioning unit',(x+side*w*.35,y+6.3,zz),(1.3,.9,.65),MAT['metal'],.06)
                for j in range(5):block('Air-conditioning narrow cooling fin',(x+side*w*.35,y+6+j*.12,zz+front*.36),(1.15,.035,.035),MAT['trim'],0)
                tube('Street external refrigerant conduit',[(x+side*w*.35,y+6,zz),(x+side*w*.4,y+5.4,zz),(x+side*w*.4,y+.5,zz)],.055,MAT['metal'],7)
            if int(h['id'].split('-')[-1])%2==0:
                lx=x+w*.36;lz=z+front*(d/2+.7)
                block('Street lamp actual wall bracket',(lx,y+3.15,lz-front*.22),(.16,.14,.7),MAT['metal'],.035)
                lathe('Street lamp bronze cap',(lx,y+2.65,lz),[(.28,0),(.27,.08),(.24,.15),(.24,.58),(.32,.68),(.04,.88)],MAT['metal'],12)
                lathe('Street lamp low warm glazed chamber',(lx,y+2.82,lz),[(.18,0),(.2,.04),(.2,.35),(.15,.4)],MAT['warm-window'],12)
                for dx in [-.18,.18]:tube('Street wall lamp thin cage',[(lx+dx,y+2.8,lz),(lx+dx,y+3.25,lz)],.023,MAT['metal'],5)
                LIGHT_MARKERS.append({'id':h['id']+'-street-wall-light','position':{'x':lx,'y':y+3,'z':lz+front*.2},'color':'#d4a46b','intensity':100})
    elif id=='trial':
        for side in [-1,1]:
            for j in range(6):
                xx=x+side*(w/2-.6);zz=z-d*.4+j*d*.16
                tube('Mirror gallery angular pilaster',[(xx,y,zz),(xx+side*.6,y+H*.5,zz-.4),(xx,y+H,zz)],.22,MAT['metal'],5)
                block('Recessed prismatic reflection panel',(xx,y+H*.5,zz),(.12,H*.72,d*.12),MAT['glass'],.01)
        for j in range(3):
            yy=y+H+1+j*1.4
            tube('Folded skyline prism',[(x-w*.4,yy,z-d*.25),(x,yy+3,z),(x+w*.4,yy,z+d*.25)],.18,MAT['trim'],4)
    else:
        # Visibly broken masonry, crenellations and partial buttresses.
        for side in [-1,1]:
            for j in range(6):block('Ruined keep broken parapet',(x+side*w*.47,y+H+2+(j%3)*.35,z-d*.4+j*d*.16),(.9,1.5,d*.11),MAT['trim'],.1)
        for i in range(12):
            a=i*2.39996;xx=x+math.cos(a)*(w/2+1.7);zz=z+math.sin(a)*(d/2+1.5)
            if zz>z and abs(xx-x)<h['doorWidth']/2+1:continue
            ellipsoid('Collapsed dressed rubble block',(xx,y+.3,zz),(.65,.4,.8),MAT['stone'],7,4)
    for obj in OBJECTS[start:]:obj['architecture_program']=kind

def template(name,author):
    start=len(OBJECTS);author()
    for obj in OBJECTS[start:]:obj['runtime_template']=name;obj['template_origin']=[0,0,0]

def seal_shape(name,r=1):
    lathe(name+' floor socket',(0,0,0),[(r,0),(r,.12),(r*.8,.2)],MAT['trim'],16)
    for side in [-1,1]:column(name+' open side electrode',(side*r*.7,.1,0),1.5,.12,MAT['metal'])
    ring(name+' suspended focus',(0,1.6,0),r*.75,MAT['glow'],True,.08)
    lathe(name+' central crystal',(0,1.3,0),[(0,0),(.22,.35),(0,.7)],MAT['accent'],6)

def ghost_shape(variant):
    # Robed humanoid silhouette, sculpted hem and mask, not another crystal.
    verts=[];faces=[];n=24
    for row,(yy,r) in enumerate([(0,.6),(.4,.5),(1.25,.35),(1.85,.31),(2.25,.22)]):
        for i in range(n):a=i/n*TAU;verts.append((r*math.cos(a),yy+(math.sin(a*4)*.14 if row==0 else 0),r*.7*math.sin(a)))
    for row in range(4):
        for i in range(n):a=row*n+i;b=row*n+(i+1)%n;faces.append((a,b,b+n,a+n))
    mesh('Ghost flowing layered robe',verts,faces,MAT['trim'],smooth=True)
    ellipsoid('Ghost oval theatre mask',(0,2.1,-.13),(.27,.36,.17),MAT['accent'],16,10)
    for side in [-1,1]:ellipsoid('Ghost narrow luminous eye',(side*.09,2.15,-.285),(.04,.025,.02),MAT['glow'],8,4)
    if variant=='A':
        tube('Paper umbrella handle',[(.5,.25,-.1),(.5,2.95,-.1)],.035,MAT['wood'],7)
        lathe('Paper umbrella pleated crown',(.5,2.95,-.1),[(1.05,0),(.9,.2),(.5,.45),(.03,.57)],MAT['roof'],16)
    elif variant=='B':
        lathe('Large bound bronze bell',(.55,1.1,-.05),[(.3,0),(.3,.1),(.22,.45),(.08,.55)],MAT['metal'],16)
        tube('Bell binding arc',[(.4,1.9,0),(.6,1.65,0),(.55,1.6,0)],.04,MAT['wood'],6)
    elif variant=='C':
        lathe('Carried paper lantern',(.55,1.0,-.1),[(.15,0),(.25,.2),(.26,.5),(.15,.7)],MAT['glow'],12)
        tube('Lantern curved handle',[(.35,1.9,0),(.55,1.85,0),(.55,1.7,0)],.03,MAT['metal'],6)

def beast_shape():
    ellipsoid('Moon beast muscular torso',(0,1.2,.25),(.72,.65,1.45),MAT['wood'],18,10)
    ellipsoid('Moon beast shoulder mane',(0,1.65,-.7),(.85,.8,.9),MAT['leaves'],16,9)
    ellipsoid('Moon beast long muzzle',(0,1.8,-1.55),(.42,.35,.7),MAT['trim'],16,9)
    for side in [-1,1]:
        for zz in [-.65,1.05]:
            first=len(OBJECTS);pivot=Vector(xyz((side*.5,1.35,zz)))
            tube('Beast articulated foreleg',[(side*.55,.05,zz-.1),(side*.62,.55,zz+.12),(side*.5,1.35,zz)],.15,MAT['wood'],8)
            ellipsoid('Beast split hoof',(side*.55,.12,zz-.13),(.2,.15,.29),MAT['metal'],10,5)
            for obj in OBJECTS[first:]:obj.data.transform(Matrix.Translation(-pivot));obj.location=pivot;obj['keep_dynamic']=True;obj['mission_part']='beast-leg';obj['gait_phase']=0 if (side<0)==(zz<0) else math.pi
        ellipsoid('Beast cold eye',(side*.33,1.94,-1.87),(.07,.055,.06),MAT['glow'],9,5)
        tube('Beast branched antler',[(side*.4,2.1,-.9),(side*.55,2.8,-.6),(side*.8,3.25,-.3)],.065,MAT['trim'],7)
        tube('Beast antler tine',[(side*.55,2.8,-.6),(side*.9,3,-.8)],.045,MAT['trim'],6)
    tube('Long sweeping beast tail',[(0,1.3,1.35),(.5,1.45,2),(.75,1.9,2.4)],.12,MAT['wood'],8)

def guard_shape():
    # Recognizable articulated armoured sentinel; chest target exactly foot+2.
    for side in [-1,1]:
        tube('Guard articulated greave',[(side*.43,.1,0),(side*.5,.85,.12),(side*.38,1.45,0)],.23,MAT['metal'],8)
        block('Guard broad boot',(side*.45,.15,-.18),(.55,.3,.8),MAT['stone'],.08)
        ellipsoid('Guard pauldron',(side*.88,2.45,0),(.44,.4,.43),MAT['metal'],12,7)
        tube('Guard articulated arm',[(side*.9,2.4,0),(side*1.08,1.9,.1),(side*1.03,1.5,-.2)],.2,MAT['stone'],8)
    lathe('Guard tapered armour torso',(0,1.35,0),[(.5,0),(.75,.7),(.78,1.0),(.4,1.3)],MAT['metal'],8)
    ellipsoid('Guard helmet',(0,2.95,0),(.4,.45,.38),MAT['stone'],12,8)
    block('Guard luminous visor',(0,3,-.36),(.45,.07,.08),MAT['glow'],.02)
    ellipsoid('Guard chest elemental target exact Y2',(0,2,-.85),(.27,.27,.13),MAT['glow'],16,10)
    for side in [-1,1]:tube('Guard bent helmet horn',[(side*.3,3.2,0),(side*.5,3.5,.1),(side*.55,3.7,-.1)],.08,MAT['metal'],7)

def minecart_shape():
    block('Minecart floor at foot .26',(0,.23,0),(1.6,.06,2.1),MAT['wood'],.04)
    for side in [-1,1]:block('Riveted minecart side',(side*.83,.65,0),(.12,1.1,2.2),MAT['metal'],.06)
    for zz in [-1,1]:block('Minecart end buffer',(0,.4,zz),(1.6,.7,.12),MAT['metal'])
    block('Minecart seat cushion hip Y1.2',(0,1.08,.1),(1.4,.24,.6),MAT['wood'],.08)
    block('Minecart low seat back',(0,1.3,.42),(1.4,.5,.12),MAT['wood'],.06)
    # Actor foot sits at .26: hand target Y1.1 therefore grips this Y1.36 bar.
    # Both ends continue into mounts on the actual side-board tops (Y1.2).
    tube('Minecart connected front grip rail diameter .04',[
        (-.8,1.18,-.36),(-.8,1.33,-.36),(-.77,1.36,-.36),
        (.77,1.36,-.36),(.8,1.33,-.36),(.8,1.18,-.36)],.02,MAT['metal'],12)
    for side in [-1,1]:
        block('Minecart side-board grip mounting saddle',(side*.8,1.2,-.36),(.10,.045,.13),MAT['metal'],.012)
        for dz in [-.045,.045]:ellipsoid('Minecart grip saddle bolt',(side*.8,1.227,-.36+dz),(.012,.009,.012),MAT['metal'],8,5)
    for side in [-1,1]:
        for zz in [-.7,.7]:
            obj=lathe('Minecart flanged rail wheel',(0,0,0),[(.3,-.09),(.3,.09)],MAT['metal'],16)
            obj.data.transform(Matrix.Rotation(math.pi/2,4,'Y'));obj.location=xyz((side*.88,.47,zz));obj['keep_dynamic']=True;obj['mission_part']='wheel';obj['wheel_radius']=.3

def v2_gameplay():
    id=ZONE['id']
    if id=='sky':
        def flight_ring():
            ring('Silver aerodynamic wind gate',(0,0,0),3.45,MAT['metal'],True,.19)
            ring('Wind gate luminous clear bore radius3.2',(0,0,0),3.255,MAT['glow'],True,.055)
            for a in [0,math.pi/2,math.pi,math.pi*1.5]:
                mesh('Wind gate swept guidance fin',[(math.cos(a)*3.5,math.sin(a)*3.5,-.15),(math.cos(a)*4.3,math.sin(a)*4.3,.2),(math.cos(a+.12)*3.6,math.sin(a+.12)*3.6,.9)],[(0,1,2)],MAT['trim'])
        template('mission-flight-ring',flight_ring)
        template('mission-sky-seal',lambda:seal_shape('Astral flight register'))
        template('mission-wind',lambda:[tube('Visible rising wind ribbon',[(math.cos(i/24*TAU)*4,i/24*4-2,math.sin(i/24*TAU)*4) for i in range(49)],.05,MAT['glow'],6)])
    elif id=='ocean':
        template('mission-coral',lambda:coral((0,0,0),.65))
        def valve():
            for side in [-1,1]:column('Tidal pump fluted pedestal',(side*.65,0,.3),1.9,.18,MAT['metal'])
            pivot=Vector(xyz((0,1.65,0)));first=len(OBJECTS)
            ring('Tidal wheel circular bronze rim',(0,1.65,0),.85,MAT['metal'],True,.12)
            for j in range(6):tube('Tidal wheel actual spoke',[(0,1.65,0),(.85*math.cos(j/6*TAU),1.65+.85*math.sin(j/6*TAU),0)],.055,MAT['metal'],7)
            for obj in OBJECTS[first:]:obj.data.transform(Matrix.Translation(-pivot));obj.location=pivot;obj['keep_dynamic']=True;obj['mission_part']='valve-handle'
            ellipsoid('Tidal wheel central sea gem',(0,1.65,-.1),(.14,.14,.12),MAT['glow'],12,7)
            tube('Pressure gauge curved supply',[(0,.2,.3),(0,1,.3),(.7,2.5,.3)],.1,MAT['metal'],8)
        template('mission-valve',valve)
    elif id=='underground':
        def lever():
            block('Mine brake bolted base',(0,.25,0),(1.2,.5,1),MAT['metal'],.08)
            first=len(OBJECTS);pivot=Vector(xyz((0,.4,0)))
            tube('Mine brake pull lever',[(0,.4,0),(0,1.4,-.5),(0,1.65,-.75)],.08,MAT['metal'],9)
            block('Mine brake hand grip',(0,1.65,-.75),(.55,.15,.18),MAT['wood'],.07)
            for obj in OBJECTS[first:]:obj.data.transform(Matrix.Translation(-pivot));obj.location=pivot;obj['keep_dynamic']=True;obj['mission_part']='lever-handle'
        template('mission-lever',lever)
        def cooler():
            lathe('Riveted pressure cooling vessel',(0,0,0),[(.8,0),(.9,.25),(.9,1.6),(.55,2),(.25,2.15)],MAT['metal'],18)
            ellipsoid('Coolant elemental inlet Y1.5',(0,1.5,-.91),(.3,.3,.1),MAT['glow'],14,8)
            for side in [-1,1]:tube('Cooler curved copper conduit',[(side*.7,.2,0),(side*1.2,1,0),(side*.7,1.9,0)],.12,MAT['metal'],9)
        template('mission-cooler',cooler)
        template('mission-crystal',lambda:crystal((0,0,0),.55))
        template('mission-minecart',minecart_shape)
        template('mission-lava',lambda:lathe('Cooling vent lava annulus',(0,.02,0),[(3.8,0),(4,.08),(4.4,.05)],MAT['glow'],40))
        samples=LAYOUT['minecartSamples']
        for side in [-1,1]:
            pts=[]
            for j,p in enumerate(samples):
                a=samples[max(0,j-1)];b=samples[min(len(samples)-1,j+1)];dx=b['x']-a['x'];dz=b['z']-a['z'];L=math.hypot(dx,dz) or 1
                pts.append((p['x']-dz/L*side*.88,p['y']+.08,p['z']+dx/L*side*.88))
            tube('Minecart actual authority sampled rail',pts,.09,MAT['metal'],7)
        for j in range(0,len(samples),10):
            p=samples[j];a=samples[max(0,j-1)];b=samples[min(len(samples)-1,j+1)];dx=b['x']-a['x'];dz=b['z']-a['z'];L=math.hypot(dx,dz) or 1
            tube('Minecart inset timber tie',[(p['x']-dz/L*1.15,p['y']+.01,p['z']+dx/L*1.15),(p['x']+dz/L*1.15,p['y']+.01,p['z']-dx/L*1.15)],.075,MAT['wood'],5)
    elif id=='forest':
        template('mission-beast',beast_shape)
        def bait():
            lathe('Bait hollow stump bowl',(0,0,0),[(.65,0),(.5,.8),(.7,1),(.55,1.1),(.35,.85)],MAT['wood'],16)
            for i in range(7):a=i*2.4;ellipsoid('Offered individual moonberry',(.28*math.cos(a),1+.06*(i%3),.28*math.sin(a)),(.1,.1,.1),MAT['accent'],10,6)
        template('mission-bait',bait)
        def tracks():
            for j in range(4):
                for side in [-1,1]:ellipsoid('Recognizable split hoof luminous impression',(side*.12+(j%2)*.5,.04,j*.45-.7),(.09,.025,.18),MAT['glow'],9,5)
        template('mission-tracks',tracks)
        def sanctuary():
            for side in [-1,1]:tube('Sheltering root split arch',[(side*3.2,0,0),(side*2.7,3.5,.5),(side*1.5,5.5,.2),(0,6.3,0)],.55,MAT['wood'],10)
            ring('Sanctuary clear ground halo',(0,.02,0),4.4,MAT['glow'],False,.045)
            for side in [-1,1]:ellipsoid('Sheltering leaf mantle',(side*2.4,5.3,.5),(2.1,1,1.6),MAT['leaves'],12,7)
        template('mission-sanctuary',sanctuary)
    elif id=='academy':template('mission-academy-seal',lambda:seal_shape('College elemental practice lectern',1.25))
    elif id=='ancient':
        for variant in ['A','B','C']:template('mission-ghost'+variant,lambda v=variant:ghost_shape(v))
        def evidence():
            column('Witness carved wooden desk',(0,0,0),.85,.2,MAT['wood'])
            block('Open testimony writing surface',(0,.94,0),(1.2,.12,.65),MAT['wood'])
            for side in [-1,1]:lathe('Testimony rolled paper end',(side*.5,1.05,0),[(.07,0),(.07,.4)],MAT['trim'],10)
            block('Testimony old paper sheet',(0,1.015,0),(.92,.025,.53),MAT['trim'],.01)
        template('mission-evidence',evidence)
        template('mission-ancient-danger',lambda:ring('Unit radius curse telegraph',(0,.015,0),1,MAT['glow'],False,.02))
    elif id=='anime':
        template('mission-guard',guard_shape)
        template('mission-anime-seal',lambda:seal_shape('Broken barrier power core',1.1))
        template('mission-danger-ring',lambda:ring('Unit radius attack telegraph',(0,.015,0),1,MAT['glow'],False,.02))
    else:
        for i,s in enumerate(ZONE['activitySpots']):
            p=s['position'];lathe('Pool objective distinct carved dais',(p['x'],p['y']-.06,p['z']),[(2.8,0),(2.8,.06)],MAT['trim'],16)
            if i==3:
                block('Pool final hinged reliquary',(p['x'],p['y']+.4,p['z']),(1.2,.8,.8),MAT['wood'],.1)
                for side in [-1,1]:block('Pool reliquary bronze band',(p['x']+side*.42,p['y']+.43,p['z']),(.1,.85,.87),MAT['metal'])
            else:lathe('Pool objective mirror prism' if id=='trial' else 'Pool weathered seal monolith',(p['x'],p['y'],p['z']),[(.6,0),(.6,1.8),(.18,2.4)],MAT['glass'] if id=='trial' else MAT['trim'],5)

def v2_ecology():
    id=ZONE['id'];x,y,z=ORIGIN
    for index,item in enumerate(LAYOUT['ecology'][id]):
        p=item['position'];xx,yy,zz=p['x'],p['y'],p['z'];s=item['size']
        if id=='forest':
            gnarled_tree(item,index)
            if index%3==0:
                for j in range(4):lathe('Forest clustered luminous mushroom',(xx+math.sin(j)*s,yy,zz+math.cos(j)*s),[(.1,0),(.08,.7*s),(.5*s,.75*s),(.55*s,.85*s),(.1,1.1*s)],MAT['glow'],10)
        elif id=='ocean':
            coral((xx,yy,zz),s*.7)
            if index%4==0:column('Drowned broken marble column',(xx,yy,zz),2.2*s,.55*s)
        elif id=='sky':
            ellipsoid('Sky wind cut weathered floating stone',(xx,yy+1.6*s,zz),(2.1*s,1.6*s,1.8*s),MAT['stone'],10,6)
            if index%3==0:
                ring('Silver flight mooring',(xx,yy+3.5*s,zz),.9*s,MAT['metal'],True,.1)
                tube('Mooring split footing',[(xx-.5,yy,zz),(xx,yy+3.5*s,zz),(xx+.5,yy,zz)],.15,MAT['trim'],7)
        elif id=='underground':
            lathe('Hexagonal basalt extrusion',(xx,yy,zz),[(1.4*s,0),(1.2*s,3.2*s),(.9*s,4.1*s)],MAT['stone'],6)
            if index%3==0:crystal((xx+.5,yy,zz),s*.35)
        elif id=='academy':
            if index%3:tree((xx,yy,zz),s*.8,False)
            else:
                column('Scholarly courtyard weathered plinth',(xx,yy,zz),2.5*s,.45*s)
                ellipsoid('Owl statue torso',(xx,yy+3.05*s,zz),(.55*s,.7*s,.45*s),MAT['trim'],12,7)
        elif id=='ancient':
            # Bamboo, ceramic storage and stone lions, not a forest of oak trees.
            if index%3==0:
                for j in range(4):tube('Slender bamboo stems',[(xx+j*.2,yy,zz),(xx+j*.2+.3,yy+4.8*s,zz+.2)],.07,MAT['wood'],7)
            elif index%3==1:lathe('Old street glazed water jar',(xx,yy,zz),[(.55,0),(.95,.5),(.8,1.3),(.4,1.65)],MAT['roof'],16)
            else:
                column('Waterstreet stone guardian plinth',(xx,yy,zz),.6,.7)
                ellipsoid('Weathered stone guardian torso',(xx,yy+1.4,zz),(.65,.8,.9),MAT['trim'],12,7)
        elif id=='anime':
            block('City weathered transformer',(xx,yy+1.3*s,zz),(1.9*s,2.6*s,1.3*s),MAT['metal'],.09)
            for j in range(7):block('Transformer real ventilation grille',(xx,yy+.5+j*.23,zz+.68*s),(1.4*s,.065,.08),MAT['trim'],0)
        elif id=='trial':
            lathe('Folded mirror courtyard prism',(xx,yy,zz),[(1.2*s,0),(.8*s,4*s),(.2*s,5.5*s)],MAT['glass'],4)
            ring('Prismatic column metal base',(xx,yy+.1,zz),1.3*s,MAT['metal'],False,.08,16)
        else:
            block('Expedition broken masonry pier',(xx,yy+1.6*s,zz),(2*s,3.2*s,1.8*s),MAT['stone'],.15)
            for j in range(3):ellipsoid('Ruined bastion rubble',(xx+math.sin(j*2.4)*1.5,yy+.25,zz+math.cos(j*2.4)*1.5),(.7,.4,.6),MAT['trim'],7,4)
    # Zone-specific connective scenery stays off all protected walking routes.
    if id=='sky':
        for side in [-1,1]:
            xx=x+side*81
            lathe('Detached tapered floating satellite isle',(xx,y+9,z+2),[(0,-12),(2,-9),(6,-3),(9,0),(9,.4)],MAT['ground'],18)
            for j in range(3):
                zz=z+15+j*5
                block('Broken aerial bridge separate deck',(x+side*(67+j*4),y+8,zz),(3.6,.6,3.7),MAT['trim'],.12)
    if id=='ancient':
        # Shallow decorative water lanes flank the broad dry circulation ring.
        for side in [-1,1]:
            xx=x+side*84
            block('Ancient recessed waterstreet channel',(xx,y-.15,z),(7,.25,165),MAT['water'],0)
            for j in [-54,8,52]:
                pts=[(xx-4.5+i*.5,y+.1+1.2*math.sin(i/18*math.pi),z+j) for i in range(19)]
                for row in [-1,1]:tube('Waterstreet curved bridge rail',[(q[0],q[1]+1,z+j+row*1.5) for q in pts],.09,MAT['wood'],8)
                for i in range(18):
                    a,b=pts[i],pts[i+1];mesh('Arched bridge individual deck board',[(a[0],a[1],a[2]-1.6),(b[0],b[1],b[2]-1.6),(b[0],b[1],b[2]+1.6),(a[0],a[1],a[2]+1.6)],[(0,1,2,3)],MAT['wood'])
    if id=='academy':academy()
    if id=='forest':forest_understory()
    if id=='anime':city_connective()

def tapered_branch(name,points,radii,material,sides=9):
    pts=[Vector(xyz(p)) for p in points];vertices=[];faces=[]
    for i,p in enumerate(pts):
        axis=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized();a=axis.cross(Vector((0,0,1)))
        if a.length<.01:a=axis.cross(Vector((0,1,0)))
        a.normalize();b=axis.cross(a).normalized()
        for j in range(sides):v=p+radii[i]*(a*math.cos(j/sides*TAU)+b*math.sin(j/sides*TAU));vertices.append((v.x,v.z,-v.y))
    for i in range(len(pts)-1):
        for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
    faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(pts)-1)*sides+j for j in range(sides))]);return mesh(name,vertices,faces,material,smooth=True)

def leaf_canopy(name,p,scale,seed=0):
    # Irregular thin, lobed crowns; deliberately no ellipsoid foliage.
    x,y,z=p;sx,sy,sz=scale;n=15;verts=[(x,y+sy*.5,z)];faces=[]
    for j in range(n):
        a=j/n*TAU;rad=.73+.23*math.sin(j*2.4+seed)+.1*math.cos(j*5.1)
        verts.append((x+sx*rad*math.cos(a),y+sy*(.1+.19*math.sin(j*1.9+seed)),z+sz*rad*math.sin(a)))
    verts.append((x,y-sy*.25,z));bottom=len(verts)-1
    for j in range(n):a=j+1;b=(j+1)%n+1;faces.extend([(0,a,b),(bottom,b,a)])
    return mesh(name+' lobed leaf canopy',verts,faces,MAT['leaves'],0,False)

_spherical_ellipsoid=ellipsoid
def ellipsoid(name,p,scale,material,sides=12,rings=7,keep=False):
    if ZONE['id']=='forest' and material==MAT.get('leaves'):return leaf_canopy(name,p,scale,math.sin(p[0]+p[2]))
    return _spherical_ellipsoid(name,p,scale,material,sides,rings,keep)

def gnarled_tree(item,index):
    p=item['position'];x,y,z=p['x'],p['y'],p['z'];s=item['size'];trunk=item['trunk'];points=[(q['x'],q['y'],q['z']) for q in trunk];radii=[q['radius'] for q in trunk];H=points[-1][1]-y
    tapered_branch('Forest twisted age-split trunk',points,radii,MAT['wood'],11)
    for j in range(7):
        a=j/7*TAU+index*.39;reach=(4.5+(j%3)*1.2)*s;hy=y+H*(.55+(j%3)*.1)
        elbow=(x+math.cos(a)*reach*.55,hy+1.4,z+math.sin(a)*reach*.55);tip=(x+math.cos(a)*reach,hy+3.5-(j%2),z+math.sin(a)*reach)
        tapered_branch('Forest clawing crooked crown branch',[(x,hy-.8,z),elbow,tip],[.3*s,.18*s,.035*s],MAT['wood'])
        fork=(tip[0]+math.sin(a)*1.6,tip[1]+1.3,tip[2]-math.cos(a)*1.6)
        tapered_branch('Naked branch terminal fork',[elbow,(tip[0]-.5,tip[1],tip[2]),fork],[.13*s,.07*s,.01*s],MAT['wood'],7)
        if index%4!=0:
            for layer in range(2):leaf_canopy('Forest asymmetrical foliage tier',(tip[0],tip[1]-.4+layer*.9,tip[2]),((3.0-layer*.5)*s,.65*s,(2.6-layer*.4)*s),index+j+layer)
        rootend=(x+math.cos(a)*3.6*s,y+.06,z+math.sin(a)*3.6*s)
        tapered_branch('Forest exposed buttress root',[rootend,(x+math.cos(a)*1.4*s,y+.45,z+math.sin(a)*1.4*s),(x,y+1.8,z)],[.06*s,.25*s,.38*s],MAT['wood'],7)

def fern(p,scale=1,seed=0):
    x,y,z=p;verts=[];faces=[]
    for j in range(5):
        a=j/5*TAU+seed;reach=(.65+(j%3)*.2)*scale;points=[(x,y+.04,z),(x+math.cos(a)*reach*.5,y+.7*scale,z+math.sin(a)*reach*.5),(x+math.cos(a)*reach,y+.45*scale,z+math.sin(a)*reach)]
        tube('Fern curved central rachis',points,.018*scale,MAT['wood'],5)
        for k in range(1,6):
            t=k/6;cx=x+math.cos(a)*reach*t;cz=z+math.sin(a)*reach*t;hy=y+math.sin(t*math.pi)*.65*scale;L=(.3*(1-t)+.03)*scale
            for side in [-1,1]:
                start=len(verts);verts.extend([(cx,hy,cz),(cx+math.cos(a+side*1.15)*L,hy+.07,cz+math.sin(a+side*1.15)*L),(cx+math.cos(a)*.13*scale,hy+.025,cz+math.sin(a)*.13*scale)]);faces.append((start,start+1,start+2))
    mesh('Fern entire pinnate foliage',verts,faces,MAT['leaves'])

def forest_understory():
    MAT['litter']=material('fallen-leaf',(102,70,31),'ground')
    for path in ZONE['paths'][:3]:
        if not path['points']:continue
        accumulated=0
        for i in range(1,len(path['points'])):
            a,b=path['points'][i-1],path['points'][i];dx,dz=b['x']-a['x'],b['z']-a['z'];L=math.hypot(dx,dz)
            if L<3.5:continue
            for j in range(max(1,int(L/6))):
                t=(j+.5)/max(1,int(L/6));cx=a['x']+dx*t;cz=a['z']+dz*t
                for side in [-1,1]:
                    off=path['width']/2+1.2+.35*math.sin(i+j);xx=cx-dz/L*side*off;zz=cz+dx/L*side*off
                    if math.hypot(xx-ZONE['spawn']['x'],zz-ZONE['spawn']['z'])<7:continue
                    if any(math.hypot(xx-p['position']['x'],zz-p['position']['z'])<p['radius']+2 for p in ZONE['activitySpots']):continue
                    fern((xx,ZONE['floor'],zz),.65+(j%3)*.2,j)
                    if j%3==0:lathe('Path shoulder individual flycap mushroom',(xx+.4,ZONE['floor'],zz+.3),[(.05,0),(.06,.3),(.25,.36),(.2,.5),(.02,.56)],MAT['accent'],10)
            accumulated+=L
    # Actual fallen leaves across the dirt, not a repeated masonry floor.
    for j in range(850):
        xx=ORIGIN[0]+random.uniform(-120,120);zz=ORIGIN[2]+random.uniform(-115,115);yy=ZONE['floor']+.035;size=random.uniform(.12,.32);a=random.random()*TAU
        mesh('Forest fallen curled leaf',[(xx,yy,zz),(xx+size*math.cos(a-.6),yy+.025,zz+size*math.sin(a-.6)),(xx+size*1.7*math.cos(a),yy+.04,zz+size*1.7*math.sin(a)),(xx+size*math.cos(a+.6),yy+.025,zz+size*math.sin(a+.6))],[(0,1,2,3)],MAT['litter'] if j%3 else MAT['leaves'])

def city_connective():
    x,y,z=ORIGIN
    # Two sidewalks and kerb drains turn the arrival axis into a city street.
    for side in [-1,1]:
        block('City main street raised pavement',(x-5,y+.035,z+61+side*6.5),(220,.07,4.2),MAT['paving'],.02)
        for j in range(19):
            xx=x-108+j*12
            block('Street kerb individual drain',(xx,y+.075,z+61+side*4.3),(1.2,.04,.3),MAT['metal'],0)
            for k in range(5):block('Drain slot',(xx-.45+k*.2,y+.1,z+61+side*4.3),(.04,.01,.25),MAT['roof'],0)
    # Real catenary overhead cables cross between the two built street walls.
    for j in range(7):
        xx=x-92+j*30
        tube('City suspended service cable',[(xx+math.sin(i*.3)*.2,y+11.5-1.7*math.sin(i/18*math.pi),z+52+i/18*20) for i in range(19)],.035,MAT['metal'],5)
    for part in LAYOUT['streetFurniture']['anime']:
        if 'size' in part:
            p=part['position'];block(part['id'],(p['x'],p['y'],p['z']),part['size'],MAT[part['material']],.04)
        else:tube(part['id'],[(p['x'],p['y'],p['z']) for p in part['points']],part['radius'],MAT[part['material']],7)

_straight_route=route
def route(path):
    if ZONE['id'] not in ['forest','anime']:return _straight_route(path)
    if ZONE['id']=='anime' and 'asphalt' not in MAT:MAT['asphalt']=material('asphalt',(29,32,37),'ground')
    pts=path['points'];width=path['width']
    for i in range(1,len(pts)):
        a,b=pts[i-1],pts[i];dx,dz=b['x']-a['x'],b['z']-a['z'];L=math.hypot(dx,dz)
        if L<.01:continue
        nx,nz=-dz/L*width/2,dx/L*width/2;y=ZONE['floor']+.018
        mesh('Forest continuous curved packed-earth trail' if ZONE['id']=='forest' else 'City low-contrast continuous asphalt',[(a['x']+nx,y,a['z']+nz),(a['x']-nx,y,a['z']-nz),(b['x']-nx,y,b['z']-nz),(b['x']+nx,y,b['z']+nz)],[(0,1,2,3)],MAT['paving'] if ZONE['id']=='forest' else MAT['asphalt'])

def gate():
    id=ZONE['id'];p=ZONE['gate']['position'];x,y,z=p['x'],p['y'],p['z']
    base=MAT['wood'] if id in ['forest','ancient'] else MAT['metal'] if id in ['anime','underground'] else MAT['trim']
    for part in LAYOUT['gateParts'][id]:
        b=part['bounds'];block(part['id'],((b['minX']+b['maxX'])/2,(b['minY']+b['maxY'])/2,(b['minZ']+b['maxZ'])/2),(b['maxX']-b['minX'],b['maxY']-b['minY'],b['maxZ']-b['minZ']),base,.08)
    decor_start=len(OBJECTS)
    if id=='ancient':
        roof('Watercity triple layered pailou',x,y+8.6,z,13,2.2,2.5,'old-water-town')
        roof('Pailou upper central swept crown',x,y+10.5,z,7,2.3,2,'old-water-town')
        for side in [-1,1]:
            for j in range(4):block('Pailou interlocking timber brackets',(x+side*5.5,y+7.4+j*.25,z),(1.3+j*.3,.2,1+j*.3),MAT['wood'])
            lathe('Gate red paper lantern',(x+side*4.6,y+6.3,z+.5),[(.25,0),(.5,.3),(.5,.9),(.25,1.2)],MAT['glow'],16)
    elif id=='forest':
        for side in [-1,1]:
            tube('Grown root gateway contour',[(x+side*6,y,z),(x+side*5.5,y+6,z),(x+side*3,y+10,z),(x,y+11.5,z)],.6,MAT['wood'],11)
            for j in range(4):ellipsoid('Gate tangled living canopy',(x+side*(2+j*1.2),y+10.5+math.sin(j),z),(2.6,1.5,2.1),MAT['leaves'],12,7)
            tube('Low tapering root foundation',[(x+side*8,y+.1,z+.5),(x+side*6,y+.8,z),(x+side*5.5,y+3,z)],.4,MAT['wood'],8)
    elif id=='underground':
        for side in [-1,1]:
            tube('Mine gantry upper diagonal',[(x+side*5.5,y+6,z),(x+side*2.6,y+8.3,z)],.22,MAT['metal'],8)
            lathe('Entry pressure pipe',(x+side*6.3,y,z),[(.25,0),(.25,8.5),(.4,8.7)],MAT['metal'],12)
        block('Mine gantry weather hood',(x,y+8.75,z),(13,.25,2),MAT['roof'],.04)
        for i in range(9):block('Mine entry hazard inset',(x+(i-4)*.6,y+8.3,z+.53),(.3,.28,.06),MAT['accent'],0)
    elif id=='anime':
        block('City station folded horizontal canopy',(x,y+8.8,z),(14,.35,3.4),MAT['metal'],.09)
        for side in [-1,1]:block('City entrance illuminated narrow strip',(x+side*5.5,y+5,z+.63),(.12,4.2,.08),MAT['glow'],.02)
        block('Station inset entrance identity frieze',(x,y+8.3,z+.55),(8,.4,.05),MAT['roof'])
    elif id=='ocean':
        for side in [-1,1]:
            column('Ocean classical carved portal order',(x+side*5.5,y,z),8,.65)
            ellipsoid('Gate limestone coral accretion',(x+side*6,y+.7,z),(1.1,.8,.9),MAT['stone'],10,6)
        for side in [-1,1]:
            tube('Broken stone triangular pediment',[(x+side*6.4,y+8.8,z),(x+side*.7,y+11.4,z)],.35,MAT['trim'],8)
        block('Classical deep projecting entablature',(x,y+8.8,z),(13,.45,1.5),MAT['trim'])
    elif id=='sky':
        for side in [-1,1]:
            lathe('Silver airport needle',(x+side*5.5,y+8,z),[(.7,0),(.8,.2),(.55,.6),(.22,3),(.02,4.2)],MAT['metal'],16)
            tube('Airfield wind swept wing',[(x+side*5.5,y+8.8,z),(x+side*3,y+10.5,z),(x,y+11.4,z)],.18,MAT['trim'],8)
        ring('Airport lunar crest',(x,y+10,z),1.0,MAT['metal'],True,.12)
    elif id=='academy':
        arch('College carved pointed arch',x,y,z,9,9.5,MAT['trim'],1.1)
        for side in [-1,1]:lathe('College gate corner spire',(x+side*5.5,y+8,z),[(.8,0),(.8,.5),(.6,1.5),(.1,4.8)],MAT['roof'],16)
    elif id=='trial':
        for side in [-1,1]:tube('Folded mirrored gateway',[(x+side*6,y+8.5,z),(x+side*2,y+12,z+1),(x,y+10.8,z)],.3,MAT['metal'],4)
    else:
        for side in [-1,1]:
            block('Ruin gate jagged remaining parapet',(x+side*4.8,y+9.2,z),(1.5,1.8,1.2),MAT['trim'],.15)
            for j in range(4):block('Ruin gate displaced crown block',(x+side*(1+j),y+8.8+j*.12,z),(.8,.7,1.2),MAT['stone'],.15)
    text('Original regional entrance identity',ENGLISH[id],(x,y+8.24,z+.63),.48,MAT['metal'])
    if ZONE['gate'].get('rotationY'):
        center=Vector(xyz((x,y,z)));transform=Matrix.Translation(center)@Matrix.Rotation(ZONE['gate']['rotationY'],4,'Z')@Matrix.Translation(-center)
        for obj in OBJECTS[decor_start:]:obj.matrix_world=transform@obj.matrix_world

_old_preview=preview
def preview(zone_out):
    if '--no-preview' in sys.argv:return
    scene=bpy.context.scene;scene.render.engine='BLENDER_EEVEE';scene.eevee.taa_render_samples=24;scene.render.resolution_x=1280;scene.render.resolution_y=800;scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.4
    x,y,z=ORIGIN;world=bpy.data.worlds.new('V2 review environment');world.use_nodes=True;scene.world=world
    background=world.node_tree.nodes.get('Background');background.inputs['Color'].default_value=(.28,.35,.45,1);background.inputs['Strength'].default_value=.65
    cam=bpy.data.objects.new('PREVIEW district camera',bpy.data.cameras.new('District 34mm'));PREVIEW.objects.link(cam);cam.data.lens=34;scene.camera=cam
    landmark=ZONE['buildings'][0];lp=landmark['position']
    targets=[('overview',(x+120,y+78,z+145),(x,y+8,z-12)),('landmark',(lp['x']+2,y+min(12,landmark['height']*.5+3),lp['z']+landmark['depth']/2+max(44,landmark['width']*1.5)),(lp['x'],y+landmark['height']*.5+3,lp['z']))]
    sun_data=bpy.data.lights.new('V2 review sun','SUN');sun=bpy.data.objects.new('PREVIEW sun',sun_data);PREVIEW.objects.link(sun);sun.rotation_euler=(.5,-.5,-.6);sun_data.energy=2.6;sun_data.angle=.14
    area_data=bpy.data.lights.new('V2 sculptural rim','AREA');area=bpy.data.objects.new('PREVIEW rim',area_data);PREVIEW.objects.link(area);area.location=xyz((x-45,y+55,z-30));area.rotation_euler=(Vector(xyz((x,y+8,z)))-area.location).to_track_quat('-Z','Y').to_euler();area_data.energy=6500;area_data.size=65
    # Authored hidden templates are demonstrated separately, never left stacked
    # in the middle of the level in either the preview or runtime static scene.
    template_objs=[obj for obj in ASSET.objects if obj.get('runtime_template')]
    for obj in template_objs:obj.hide_render=True
    for label,position,target in targets:
        cam.location=xyz(position);cam.rotation_euler=(Vector(xyz(target))-cam.location).to_track_quat('-Z','Y').to_euler()
        for night in [False,True]:
            sun_data.energy=.6 if night else 2.6;sun_data.color=(.52,.65,1) if night else (1,.92,.8);area_data.color=(.5,.66,1) if night else (1,1,1);background.inputs['Strength'].default_value=.3 if night else .65
            for mat in MAT.values():
                if mat.get('night_glow'):mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=2.0 if night else .15
            scene.render.filepath=str(zone_out/(label+('-night.png' if night else '-day.png')))
            scene.render.image_settings.file_format='PNG';bpy.ops.render.render(write_still=True)
    cam.location=xyz(targets[0][1]);cam.rotation_euler=(Vector(xyz(targets[0][2]))-cam.location).to_track_quat('-Z','Y').to_euler()
    for obj in template_objs:obj.hide_render=False
