"""V3 civil districts: worked architecture, useful interiors, local street life.

Executed in build-zone-polish-v3.py globals after the original V2 authoring.
All coordinates are existing world Y-up metres. Does not edit layout or V2.
"""

def _civil_remove(prefixes):
    removed=[]
    for obj in list(OBJECTS):
        if any(obj.name.startswith(prefix)for prefix in prefixes):
            OBJECTS.remove(obj);removed.append(obj.name);bpy.data.objects.remove(obj,do_unlink=True)
    return removed

def _civil_tag(start,h,feature):
    for obj in OBJECTS[start:]:
        obj['civil_v3']=True;obj['civil_feature']=feature
        if h:obj['structure_id']=h['id']

def _civil_clear(p,size):
    x,y,z=p;rx,ry,rz=[v/2 for v in size];radius=math.hypot(rx,rz)
    for path in ZONE['paths']:
        for a,b in zip(path['points'],path['points'][1:]):
            dx,dz=b['x']-a['x'],b['z']-a['z'];den=dx*dx+dz*dz
            t=max(0,min(1,((x-a['x'])*dx+(z-a['z'])*dz)/den))if den else 0
            if math.hypot(x-a['x']-dx*t,z-a['z']-dz*t)<path['width']/2+radius+.35:return False
    protected=[(s['position'],s['radius']+1.2)for s in ZONE['activitySpots']]
    protected.extend((t['position'],t.get('radius',3.4)+1.2)for t in LAYOUT.get('gameplay',{}).get(ZONE['id'],{}).get('targets',[]))
    protected.extend((s['stand'],2.0)for s in globals().get('DISCOVERY_CONTRACT',{}).get('stations',[])if s['id']==ZONE['id'])
    protected.extend((ZONE[k]['position']if 'position'in ZONE[k]else ZONE[k],3)for k in ['spawn','gate']if k in ZONE)
    for p,r in protected:
        if math.hypot(x-p['x'],z-p['z'])<r+radius:return False
    return True

def _civil_solid(label,p,size):
    i=len(POLISH_COLLIDERS);x,y,z=p;w,h,d=[v/2 for v in size]
    POLISH_COLLIDERS.append({'id':'polish:'+ZONE['id']+':'+label+':'+str(i),'minX':x-w,'maxX':x+w,'minY':y-h,'maxY':y+h,'minZ':z-d,'maxZ':z+d})

def _civil_vessel(name,p,s=1,handles=True):
    x,y,z=p
    lathe(name+' hollow earthen body',p,[(.18*s,0),(.3*s,.08*s),(.42*s,.42*s),(.3*s,.73*s),(.15*s,.87*s),(.2*s,.91*s),(.15*s,.94*s),(.12*s,.87*s)],MAT['wood'],16)
    if handles:
        for side in [-1,1]:tube(name+' applied curved handle',[(x+side*.16*s,y+.83*s,z),(x+side*.48*s,y+.78*s,z),(x+side*.48*s,y+.49*s,z),(x+side*.35*s,y+.42*s,z)],.045*s,MAT['metal'],6)

def _civil_desk(h,cx,cz,kind='reading'):
    y=h['position']['y'];size=(2.65,1.13,2.9)
    if not _civil_clear((cx,y+.56,cz),size):return
    start=len(OBJECTS)
    block('V3 '+kind+' thick worn tabletop',(cx,y+1.06,cz),(2.65,.15,1.3),MAT['wood'],.045)
    for side in [-1,1]:
        # A real trestle silhouette with a lower foot and mortised brace.
        tube('V3 table shaped trestle',[(cx+side*.9,y+.08,cz-.52),(cx+side*.9,y+.3,cz-.32),(cx+side*.9,y+.96,cz),(cx+side*.9,y+.3,cz+.32),(cx+side*.9,y+.08,cz+.52)],.085,MAT['wood'],6)
        block('V3 table transverse shoe',(cx+side*.9,y+.07,cz),(.25,.14,1.25),MAT['metal'],.025)
    tube('V3 table pegged stretcher',[(cx-.9,y+.32,cz),(cx+.9,y+.32,cz)],.07,MAT['wood'],6)
    for sign in[-1,1]:
        sz=cz+sign*1.12
        block('V3 reading chair or tea stool shaped seat',(cx,y+.48,sz),(.82,.10,.66),MAT['wood'],.04)
        for dx in[-.3,.3]:
            for dz in[-.22,.22]:tube('V3 furnishing splayed chair leg',[(cx+dx*1.14,y+.03,sz+dz*1.12),(cx+dx,y+.44,sz+dz)],.035,MAT['wood'],6)
        if kind!='tea':tube('V3 reading chair curved open back',[(cx-.3,y+.5,sz+sign*.22),(cx-.3,y+1.15,sz+sign*.23),(cx,y+1.23,sz+sign*.28),(cx+.3,y+1.15,sz+sign*.23),(cx+.3,y+.5,sz+sign*.22)],.045,MAT['wood'],6)
        _civil_solid('reading-chair'if kind!='tea'else'tea-stool',(cx,y+.6 if kind!='tea'else y+.25,sz),(.86,1.25 if kind!='tea'else .5,.73))
    if kind=='tea':
        lathe('V3 tea tray carved rim',(cx,y+1.15,cz),[(.5,0),(.5,.04),(.43,.07)],MAT['metal'],20)
        lathe('V3 tea kettle with fitted lid',(cx,y+1.2,cz),[(.15,0),(.23,.09),(.21,.28),(.12,.36),(.14,.38),(.05,.43)],MAT['wood'],18)
        tube('V3 kettle rising spout',[(cx+.15,y+1.3,cz),(cx+.3,y+1.38,cz),(cx+.34,y+1.49,cz)],.048,MAT['metal'],7)
        tube('V3 kettle open handle',[(cx-.16,y+1.48,cz),(cx-.32,y+1.5,cz),(cx-.37,y+1.31,cz),(cx-.2,y+1.28,cz)],.035,MAT['metal'],6)
        for dx,dz in [(-.65,-.1),(.58,.2),(.72,-.27)]:lathe('V3 separate porcelain tea bowl',(cx+dx,y+1.15,cz+dz),[(.07,0),(.13,.12),(.14,.15),(.11,.15),(.08,.06)],MAT['trim'],12)
    else:
        # Curved open pages have a spine valley and layered covers, not a box.
        for side in [-1,1]:
            verts=[];faces=[]
            for row in range(7):
                t=row/6;xx=cx+side*(.035+.47*t);yy=y+1.18+.10*math.sin(t*math.pi*.85)
                for zz in [-.32,.32]:verts.append((xx,yy,cz+zz))
            for row in range(6):a=row*2;faces.append((a,a+1,a+3,a+2))
            page=mesh('V3 arched open book page',verts,faces,MAT['trim']);mod=page.modifiers.new('Actual page stack thickness','SOLIDIFY');mod.thickness=.025
            block('V3 leather volume board',(cx+side*.27,y+1.16,cz),(.54,.035,.71),MAT['accent'],.01)
        lathe('V3 scholar ink bottle',(cx+.88,y+1.15,cz+.22),[(.10,0),(.12,.13),(.06,.2),(.07,.23)],MAT['metal'],12)
        tube('V3 resting quill shaft',[(cx+.78,y+1.2,cz+.13),(cx+1.08,y+1.45,cz+.12)],.009,MAT['wood'],5)
        mesh('V3 split feather vane',[(cx+.89,y+1.3,cz+.12),(cx+.84,y+1.47,cz+.12),(cx+1.11,y+1.52,cz+.12),(cx+1.02,y+1.35,cz+.12)],[(0,1,2,3)],MAT['trim'])
    _civil_solid(kind+'-table',(cx,y+.54,cz),(2.7,1.12,1.35));_civil_tag(start,h,kind+' room furniture')

