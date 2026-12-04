"""Build the public approaches, east water-show outlook and twilight dining terrace."""
import hashlib
from importlib.util import module_from_spec, spec_from_file_location
import json
import math
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT/'assets/production/main-park-construction/routes'
OUTPUT = ROOT/'assets/world-v1/main-park-construction/routes'
SOURCE.mkdir(parents=True, exist_ok=True)
OUTPUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
spec = spec_from_file_location('court_mesh_parts', Path(__file__).with_name('build-main-park-boss-court.py'))
parts = module_from_spec(spec)
spec.loader.exec_module(parts)

wood = parts.material('Boardwalk quarter-sawn chestnut', (.19,.102,.056), .66)
endgrain = parts.material('Boardwalk walnut fascia', (.079,.041,.023), .72)
base = parts.material('Muted granite approach', (.32,.30,.25), .84)
iron = parts.material('Blued handrail and fittings', (.12,.15,.18), .42, .7)
brass = parts.material('Satin aged brass handrail cap', (.45,.30,.15), .35, .8)
lining = parts.material('Terrace canvas deep teal', (.06,.23,.20), .88)
wax = parts.material('Boardwalk honey prismatic glass', (.6,.32,.08), .36, glow=2)
groups = []
surfaces = []
colliders = []
lights = []
centers = {}

def native(point):
    return (point[0],-point[2],point[1])

def surface(name, corners):
    surfaces.append({'id':f'v5-route:{name}', 'gameVertices':corners})

def solid(name, points, low, high, padding=.04):
    colliders.append({'id':f'v5-route:{name}', 'gameBounds':{
        'minX':min(p[0] for p in points)-padding,'maxX':max(p[0] for p in points)+padding,
        'minY':low,'maxY':high,
        'minZ':min(p[2] for p in points)-padding,'maxZ':max(p[2] for p in points)+padding}})

def interpolate(points):
    sampled = []
    for i in range(len(points)-1):
        a,b,c,d = (Vector(points[j]) for j in (max(0,i-1),i,i+1,min(len(points)-1,i+2)))
        steps = max(3, math.ceil((c-b).length/.85))
        for k in range(steps):
            t = k/steps
            point=.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
            point.y = b.y+(c.y-b.y)*t
            sampled.append(tuple(point))
    return sampled+[points[-1]]

def rail(collection, start, end, name):
    length = math.dist(start,end)
    span = max(1,math.ceil(length/1.25))
    for i in range(span):
        a = tuple(x+(y-x)*i/span for x,y in zip(start,end))
        b = tuple(x+(y-x)*(i+1)/span for x,y in zip(start,end))
        top = max(a[1],b[1])+.95
        solid(f'{name}:{i}',[a,b],min(a[1],b[1])+.32,top,.045)
    for height, radius, material in ((.48,.024,iron),(.94,.041,brass)):
        chain=[(native((p[0],p[1]+height,p[2])),radius) for p in [start,end]]
        parts.tube(collection,'Continuous rounded guard',chain,material,8)

def route(name, waypoints, width, raised=False):
    collection = parts.make_collection(name)
    groups.append((name,collection))
    rows = []
    path = interpolate(waypoints)
    centers[name] = path
    for i,(x,y,z) in enumerate(path):
        a,b = path[max(0,i-1)],path[min(i+1,len(path)-1)]
        dx,dz = b[0]-a[0],b[2]-a[2]
        magnitude = math.hypot(dx,dz)
        ux,uz = -dz/magnitude,dx/magnitude
        rows.append([(x+s*width/2*ux,y,z+s*width/2*uz) for s in (-1,1)])
    rings = [[native(a),native(b),native((b[0],b[1]-.24,b[2])),native((a[0],a[1]-.24,a[2]))] for a,b in rows]
    parts.loft(collection,'Continuous deck fascia',rings,endgrain if raised else base)
    for i,(a,b) in enumerate(rows[:-1]):
        c,d = rows[i+1]
        corners = [a,b,d,c]
        surface(f'{name}:deck:{i}', corners)
        if not raised:
            continue
        # Bevelled timber strips provide visible end grain, shadowed seams and a solid edge.
        for j in (0,1,2):
            t0,t1=(j+.025)/3,(j+1-.025)/3
            def cross(p,q,t):
                return tuple(v+(w-v)*t for v,w in zip(p,q))
            plank = [cross(a,c,t0),cross(b,d,t0),cross(b,d,t1),cross(a,c,t1)]
            bottom = [native((p[0],p[1]-.075,p[2])) for p in plank]
            parts.loft(collection,'Oiled cross-laid plank',[bottom,[native((p[0],p[1]+.016,p[2])) for p in plank]],wood)
        if i < 5 or i >= len(rows)-4 or name=='West ride connector' and (i<20 or abs(path[i][2]+239)<4.3):
            continue
        for side,(p,q) in enumerate(((a,c),(b,d))):
            rail(collection,p,q,f'{name}:rail:{i}:{side}')
            if i%4 == 2:
                x,n,h=native(p)
                parts.box(collection,'Tapered cast post',(x,n),(.14,.14),(h-.15,h+.95),iron,bevel=.024)
                foot=min(-3.7,h-1.9)
                parts.turn(collection,'Masonry caisson and shoe',[(.28,foot),(.27,h-.27),(.38,h-.21),(.38,h-.17)],base,10,xy=(x,n))
                if i%12 == 2 and side==0:
                    parts.box(collection,'Recessed amber post light',(x,n),(.115,.115),(h+.72,h+.86),wax)
                    lights.append({'id':f'{name}-lamp-{i}','position':[x,h+.78,-n],'color':'#ffb46a','mode':'night','candela':16,'range':5})

