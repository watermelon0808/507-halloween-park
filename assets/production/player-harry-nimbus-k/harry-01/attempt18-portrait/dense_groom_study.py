"""Independent high density authoring groom, not a browser hair asset."""
import bpy,math,random,importlib.util,json
from pathlib import Path
from mathutils import Vector

def apply(scene, report_path=None):
    assert scene.name=='HARRY18_REVIEW'
    if any(o.get('h18_dense_groom') for o in scene.objects):
        raise RuntimeError('Dense study already exists; preserve manual changes')
    spec=importlib.util.spec_from_file_location('h18dense_helpers',Path(__file__).parents[1]/'attempt18-hair-study/portrait_hair_fibers.py')
    helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
    helper.VERSION='harry18-dense-authoring-study'
    rng=random.Random(181920);rig=scene.objects['HARRY_PLAYER_RIG']
    collection=bpy.data.collections.new('Harry18_Dense_Authoring_Groom');scene.collection.children.link(collection)
    center=Vector((0,.024,1.482));radii=Vector((.079,.082,.100))
    groups=[[] for _ in range(3)]
    def add(points):
        tone=rng.choices(range(3),[.68,.29,.03])[0]
        groups[tone].append((points,rng.uniform(28e-6,40e-6)))
    def surface(theta,phi,lift=0):
        return center+Vector(((radii.x+lift)*math.sin(theta)*math.sin(phi),(radii.y+lift)*math.sin(theta)*math.cos(phi),(radii.z+lift)*math.cos(theta)))
    # Dense scalp fibers follow coherent comb directions with independent roots.
    for _ in range(42000):
        phi=rng.uniform(-math.pi,math.pi)
        theta=math.acos(1-rng.random()*1.18)
        is_front=math.cos(phi)>.58
        end=min(theta+rng.uniform(.40,.95),1.40 if is_front else 2.05)
        side=-1 if math.sin(phi)<-.22 else 1
        phi_end=phi+side*rng.uniform(.24,.58)
        lift=rng.uniform(.003,.011)
        phase=rng.uniform(0,math.tau)
        pts=[]
        for k in range(20):
            t=k/19
            p=surface(theta+(end-theta)*t,phi+(phi_end-phi)*t,.0008+lift*math.sin(t*math.pi))
            p.x+=.00013*math.sin(t*math.tau+phase)*math.sin(t*math.pi)
            pts.append(tuple(p))
        add(pts)
    # Front fibers have different endpoints across an asymmetric fringe,
    # rather than converging hundreds of strands into six opaque tips.
    for _ in range(15000):
        side=-1 if rng.random()<.57 else 1
        u=rng.random()
        startx=rng.uniform(-.044,.040)
        starty=rng.uniform(.014,.052)
        startz=1.577+rng.uniform(-.004,.009)-abs(startx)*.15
        ex=side*(.008+u*.065)
        ez=1.505+rng.uniform(-.009,.016)-.008*math.sin(u*math.pi)
        ey=.124-rng.uniform(0,.010)-.018*(abs(ex)/.075)**2
        p0=Vector((startx,starty,startz))
        p1=Vector((startx+side*rng.uniform(.006,.025),.074+rng.uniform(-.005,.010),1.589+rng.uniform(-.008,.006)))
        p2=Vector((ex+side*rng.uniform(-.010,.007),ey+rng.uniform(-.003,.009),ez+.030+rng.uniform(-.008,.012)))
        p3=Vector((ex,ey,ez));pts=[]
        for k in range(22):
            t=k/21;p=(1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t*t*p2+t**3*p3
            pts.append(tuple(p))
        add(pts)
    # Ear-adjacent side layers terminate at different heights.
    for _ in range(5000):
        phi=rng.choice([-1,1])*rng.uniform(.95,2.7);theta=rng.uniform(.95,1.55)
        end=min(2.1,theta+rng.uniform(.30,.68));pts=[]
        for k in range(18):
            t=k/17;p=surface(theta+(end-theta)*t,phi+(.06 if phi>0 else -.06)*t,.002+rng.uniform(0,.0004)+.004*math.sin(t*math.pi))
            pts.append(tuple(p))
        add(pts)
    materials=[helper._hair_material(i) for i in range(3)]
    for i,mat in enumerate(materials):
        mat.name='Harry18_Dense_DarkBrown_'+str(i)
        hair=next(n for n in mat.node_tree.nodes if n.type=='BSDF_HAIR_PRINCIPLED')
        helper._set(hair,'Melanin',(.95,.91,.87)[i]);helper._set(hair,'Melanin Redness',.13)
        helper._set(hair,'Roughness',.72);helper._set(hair,'Radial Roughness',.72);helper._set(hair,'Coat',0)
    made=[helper._make_curves(collection,'Harry18_Dense_Fibers_'+str(i),g,materials[i],rig) for i,g in enumerate(groups)]
    for ob in made:ob['h18_dense_groom']=True
    for ob in scene.objects:
        if ob in made or ob.name.startswith('Harry18_Brow_'):continue
        if ob.name.startswith(('Harry_Messy_Hair','Harry_Hair_Clump','Harry18_Hair_','Harry18_True_Fibers','Harry18_Groom3','Harry18_Follicular_')):
            ob.hide_render=True;ob.hide_set(True)
    # A weaker rim exposes real strand detail without a white crown stripe.
    scene.objects['Harry18_Rim'].data.energy=55
    report={'strandCount':62000,'pointCount':sum(o['pointCount'] for o in made),'objects':[o.name for o in made],
            'runtimeReady':False,'visualApproval':False,'notes':['Dense Cycles-only source groom; cards or equivalent browser derivative still required']}
    if report_path:Path(report_path).write_text(json.dumps(report,indent=2),encoding='utf-8')
    return report