def _civil_bookshelf(h,side,cz):
    x,y=h['position']['x'],h['position']['y'];cx=x+side*(h['width']/2-1.0)
    if not _civil_clear((cx,y+1.8,cz),(1.0,3.6,2.8)):return
    start=len(OBJECTS)
    for dz in [-1.35,1.35]:block('V3 library carved vertical stile',(cx,y+1.8,cz+dz),(.78,3.6,.15),MAT['wood'],.025)
    block('V3 bookcase recessed back',(cx+side*.34,y+1.75,cz),(.12,3.5,2.7),MAT['wood'],.02)
    for yy in [.16,1.18,2.2,3.24,3.55]:
        block('V3 bookcase individual substantial shelf',(cx,y+yy,cz),(.9,.12,2.85),MAT['wood'],.025)
    for row in range(3):
        for j in range(8):
            zz=cz-1.12+j*.31;yy=y+.23+row*1.02;H=.68+(j%3)*.07
            block('V3 bound library book page block',(cx-side*.06,yy+H/2,zz),(.56,H,.21),MAT['trim'],0)
            for dz in [-.125,.125]:block('V3 book separate leather cover',(cx-side*.06,yy+H/2,zz+dz),(.64,H+.045,.026),MAT['roof']if j%3 else MAT['accent'],0)
            block('V3 curved leather book spine',(cx-side*.39,yy+H/2,zz),(.06,H+.04,.26),MAT['wood'],.018)
            for ry in [.17,H-.13]:block('V3 gilt binding band',(cx-side*.425,yy+ry,zz),(.009,.025,.24),MAT['metal'],0)
    _civil_solid('library-case',(cx,y+1.8,cz),(1,3.6,2.9));_civil_tag(start,h,'functional wall library')

def _civil_armillary(h,p,scale=1):
    start=len(OBJECTS);x,y,z=p
    lathe('V3 instrument graduated pedestal',p,[(.65*scale,0),(.65*scale,.2*scale),(.35*scale,.4*scale),(.24*scale,1.25*scale),(.5*scale,1.4*scale)],MAT['metal'],16)
    for tilt in [0,.9,math.pi/2]:tube('V3 engraved armillary great circle',[(x+1.0*scale*math.cos(i/32*TAU),y+2.35*scale+1.0*scale*math.sin(i/32*TAU)*math.cos(tilt),z+1.0*scale*math.sin(i/32*TAU)*math.sin(tilt))for i in range(33)],.045*scale,MAT['metal'],6)
    ellipsoid('V3 instrument stone celestial sphere',(x,y+2.35*scale,z),(.30*scale,)*3,MAT['trim'],12,7)
    _civil_solid('armillary',(x,y+1.5*scale,z),(2.15*scale,3*scale,2.15*scale));_civil_tag(start,h,'courtyard scientific instrument')

def _civil_ocean(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];start=len(OBJECTS)
    for side in [-1,1]:
        # Ancient maritime relief is cut into a framed slab against the back.
        panel_w=min(4,w*.27);xx=x+side*w*.25;zz=z-d*.28 if h['round']else z-d/2+.6
        block('V3 royal sea relief thick stone ground',(xx,y+3.6,zz),(panel_w,4.3,.24),MAT['stone'],.07)
        for dy in [-2.05,2.05]:block('V3 eroded relief raised moulding',(xx,y+3.6+dy,zz+.16),(panel_w+.12,.16,.16),MAT['trim'],.035)
        if h['round']:
            for dx in[-panel_w*.38,panel_w*.38]:column('V3 royal relief self-supporting lower pier',(xx+dx,y,zz),1.5,.20,MAT['trim'])
            _civil_solid('royal-relief-screen',(xx,y+2.95,zz),(panel_w+.2,5.9,.65))
        for row in range(3):
            tube('V3 hand carved running tide relief',[(xx+(i/20-.5)*panel_w*.90,y+2.1+row*.64+.17*math.sin(i*.7+row),zz+.17)for i in range(21)],.055,MAT['trim'],5)
        for i in range(7):
            a=(i/6-.5)*math.pi*.8
            tube('V3 royal shell radiating ribs',[(xx,y+3.95,zz+.19),(xx+math.sin(a)*.55,y+4.75+math.cos(a)*.5,zz+.28),(xx+math.sin(a)*1.15,y+5.1+math.cos(a)*.6,zz+.19)],.06,MAT['trim'],5)
        for j in range(3):
            # Broken stone faces are shallow, leaving all original apertures.
            xx0=x+side*(w/2-.03);zz0=z-d*.25+j*d*.2
            mesh('V3 salt eroded foundation chip',[(xx0-side*.12,y+.2,zz0-.5),(xx0+side*.12,y+.35,zz0-.4),(xx0+side*.10,y+1.0,zz0+.18),(xx0-side*.12,y+.72,zz0+.5)],[(0,1,2,3)],MAT['trim'],.015)
        vx=x+side*w*.28;vz=z-d*.10
        if _civil_clear((vx,y+.65,vz),(1.2,1.3,1.2)):
            lathe('V3 salvaged royal vessel plinth',(vx,y,vz),[(.6,0),(.6,.25),(.45,.4)],MAT['trim'],14);_civil_vessel('V3 recovered royal amphora',(vx,y+.4,vz),.9)
            _civil_solid('reliquary',(vx,y+.85,vz),(1.2,1.7,1.2))
    if 'pump'in h['architecture']:
        for side in [-1,1]:
            gx=x+side*w*.30;gz=z-d*.35
            block('V3 tidal pressure gauge mounting back',(gx,y+2.9,gz),(.85,1.3,.24),MAT['metal'],.06)
            ring('V3 tide gauge bronze circular rim',(gx,y+3,gz+.19),.40,MAT['metal'],True,.06,24)
            for i in range(7):
                a=i/6*math.pi;tube('V3 tide gauge engraved tick',[(gx+math.cos(a)*.28,y+3+math.sin(a)*.28,gz+.22),(gx+math.cos(a)*.34,y+3+math.sin(a)*.34,gz+.22)],.012,MAT['trim'],5)
            tube('V3 tide gauge visible needle',[(gx,y+3,gz+.25),(gx+.16,y+3.21,gz+.25)],.018,MAT['metal'],5)
    _civil_tag(start,h,'maritime relief and royal archaeology')

