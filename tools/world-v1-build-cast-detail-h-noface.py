"""Independent H No-Face sculpture; all F/G sources remain read-only.

Keep the complete seven-clip/ticket/socket contract. Reconstruct the actual
quiet wraith silhouette, emerging hands and thin mask/cowl transition rather
than applying subdivision or recolouring the former dress-shaped mantle.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--batch',default='forest-noface-01');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]]
spec=importlib.util.spec_from_file_location('_h_noface_semantics',ROOT/'tools/world-v1-build-cast-detail-g-noface.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
N=G.N;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;G.TARGET=OUT;G.args.batch=args.batch;N.OUT=OUT;TAU=math.tau
BASE_RIG=N.make_rig;BASE_HANDS=N.hands_and_sleeves;BASE_ANIMATE=N.animate;BASE_MATERIAL=N.texture_material
BASE_FACE_Y=N.face_y
N.face_y=lambda x,z:BASE_FACE_Y(x,z)-.055

def tube(name,points,radii,material,bone,rig,sides=12,rows_per_segment=3):
 ps=[Vector(p)for p in points];radii=[radii]*len(ps)if isinstance(radii,(float,int))else radii;centers=[];rs=[]
 for i in range(len(ps)-1):
  a,b,c,d=[ps[k]for k in[max(0,i-1),i,i+1,min(len(ps)-1,i+2)]]
  for j in range(max(6,rows_per_segment)):
   u=j/max(6,rows_per_segment);centers.append(.5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u));rs.append(radii[i]*(1-u)+radii[i+1]*u)
 centers.append(ps[-1]);rs.append(radii[-1]);verts=[];uv=[];faces=[];previous=None;sides=max(sides,12)
 for i,p in enumerate(centers):
  axis=(centers[min(i+1,len(centers)-1)]-centers[max(0,i-1)]).normalized();ref=Vector((0,1,0))if abs(axis.z)>.94 else Vector((0,0,1));x=(previous-axis*previous.dot(axis)).normalized()if previous is not None else axis.cross(ref).normalized();y=axis.cross(x).normalized();previous=x
  for j in range(sides):a=j/sides*TAU;verts.append(tuple(p+rs[i]*(x*math.cos(a)+y*math.sin(a))));uv.append((j/sides,i/(len(centers)-1)))
 for i in range(len(centers)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(centers)-1)*sides+j for j in range(sides))]);return N.mesh(name,verts,faces,material,uv,[{bone:1}for _ in verts],rig)

def robe(material,rig):
 # Irregular broad wraith mass, restrained shoulders and a continuous dome.
 # There is no repeated dress pleating or inflated decorative cowl rim.
 profile=[(0,.45,.26),(.12,.47,.29),(.40,.46,.30),(.68,.435,.285),(.95,.405,.265),(1.22,.37,.250),(1.45,.335,.250),(1.68,.315,.260),(1.88,.30,.265),(2.08,.26,.235),(2.23,.17,.155),(2.31,.045,.055),(2.33,.001,.002)]
 def sample(z,k):
  if z>2.08:return(.262 if k==1 else .237)*math.sqrt(max(.000001,1-((z-2.05)/.28)**2))
  at=next((i for i in range(len(profile)-1)if profile[i][0]<=z<=profile[i+1][0]),len(profile)-2);a,b=profile[at],profile[at+1];u=(z-a[0])/(b[0]-a[0]);p,q=profile[max(0,at-1)],profile[min(len(profile)-1,at+2)];span=b[0]-a[0];m0=(b[k]-p[k])/(b[0]-p[0]);m1=(q[k]-a[k])/(q[0]-a[0]);return(2*u**3-3*u*u+1)*a[k]+(u**3-2*u*u+u)*span*m0+(-2*u**3+3*u*u)*b[k]+(u**3-u*u)*span*m1
 rows=112;sides=112;v=[];f=[];uv=[];ws=[]
 for i in range(rows+1):
  z=2.33*i/rows
  for j in range(sides):
   a=j/sides*TAU;flow=(.010*math.sin(a*3+z*.8)+.006*math.cos(a*5-z))*max(.05,1-z/2.4);x=(sample(z,1)+flow)*math.cos(a);y=(sample(z,2)+flow)*math.sin(a)
   # Sculpt actual shallow forearm channels into the front mass. Original
   # palms and hand socket remain in place and become visible together.
   channel=.045*math.exp(-((abs(x)-.30)/.078)**2-((z-1.08)/.25)**4)*max(0,math.sin(a))**2;y-=channel
   hem=.004*(1-math.cos(a*3))*math.exp(-z/.045);v.append((x,y-.012*math.sin(z*1.6),z+hem));uv.append((j/sides,z/2.33))
   if z<.90:
    side='L'if math.cos(a)>.65 else'R'if math.cos(a)<-.65 else'F'if math.sin(a)>0 else'B';w=.75*(1-z/.95)**1.2;ws.append({'ROOT':1-w,'CLOTH_'+side:w})
   elif z<1.55:w=min(.9,(z-.8)/.65);ws.append({'ROOT':1-w,'SPINE':w})
   else:w=min(1,(z-1.55)/.28);ws.append({'SPINE':1-w,'HEAD':w})
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);N.mesh('NOFACE_H_CONTINUOUS_QUIET_WRAITH_SCULPT',v,f,material,uv,ws,rig)

def cowl(material,rig):
 sides=128;v=[];f=[];uv=[]
 for i,(rx,rz,depth)in enumerate([(1.004,1.004,-.012),(1.025,1.018,-.022),(1.07,1.035,-.065),(1.115,1.025,-.145),(1.04,1.0,-.275)]):
  for j in range(sides):a=j/sides*TAU;x=N.MASK_RX*rx*math.cos(a);z=N.MASK_Z+N.MASK_RZ*rz*math.sin(a);y=N.face_y(max(-N.MASK_RX,min(N.MASK_RX,x)),max(N.MASK_Z-N.MASK_RZ,min(N.MASK_Z+N.MASK_RZ,z)))+depth;v.append((x,y,z));uv.append((j/sides,i/4))
 for i in range(4):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 N.mesh('NOFACE_H_THIN_MASK_LIP_TO_SOFT_HEAD_VOLUME',v,f,material,uv,[{'HEAD':1}for _ in v],rig)

def rig(root):
 arm=BASE_RIG(root);bpy.context.view_layer.objects.active=arm;arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for side,s in[('R',-1),('L',1)]:
  for name,h,t,parent in[('NOFACE_THUMB_'+side,(s*.30-s*.035,.17,.99),(s*.30-s*.061,.215,.973),'NOFACE_HAND_'+side),('NOFACE_THUMB_'+side+'_TIP',(s*.30-s*.061,.215,.973),(s*.30-s*.073,.266,.965),'NOFACE_THUMB_'+side)]:b=arm.data.edit_bones.new(name);b.head=h;b.tail=t;b.parent=arm.data.edit_bones[parent]
 for bone in arm.data.edit_bones:
  if bone.name.startswith(('NOFACE_FINGER_','NOFACE_THUMB_')):
   center=-.30 if'_R'in bone.name else.30
   for point in[bone.head,bone.tail]:point.x=center+(point.x-center)*1.35;point.y=.25+(point.y-.25)*1.15
 bpy.ops.object.mode_set(mode='OBJECT');arm.select_set(False)
 for b in arm.pose.bones:b.rotation_mode='XYZ'
 return arm

def hands(cloth,skin,arm):
 BASE_HANDS(cloth,skin,arm)
 for obj in bpy.data.objects:
  if obj.type=='MESH'and obj.name.startswith(('NOFACE_PALM_','NOFACE_FINGER_','NOFACE_THUMB_')):
   center=-.30 if'_R'in obj.name else.30
   for p in obj.data.vertices:p.co.x=center+(p.co.x-center)*1.35;p.co.y=.25+(p.co.y-.25)*(1 if'PALM'in obj.name else 1.15)
 for side in['R','L']:
  obj=bpy.data.objects['NOFACE_THUMB_'+side];obj.vertex_groups.clear();a=obj.vertex_groups.new(name='NOFACE_THUMB_'+side);b=obj.vertex_groups.new(name=a.name+'_TIP')
  for p in obj.data.vertices:w=max(0,min(1,(p.co.y-.205)/.05));a.add([p.index],1-w,'REPLACE');b.add([p.index],w,'REPLACE')

def animate(arm):
 actions=BASE_ANIMATE(arm)
 for label,action in actions.items():
  arm.animation_data.action=action
  for frame in range(round(N.CLIPS[label]*30)+1):
   u=frame/(N.CLIPS[label]*30);e=math.sin(math.pi*u)**2
   for side in['R','L']:
    for tip in[False,True]:
     b=arm.pose.bones['NOFACE_THUMB_'+side+('_TIP'if tip else'')];b.rotation_euler.x=(.02 if tip else .015)+(.10 if label=='offer'and side=='R'else .035)*e;b.keyframe_insert('rotation_euler',frame=frame+1,group=b.name)
 arm.animation_data.action=actions['idle'];return actions

def texture_material(name,color,rough,cloth=False):
 if name=='NOFACE_CHARCOAL_WOVEN_CLOTH':color=(.020,.023,.029);rough=.91
 if name=='NOFACE_IVORY_PORCELAIN':color=(.76,.75,.70);rough=.47
 m=BASE_MATERIAL(name,color,rough,cloth);m.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=0
 if cloth:
  for n in m.node_tree.nodes:
   if n.type=='NORMAL_MAP':n.inputs['Strength'].default_value=.08
 return m

N.tube=tube;N.robe=robe;N.cowl_mask_surround=cowl;N.make_rig=rig;N.hands_and_sleeves=hands;N.animate=animate;N.texture_material=texture_material
if __name__=='__main__':
 if(OUT/'editable.blend').exists():raise RuntimeError('Use a new H revision; never overwrite an existing source')
 G.build();layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));layout['id']='parade-cast-h-'+args.batch;layout['characterAssetIds']=[layout['id']];layout['namedCharacterArt']['id']=layout['id']
 row=layout['characters'][0];row['art']['id']=layout['id'];row['specificRevision']='H: actual quiet wraith body sculpt with shallow emerging-arm channels, thin mask-to-cowl transition, continuous transported hand surfaces and 20 real finger/thumb joints; darker non-emissive body and seven native semantic clips/contact sockets retained.';row['remaining']=['Actual H front/side/back/face and offer-contact source review pending','Initial H pass; must be visually revised once before integration eligibility'];layout['reviewStatus']='H authored first pass, not integration eligible until actual source review and revision';layout['runtimeIntegrated']=False;layout['userApproved']=False;N.write(OUT/'layout.json',layout);print('H_NOFACE_SOURCE',layout['sourceSha256'],layout['runtimeSha256'],flush=True)
