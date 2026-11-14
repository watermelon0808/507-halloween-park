"""No-Face G source revision; preserves every original interaction contract.

Original character/source files stay read-only. The new mantle, painted convex
porcelain, aperture occlusion and articulated fingers are authored here.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys,hashlib
import numpy as np
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--batch',default='forest-noface-01');P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved_argv=sys.argv;sys.argv=[sys.argv[0]]
spec=importlib.util.spec_from_file_location('_noface_semantic_source',ROOT/'tools/world-v1-build-noface-npc.py');N=importlib.util.module_from_spec(spec);spec.loader.exec_module(N);sys.argv=saved_argv
TARGET=ROOT/'assets/production/world-v1/cast-detail-g'/args.batch;N.OUT=TARGET;TAU=math.tau;FPS=30
ORIGINAL={k:getattr(N,k)for k in['make_rig','make_mask','animate','texture_material','cowl_mask_surround']}

def robe(material,rig):
 profile=[(0,.455,.28),(.08,.50,.31),(.28,.515,.34),(.55,.49,.34),(.82,.45,.32),(1.08,.39,.30),(1.30,.345,.28),(1.53,.32,.27),(1.74,.32,.285),(1.96,.30,.275),(2.13,.23,.23),(2.25,.13,.15),(2.30,.015,.025)]
 verts=[];faces=[];uv=[];weights=[];rows=112;sides=112
 def sample(z,k):
  # Continuous knot tangents avoid the visibly terraced back/top silhouette
  # produced by a zero-tangent smoothstep on each individual profile span.
  at=next((i for i in range(len(profile)-1)if profile[i][0]<=z<=profile[i+1][0]),len(profile)-2);a,b=profile[at],profile[at+1];u=(z-a[0])/(b[0]-a[0]);span=b[0]-a[0];prev=profile[max(0,at-1)];after=profile[min(len(profile)-1,at+2)];m0=(b[k]-prev[k])/(b[0]-prev[0]);m1=(after[k]-a[k])/(after[0]-a[0]);return(2*u**3-3*u*u+1)*a[k]+(u**3-2*u*u+u)*span*m0+(-2*u**3+3*u*u)*b[k]+(u**3-u*u)*span*m1
 for i in range(rows+1):
  z=i/rows*2.30
  for j in range(sides):
   a=j/sides*TAU;flow=(.021*math.cos(a*7+.65*z)+.010*math.cos(a*11-z*1.5))*max(.10,1-z/2.5);gather=.005*math.sin(a*17+z*3)*math.exp(-((z-.35)/.30)**2);x=(sample(z,1)+flow+gather)*math.cos(a);y=(sample(z,2)+flow+gather)*math.sin(a)-.028*math.sin(z*1.8);hem=.012*(1-math.cos(a*6))*math.exp(-z/.045);verts.append((x,y,z+hem));uv.append((j/sides,z/2.3))
   if z<.9:
    direction='L'if math.cos(a)>.65 else'R'if math.cos(a)<-.65 else'F'if math.sin(a)>0 else'B';w=.82*(1-z/.95)**1.15;weights.append({'ROOT':1-w,'CLOTH_'+direction:w})
   elif z<1.55:w=min(.88,(z-.8)/.65);weights.append({'ROOT':1-w,'SPINE':w})
   else:w=min(1,(z-1.55)/.28);weights.append({'SPINE':1-w,'HEAD':w})
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);obj=N.mesh('NOFACE_G_SCULPTED_ROLLED_MANTLE',verts,faces,material,uv,weights,rig);obj['G_specificRevision']='Continuous cross-sectioned lower drape, localized mantle gathers and variable hem; original four-way cloth weights and semantic timings retained.';return obj

def cowl_mask_surround(material,rig):
 obj=ORIGINAL['cowl_mask_surround'](material,rig)
 # The old surround's last ring extended through the far side of the narrow
 # crown and remained visible as a jagged ridge in source back/side views.
 # Its termination now lies inside the actual robe volume, while the full
 # rolled porcelain-facing lip and transition remain three-dimensional.
 for vertex in obj.data.vertices:
  ring=vertex.index//96
  if ring==5:vertex.co.y=0
  elif ring==4:vertex.co.y*=.55
 return obj

def make_rig(root):
 rig=ORIGINAL['make_rig'](root);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for side,sign in[('R',-1),('L',1)]:
  for j in range(4):
   x=sign*.30+(j-1.5)*.025;length=.105+(.025 if j in[1,2]else 0);base=(x,.23,.98);joint=(x,.28+length*.35,.974);tip=(x,.26+length,.955);name='NOFACE_FINGER_'+side+'_'+str(j)
   for key,h,t,parent in[(name,base,joint,'NOFACE_HAND_'+side),(name+'_TIP',joint,tip,name)]:b=rig.data.edit_bones.new(key);b.head=h;b.tail=t;b.parent=rig.data.edit_bones[parent]
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 mouth=N.empty('NOFACE_MOUTH_SOCKET');mouth.parent=rig;mouth.parent_type='BONE';mouth.parent_bone='NOFACE_HEAD';bpy.context.view_layer.update();mouth.matrix_world=Matrix.Translation((0,N.face_y(0,1.535),1.535))
 return rig

def paint_mask(material,rig):
 white=ORIGINAL['make_mask'](material,bpy.data.materials['NOFACE_MUTED_LAVENDER_MARKINGS'],bpy.data.materials['NOFACE_SHADOW_HANDS_AND_CAVITIES'],rig)
 # Markings are original painted pixels in the mask's own UVs; raised polygon
 # cards cut through this convex surface in older revisions.
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);xx=(u*2-1)*N.MASK_RX;zz=N.MASK_Z+(v*2-1)*N.MASK_RZ;rgba=np.ones((size,size,4),np.float32);rgba[:,:,:3]=(.83,.81,.755)
 def polygon(points):
  inside=np.zeros(xx.shape,bool)
  for (x1,z1),(x2,z2)in zip(points,[*points[1:],points[0]]):inside^=((z1>zz)!=(z2>zz))&(xx<(x2-x1)*(zz-z1)/(z2-z1+1e-15)+x1)
  return inside
 paint_names=[]
 for obj in list(bpy.context.scene.objects):
  if obj.type=='MESH'and any(key in obj.name for key in['NOFACE_UPPER_LAVENDER_TEAR_','NOFACE_LOWER_LAVENDER_TEAR_','NOFACE_SMALL_UNDEREYE_LINE_','NOFACE_SMALL_CHIN_LINE']):
   points=[(p.co.x,p.co.z)for p in obj.data.vertices];color=(.18,.135,.24)if'LAVENDER'in obj.name or'CHIN'in obj.name else(.065,.071,.082);rgba[polygon(points),:3]=color;paint_names.append(obj.name);bpy.data.objects.remove(obj,do_unlink=True)
 grain=.99+.004*np.sin(u*TAU*127)*np.sin(v*TAU*151);rgba[:,:,:3]*=grain[:,:,None];image=N.image('NOFACE_G_ORIGINAL_PAINTED_PORCELAIN',rgba);node=next(n for n in material.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'));node.image=image
 bevel=white.modifiers.new('G softly rounded physical porcelain aperture lips','BEVEL');bevel.width=.0018;bevel.segments=3;bevel.limit_method='ANGLE';bevel.angle_limit=.45;bpy.context.view_layer.objects.active=white;bpy.ops.object.modifier_move_up(modifier=bevel.name);bpy.ops.object.modifier_apply(modifier=bevel.name)
 # Analytic cavity occlusion is tied to the real aperture geometry. It is
 # explicitly not claimed to be a whole-scene light-transport bake.
 ao=np.ones_like(rgba)
 for cx,cz,rx,rz in[(-.107,1.943,.049,.025),(.107,1.943,.049,.025),(0,1.535,.070,.025)]:
  distance=np.sqrt(((xx-cx)/rx)**2+((zz-cz)/rz)**2);shade=1-.20*np.exp(-((distance-1)/.18)**2);ao[:,:,:3]*=shade[:,:,None]
 occ=N.image('NOFACE_G_APERTURE_CAVITY_OCCLUSION',ao,'Non-Color');tree=material.node_tree;tex=tree.nodes.new('ShaderNodeTexImage');tex.image=occ;group=bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree');group.interface.new_socket(name='Occlusion',in_out='INPUT',socket_type='NodeSocketFloat');out=tree.nodes.new('ShaderNodeGroup');out.node_tree=group;tree.links.new(tex.outputs['Color'],out.inputs['Occlusion']);white['G_paintReconstruction']='; '.join(paint_names)
 return white

def hands_and_sleeves(robe_mat,skin_mat,rig):
 # Preserve the original contact envelope and palm/socket positions.
 saved_hands(robe_mat,skin_mat,rig)
 for side in['R','L']:
  for j in range(4):
   obj=bpy.data.objects['NOFACE_FINGER_'+side+'_'+str(j)];obj.vertex_groups.clear();g1=obj.vertex_groups.new(name='NOFACE_FINGER_'+side+'_'+str(j));g2=obj.vertex_groups.new(name=g1.name+'_TIP');length=.105+(.025 if j in[1,2]else 0)
   for p in obj.data.vertices:t=max(0,min(1,(p.co.y-.27)/max(.01,length*.7)));g1.add([p.index],1-t,'REPLACE');g2.add([p.index],t,'REPLACE')

def animate(rig):
 actions=ORIGINAL['animate'](rig)
 for label,action in actions.items():
  rig.animation_data.action=action
  for frame in range(round(N.CLIPS[label]*FPS)+1):
   u=frame/(N.CLIPS[label]*FPS);envelope=math.sin(math.pi*u)**2
   for side in['R','L']:
    for j in range(4):
     for tip in[False,True]:
      bone=rig.pose.bones['NOFACE_FINGER_'+side+'_'+str(j)+('_TIP'if tip else'')];bone.rotation_mode='XYZ';bone.rotation_euler.x=(.055 if tip else.025)+(.085 if label=='offer'and side=='R'else.025)*envelope;bone.keyframe_insert('rotation_euler',frame=frame+1,group=bone.name)
 rig.animation_data.action=actions['idle'];return actions

saved_hands=N.hands_and_sleeves;N.robe=robe;N.cowl_mask_surround=cowl_mask_surround;N.make_rig=make_rig;N.hands_and_sleeves=hands_and_sleeves;N.animate=animate
N.make_mask=lambda material,marks,skin,rig:paint_mask(material,rig)

def build():
 if(TARGET/'editable.blend').exists():raise RuntimeError('Keep G source revisions; use another batch id')
 N.build();original=json.loads((TARGET/'layout.json').read_text(encoding='utf-8'));original['source']=(TARGET/'editable.blend').relative_to(ROOT).as_posix();original['runtime']=(TARGET/'character.glb').relative_to(ROOT).as_posix();original['id']='parade-cast-g-'+args.batch;original['mouthSocket']='NOFACE_MOUTH_SOCKET';original['userApproved']=False
 rig=next(o for o in bpy.data.objects[original['characterRoot']].children_recursive if o.type=='ARMATURE');row={**original,'id':'noface','sourceWork':'千与千寻','region':'anime','locomotion':'land','rig':rig.name,'matchingFeatures':['Actual pierced convex porcelain mask','Original painted lavender tear markings','Long black four-way skinned mantle','Emerging articulated hands and physical ticket'],'referenceImages':['https://www.ghibli.jp/gallery/chihiro042.jpg'],'visualReviewed':False,'specificRevision':'New mantle cross sections, painted conformal mask rather than protruding glyph cards, selectively bevelled aperture edges with actual occlusion channel, 16 new deform finger bones. All seven original semantics, ticket prop and hand/head sockets retained.','remaining':['Multi-angle source review pending','Final original-film likeness and integrated offer contact still require review']}
 original['textureStats']={'originalAuthoredImages':len([im for im in bpy.data.images if im.type!='RENDER_RESULT']),'maximumSize':max(max(im.size)for im in bpy.data.images if im.type!='RENDER_RESULT'),'albedoRoughnessNormal':True,'analyticalMaskCavityAO':True};row['source']='千与千寻';row['art']=original;row['textureStats']=original['textureStats']
 layout={'schemaVersion':1,'id':original['id'],'source':original['source'],'sourceSha256':original['sourceSha256'],'runtime':original['runtime'],'runtimeSha256':original['runtimeSha256'],'characterAssetIds':[original['id']],'characters':[row],'namedCharacterArt':original,'modelOnly':True,'requiresOriginalServiceDefinition':True,'preservesOriginalServiceDefinition':'Use existing home/path/dialogue/quest definition unchanged; this file only replaces model/art.','runtimeIntegrated':False,'userApproved':False,'reviewStatus':'G original semantic NPC source revision; actual multi-angle review pending'}
 (TARGET/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('G_NOFACE_COMPLETE',json.dumps({'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'clips':len(row['clips'])}),flush=True)

if __name__=='__main__':
 if args.render_only:raise RuntimeError('Use the independent G source review renderer after CPU contract verification')
 else:build()