def _civil_rear_furnishing(h,library=False):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d=h['width'],h['depth'];start=len(OBJECTS)
    for side in[-1,1]:
        cx=x+side*w*.27;cz=z-d/2+.65;cw=min(3.6,w*.25)
        if not _civil_clear((cx,y+1.75,cz),(cw,3.5,.85)):continue
        for dx in[-cw/2,cw/2]:block('V3 rear room fitted cabinet stile',(cx+dx,y+1.75,cz),(.14,3.5,.65),MAT['wood'],.025)
        block('V3 room fitted cabinet recessed back',(cx,y+1.75,cz-.25),(cw,3.5,.1),MAT['wood'],.02)
        for level in[.16,1.22,2.3,3.43]:block('V3 rear room fitted cabinet shelf',(cx,y+level,cz),(cw+.12,.12,.77),MAT['wood'],.025)
        for row in range(3):
            for j in range(7 if library else 4):
                xx=cx-cw*.4+j*cw*.8/(6 if library else 3)
                if library:
                    H=.65+(j%3)*.08;block('V3 rear archive bound volume',(xx,y+.23+row*1.07+H/2,cz+.05),(.25,H,.47),MAT['roof']if j%3 else MAT['accent'],.02)
                    for yy in[.38,.75]:block('V3 archive spine gilt line',(xx,y+row*1.07+yy,cz+.295),(.23,.024,.015),MAT['metal'],0)
                else:_civil_vessel('V3 tea service stored stoneware',(xx,y+.23+row*1.07,cz),.5,False)
        _civil_solid('rear-fitted-cabinet',(cx,y+1.75,cz),(cw+.2,3.5,.85))
    _civil_tag(start,h,'rear functional service and archive wall')

