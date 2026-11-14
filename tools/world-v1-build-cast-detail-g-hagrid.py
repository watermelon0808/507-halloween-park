"""Hagrid G: continuous facial sculpture, finer curls and real hand phalanges.
The seven semantic hero clips, three cub clips, feed template and all existing
contact timing/hand sockets are retained. No frozen source is modified.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--batch',default='forest-hagrid-01');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved_argv=sys.argv;sys.argv=[sys.argv[0]]
def module(name,file):
 spec=importlib.util.spec_from_file_location(name,ROOT/'tools'/file);out=importlib.util.module_from_spec(spec);spec.loader.exec_module(out);return out
H=module('_hagrid_semantic_source','world-v1-build-hagrid-npc.py');G=module('_g_facial_sculpt','world-v1-build-cast-detail-g-forest-human.py');sys.argv=saved_argv
TARGET=ROOT/'assets/production/world-v1/cast-detail-g'/args.batch;H.OUT=H.A.OUT=TARGET;G.A.TARGET=TARGET
ORIGINAL={k:getattr(H,k)for k in['hero_rig','body','face_and_hair','tube','set_keys','loft','orb']}

def loft(name,profiles,material,rig,weight,front_split=0,sides=48):
 if name in['HAGRID_HEAVY_OPEN_LONG_COAT','HAGRID_WOVEN_WAISTCOAT_SHIRT']:
  # Heavy cloth needs a continuous drape between its actual authored fit
  # points, with larger gravity folds near the lower hem and waist strain.
  import numpy as np
  values=[]
  for j in range(97):
   z=profiles[0][0]+(profiles[-1][0]-profiles[0][0])*j/96;v=[z]
   for k in[1,2,3]:v.append(float(np.interp(z,[p[0]for p in profiles],[p[k]for p in profiles])))
   values.append(tuple(v))
  obj=ORIGINAL['loft'](name,values,material,rig,weight,front_split,72)
  for vertex in obj.data.vertices:
   x,y,z=vertex.co;a=math.atan2(y,x);hem=math.exp(-((z-.70)/.34)**2);waist=math.exp(-((z-1.55)/.17)**2);fold=.004*hem*math.sin(a*13+z*2)+.003*waist*math.cos(a*9-z*4);vertex.co.x+=fold*math.cos(a);vertex.co.y+=fold*math.sin(a)
  return obj
 return ORIGINAL['loft'](name,profiles,material,rig,weight,front_split,sides)

def orb(name,p,r,material,bone,rig,sides=24,rows=14,tile=None):
 if'HAGRID_ROUNDED_LEATHER_BOOT_'not in name:return ORIGINAL['orb'](name,p,r,material,bone,rig,sides,rows,tile)
 # An actual work boot has a broad sole, low toe box, heel and rising instep;
 # the old ellipsoid read as a separate round plastic ball in the source.
 x0=p[0];v=[];f=[];uv=[];profiles=[(-.21,.115,.07,.12),(-.12,.155,.11,.17),(.02,.18,.12,.18),(.14,.195,.085,.145),(.29,.18,.055,.11),(.40,.11,.045,.10)]
 for i,(y,rx,rz,z)in enumerate(profiles):
  for j in range(48):a=j/48*math.tau;v.append((x0+rx*math.cos(a),y,z+rz*math.sin(a)));uv.append((j/48,i/(len(profiles)-1)))
 for i in range(len(profiles)-1):
  for j in range(48):a=i*48+j;b=i*48+(j+1)%48;f.append((a,b,b+48,a+48))
 f.extend([tuple(range(47,-1,-1)),tuple((len(profiles)-1)*48+j for j in range(48))]);return H.A.mesh(name,v,f,material,uv,[{bone:1}for _ in v],rig)

def hero_rig(root):
 rig=ORIGINAL['hero_rig'](root);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for side,sign in[('R',-1),('L',1)]:
  for j in range(4):
   x=sign*.63+(j-1.5)*.046;length=.14+(.035 if j in[1,2]else 0);base=(x,.20,1.23);joint=(x,.25+length*.3,1.205);tip=(x,.23+length,1.18);name='HAGRID_DIGIT_'+side+str(j)
   for key,h,t,parent in[(name,base,joint,'HAGRID_HAND_'+side),(name+'_TIP',joint,tip,name)]:b=rig.data.edit_bones.new(key);b.head=h;b.tail=t;b.parent=rig.data.edit_bones[parent]
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False);H.socket('HAGRID_MOUTH_SOCKET',rig,'HAGRID_HEAD',(0,.28,2.432));return rig

def tube(name,points,radii,material,bone,rig,sides=10,steps=2,tile=None):
 # The F utility switched its cross-section reference at axis.z=.9. That
 # rotates adjacent rings abruptly, producing the actual segmented plastic
 # curls and broken sleeve crowns in G02. Author a transported frame instead.
 if isinstance(radii,(float,int)):radii=[radii]*len(points)
 if any(k in name for k in['LONG_WAVY_LOCK','CROWN_CURL','CURLY_BEARD_LOCK','SOFT_MOUSTACHE']):
  sides=max(12,sides);steps=max(3,steps);factor=.30 if'CROWN_CURL'in name else.45;radii=[r*factor for r in radii];radii[-1]=min(radii[-1],.0010)
 ps=[Vector(p)for p in points];centers=[];rs=[]
 for i in range(len(ps)-1):
  a,b,c,d=[ps[k]for k in[max(0,i-1),i,i+1,min(len(ps)-1,i+2)]]
  for j in range(steps):
   u=j/steps;centers.append(.5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u));rs.append(radii[i]*(1-u)+radii[i+1]*u)
 centers.append(ps[-1]);rs.append(radii[-1]);verts=[];faces=[];uv=[];previous=None
 for i,p in enumerate(centers):
  axis=(centers[min(i+1,len(centers)-1)]-centers[max(0,i-1)]).normalized();ref=Vector((0,0,1))if abs(axis.z)<.95 else Vector((0,1,0));x=(previous-axis*previous.dot(axis)).normalized()if previous is not None else axis.cross(ref).normalized();y=axis.cross(x).normalized();previous=x
  for j in range(sides):a=j/sides*math.tau;verts.append(tuple(p+rs[i]*(x*math.cos(a)+y*math.sin(a))));uv.append((j/sides,i/(len(centers)-1)))
 for i in range(len(centers)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(centers)-1)*sides+j for j in range(sides))]);ob=H.A.mesh(name,verts,faces,material,uv,[{bone:1}for _ in verts],rig);return H.uv_tile(ob,tile)if tile is not None else ob

def body(rig,materials):
 ORIGINAL['body'](rig,materials)
 for side,sign in[('R',-1),('L',1)]:
  for j in range(4):
   obj=bpy.data.objects['HAGRID_FINGER_'+side+str(j)];obj.vertex_groups.clear();name='HAGRID_DIGIT_'+side+str(j);g1=obj.vertex_groups.new(name=name);g2=obj.vertex_groups.new(name=name+'_TIP');length=.14+(.035 if j in[1,2]else 0)
   for vertex in obj.data.vertices:t=max(0,min(1,(vertex.co.y-.265)/(length*.70)));g1.add([vertex.index],1-t,'REPLACE');g2.add([vertex.index],t,'REPLACE')
  # Actual top-stitching on the heavy coat and supply pocket, not labels.
  for j in range(24):
   z=.69+j*.052;y=.405 if z<1.5 else.433;x=sign*.176;H.tube('HAGRID_G_SEWN_OPENING_'+side+str(j),[(x,y,z),(x,y,z+.024)],[.0025,.0025],materials[1],'SPINE'if z>1.5 else'HIPS',rig,6,2)
  for j in range(8):x=sign*(.32+j*.018);H.tube('HAGRID_G_POCKET_STITCH_'+side+str(j),[(x,.356,1.202),(x+sign*.009,.354,1.202)],[.0018,.0018],materials[0],'HIPS',rig,6,2)

def face_and_hair(rig,materials):
 before=set(bpy.data.objects);ORIGINAL['face_and_hair'](rig,materials)
 remove=['ORGANIC_FACE_CORE','CHEEK_','EAR_','SOFT_EYE_WHITE','BROWN_IRIS','DARK_PUPIL','EYE_CATCHLIGHT','THICK_UPPER_EYELID','THICK_FRIENDLY_BROW','NOSE_BRIDGE','BROAD_NOSE_TIP','NOSE_WING','SMALL_SOFT_LOWER_LIP','LONG_HAIR_CAP_AND_BACK_VOLUME']
 for obj in list(bpy.data.objects):
  if obj not in before and any(s in obj.name for s in remove):bpy.data.objects.remove(obj,do_unlink=True)
 # A continuous large face replaces separate cheek/nose balls. Coordinates
 # are authored around the same native head pivot to preserve all gestures.
 # Continuous round scalp with a curved open forehead, not the old square
 # plate that cut across the hairline. Original long back locks remain.
 verts=[];faces=[];uv=[];rows=48;sides=96
 for i in range(rows+1):
  for j in range(sides):
   a=j/sides*math.tau;front=max(0,math.sin(a));end=2.65-1.72*front**3;phi=.0001+(end-.0001)*i/rows;wave=.003*math.sin(a*17+phi*2)*math.sin(phi);verts.append(((.34+wave)*math.sin(phi)*math.cos(a),-.035+(.24+wave)*math.sin(phi)*math.sin(a),2.57+.34*math.cos(phi)));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 H.A.mesh('HAGRID_G_CURVED_FOREHEAD_PARTING_CONTINUOUS_SCALP',verts,faces,materials[3],uv,[{'HEAD':1}for _ in verts],rig)
 G.SPECS['hagrid']={'rx':.122,'rz':.145,'ry':.103,'eye':(.026,.009,.007),'eyeX':.0525,'eyeZ':.0275,'browGap':.027,'iris':(.16,.105,.063),'hair':(.065,.035,.018),'cheek':.018,'nose':.047,'noseWidth':.026,'bridgeWidth':.018,'bridgeRel':.05,'noseTipRel':-.141,'nostrilRel':-.19,'nostrilX':.022,'mouth':.028,'mouthRel':-.46,'chin':.035,'jaw':.092,'fringe':[],'skin':(.68,.45,.31)}
 G.A.CTX.clear();G.A.CTX.update(id='hagrid',root=bpy.data.objects['HAGRID_CHARACTER_ROOT'],rig=rig,prefix='HAGRID_',defs=[])
 initial=len(G.A.PARTS);G.build_face({'id':'hagrid'},0);transform=Matrix.Translation((0,.035,2.565))@Matrix.Diagonal((2.,2.,2.,1.))
 for obj in G.A.PARTS[initial:]:
  for vertex in obj.data.vertices:vertex.co=transform@vertex.co
  for group in obj.vertex_groups:
   if group.name=='HAGRID_Head':group.name='HAGRID_HEAD'
 # Dense tapered coherent curls grow on the actual crown. A sparse ring of
 # separate coils left a smooth helmet-like centre in the G04 source image.
 for index in range(138):
  a=index*2.39996323;phi=.08+(index/137)*1.16;center=Vector((.342*math.sin(phi)*math.cos(a),-.035+.242*math.sin(phi)*math.sin(a),2.57+.342*math.cos(phi)));normal=Vector((math.sin(phi)*math.cos(a),math.sin(phi)*math.sin(a),math.cos(phi)));tangent=Vector((-math.sin(a),math.cos(a),0));down=normal.cross(tangent);points=[]
  for k in range(16):
   t=k/15;phase=t*math.tau*1.1+index*.44;points.append(tuple(center+normal*(.004+.005*math.cos(phase))+tangent*(.023*math.sin(phase))+down*((t-.5)*.061+.006*math.cos(phase))))
  H.tube('HAGRID_G_COHERENT_FINE_CROWN_CURL_'+str(index),points,[.001+.0026*math.sin(k/15*math.pi)for k in range(16)],materials[3],'HEAD',rig,10,3)
 # Fine, overlapping eyebrow fibres sit above the new deep-set eyelids.
 for side in[-1,1]:
  for j in range(16):x=side*(.040+j*.009);z=2.685-.006*j/16;H.tube('HAGRID_G_BROW_FINE_FIBRE_'+str(side)+str(j),[(x,.242,z-.003),(x+side*.009,.253,z+.006),(x+side*.018,.247,z-.004)],[.0025,.004,.001],materials[3],'HEAD',rig,8,4)

def set_keys(rig,prefix,clips,beast=False):
 actions=ORIGINAL['set_keys'](rig,prefix,clips,beast)
 if beast:return actions
 for label,action in actions.items():
  rig.animation_data.action=action;duration=clips[label]
  for frame in range(round(duration*30)+1):
   u=frame/(duration*30);env=math.sin(math.pi*u)**2
   for side in['L','R']:
    for j in range(4):
     for tip in[False,True]:
      b=rig.pose.bones['HAGRID_DIGIT_'+side+str(j)+('_TIP'if tip else'')];b.rotation_mode='XYZ';b.rotation_euler.x=.035+(.08 if label=='interact'and side=='R'else.035)*env;b.keyframe_insert('rotation_euler',frame=frame+1,group=b.name)
 rig.animation_data.action=actions['idle'];return actions

H.hero_rig=hero_rig;H.body=body;H.face_and_hair=face_and_hair;H.tube=tube;H.set_keys=set_keys;H.loft=loft;H.orb=orb
def build():
 if(TARGET/'editable.blend').exists():raise RuntimeError('Use a new G revision; retain previous source')
 (TARGET/'textures').mkdir(parents=True,exist_ok=True);H.build();art=json.loads((TARGET/'layout.json').read_text(encoding='utf-8'));art['source']=(TARGET/'editable.blend').relative_to(ROOT).as_posix();art['runtime']=(TARGET/'character.glb').relative_to(ROOT).as_posix();art['id']='parade-cast-g-'+args.batch;art['mouthSocket']='HAGRID_MOUTH_SOCKET'
 rig=next(o for o in bpy.data.objects[art['characterRoot']].children_recursive if o.type=='ARMATURE');row={**art,'id':'hagrid','region':'academy','locomotion':'land','rig':rig.name,'matchingFeatures':['Tall broad half-giant in worn long brown coat','Dense dark curls and full beard','Broad continuous facial planes and deep-set eyes','Large hands with articulated phalanges and feed prop'],'referenceImages':art['referenceURLs'],'visualReviewed':False,'specificRevision':'Replaced separate facial spheres with continuous cheeks/orbits/nose/lips, refined individual curly beard/crown cross-sections and added fine brow fibres, coat/pocket stitching and sixteen weighted hand-phalange bones. Existing seven hero and three cub clips, feed props, sockets and contact timings preserved.','remaining':['Actual multi-angle source comparison pending','Actor facial likeness, beard layering and cloth folds still require art review, not accepted merely because recognisable']}
 art['textureStats']={'originalAuthoredImages':len([im for im in bpy.data.images if im.type!='RENDER_RESULT']),'maximumSize':max(max(im.size)for im in bpy.data.images if im.type!='RENDER_RESULT')};row['source']='哈利·波特';row['art']=art;row['textureStats']=art['textureStats']
 layout={'schemaVersion':1,'id':art['id'],'source':art['source'],'sourceSha256':art['sourceSha256'],'runtime':art['runtime'],'runtimeSha256':art['runtimeSha256'],'characterAssetIds':[art['id']],'characters':[row],'namedCharacterArt':art,'modelOnly':True,'requiresOriginalServiceDefinition':True,'preservesOriginalServiceDefinition':'Keep original home/path/dialogue/quest and interaction-contact fields; replace only model/art.','runtimeIntegrated':False,'userApproved':False,'reviewStatus':'G Hagrid source reconstruction; actual source multi-angle art review pending'};G.A.write(TARGET/'layout.json',layout);print('G_HAGRID_COMPLETE',json.dumps({'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'heroClips':len(art['clips']),'creatureClips':len(art['creature']['clips'])}),flush=True)
if __name__=='__main__':build()
