"""Selective G Nyanko revision, preserving all seven semantic clips/food prop.

Original official maneki-neko illustration, not the separate Madara form:
low broad belly, short four paws, flat almond eyes, red collar/gold bell.
This writes a new G directory only and does not alter the frozen F source.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,sys,math
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--batch',default='forest-nyanko-01');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]]
spec=importlib.util.spec_from_file_location('_nyanko_native_source',ROOT/'tools/world-v1-build-nyanko-npc.py');N=importlib.util.module_from_spec(spec)
# Legacy tool has an unconditional footer. Read definitions only: importing it
# normally runs its F build before we can redirect OUT and violates freezing.
legacy=(ROOT/'tools/world-v1-build-nyanko-npc.py').read_text(encoding='utf-8');assert legacy.rstrip().endswith('if args.render_only:render()\nelse:build()');exec(compile(legacy.rsplit('if args.render_only:render()',1)[0],str(ROOT/'tools/world-v1-build-nyanko-npc.py'),'exec'),N.__dict__);sys.argv=saved
TARGET=ROOT/'assets/production/world-v1/cast-detail-g'/args.batch;N.OUT=TARGET
OLD={k:getattr(N,k)for k in['body','limbs_ears_tail','facial','create_paint']}
# Mutate in place: the original shape interpolator intentionally captures this
# profile. Head/contact/collar region remains fixed; only the low belly changes.
N.PROFILE[:]=[(.065,.090,-.10,.18),(.115,.235,-.10,.33),(.22,.325,-.10,.42),(.37,.345,-.075,.45),(.49,.30,-.025,.39),(.60,.245,.09,.29),(.66,.29,.20,.265),(.74,.32,.225,.24),(.82,.31,.23,.215),(.88,.26,.23,.17),(.93,.15,.23,.10),(.95,.025,.23,.02)]
def body(material):
 # The source's .14 lower boundary would clip the newly lowered abdomen;
 # make a fresh continuous surface at its new actual lower extent.
 rows=100;sides=128;v=[];f=[]
 for i in range(rows+1):
  z=.065+i*.885/rows;rx=N.smooth_profile(z,1);yc=N.smooth_profile(z,2);ry=N.smooth_profile(z,3)
  for j in range(sides+1):
   a=(j/sides-.5)*math.tau;cheek=.004*math.cos(a*5)*math.exp(-((z-.70)/.12)**2);v.append(((rx+cheek)*math.sin(a),yc+(ry+cheek)*math.cos(a),z))
 for i in range(rows):
  for j in range(sides):a=i*(sides+1)+j;f.append((a,a+1,a+sides+2,a+sides+1))
 f.extend([tuple(range(sides,-1,-1)),tuple(rows*(sides+1)+j for j in range(sides+1))]);obj=N.mesh('NYANKO_G_low_continuous_belly_neck_cheek_surface',v,f,material)
 for poly in obj.data.polygons:
  for loop in poly.loop_indices:
   p=obj.data.vertices[obj.data.loops[loop].vertex_index].co/N.S;rx=N.smooth_profile(p.z,1);yc=N.smooth_profile(p.z,2);ry=N.smooth_profile(p.z,3);a=math.atan2(p.x/max(.001,rx),(p.y-yc)/max(.001,ry));obj.data.uv_layers.active.data[loop].uv=(a/math.tau+.5,max(.001,(p.z-.14)/.81))
 mod=obj.modifiers.new('G retained smooth head-neck quadruped blend','ARMATURE');mod.object=N.ARM;obj.parent=N.CHAR;head=obj.vertex_groups.new(name='Head');spine=obj.vertex_groups.new(name='Spine')
 for vertex in obj.data.vertices:
  t=max(0,min(1,(vertex.co.z/N.S-.54)/.17));t=t*t*(3-2*t)
  if t:head.add([vertex.index],t,'REPLACE')
  if t<1:spine.add([vertex.index],1-t,'REPLACE')

def limbs_ears_tail(m):
 OLD['limbs_ears_tail'](m)
 # Close, locally sculpted paw toes and pads do not move the original paw
 # joints or contact envelopes. Ears receive rounded real edge thickness.
 for side,x in[('L',.18),('R',-.18)]:
  for end,y in[('Front',.25),('Back',-.35)]:
   for j in[-1,0,1]:
    xx=x+j*.033;ps=[(xx,y+.126,.066),(xx,y+.143,.050),(xx,y+.151,.029)]
    N.arc('NYANKO_G_fine_paw_toe_crease_'+end+side+str(j),ps,.0015,m['pink'],end+'Paw_'+side,8)
   pad=N.ellipsoid('NYANKO_G_paw_pad_'+end+side,(x,y+.060,.010),(.039,.045,.004),m['pink'],28,16);N.bind(pad,end+'Paw_'+side)
  ear=bpy.data.objects['NYANKO_'+side+'_thick_ear'];bevel=ear.modifiers.new('G rolled fleshy ear edges','BEVEL');bevel.width=.0035*N.S;bevel.segments=3;bpy.context.view_layer.objects.active=ear;bpy.ops.object.modifier_move_up(modifier=bevel.name);bpy.ops.object.modifier_apply(modifier=bevel.name)

def facial(m):
 OLD['facial'](m)
 # Fine paired muzzle lobes and a woven collar. Keep the native mouth
 # location unchanged for the actual treat approach/chewing animation.
 for sign in[-1,1]:
  for j in range(3):
   x=sign*(.039+j*.018);z=.704-.004*j;y=N.face_y(x,z)+.0015;N.arc('NYANKO_G_muzzle_small_follicle_'+str(sign)+str(j),[(x-.001,y,z),(x+.001,y+.001,z)],.0010,m['ink'],'Head',6)
 for j in range(48):
  a=j*math.tau/48;ps=[((.247+.0015)*math.sin(a-.008),.09+(.292+.0015)*math.cos(a-.008),.589),((.247+.002)*math.sin(a+.008),.09+(.292+.002)*math.cos(a+.008),.596)];N.arc('NYANKO_G_woven_collar_crossing_'+str(j),ps,.0012,m['pink'],'Spine',6)

def create_paint():
 base,normal,rough=OLD['create_paint']();size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size)
 grain=np.ones((size,size,4),np.float32);grain[:,:,0]=.5+.012*np.sin(u*math.tau*211+.24*np.sin(v*math.tau*17));grain[:,:,1]=.5+.010*np.cos(v*math.tau*197);grain[:,:,2]=1
 new_normal=N.packed('NYANKO_G_short_fine_coat_tangent_normal',grain,True);roughness=np.ones_like(grain);roughness[:,:,:3]=(.79+.025*np.sin(u*math.tau*17)*np.cos(v*math.tau*19))[:,:,None];new_rough=N.packed('NYANKO_G_fine_coat_roughness',roughness,True);return base,new_normal,new_rough

N.body=body;N.limbs_ears_tail=limbs_ears_tail;N.facial=facial;N.create_paint=create_paint
def build():
 if(TARGET/'editable.blend').exists():raise RuntimeError('Use a new G revision, never overwrite source')
 N.build();art=json.loads((TARGET/'layout.json').read_text(encoding='utf-8'));art['id']='parade-cast-g-'+args.batch;art['sourceWork']='夏目友人帐'
 row={**art,'id':'nyanko','source':'夏目友人帐','art':art,'region':'forest','locomotion':'land','rig':'NYANKO_QUADRUPED_RIG','matchingFeatures':['Short broad maneki-neko belly','Original orange/gray forehead markings and narrow eyes','Red collar/gold bell','Low four paws with native articulated steps'],'referenceImages':[N.REFERENCE],'specificRevision':'New wide low abdominal/neck topology with original head, collar, treat contact and all seven performances retained; actual paw pads/toe creases, rounded ear thickness, fine collar weave and 1024 coat normal/roughness.','visualReviewed':False,'userApproved':False,'remaining':['Actual multi-angle source comparison pending','Stylised fan reconstruction, not accepted as final original-character likeness']}
 layout={'schemaVersion':1,'id':art['id'],'source':art['source'],'sourceSha256':art['sourceSha256'],'runtime':art['runtime'],'runtimeSha256':art['runtimeSha256'],'characterAssetIds':[art['id']],'characters':[row],'namedCharacterArt':art,'modelOnly':True,'requiresOriginalServiceDefinition':True,'runtimeIntegrated':False,'userApproved':False,'reviewStatus':'G selective original Nyanko source; actual review pending'};N.write(TARGET/'layout.json',layout);print('G_NYANKO_SOURCE_COMPLETE',json.dumps({'triangles':art['triangles'],'clips':len(art['clips']),'sourceSha256':art['sourceSha256'],'runtimeSha256':art['runtimeSha256']}),flush=True)
if __name__=='__main__':build()