def _civil_academy(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d=h['width'],h['depth'];kind=h['architecture']
    if 'library'in kind:
        for side in [-1,1]:
            for dz in [-d*.25,d*.13]:_civil_bookshelf(h,side,z+dz)
            for dz in [-d*.12,d*.17]:_civil_desk(h,x+side*w*.24,z+dz)
        _civil_rear_furnishing(h,True)
    elif 'greenhouse'in kind:
        start=len(OBJECTS)
        for side in [-1,1]:
            for j in range(4):fern((x+side*w*.3,y+1.25,z-d*.3+j*d*.2),1.15,j)
        # The centre remains an open greenhouse aisle; potting benches at rear.
        for side in [-1,1]:
            cx=x+side*w*.27;cz=z-d*.32
            if not _civil_clear((cx,y+.5,cz),(2.4,1,1.1)):continue
            block('V3 greenhouse potting bench rim',(cx,y+.88,cz),(2.4,.12,1.1),MAT['wood'],.03)
            for dx in [-.92,.92]:tube('V3 potting bench trestle',[(cx+dx,y,cz-.4),(cx+dx,y+.85,cz),(cx+dx,y,cz+.4)],.07,MAT['metal'],6)
            for j in range(4):lathe('V3 separate nursery pot',(cx-.75+j*.48,y+.95,cz),[(.13,0),(.19,.25),(.17,.28)],MAT['wood'],10)
            _civil_solid('potting-bench',(cx,y+.6,cz),(2.4,1.2,1.1))
        _civil_tag(start,h,'pinnate conservatory and nursery')
    else:
        for side in [-1,1]:
            cx=x+side*w*.27;cz=z-d*.2
            if _civil_clear((cx,y+1.5,cz),(2.3,3,2.3)):_civil_armillary(h,(cx,y,cz),.8 if 'tower'in kind else 1)
        if 'school'in kind:
            for side in [-1,1]:_civil_desk(h,x+side*w*.25,z+d*.14)

def _civil_curtain(name,p,w,h):
    x,y,z=p;verts=[];faces=[]
    for row in range(10):
        t=row/9
        for col in range(13):
            u=col/12;verts.append((x+(u-.5)*w,y+t*h+.08*math.cos(u*TAU*4)*(1-t),z+.14*math.cos(u*TAU*4)*(1-.3*t)))
    for row in range(9):
        for col in range(12):a=row*13+col;faces.append((a,a+1,a+14,a+13))
    obj=mesh(name,verts,faces,MAT['accent'],smooth=True);mod=obj.modifiers.new('Real layered cloth thickness','SOLIDIFY');mod.thickness=.035

def _civil_ancient(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];kind=h['architecture'];start=len(OBJECTS)
    # Real overlapping barrel-tile ends follow the existing curved eave profile.
    for side in [-1,1]:
        for row in range(2):
            xx=x+side*(w/2+.55-row*.65);t=abs(xx-x)/(w/2+1.8);yy=y+H+h['roofHeight']*(1-t)**1.5+.9*t**5
            for j in range(max(8,int(d/.8))):
                zz=z-d/2+j*.8;v=[];f=[]
                for k in range(2):
                    for q in range(7):a=q/6*math.pi;v.append((xx+side*k*.76,yy+.14*math.sin(a)+k*.10,zz+.33*math.cos(a)))
                for q in range(6):f.append((q,q+1,q+8,q+7))
                mesh('V3 overlapping fired clay eave tile',v,f,MAT['roof'],smooth=True)
        # Shallow wall-side runnel, not a new traversable river.
        cx=x+side*(w/2+.65)
        for j in range(6):
            cz=z-d*.38+j*d*.15
            if not _civil_clear((cx,y+.08,cz),(.7,.16,d*.14)):continue
            for dx in[-.32,.32]:block('V3 worn stone drainage cheek',(cx+dx,y+.10,cz),(.12,.2,d*.14),MAT['trim'],.025)
            block('V3 recessed damp stone channel invert',(cx,y+.018,cz),(.52,.035,d*.14),MAT['stone'],.01)
    if 'opera'in kind:
        for side in[-1,1]:
            _civil_curtain('V3 opera heavy pleated side drape',(x+side*w*.345,y+.12,z+d*.12),w*.19,H-1.2)
            px=x+side*w*.32;pz=z-d*.28
            lathe('V3 opera drum coopered body',(px,y,pz),[(.55,0),(.68,.12),(.7,.75),(.58,1.0)],MAT['wood'],20)
            lathe('V3 opera stretched drum skin',(px,y+1,pz),[(.6,0),(.64,.04),(.58,.08)],MAT['trim'],24)
            for j in range(12):a=j/12*TAU;ellipsoid('V3 drum skin fixing stud',(px+.6*math.cos(a),y+1.04,pz+.6*math.sin(a)),(.025,)*3,MAT['metal'],7,4)
            _civil_solid('opera-drum',(px,y+.55,pz),(1.45,1.1,1.45))
        for j in range(5):
            xx=x+(j-2)*w*.13;zz=z-d*.33
            tube('V3 backstage carved cloud screen',[(xx-.8,y+3.1,zz+.2),(xx-.5,y+3.6,zz+.2),(xx+.3,y+3.8,zz+.2),(xx+.7,y+3.4,zz+.2),(xx+.2,y+3.2,zz+.2)],.07,MAT['metal'],6)
    elif 'teahouse'in kind:
        for side in[-1,1]:
            for dz in[-d*.18,d*.16]:_civil_desk(h,x+side*w*.26,z+dz,'tea')
        _civil_rear_furnishing(h,False)
    elif 'market'in kind:
        for side in[-1,1]:
            cx=x+side*w*.29;cz=z-d*.14
            if not _civil_clear((cx,y+.9,cz),(2.9,1.8,1.3)):continue
            block('V3 market counter thick end',(cx,y+.86,cz),(2.8,.16,1.2),MAT['wood'],.045)
            for dx in[-1.2,1.2]:block('V3 market counter structural leg',(cx+dx,y+.44,cz),(.16,.88,1.08),MAT['wood'],.025)
            _civil_curtain('V3 water market hanging cloth valance',(cx,y+3.15,cz),2.8,.8)
            for dx in[-.8,0,.8]:_civil_vessel('V3 traded household vessel',(cx+dx,y+.96,cz),.5,False)
            _civil_solid('market-counter',(cx,y+.7,cz),(2.9,1.4,1.3))
    _civil_tag(start,h,'opera craft and inhabited water town')

def _civil_prism(name,p,w,h,d):
    x,y,z=p
    return mesh(name,[(x-w/2,y,z-d/2),(x+w/2,y,z-d/2),(x,y,z+d/2),(x-w/2,y+h,z-d/2),(x+w/2,y+h,z-d/2),(x,y+h,z+d/2)],[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],MAT['glass'],.015)

def _civil_trial(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];start=len(OBJECTS)
    for side in[-1,1]:
        for j in range(4):
            xx=x+side*(w/2-.7);zz=z-d*.3+j*d*.2
            _civil_prism('V3 faceted wall refraction plate',(xx,y+2,zz),.28,H*.54,d*.115)
            for dy in[1.8,2+H*.54]:tube('V3 mirror bronze articulated clamp',[(xx-side*.3,y+dy,zz-.7),(xx-side*.4,y+dy+.16,zz),(xx-side*.3,y+dy,zz+.7)],.055,MAT['metal'],5)
        # Spaced optical stands, with separate tripod feet instead of a block.
        cx=x+side*w*.29;cz=z-d*.17
        if _civil_clear((cx,y+1.4,cz),(2.4,2.8,2.4)):
            for a in[0,TAU/3,TAU*2/3]:tube('V3 refractometer independently splayed leg',[(cx+.85*math.cos(a),y+.08,cz+.85*math.sin(a)),(cx+.4*math.cos(a),y+1.1,cz+.4*math.sin(a)),(cx,y+1.7,cz)],.065,MAT['metal'],7)
            ring('V3 refractometer graduated lens circle',(cx,y+2.1,cz),.65,MAT['metal'],True,.055,24)
            _civil_prism('V3 cut optical specimen',(cx,y+1.7,cz),.55,.9,.45)
            for j in range(8):a=j/8*TAU;tube('V3 optical calibrated tick',[(cx+.57*math.cos(a),y+2.1+.57*math.sin(a),cz-.02),(cx+.64*math.cos(a),y+2.1+.64*math.sin(a),cz-.02)],.012,MAT['trim'],4)
            _civil_solid('optical-tripod',(cx,y+1.4,cz),(2,2.8,2))
    # An offset segmented crown above the existing opening; no new low sill.
    for level in range(3):
        hh=5.3+level*1.25;gap=h['doorWidth']/2+.55+level*.3;zz=z+d/2+.38+level*.25
        for side in[-1,1]:tube('V3 staggered hollow prism arch',[(x+side*gap,y+4.6,zz),(x+side*gap,y+hh,zz),(x+side*.7,y+hh+2,zz),(x,y+hh+1.2,zz)],.09,MAT['metal'],4)
    _civil_tag(start,h,'optical instruments and folded prism structure')

def _civil_expedition(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];start=len(OBJECTS)
    # Layered battered masonry against existing solids, not fake new doorways.
    for side in[-1,1]:
        for j in range(8):
            zz=z-d*.4+j*d*.11;yy=y+.7+(j%3)*.37;xx=x+side*(w/2+.08)
            block('V3 ruined dressed outer facing course',(xx,yy,zz),(.28,.6+.1*(j%2),d*.1-.08),MAT['trim'],.06)
            mesh('V3 diagonal exposed masonry fracture',[(xx-side*.16,yy+.2,zz-.35),(xx+side*.17,yy+.1,zz-.28),(xx+side*.2,yy+1.4,zz+.21),(xx-side*.16,yy+1.1,zz+.4)],[(0,1,2,3)],MAT['stone'],.015)
    for side in[-1,1]:
        cx=x+side*w*.28;cz=z-d*.22
        if not _civil_clear((cx,y+1.5,cz),(3.4,3,2.5)):continue
        # Catenary canvas supported by real poles and fastenings at room edge.
        for dx in[-1.5,1.5]:
            tube('V3 field shelter timber upright',[(cx+dx,y,cz-.9),(cx+dx,y+2.6,cz-.9)],.075,MAT['wood'],7)
            _civil_solid('tent-pole',(cx+dx,y+1.3,cz-.9),(.18,2.6,.18))
        verts=[];faces=[]
        for j in range(9):
            u=j/8
            for k in range(5):v=k/4;verts.append((cx+(u-.5)*3.2,y+2.65-.32*math.sin(u*math.pi)+.1*math.sin(v*math.pi),cz-.95+v*2.1))
        for j in range(8):
            for k in range(4):a=j*5+k;faces.append((a,a+1,a+6,a+5))
        cloth=mesh('V3 excavators tensioned canvas shelter',verts,faces,MAT['accent'],smooth=True);cloth.modifiers.new('Worn canvas actual thickness','SOLIDIFY').thickness=.025
        block('V3 excavation finds tray',(cx,y+.82,cz), (2.4,.18,1.05),MAT['wood'],.03)
        for dx in[-.95,.95]:tube('V3 finds table supported leg',[(cx+dx,y,cz),(cx+dx,y+.77,cz)],.075,MAT['wood'],6)
        for j in range(5):
            xx=cx-.85+j*.4;block('V3 numbered recovered inscription fragment',(xx,y+.96,cz),(.27,.12,.43),MAT['trim'],.04)
            for row in range(3):tube('V3 incised archaeological mark',[(xx-.07,y+1.024,cz-.12+row*.1),(xx+.07,y+1.024,cz-.12+row*.1)],.006,MAT['metal'],4)
        tube('V3 surveyors resting measuring rod',[(cx-1.2,y+1.1,cz+.35),(cx+1.2,y+1.1,cz+.35)],.025,MAT['metal'],6)
        _civil_solid('finds-table',(cx,y+.5,cz),(2.5,1,1.2))
    _civil_tag(start,h,'excavation camp and layered ruined wall')

def _civil_architecture(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];id=ZONE['id'];start=len(OBJECTS)
    if id=='academy'and not h['round']and 'greenhouse'not in h['architecture']:
        # Complete the actual gable ends: the V2 roof plates left a sky slit.
        for sign in[-1,1]:
            zz=z+sign*(d/2-.04)
            gable=mesh('V3 solid castle gable end',[(x-w/2,y+H,zz),(x+w/2,y+H,zz),(x,y+H+h['roofHeight']-.18,zz)],[(0,1,2)],MAT['stone'])
            gable.modifiers.new('Actual masonry gable thickness','SOLIDIFY').thickness=.32
            tube('V3 carved gable bargeboard',[(x-w/2,y+H+.1,zz+sign*.14),(x,y+H+h['roofHeight']+.05,zz+sign*.14),(x+w/2,y+H+.1,zz+sign*.14)],.13,MAT['trim'],7)
        for j in range(3):
            zz=z-d*.29+j*d*.29
            tube('V3 actual timber roof principal truss',[(x-w*.47,y+H-.35,zz),(x,y+H+h['roofHeight']-.35,zz),(x+w*.47,y+H-.35,zz)],.12,MAT['wood'],7)
            tube('V3 actual timber roof tie beam',[(x-w*.47,y+H-.35,zz),(x+w*.47,y+H-.35,zz)],.12,MAT['wood'],7)
            for side in[-1,1]:tube('V3 roof diagonal kingpost brace',[(x+side*w*.22,y+H-.35,zz),(x,y+H+h['roofHeight']-.35,zz)],.08,MAT['wood'],6)
        if h['kind']=='landmark':
            # The original approach bends east in front of the doorway. The
            # new exterior porch is wider than that circulation envelope; the
            # original narrow door behind it and its collider remain untouched.
            front=z+d/2+.6;gap=max(h['doorWidth'],w*.25)
            for side in[-1,1]:
                column('V3 castle entrance porch compound support',(x+side*(gap/2+.5),y,front),6.1,.25,MAT['trim'])
                _civil_solid('castle-porch-column',(x+side*(gap/2+.5),y+3,front),(.8,6,.8))
                tube('V3 entrance bay tall structural rib',[(x+side*(gap/2+.5),y+6.1,front),(x+side*(gap/2+.3),y+H-.6,front),(x,y+H+2,front)],.17,MAT['trim'],7)
            block('V3 compound porch spanning architrave',(x,y+6.15,front),(gap+1.8,.32,1.3),MAT['trim'],.04)
            _civil_solid('castle-porch-header',(x,y+6.15,front),(gap+1.8,.32,1.3))
            arch('V3 academy entrance deep pointed archivolt',x,y,front,gap,5.9,MAT['trim'],1.2,20)
            # Astronomical clock face has actual bezel, not a glowing sticker.
            cy=y+H*.65
            _civil_disc(x,cy,front+.08,1.8,MAT['roof'],'V3 recessed astronomical clock face')
            ring('V3 old copper clock carved bezel',(x,cy,front+.12),1.9,MAT['metal'],True,.095,48)
            for j in range(12):
                a=j/12*TAU;tube('V3 clock individual carved hour',[(x+1.55*math.cos(a),cy+1.55*math.sin(a),front+.16),(x+1.72*math.cos(a),cy+1.72*math.sin(a),front+.16)],.035,MAT['trim'],5)
            tube('V3 astronomical clock minute hand',[(x,cy,front+.2),(x-.65,cy+1.28,front+.2)],.045,MAT['metal'],6)
            tube('V3 astronomical clock hour hand',[(x,cy,front+.23),(x+.8,cy+.22,front+.23)],.065,MAT['metal'],6)
            ring('V3 moon phase orbit',(x,cy,front+.27),.7,MAT['metal'],True,.025,28)
            ellipsoid('V3 dark lunar clock sphere',(x+.65,cy+.05,front+.28),(.18,.18,.06),MAT['trim'],12,7)
            for j in range(12):
                xx=x+(j-5.5)*w/12
                block('V3 castle deep cornice bearing console',(xx,y+H-.35,z+d/2+.15),(.45,.7,.75),MAT['trim'],.05)
    elif id=='ancient'and not h['round']:
        # Match the existing swept eave exactly, closing the missing end with
        # actual fitted timber boards and mortised rakes rather than a rectangle.
        for sign in[-1,1]:
            zz=z+sign*(d/2-.03)
            for j in range(18):
                r0=-1+j/9;r1=-1+(j+1)/9
                top=lambda r:y+H+h['roofHeight']*(1-abs(r))**1.5+.8*abs(r)**5-.05
                a=x+r0*w/2;b=x+r1*w/2
                panel=mesh('V3 fitted swept timber gable board',[(a,y+H,zz),(b,y+H,zz),(b,top(r1),zz),(a,top(r0),zz)],[(0,1,2,3)],MAT['wood'])
                panel.modifiers.new('Timber gable board depth','SOLIDIFY').thickness=.20
                rise=max(top(r0),top(r1))-(y+H)
                _civil_solid('timber-gable-board',((a+b)/2,y+H+rise/2,zz),(b-a,rise,.22))
            tube('V3 Chinese gable curved supporting rake',[(x+r*w/2,y+H+h['roofHeight']*(1-abs(r))**1.5+.8*abs(r)**5+.02,zz+sign*.12)for r in[-1+i/12 for i in range(25)]],.10,MAT['wood'],6)
    elif id=='ocean':
        front=z+d/2+.7
        # A thick classical pediment crowns the existing peristyle, with the
        # original deep sea dome remaining visible behind it.
        for side in[-1,1]:tube('V3 sea temple raking broken cornice',[(x+side*w*.53,y+H+.25,front),(x+side*.45,y+H+3.6,front)],.19,MAT['trim'],8)
        gable=mesh('V3 sea temple thick triangular tympanum',[(x-w*.5,y+H+.3,front-.12),(x+w*.5,y+H+.3,front-.12),(x,y+H+3.5,front-.12)],[(0,1,2)],MAT['stone'])
        gable.modifiers.new('Actual pediment back wall thickness','SOLIDIFY').thickness=.24
        for j in range(9):
            xx=x+(j-4)*w*.105;yy=y+H+.6
            tube('V3 sea temple wave frieze',[(xx-.35,yy,front+.07),(xx-.13,yy+.22,front+.07),(xx+.15,yy+.21,front+.07),(xx+.32,yy+.06,front+.07)],.035,MAT['trim'],5)
        for side in[-1,1]:tube('V3 royal sea crest horn',[(x,y+H+1.0,front+.14),(x+side*.55,y+H+2.1,front+.14),(x+side*.7,y+H+2.6,front+.14)],.085,MAT['metal'],7)
    elif id=='trial':
        front=z+d/2+.1
        # The old flat roof is raised 2.5m above the walls. A real supported
        # clerestory closes that unintended sky slot below the new folded crown.
        for sign in[-1,1]:
            zz=z+sign*d/2
            for j in range(10):
                xx=x-w/2+(j+.5)*w/10
                block('V3 mirror clerestory recessed dark infill',(xx,y+H+h['roofHeight']/2,zz),(w/10-.08,h['roofHeight']-.08,.14),MAT['roof'],0)
                tube('V3 roof bearing clerestory metal upright',[(xx-w/20,y+H,zz),(xx-w/20,y+H+h['roofHeight'],zz)],.045,MAT['metal'],5)
            _civil_solid('prism-clerestory-frontback',(x,y+H+h['roofHeight']/2,zz),(w,h['roofHeight'],.2))
            block('V3 supported clerestory side return',(x+sign*w/2,y+H+h['roofHeight']/2,z),(.16,h['roofHeight'],d),MAT['roof'],0)
            _civil_solid('prism-clerestory-side',(x+sign*w/2,y+H+h['roofHeight']/2,z),(.2,h['roofHeight'],d))
        # Broad folded planes replace the otherwise box-like roof silhouette.
        for j in range(3):
            xx=x+(j-1)*w*.24;peak=y+H+3.9-(j%2)*1.2
            mesh('V3 thick folded prism crown face',[(xx-w*.14,y+H+.3,front),(xx,peak,front+.55),(xx+w*.14,y+H+.3,front),(xx,y+H+.65,front-2.5)],[(0,1,2),(0,3,1),(1,3,2),(0,2,3)],MAT['trim'],.025)
            tube('V3 bronze folded crown seam',[(xx-w*.14,y+H+.3,front+.03),(xx,peak,front+.58),(xx+w*.14,y+H+.3,front+.03)],.065,MAT['metal'],5)
    elif id=='expedition':
        if not h['round']:
            for sign in[-1,1]:
                zz=z+sign*(d/2-.02)
                for j in range(12):
                    a=x-w/2+j*w/12;b=a+w/12
                    r0=abs((a-x)/(w/2));r1=abs((b-x)/(w/2))
                    t0=max(.18,h['roofHeight']*(1-r0)*(.43+.12*(j%3)))
                    t1=max(.18,h['roofHeight']*(1-r1)*(.43+.12*((j+1)%3)))
                    vs=[(a,y+H,zz-.16),(b,y+H,zz-.16),(b,y+H+t1,zz-.16),(a,y+H+t0,zz-.16),(a,y+H,zz+.16),(b,y+H,zz+.16),(b,y+H+t1,zz+.16),(a,y+H+t0,zz+.16)]
                    mesh('V3 truly broken stepped masonry gable remnant',vs,FACES_BOX,MAT['stone'])
                    _civil_solid('ruined-gable-remnant',((a+b)/2,y+H+max(t0,t1)/2,zz),(b-a,max(t0,t1),.33))
                tube('V3 exposed ruined roof principal timber',[(x-w/2,y+H+.08,zz),(x,y+H+h['roofHeight']-.1,zz),(x+w/2,y+H+.08,zz)],.10,MAT['wood'],6)
                tube('V3 exposed ruin kingpost',[(x,y+H+.5,zz),(x,y+H+h['roofHeight']-.1,zz)],.09,MAT['wood'],6)
        # Broken upper masonry has distinct depth and a jagged top profile,
        # backed by the existing wall so no false traversable hole is invented.
        for side in[-1,1]:
            xx=x+side*w*.42
            for j in range(5):
                zz=z-d*.35+j*d*.16;top=H+.4+(j%3)*.45
                verts=[(xx-.42,y+H-1.1,zz-.45),(xx+.42,y+H-1.1,zz-.45),(xx+.34,y+top-.35,zz-.4),(xx-.18,y+top,zz-.35),
                       (xx-.42,y+H-1.1,zz+.45),(xx+.42,y+H-1.1,zz+.45),(xx+.34,y+top-.35,zz+.4),(xx-.18,y+top,zz+.35)]
                mesh('V3 chipped battered parapet solid',verts,FACES_BOX,MAT['stone'],.035)
    # A real visible cage at the existing interior light marker; no new light
    # object, marker count or runtime illumination is invented by this extension.
    ly=y+min(6,H-1)
    tube('V3 interior lantern suspension chain',[(x,y+H-.3,z),(x,ly+.7,z)],.022,MAT['metal'],5)
    lathe('V3 interior lantern rolled cage base',(x,ly-.2,z),[(.28,0),(.31,.07),(.26,.13)],MAT['metal'],12)
    lathe('V3 interior lantern restrained warm lens',(x,ly-.08,z),[(.19,0),(.22,.08),(.21,.42),(.13,.51)],MAT['glow'],12)
    lathe('V3 interior lantern curved copper hood',(x,ly+.42,z),[(.32,0),(.3,.07),(.20,.21),(.025,.30)],MAT['metal'],14)
    for a in[0,TAU/3,TAU*2/3]:tube('V3 interior lantern actual cage upright',[(x+.24*math.cos(a),ly-.08,z+.24*math.sin(a)),(x+.24*math.cos(a),ly+.47,z+.24*math.sin(a))],.017,MAT['metal'],5)
    _civil_tag(start,h,'structural facade and roof completion')

def _civil_keeper(part,pivot,author):
    start=len(OBJECTS);author();origin=Vector(xyz(pivot))
    for obj in OBJECTS[start:]:
        # Each authored part has its own exact keeper. Exporter preserves these
        # instead of baking them into the static template material batches.
        if obj.type=='MESH':obj.data.transform(Matrix.Translation(-origin))
        else:obj.location-=origin
        obj.location=origin;obj['keep_dynamic']=True;obj['mission_part']='discovery-'+part;obj['modelPart']=part

def _civil_disc(x,y,z,r,mat,name):
    vs=[(x,y,z)]+[(x+r*math.cos(i/24*TAU),y+r*math.sin(i/24*TAU),z)for i in range(24)]
    return mesh(name,vs,[(0,i+1,(i+1)%24+1)for i in range(24)],mat)

def _civil_optical_housing(name):
    verts=[];faces=[];n=20
    for zz,r in[(-.60,.13),(-.48,.16),(-.10,.18),(.015,.19)]:
        for i in range(n):a=i/n*TAU;verts.append((r*math.cos(a),1.95+r*math.sin(a),zz))
    for row in range(3):
        for i in range(n):a=row*n+i;b=row*n+(i+1)%n;faces.append((a,b,b+n,a+n))
    mesh(name+' open thick optical barrel',verts,faces,MAT['metal'],smooth=True)
    ring(name+' rolled objective lens bezel',(0,1.95,.025),.19,MAT['metal'],True,.025,24)
    _civil_disc(0,1.95,.026,.16,MAT['glass'],name+' actual recessed objective glass')

def _civil_discovery():
    id=ZONE['id'];station=next(s for s in DISCOVERY_CONTRACT['stations']if s['id']==id)
    pivots={name:tuple(defn['pivot'][k]for k in ['x','y','z'])for name,defn in station['model']['parts'].items()}
    def author():
        # Supported body within the pure shared 2.4 x 1.3 collision footprint.
        for side in[-1,1]:
            lathe('V3 discovery shaped load-bearing foot',(side*.85,0,-.15),[(.26,0),(.27,.12),(.17,.27),(.13,.83)],MAT['trim']if id in['ocean','trial']else MAT['wood'],12)
        block('V3 discovery thick chamfered work surface',(0,.86,-.08),(2.45,.16,1.15),MAT['wood']if id in['ancient','expedition']else MAT['trim'],.06)
        for side in[-1,1]:tube('V3 discovery back bracket',[(side*.9,.89,-.4),(side*.9,1.75,-.4),(side*.55,2.03,-.22)],.055,MAT['metal'],7)
        # Three choices remain physically visible after the mechanism succeeds.
        for index in range(3):
            cx=(index-1)*.73
            lathe('V3 discovery separate specimen foot',(cx,.95,.02),[(.25,0),(.25,.07),(.21,.11)],MAT['metal'],14)
            text('V3 specimen physical choice numeral',str(index+1),(cx,1.04,.38),.14,MAT['trim'])
            if id=='ocean':
                if index==0:
                    tube('V3 cracked spiral shell',[(cx+.15*(1-i/35)*math.cos(i*.6),1.3+.15*(1-i/35)*math.sin(i*.6),.24)for i in range(36)],.028,MAT['trim'],6)
                    tube('V3 shell actual cracked lip',[(cx-.12,1.19,.26),(cx-.02,1.3,.28),(cx-.05,1.43,.26)],.016,MAT['roof'],5)
                elif index==1:
                    for side in[-1,1]:tube('V3 identifiable live coral filter',[(cx,1.05,.1),(cx+side*.08,1.29,.1),(cx+side*.19,1.47,.1)],.035,MAT['accent'],6)
                    tube('V3 coral middle branch',[(cx,1.1,.1),(cx,1.54,.1)],.035,MAT['accent'],6)
                else:
                    for j in range(13):a=j*2.4;ellipsoid('V3 black sand grains',(cx+math.cos(a)*(.05+j*.009),1.08+.035*(j%3),.08+math.sin(a)*.12),(.035,.025,.04),MAT['roof'],7,4)
            elif id=='academy':
                ring('V3 star mirror thick optical bezel',(cx,1.35,.13),.22,MAT['metal'],True,.035,20)
                _civil_disc(cx,1.35,.13,.18,MAT['glass'],'V3 inset spectral glass disc')
                pts=[(cx-.08,1.25,.20),(cx,1.45,.20),(cx+.08,1.25,.20)]if index==0 else[(cx-.12,1.3,.20),(cx-.04,1.37,.20),(cx+.04,1.3,.20),(cx+.12,1.37,.20)]if index==1 else[(cx+.08,1.47,.20),(cx-.06,1.34,.20),(cx+.06,1.34,.20),(cx-.07,1.23,.20)]
                tube('V3 fire water lightning optical engraving',pts,.019,MAT['accent'],5)
            elif id=='ancient':
                sides=[20,6,4][index]
                lathe('V3 three distinct paper lantern shapes',(cx,1.14,.05),[(.12,0),(.21,.10),(.23,.28),(.19,.46),(.10,.52)],MAT['trim'],sides)
                for dx in[-.18,.18]:tube('V3 paper lantern protective reed',[(cx+dx,1.21,.05),(cx+dx,1.55,.05)],.013,MAT['wood'],5)
                block('V3 restrained lantern lower light aperture',(cx,1.23,.245),(.065,.07,.018),MAT['glow'],.008)
                block('V3 lantern shadow comparison plaque',(cx,1.10,.4),(.43,.36,.04),MAT['wood'],.02)
                if index!=1:
                    for s in[-1,1]:tube('V3 observable shadow mark',[(cx+s*.14,.98,.43),(cx-s*.14,1.21,.43)],.018,MAT['roof'],5)
                # The middle plaque is deliberately plain: no false drawn shadow.
            elif id=='trial':
                if index<2:
                    block('V3 flat mirror false inscription',(cx,1.32,.13),(.46,.52,.15),MAT['glass'],.025)
                    for dx in[-.11,0,.11]:mesh('V3 painted bright false groove',[(cx+dx-.009,1.15,.213),(cx+dx+.009,1.15,.213),(cx+dx+.009,1.49,.213),(cx+dx-.009,1.49,.213)],[(0,1,2,3)],MAT['glow'])
                else:
                    # Four raised lands separated by three genuine .035m slots.
                    block('V3 three-groove recessed dark substrate',(cx,1.32,.095),(.46,.52,.05),MAT['roof'],.015)
                    for dx in[-.1875,-.0625,.0625,.1875]:block('V3 actual carved mirror groove land',(cx+dx,1.32,.16),(.09,.52,.10),MAT['trim'],.008)
            else:
                ring('V3 compass choice metal bezel',(cx,1.32,.13),.21,MAT['metal'],True,.03,20)
                text('V3 real engraved survey direction',['W','N','E'][index],(cx,1.25,.17),.18,MAT['trim'])
        if id=='ocean':
            for side in[-1,1]:
                for i in range(6):a=i/5*math.pi/2;tube('V3 tide listening shell fluted crown',[(side*.12,1.59,-.22),(side*(.25+i*.09),1.86+.16*math.sin(a),-.23),(side*(.25+i*.09),2.1,-.31)],.035,MAT['trim'],6)
        elif id=='academy':
            for side in[-1,1]:tube('V3 star camera optical trunnion',[(side*.48,1.72,-.4),(side*.48,2.03,-.35),(side*.18,2.03,-.15)],.04,MAT['metal'],6)
            _civil_optical_housing('V3 academy moon photographic telescope')
        elif id=='expedition':
            for side in[-1,1]:tube('V3 survey table folding diagonal',[(side*.82,.1,-.45),(-side*.82,.81,.3)],.045,MAT['wood'],6)
            for j in range(3):tube('V3 rolled survey map tie',[(.75,.95,-.4+j*.15),(1.07,.95,-.4+j*.15)],.035,MAT['trim'],7)
            block('V3 surveyors unfolded map sheet',(-.65,.958,-.2),(.63,.02,.55),MAT['trim'],.005)
            tube('V3 survey map actual incised route',[(-.89,.971,-.35),(-.71,.971,-.30),(-.78,.971,-.15),(-.48,.971,-.08)],.009,MAT['metal'],5)
        # A slim supported hand control reaches the contract's contact point.
        tube('V3 contact control supported arm',[(.22,.88,.3),(.22,1.0,.8),(.22,1.2,1.02)],.045,MAT['metal'],7)
        _civil_keeper('trigger',pivots['trigger'],lambda:ellipsoid('V3 moving hand-contact pressure pad',(.22,1.2,1.05),(.12,.12,.045),MAT['metal'],16,9))
        def cover():
            block('V3 hinged clue folio thick board',(0,1.44,.04),(.68,.40,.075),MAT['wood']if id in['ancient','expedition']else MAT['metal'],.025)
            for row in range(3):block('V3 clue folio embossed readable bars',(0,1.34+row*.07,.09),(.47,.018,.018),MAT['trim'],0)
        _civil_keeper('reveal',pivots['reveal'],cover)
        _civil_keeper('selector',pivots['selector'],lambda:tube('V3 mechanical three-choice pointer',[(0,1.55,.10),(0,1.29,.26)],.035,MAT['metal'],7))
        ring('V3 calibrated timing dial',(0,1.83,.08),.19,MAT['metal'],True,.025,24)
        for i in range(9):
            a=i/8*math.pi;tube('V3 timing actual scale mark',[(math.cos(a)*.14,1.83+math.sin(a)*.14,.12),(math.cos(a)*.18,1.83+math.sin(a)*.18,.12)],.007,MAT['trim'],4)
        _civil_keeper('needle',pivots['needle'],lambda:tube('V3 movable timing needle',[(0,1.83,.10),(0,2,.10)],.013,MAT['accent'],5))
        _civil_keeper('reward',pivots['reward'],lambda:lathe('V3 awarded keepsake on turning spindle',(0,2.05,0),[(.12,0),(.14,.06),(.11,.18),(.02,.23)],MAT['metal'],12))
    start=len(OBJECTS);template('discovery-'+id,author)
    for obj in OBJECTS[start:]:obj['civil_v3']=True;obj['civil_feature']='discovery-'+id;obj['discovery_id']=id
    return {'template':station['template'],'origin':[0,0,0],'front':'+Z','parts':list(pivots),'physicalSymbols':station['symbols']}

def polish_civil_zone():
    id=ZONE['id']
    if id not in ['ocean','academy','ancient','trial','expedition']:return
    start=len(OBJECTS);removed=[];collider_start=len(POLISH_COLLIDERS)
    if id=='academy':removed=_civil_remove(['Library carved cabinet','Library individual bound volume','Conservatory rare fern'])
    elif id=='ancient':removed=_civil_remove(['Opera stage heavy side curtain','Individual curved ceramic ridge tile'])
    elif id=='trial':removed=_civil_remove(['Recessed prismatic reflection panel'])
    author={'ocean':_civil_ocean,'academy':_civil_academy,'ancient':_civil_ancient,'trial':_civil_trial,'expedition':_civil_expedition}[id]
    for h in ZONE['buildings']:_civil_architecture(h);author(h)
    discovery=_civil_discovery()
    POLISH_REPORT.update({'civilV3':{'zone':id,'replacedSourceObjects':len(removed),'addedSourceObjects':sum(bool(o.get('civil_v3'))for o in OBJECTS),'addedColliders':len(POLISH_COLLIDERS)-collider_start,
        'features':{'ocean':'Carved maritime royal relief, coral erosion, salvaged amphorae and tidal pressure gauges.','academy':'Carved working bookcases, open-book reading desks, useful nursery and articulated armillary instruments.','ancient':'Pleated opera drapes, drum craft, working tea tables, cloth market, overlapping ceramic tiles and stone runnels.','trial':'Triangular cut mirror plates, calibrated tripod refractometers and staggered hollow prism arches.','expedition':'Battered masonry facing, tensioned canvas archaeological work areas and individually engraved recovered fragments.'}[id],
        'discovery':discovery,'limits':['Existing V2 buildings, doors, floor, routes, gameplay targets and train coordinates retained.','New low furnishings use small shared collider boxes and avoid all authored route/mission clearances.','No added lights, terrain area, external models or runtime code. Art remains under review.']}})
    focus=ZONE['buildings'][1 if id in['academy','ancient','trial']else 4 if id=='expedition'else 0];fp=focus['position']
    POLISH_REPORT['reviewViews']=[{'name':'interior','position':[fp['x'],fp['y']+1.8,fp['z']+focus['depth']/2-1.4],'target':[fp['x'],fp['y']+1.8,fp['z']-focus['depth']*.26],'lens':23}]
    print('CIVIL_V3_READY',id,POLISH_REPORT['civilV3'],flush=True)