route('East dining connector',[(5,4.076,-118),(20,4.14,-118),(37,4.14,-118)],3)
route('East lakeside connector',[(50,4.14,-121),(63,4.08,-146),(63,4.08,-174),(60,4.08,-186),(62,4.08,-209),(79,4.08,-226),(100,4.16,-246),(106,4.32,-260)],3)
route('Water show bridge',[(106,4.32,-260),(108,4.32,-275),(127,5.55,-288),(146,7.03,-304),(150,8.028,-326)],3,True)
route('West ride connector', [(-77,4.065,-120),(-103,4.10,-135),(-118,4.10,-165),(-130,4.10,-205),(-144,4.6,-245),(-161,7.65,-294),(-156,8.025,-325),(-150,8.06,-337),(-150,8.06,-363),(-145,8.05,-370),(-135,8.05,-371),(-128,8.05,-364),(-128,8.05,-355)],3,True)
route('Theatre return',[(-141.5,4.52,-239),(-121,4.16,-235),(-94,4.13,-228),(-70,4.10,-229),(-57,4.10,-232),(-43,4.10,-232),(-32,4.10,-229),(-21,4.085,-223),(-15.7,4.080,-203)],3)

def deck(collection, name, x, z, width, depth, y, material):
    parts.box(collection,name,(x,-z),(width,depth),(y-.28,y),material,bevel=.02)
    corners=[(x+s*width/2,y,z+t*depth/2) for s,t in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    surface(name,corners)
    return corners

terrace=parts.make_collection('East tea terrace and water outlook')
groups.append(('EastDineAndWaterOutlook',terrace))
deck(terrace,'Moon tea stone piazza',46,-118,18,13,4.14,base)
watch=deck(terrace,'Water theatre viewing deck',106,-267,16,10,4.31,wood)
for side in (0,2):
    a,b=watch[side],watch[side+1]
    left,right=sorted([a,b])
    rail(terrace,left,(104.05,left[1],left[2]),f'water-outlook-{side}-west')
    rail(terrace,(109,right[1],right[2]),right,f'water-outlook-{side}-east')
for x in [98.6,102.5,109.5,113.4]:
    for z in [-270.7,-263.3]:
        parts.turn(terrace,'Granite pier bearing',[(.62,-3.6),(.51,-1.2),(.44,4),(.6,4.05)],base,12,xy=(x,-z))
for x,z in [(40,-120),(46,-120),(52,-120),(43,-115),(50,-115)]:
    for arm in range(4):
        a=arm*math.pi/2
        xx,zz=x+1.3*math.cos(a),z+1.3*math.sin(a)
        parts.turn(terrace,'Backless bentwood stool',[(.25,4.14),(.15,4.20),(.13,4.56),(.31,4.60),(.31,4.70)],wood,16,xy=(xx,-zz))
    parts.turn(terrace,'Stone footing table stem',[(.54,4.14),(.30,4.24),(.22,4.86),(.95,4.89),(.95,4.94)],wood,24,xy=(x,-z))
    parts.turn(terrace,'Canvas shade and apex',[(1.87,6.47),(1.86,6.51),(1.34,6.77),(.6,7.01),(.06,7.12)],lining,12,xy=(x,-z))
    parts.turn(terrace,'Blackened parasol shaft',[(.037,4.94),(.037,7.13)],iron,10,xy=(x,-z))
    solid('tea-table-'+str(x),[(x,4,z)],4.14,4.94,.68)

theatre=parts.make_collection('Twilight observatory theatre')
groups.append(('TwilightObservatoryTheatre',theatre))
deck(theatre,'Outdoor theatre footprint',-48,-215,20,17.5,4.095,base)
for i in range(6):
    z=-208.2-i*1.52
    y=4.20+.17*(5-i)
    deck(theatre,f'Theatre stepped bench row {i}',-48,z,16.2-i*.3,1.48,y,base)
    for sign in (-1,1):
        parts.box(theatre,'Oiled theatre bench top',(-48+sign*4.1,-z),(6.45,.43),(y+.36,y+.45),wood,bevel=.03)
        for xx in [-48+sign*4.1-2.5,-48+sign*4.1+2.5]:
            parts.box(theatre,'Carved bench abutment',(xx,-z),(.36,.42),(y,y+.38),iron,bevel=.025)
deck(theatre,'Theatre standing platform',-48,-221.7,18,3.6,4.24,wood)

for x in (-81,-28,28,81):
    for z in (-144,-196):
        width=5.5
        name=f'Highland queue {x} {z}'
        queue=parts.make_collection(name)
        groups.append((name,queue))
        deck(queue,name,x,z+16,width,4.6,4.092,base)
        for side in (-1,1):
            p=(x+side*(width/2-.16),4.092,z+14.1)
            q=(p[0],p[1],z+17.95)
            rail(queue,p,q,f'{name}:rail:{side}')
            for zz in [p[2],(p[2]+q[2])/2,q[2]]:
                parts.turn(queue,'Cast queue bollard',[(.11,4.09),(.08,4.17),(.048,4.93),(.085,5.03)],iron,12,xy=(p[0],-zz))

bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'editable.blend'))
target=OUTPUT/'routes.glb'
parts.export(target,groups)
layout={'asset':{'id':'construction-routes','kind':'architecture','url':'/assets/world-v1/main-park-construction/routes/routes.glb',
    'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'bytes':target.stat().st_size},
    'walkSurfaces':surfaces,'colliders':colliders,'lightMarkers':lights,
    'centers':centers,'theatre':{'center':[-48,4.095,-215],'width':20,'depth':17.5,'area':350},
    'eastDining':[46,4.14,-118],'waterOutlook':[106,4.31,-267],
    'source':'assets/production/main-park-construction/routes/editable.blend'}
(OUTPUT/'layout.json').write_text(json.dumps(layout,indent=2),encoding='utf-8')
