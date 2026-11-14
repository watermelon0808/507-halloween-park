"""H Hagrid face/hair reconstruction from the actual official film portraits.
Keeps all seven hero and three cub clips, feed prop, joints and socket names.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];P=argparse.ArgumentParser();P.add_argument('--batch',default='forest-hagrid-01');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_hagrid_semantic',ROOT/'tools/world-v1-build-cast-detail-g-hagrid.py');M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M);sys.argv=saved
H=M.H;S=M.G;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;M.TARGET=OUT;M.args.batch=args.batch;H.OUT=H.A.OUT=OUT;S.A.TARGET=OUT
BASE_FACE=S.build_face;BASE_SURFACE=S.facial_surface;BASE_HAIR=M.face_and_hair;BASE_TUBE=M.tube;BASE_BODY=H.body;BASE_LOFT=H.loft
BASE_RIG=H.hero_rig;BASE_KEYS=H.set_keys;BASE_ORB=H.orb

def surface(d,head,x,z):
 y=BASE_SURFACE(d,head,x,z)
 if d is not S.SPECS.get('hagrid'):return y
 # The shared G face used exponent .23, visibly flattening broad cheeks
 # into a front panel with hard side edges. Restore an anatomical rounded
 # head cross-section while keeping its separately sculpted cheek/orbit fields.
 rel=(z-head)/d['rz'];rx=S.face_width(d,rel);ry=float(S.np.interp(rel,[-1,-.72,-.3,.20,.72,1],[.042,.073,.088,d['ry'],.070,.008]));oval=max(.001,1-(x/max(.002,rx))**2);y+=ry*(math.sqrt(oval)-oval**.23)
 eye=head+d['eyeZ'];brow=.009*math.exp(-((abs(x)-.045)/.032)**4-((z-eye-.020)/.012)**2);bag=.004*math.exp(-((abs(x)-.047)/.030)**4-((z-eye+.016)/.009)**2);crease=0
 for j in range(2):crease+=.0017*math.exp(-((z-(eye-.020-j*.007))/.0018)**2)*math.exp(-((abs(x)-.047)/.033)**6)
 for j in range(3):crease+=.0016*math.exp(-((z-(head+.079+j*.014-.012*(x/.11)**2))/.0022)**2)*math.exp(-(x/.085)**8)
 crease+=.0023*math.exp(-(x/.006)**2)*math.exp(-((z-eye-.035)/.030)**2)
 # G's local head is enlarged by two. The former narrow .052 local tip
 # therefore became a long beak in the actual side view. Author a broad,
 # shallow continuous nasal bridge/ala instead of a narrow projecting cone.
 bridge=.024*math.exp(-(x/.025)**2-((z-head-.017)/.049)**2)
 nose=.032*math.exp(-(x/.034)**2-((z-head+.024)/.023)**2)
 alae=sum(.011*math.exp(-((x-sign*.024)/.013)**2-((z-head+.031)/.013)**2)for sign in[-1,1])
 muzzle=.007*math.exp(-(x/.047)**2-((z-(head-.055))/.042)**2)
 return y+brow+bag+bridge+nose+alae+muzzle-crease
S.facial_surface=surface

def face(row,head):
 d=S.SPECS['hagrid'];d.update(eye=(.018,.0055,.0040),eyeX=.048,eyeZ=.0275,browGap=.018,nose=0,noseWidth=.035,cheek=.017,skin=(.59,.38,.265),chin=.041,jaw=.096)
 material=BASE_FACE(row,head)
 for o in list(S.A.PARTS):
  if o.name.startswith('hagrid__G sculpted cheeks orbital recess')or'individual curved eyebrow'in o.name:
   S.A.PARTS.remove(o);bpy.data.objects.remove(o,do_unlink=True)
 rows=152;sides=144;v=[];f=[];uv=[]
 for i in range(rows+1):
  rel=-.999+1.998*i/rows;z=head+d['rz']*rel;rx=S.face_width(d,rel);ry=float(S.np.interp(rel,[-1,-.72,-.3,.20,.72,1],[.042,.073,.088,d['ry'],.070,.008]))
  for j in range(sides):a=j/sides*math.tau;x=rx*math.sin(a);y=surface(d,head,x,z)if math.cos(a)>=0 else-ry*abs(math.cos(a))**.65-.005;v.append((x,y,z));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);S.A.mesh('H continuous mature brow cheek nose under-eye and forehead sculpture',v,f,material,'Head',uv)
 return material
S.build_face=face

def tube(name,*args,**kwargs):
 if any(k in name for k in['LONG_WAVY_LOCK','CROWN_CURL','CURLY_BEARD_LOCK','SOFT_MOUSTACHE','BROW_FINE_FIBRE']):return None
 return BASE_TUBE(name,*args,**kwargs)
H.tube=tube

def hair_first_revision(rig,materials):
 BASE_HAIR(rig,materials);mat=materials[3]
 for o in list(bpy.data.objects):
  if o.type=='MESH'and'BEARD_UNDER_VOLUME'in o.name:bpy.data.objects.remove(o,do_unlink=True)
 # These are thick flowing clumps over one supportive hair mass. They are
 # not the former isolated 1mm wire curls pasted onto a smooth helmet.
 for o in bpy.data.objects:
  if o.type=='MESH'and'CONTINUOUS_SCALP'in o.name:
   for p in o.data.vertices:
    q=p.co-Vector((0,-.035,2.57));a=math.atan2(q.y,q.x);radial=1+.022*math.sin(a*9+q.z*8);p.co.x*=radial;p.co.y=-.035+(p.co.y+.035)*radial
 for j in range(82):
  a=j*2.39996323;phi=.15+(j%13)/12*1.35;center=Vector((.347*math.sin(phi)*math.cos(a),-.035+.248*math.sin(phi)*math.sin(a),2.57+.347*math.cos(phi)))
  if center.y>.12 and center.z<2.77:continue
  normal=Vector((math.sin(phi)*math.cos(a),math.sin(phi)*math.sin(a),math.cos(phi)));tangent=Vector((-math.sin(a),math.cos(a),0));down=normal.cross(tangent);points=[]
  for k in range(9):u=k/8;phase=u*math.tau*.82+j*.47;points.append(tuple(center+normal*(.009+.006*math.cos(phase))+tangent*(.031*math.sin(phase))+down*((u-.5)*.079+.010*math.cos(phase))))
  S.lock('HAGRID_H_rooted_volumetric_crown_curl_'+str(j),points,[.002,.019,.021,.002],[.002,.011,.013,.001],mat,'HEAD',32)
 for j in range(48):
  a=j/48*math.tau
  if math.sin(a)>.50 and abs(math.cos(a))<.72:continue
  points=[]
  for k in range(9):
   u=k/8;z=2.79-u*(.56+.08*math.sin(j)**2);width=.34+.035*math.sin(u*math.pi);depth=.24+.035*math.sin(u*math.pi);wave=.014*math.sin(u*math.tau*1.5+j*.7);points.append(((width+wave)*math.cos(a),-.035+(depth+wave)*math.sin(a),z))
  S.lock('HAGRID_H_heavy_wavy_side_back_clump_'+str(j),points,[.006,.024,.026,.001],[.004,.014,.015,.001],mat,'HEAD',42)
 # A closed sculpted under-volume prevents an empty beard shell from the
 # side or underneath. The external individual waves remain real geometry.
 profile=[(1.98,.035,.025,.14),(2.10,.165,.105,.16),(2.25,.25,.135,.16),(2.38,.28,.15,.15),(2.46,.16,.12,.12),(2.50,.035,.035,.11)];vv=[];ff=[];uvv=[];rings=72;segments=80
 for i in range(rings+1):
  z=profile[0][0]+(profile[-1][0]-profile[0][0])*i/rings;rx=float(S.np.interp(z,[p[0]for p in profile],[p[1]for p in profile]));ry=float(S.np.interp(z,[p[0]for p in profile],[p[2]for p in profile]));cy=float(S.np.interp(z,[p[0]for p in profile],[p[3]for p in profile]))
  for j in range(segments):
   a=j/segments*math.tau;top=2.405+.095*(1-max(0,math.sin(a)))**.6;zz=z if z<=2.35 else 2.35+(z-2.35)*(top-2.35)/.15;vv.append((rx*math.cos(a),cy+ry*math.sin(a),zz));uvv.append((j/segments,i/rings))
 for i in range(rings):
  for j in range(segments):a=i*segments+j;b=i*segments+(j+1)%segments;ff.append((a,b,b+segments,a+segments))
 ff.extend([tuple(range(segments-1,-1,-1)),tuple(rings*segments+j for j in range(segments))]);H.A.mesh('HAGRID_H_closed_sculpted_beard_volume',vv,ff,mat,uvv,[{'BEARD':1}for _ in vv],rig)
 # Real continuous heavy beard volume: keep the centre below the lip while
 # the cheek edge grows up around both sides of the mouth.
 v=[];f=[];uv=[];rows=72;sides=96
 for i in range(rows+1):
  u=i/rows
  for j in range(sides+1):
   a=-math.pi*.65+j/sides*math.pi*1.30;top=2.405+.092*abs(math.sin(a))**.7;bottom=1.985+.08*abs(math.sin(a));z=bottom+(top-bottom)*u;rx=.12+.17*math.sin(u*math.pi*.68);ry=.15+.16*math.sin(u*math.pi*.73);ridge=.006*math.sin(a*19+z*13)+.004*math.sin(a*31-z*7);v.append(((rx+ridge)*math.sin(a),.035+(ry+ridge)*math.cos(a),z));uv.append((j/sides,u))
 for i in range(rows):
  for j in range(sides):a=i*(sides+1)+j;f.append((a,a+1,a+sides+2,a+sides+1))
 H.A.mesh('HAGRID_H_continuous_heavy_cheek_and_chest_beard',v,f,mat,uv,[{'BEARD':1}for _ in v],rig)
 for j in range(42):
  a=-1.35+j/41*2.70;startz=2.39+.075*abs(math.sin(a));endz=2.01+.075*abs(math.sin(a))+.025*math.sin(j)**2;points=[]
  for k in range(8):u=k/7;aa=a+.025*math.sin(u*math.tau*1.4+j);z=startz+(endz-startz)*u;rx=.285-.145*u;ry=.31-.13*u;points.append((rx*math.sin(aa)+.006*math.sin(j+u*8),.035+ry*math.cos(aa),z))
  S.lock('HAGRID_H_broad_coherent_beard_wave_'+str(j),points,[.004,.017,.018,.001],[.003,.009,.010,.001],mat,'BEARD',32)
 for sign in[-1,1]:
  for j in range(7):S.lock('HAGRID_H_soft_swept_moustache_'+str(sign)+str(j),[(sign*.012,.312,2.479-j*.002),(sign*.070,.329,2.463-j*.003),(sign*.147,.294,2.430-j*.003)],[.003,.010,.001],[.003,.008,.001],mat,'HEAD',28)
def hair(rig,materials):
 # Keep the full original face/socket contract but replace every old hair
 # surface. The actual H03 front/side/back showed a sparse roof and rows of
 # hanging fence-like rods; a continuous sculpted curly mass fixes that.
 BASE_HAIR(rig,materials);mat=materials[3]
 for o in list(bpy.data.objects):
  if o.type=='MESH'and any(k in o.name for k in['CONTINUOUS_SCALP','LONG_WAVY_LOCK','CROWN_CURL','CURLY_BEARD_LOCK','SOFT_MOUSTACHE','BEARD_UNDER_VOLUME','COHERENT_FINE_CROWN','BROW_FINE_FIBRE']):bpy.data.objects.remove(o,do_unlink=True)
 bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.86;bs.inputs['Specular IOR Level'].default_value=.22
 def scalp(a,u):
  front=max(0,math.sin(a));end=3.02-2.05*front**2.7;phi=.0003+(end-.0003)*u;c=math.cos(phi);wave=.010*math.sin(a*17+phi*9)*math.sin(phi)**.8+.006*math.cos(a*29-phi*11)*math.sin(phi)**.8;z=2.57+.36*c-.23*max(0,-c)**1.8
  return Vector(((.365+wave)*math.sin(phi)*math.cos(a),-.035+(.275+wave)*math.sin(phi)*math.sin(a),z))
 v=[];uv=[];f=[];rows=104;sides=160
 for i in range(rows+1):
  for j in range(sides):v.append(tuple(scalp(j/sides*math.tau,i/rows)));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);H.A.mesh('HAGRID_H04_continuous_sculpted_curly_crown_side_and_back',v,f,mat,uv,[{'HEAD':1}for _ in v],rig)
 # Short rooted irregular loops sit in this same volume. Their endpoints
 # are embedded; they do not form separate candy-like masses on the crown.
 for j in range(176):
  a=j*2.39996323;u=.12+(j%19)/18*.84;p=scalp(a,u);t=(scalp(a+.002,u)-scalp(a-.002,u)).normalized();d=(scalp(a,min(.999,u+.002))-scalp(a,max(.001,u-.002))).normalized();n=t.cross(d).normalized()
  if n.dot(Vector((p.x,p.y+.035,p.z-2.57)))<0:n=-n
  points=[]
  for k in range(13):
   q=k/12;phase=q*math.tau*1.05+j*.31;points.append(tuple(p+t*(.014*math.sin(phase))+d*((q-.5)*.052+.007*math.cos(phase))+n*(.001+.003*math.sin(math.pi*q))))
  BASE_TUBE('HAGRID_H04_embedded_short_curl_'+str(j),points,[.0015+.0040*math.sin(k/12*math.pi)for k in range(13)],mat,'HEAD',rig,10,2)
 # One full beard volume follows a curved cheek-to-chest envelope. Actual
 # ridges and curls replace the former hollow sheet and jagged upper barbs.
 vv=[];ff=[];uvv=[];rows=96;sides=144
 for i in range(rows+1):
  u=i/rows
  for j in range(sides):
   a=j/sides*math.tau;front=max(0,math.sin(a));top=2.545-.140*front**2.1;bottom=2.035+.055*abs(math.cos(a));z=bottom+(top-bottom)*u;width=.015+.275*math.sin(math.pi*u*.55);depth=.025+.205*math.sin(math.pi*u*.66);ridge=.0055*math.sin(a*31-z*17)*math.sin(math.pi*u)+.003*math.cos(a*47+z*24)*math.sin(math.pi*u);vv.append(((width+ridge)*math.cos(a),.035+(depth+ridge)*math.sin(a),z));uvv.append((j/sides,u))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;ff.append((a,b,b+sides,a+sides))
 ff.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);H.A.mesh('HAGRID_H04_closed_curved_cheek_chest_beard_sculpture',vv,ff,mat,uvv,[{'BEARD':1}for _ in vv],rig)
 def facefront(x,z):return surface(S.SPECS['hagrid'],0,x/2,(z-2.565)/2)*2+.035
 for sign in[-1,1]:
  for j in range(5):
   dz=(j-2)*.003;points=[(sign*.022,facefront(sign*.022,2.460+dz)+.007,2.460+dz),(sign*.069,facefront(sign*.069,2.452+dz)+.009,2.452+dz),(sign*.119,facefront(sign*.119,2.429+dz)+.009,2.429+dz),(sign*.150,facefront(sign*.150,2.399+dz)+.006,2.399+dz)]
   S.lock('HAGRID_H07_rounded_surface_following_moustache_'+str(sign)+str(j),points,[.003,.010,.009,.0005],[.002,.006,.006,.0005],mat,'HEAD',32)
  points=[]
  for j in range(17):
   u=j/16;x=sign*(.044+.102*u);z=2.673+.009*math.sin(u*math.pi)-.012*u;points.append((x,facefront(x,z)+.005,z))
  BASE_TUBE('HAGRID_H05_continuous_heavy_curved_brow_'+str(sign),points,[.002+.004*math.sin(j/16*math.pi)for j in range(17)],mat,'HEAD',rig,12,3)
  for j in range(9):
   x=sign*(.049+j*.010);z=2.673+.008*math.sin(j/8*math.pi)-.010*j/8;BASE_TUBE('HAGRID_H05_short_brow_hair_'+str(sign)+str(j),[(x,facefront(x,z)+.004,z),(x+sign*.004,facefront(x+sign*.004,z+.003)+.006,z+.003),(x+sign*.009,facefront(x+sign*.009,z)+.004,z)],[.0007,.0013,.0004],mat,'HEAD',rig,8,3)
H.face_and_hair=hair


def hero_rig(root):
 rig=BASE_RIG(root);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for side in['R','L']:
  lower=rig.data.edit_bones['HAGRID_LEG_'+side];knee=rig.data.edit_bones.new('HAGRID_KNEE_BEND_'+side);knee.head=lower.head;knee.tail=lower.tail;knee.roll=lower.roll;knee.parent=rig.data.edit_bones['HAGRID_UPLEG_'+side]
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False);return rig
H.hero_rig=hero_rig


def set_keys(rig,prefix,clips,beast=False):
 actions=BASE_KEYS(rig,prefix,clips,beast)
 if beast:return actions
 for label,action in actions.items():
  rig.animation_data.action=action
  for frame in range(round(clips[label]*30)+1):
   bpy.context.scene.frame_set(frame+1)
   for side in['R','L']:
    lower=rig.pose.bones['HAGRID_LEG_'+side];knee=rig.pose.bones['HAGRID_KNEE_BEND_'+side];knee.rotation_mode='XYZ';knee.rotation_euler=tuple(a*.5 for a in lower.rotation_euler);knee.keyframe_insert('rotation_euler',frame=frame+1,group=knee.name)
 rig.animation_data.action=actions['idle'];bpy.context.scene.frame_set(1);return actions
H.set_keys=set_keys


def orb(name,p,r,material,bone,rig,sides=24,rows=14,tile=None):
 if'HAGRID_ROUNDED_LEATHER_BOOT_'not in name and'HAGRID_THICK_STITCHED_BOOT_SOLE_'not in name:return BASE_ORB(name,p,r,material,bone,rig,sides,rows,tile)
 # The G boot's sparse six-profile section and separate ellipsoid sole made
 # the feeding side view look folded. Author one fitted upper and a matching
 # flat welt with many smoothly interpolated sections, all rigid to the foot.
 sole='SOLE_'in name;v=[];f=[];uv=[];sections=48;ring=48
 profile=[(-.23,.015,.10,.14),(-.19,.105,.13,.155),(-.10,.145,.135,.16),(.02,.18,.115,.15),(.16,.185,.075,.115),(.30,.17,.051,.09),(.39,.075,.032,.075),(.41,.008,.010,.068)]
 for i in range(sections+1):
  y=profile[0][0]+(profile[-1][0]-profile[0][0])*i/sections;rx=float(S.np.interp(y,[q[0]for q in profile],[q[1]for q in profile]));rz=float(S.np.interp(y,[q[0]for q in profile],[q[2]for q in profile]));cz=float(S.np.interp(y,[q[0]for q in profile],[q[3]for q in profile]))
  for j in range(ring):
   a=j/ring*math.tau;z=.034+.026*math.sin(a)if sole else cz+rz*math.sin(a);v.append((p[0]+rx*(1.035 if sole else 1)*math.cos(a),y,z));uv.append((j/ring,i/sections))
 for i in range(sections):
  for j in range(ring):a=i*ring+j;b=i*ring+(j+1)%ring;f.append((a,b,b+ring,a+ring))
 f.extend([tuple(range(ring-1,-1,-1)),tuple(sections*ring+j for j in range(ring))]);return H.A.mesh(name,v,f,material,uv,[{bone:1}for _ in v],rig)
H.orb=orb


def body(rig,materials):
 BASE_BODY(rig,materials)
 for sign,side in[(-1,'R'),(1,'L')]:
  for name in['HAGRID_TROUSER_THIGH_'+side,'HAGRID_TROUSER_SHIN_'+side]:bpy.data.objects.remove(bpy.data.objects[name],do_unlink=True)
  obj=BASE_TUBE('HAGRID_H04_continuous_two_joint_weighted_trouser_'+side,[(sign*.24,0,1.35),(sign*.24,.015,1.10),(sign*.24,.020,.80),(sign*.24,.006,.56),(sign*.24,0,.30)],[.225,.211,.175,.161,.14],materials[1],'UPLEG_'+side,rig,48,12)
  obj.vertex_groups.clear();upper=obj.vertex_groups.new(name='HAGRID_UPLEG_'+side);lower=obj.vertex_groups.new(name='HAGRID_LEG_'+side);knee=obj.vertex_groups.new(name='HAGRID_KNEE_BEND_'+side)
  for v in obj.data.vertices:
   # A half-angle bend joint preserves the actual cross-section at a 106°
   # crouch. Blending only two opposing transforms collapsed the knee ring.
   z=v.co.z
   if z>=.80:t=max(0,min(1,(.99-z)/.19));t=t*t*(3-2*t);weights=(1-t,t,0)
   else:t=max(0,min(1,(.80-z)/.19));t=t*t*(3-2*t);weights=(0,1-t,t)
   for group,w in zip([upper,knee,lower],weights):
    if w>0:group.add([v.index],w,'REPLACE')
H.body=body


def core_cloth_weights(z):
 if z<=1.35:return{'HIPS':1.0}
 if z<1.75:
  t=(z-1.35)/.40;t=t*t*(3-2*t);return{'HIPS':1-t,'SPINE':.6*t,'CHEST':.4*t}
 t=max(0,min(1,(z-1.75)/.12));t=t*t*(3-2*t);return{'SPINE':.6-.4*t,'CHEST':.4+.4*t}


def loft(name,profiles,material,rig,weight,front_split=0,sides=48):
 if name=='HAGRID_WOVEN_WAISTCOAT_SHIRT':
  weight=lambda x,y,z:core_cloth_weights(z)
 elif name=='HAGRID_HEAVY_OPEN_LONG_COAT':
  # The actual F feeding screenshot revealed a large undershirt patch
  # protruding through the back. Both nested garments must follow the same
  # torso deformation above the waist; lower shirt follows hips, not chest.
  def weight(x,y,z):
   if z>=1.35:return core_cloth_weights(z)
   t=max(0,min(1,(1.35-z)/.10));t=t*t*(3-2*t);return{'COAT_R'if x<0 else'COAT_L':.8*t,'HIPS':1-.8*t}
  profiles=[(z,rx,ry+.014*math.exp(-((z-1.35)/.40)**2),cy)for z,rx,ry,cy in profiles]
 return BASE_LOFT(name,profiles,material,rig,weight,front_split,sides)
H.loft=loft

if __name__=='__main__':
 if(OUT/'editable.blend').exists():raise RuntimeError('New H revision required')
 M.build();l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));l['id']='parade-cast-h-'+args.batch;l['characterAssetIds']=[l['id']];l['namedCharacterArt']['id']=l['id'];r=l['characters'][0];r['art']['id']=l['id'];r['specificRevision']='H actual film-reference revision: smaller deep-set eyes, mature continuous brow/under-eye/forehead and cheek/nose sculpture; broad rooted curls, wavy side/back hair and a continuous heavy beard with a real mouth gap replace the wire-like G hair. Seven native hero and three cub clips, props and sockets retained.';r['referenceImages']=['https://www.harrypotter.com/fact-file/characters-and-pets/rubeus-hagrid'];r['remaining']=['Exact H front/side/back/face and care-action views pending','First H sculpt; must be visually revised before being considered integration eligible'];l['reviewStatus']='H first film-reference face/hair sculpture, not source visually approved';H.A.write(OUT/'layout.json',l);print('H_HAGRID_SOURCE',l['sourceSha256'],l['runtimeSha256'],flush=True)
