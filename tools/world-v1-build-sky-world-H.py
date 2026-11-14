"""Independent H floating geology and air-port skyline; never writes legacy assets."""
from pathlib import Path
import bpy,bmesh,argparse,json,hashlib,math,random,sys,re
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/sky-world-H-01';TAU=math.tau
p=argparse.ArgumentParser();p.add_argument('--revision',default='01');p.add_argument('--render-only',action='store_true');p.add_argument('--gpu',action='store_true');p.add_argument('--views',default='far-day,far-night,near-day,near-night,ground-day,ground-night');p.add_argument('--max-seconds',type=float,default=0);args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
OUT=ROOT/('assets/production/world-v1/sky-world-H-'+args.revision)
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
ROOTS={};M={};PARTS=[];EXTRA=[];BOTTOM=[];BOTTOMF=[];RNG=random.Random(41014)
def node(name,parent=None):
 o=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(o);o.parent=parent;return o

def mesh(name,verts,faces,mat='rock',parent='island',smooth=False):
 d=bpy.data.meshes.new(name);d.from_pydata(verts,[],faces);d.update();o=bpy.data.objects.new(name,d);bpy.context.scene.collection.objects.link(o);o.parent=ROOTS[parent]if isinstance(parent,str)else parent;o['authoring']='Blender';o['w1_role']='environment';o['runtime_camera_occluder']=True
 if isinstance(mat,str):d.materials.append(M[mat])
 else:d.materials.append(mat)
 bm=bmesh.new();bm.from_mesh(d)
 if bm.faces:bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(d)
 bm.free()
 uv=d.uv_layers.new(name='H_metre_scaled_PBR')
 for poly in d.polygons:
  poly.use_smooth=smooth;axis=max(range(3),key=lambda k:abs(poly.normal[k]));axes=[k for k in range(3)if k!=axis]
  for li in poly.loop_indices:
   c=d.vertices[d.loops[li].vertex_index].co;uv.data[li].uv=(c[axes[0]]/5,c[axes[1]]/5)
 PARTS.append(o);return o

def box(name,p,size,mat='stone',parent='landmark',bevel=.08,collider=False):
 x,n,h=p;a,b,c=[v/2 for v in size];v=[(x+sx*a,n+sn*b,h+sh*c)for sx,sn,sh in[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]];o=mesh(name,v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,parent)
 if bevel:m=o.modifiers.new('Physical edge bevel','BEVEL');m.width=bevel;m.segments=2;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=m.name)
 if collider:EXTRA.append({'id':'H:'+name,'nativeBounds':{'minX':x-a,'maxX':x+a,'minN':n-b,'maxN':n+b,'minH':h-c,'maxH':h+c},'gameBounds':{'minX':x-a,'maxX':x+a,'minY':h-c,'maxY':h+c,'minZ':-n-b,'maxZ':-n+b}})
 return o

def tube(name,points,radius,mat='metal',parent='landmark',sides=10):
 pts=[Vector(p)for p in points];rs=[radius]*len(pts)if isinstance(radius,(int,float))else radius;v=[];f=[]
 for i,p in enumerate(pts):
  axis=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized();q=axis.cross(Vector((0,0,1))if abs(axis.z)<.9 else Vector((0,1,0))).normalized();r=axis.cross(q)
  for j in range(sides):v.append(p+rs[i]*(q*math.cos(j/sides*TAU)+r*math.sin(j/sides*TAU)))
 for i in range(len(pts)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple((len(pts)-1)*sides+j for j in range(sides))]);return mesh(name,v,f,mat,parent,True)

def lathe(name,p,profiles,mat='metal',parent='landmark',sides=32):
 x,n,h=p;v=[(x+r*math.cos(j/sides*TAU),n+r*math.sin(j/sides*TAU),h+z)for r,z in profiles for j in range(sides)];f=[]
 for i in range(len(profiles)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple((len(profiles)-1)*sides+j for j in range(sides))]);return mesh(name,v,f,mat,parent)

def image(name,pixels,space):
 n=pixels.shape[0];im=bpy.data.images.new(name,width=n,height=n,alpha=True);im.colorspace_settings.name=space;im.pixels.foreach_set(pixels.astype(np.float32).ravel());im.filepath_raw=str(OUT/'textures'/(name+'.png'));im.file_format='PNG';im.save();im.pack();return im

def photographed_rock(name,tint):
 m=bpy.data.materials.new('H_'+name);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');directory=ROOT/'assets/production/seven-zones-v3/materials/rock_boulder_dry/game_512'
 for file,socket,space in[('Diffuse.png','Base Color','sRGB'),('Rough.png','Roughness','Non-Color'),('nor_gl.png','Normal','Non-Color')]:
  im=bpy.data.images.load(str(directory/file),check_existing=True);im.colorspace_settings.name=space;im.pack()
  if socket=='Base Color':
   n=im.size[0];pixels=np.array(im.pixels[:],np.float32).reshape(n,n,4);pixels[:,:,:3]*=np.array(tint);im=image(name+'_retained_CC0_color',pixels,'sRGB')
  nd=m.node_tree.nodes.new('ShaderNodeTexImage');nd.image=im
  if socket=='Normal':normal=m.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.65;m.node_tree.links.new(nd.outputs['Color'],normal.inputs['Color']);m.node_tree.links.new(normal.outputs[0],bs.inputs['Normal'])
  else:m.node_tree.links.new(nd.outputs['Color'],bs.inputs[socket])
 return m

def retained_building_pbr(key):
 m=bpy.data.materials.new('H_retained_'+key+'_photographic_PBR');m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');directory=ROOT/'assets/production/entrance-lake-v2/textures'
 for file,socket,space in[(directory/'baked'/(key+'-basecolor.png'),'Base Color','sRGB'),(directory/(key+'-roughness.jpg'),'Roughness','Non-Color'),(directory/(key+'-normal.jpg'),'Normal','Non-Color')]:
  im=bpy.data.images.load(str(file),check_existing=True);im.colorspace_settings.name=space;im.pack();nd=m.node_tree.nodes.new('ShaderNodeTexImage');nd.image=im
  if socket=='Normal':normal=m.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.6;m.node_tree.links.new(nd.outputs['Color'],normal.inputs['Color']);m.node_tree.links.new(normal.outputs[0],bs.inputs[socket])
  else:m.node_tree.links.new(nd.outputs['Color'],bs.inputs[socket])
 return m

def material(name,rgb,rough=.8,metal=0,emission=0,pattern='mineral'):
 m=bpy.data.materials.new('H_'+name);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
 n=1024;yy,xx=np.mgrid[0:n,0:n]/n;grain=np.random.default_rng(sum(map(ord,name))).normal(0,.025,(n,n));h=.2*np.sin(TAU*(yy*13+.06*np.sin(xx*TAU*3)))+.08*np.sin(TAU*(xx*37+yy*11))+grain;shade=np.clip(.93+.16*h,.65,1.12);a=np.ones((n,n,4),np.float32);a[:,:,:3]=np.array(rgb)[None,None,:]*shade[:,:,None]
 albedo=image(name+'_basecolor',a,'sRGB');a[:,:,:3]=np.clip(rough+.13*h[:,:,None],.06,1);roughmap=image(name+'_roughness',a,'Non-Color');dy,dx=np.gradient(h);a[:,:,:3]=np.stack([.5-dx*2,.5-dy*2,np.ones_like(xx)],axis=-1);normal=image(name+'_normal',a,'Non-Color')
 for im,socket in[(albedo,'Base Color'),(roughmap,'Roughness'),(normal,'Normal')]:
  t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=im
  if socket=='Normal':q=m.node_tree.nodes.new('ShaderNodeNormalMap');q.inputs['Strength'].default_value=.45;m.node_tree.links.new(t.outputs['Color'],q.inputs['Color']);m.node_tree.links.new(q.outputs['Normal'],bs.inputs[socket])
  else:m.node_tree.links.new(t.outputs['Color'],bs.inputs[socket])
 if emission:bs.inputs['Emission Color'].default_value=(*rgb,1);bs.inputs['Emission Strength'].default_value=emission
 m.diffuse_color=(*rgb,1);return m

def ground_finish(floor):
 m=material('wind_worn_inlaid_cloud_paving',(.31,.36,.38),.86)
 nodes=m.node_tree.nodes;bs=nodes.get('Principled BSDF');tex=next(n for n in nodes if n.type=='TEX_IMAGE'and'basecolor'in n.image.name);im=tex.image;n=im.size[0];yy,xx=np.mgrid[0:n,0:n]/n;row=np.floor(yy*5);u=(xx*4+(row%2)*.5)%1;v=(yy*5)%1;edge=np.minimum(np.minimum(u,1-u),np.minimum(v,1-v));joint=edge<.014;weather=.86+.12*np.sin(xx*27+yy*13)+.05*np.cos(xx*59-yy*21);col=np.ones((n,n,4),np.float32);col[:,:,:3]=np.array((.31,.36,.38))[None,None,:]*weather[:,:,None];col[:,:,:3][joint]=(.075,.105,.115);im.pixels.foreach_set(col.ravel())
 if im.packed_file:im.unpack(method='REMOVE')
 im.save();im.pack()
 # Real shallow bevel normal and rough grout use the same stone-joint layout.
 h=np.clip((edge-.012)/.035,0,1);dy,dx=np.gradient(h);normal=next(nd.image for nd in nodes if nd.type=='TEX_IMAGE'and'normal'in nd.image.name);rr=np.ones((n,n,4),np.float32);rr[:,:,:3]=np.stack([.5-dx*2,.5-dy*2,np.ones_like(h)],axis=-1);normal.pixels.foreach_set(rr.ravel())
 if normal.packed_file:normal.unpack(method='REMOVE')
 normal.save();normal.pack()
 # A new datablock avoids the packed-image cache retaining the old pre-inlay
 # procedural pixels when the scene is re-opened or glTF is exported.
 tex.image=image('wind_worn_inlay_rebaked_basecolor',col,'sRGB')
 next(nd for nd in nodes if nd.type=='TEX_IMAGE'and'normal'in nd.image.name).image=image('wind_worn_inlay_rebaked_normal',rr,'Non-Color')
 attr=floor.data.color_attributes.new(name='H_climate_tint',type='FLOAT_COLOR',domain='CORNER');floor.data.color_attributes.active_color=attr
 path=[(100,820),(59,792),(22,770),(-25,780),(-25,799)]
 def distance(x,n):
  best=10000
  for(a,b),(c,d)in zip(path,path[1:]):
   t=max(0,min(1,((x-a)*(c-a)+(n-b)*(d-b))/((c-a)**2+(d-b)**2)));best=min(best,math.hypot(x-a-t*(c-a),n-b-t*(d-b)))
  return best
 for poly in floor.data.polygons:
  for li in poly.loop_indices:
   point=floor.matrix_world@floor.data.vertices[floor.data.loops[li].vertex_index].co;x,n=point.x,point.y;d=distance(x,n);patch=(math.sin(x*.055+math.sin(n*.027)*1.5)+.6*math.cos(n*.063-x*.019))*.5
   moss=max(0,min(.7,(d-6)/28))*max(0,min(1,patch+.55));rim=max(0,min(.25,(math.hypot((x-100)/170,(n-820)/102.5)-.74)*1.5));factor=1-.18*math.sin(x*.022+n*.033)**2
   attr.data[li].color=((1-.47*moss)*factor,(1-.25*moss)*factor,(1-.56*moss-rim)*factor,1)
 vc=nodes.new('ShaderNodeVertexColor');vc.layer_name=attr.name;mix=nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;m.node_tree.links.new(tex.outputs['Color'],mix.inputs[1]);m.node_tree.links.new(vc.outputs['Color'],mix.inputs[2]);m.node_tree.links.new(mix.outputs[0],bs.inputs['Base Color'])
 floor.data.materials.clear();floor.data.materials.append(m);uv=floor.data.uv_layers.active
 for loop in floor.data.loops:
  q=floor.matrix_world@floor.data.vertices[loop.vertex_index].co;uv.data[loop.index].uv=(q.x/4.8,q.y/4.8)

def landing_furniture():
 points=[(88,812),(72,801),(57,790),(40,779),(21,771),(-1,775),(-23,780)];sides={-1:[],1:[]}
 for i,(x,n)in enumerate(points):
  a=points[max(0,i-1)];b=points[min(len(points)-1,i+1)];d=Vector((b[0]-a[0],b[1]-a[1],0)).normalized();normal=Vector((-d.y,d.x,0))
  for side in[-1,1]:
   p=Vector((x,n,100))+normal*(side*4.8);sides[side].append(tuple(p+Vector((0,0,1.1))));box('H landing mooring stone '+str(i)+str(side),tuple(p+Vector((0,0,.55))),(.65,.65,1.1),'stone','island',.07,True)
   lathe('H metre-scale mooring cap '+str(i)+str(side),tuple(p+Vector((0,0,1.1))),[(.39,0),(.39,.10),(.12,.18)],'metal','island',16)
  if i in[1,3,5]:
   p=Vector((x,n,100))+normal*7.5;tube('H forked air route beacon '+str(i),[tuple(p),tuple(p+Vector((0,0,2.65))),tuple(p+normal*.8+Vector((0,0,3.35)))],[.12,.09,.025],'metal','island');tube('H second fork of beacon '+str(i),[tuple(p+Vector((0,0,2.2))),tuple(p-normal*.7+Vector((0,0,3.15)))],[.085,.02],'metal','island')
 for side,line in sides.items():
  for i,(a,b)in enumerate(zip(line,line[1:])):
   p=Vector(a);q=Vector(b);tube('H grounded harbor sagging rope '+str(side)+str(i),[tuple(p.lerp(q,t)+Vector((0,0,-.24*math.sin(t*math.pi))))for t in[j/12 for j in range(13)]],.037,'metal','island',8)
 for side in[-1,1]:
  y=780+side*6
  for x in[-40,-36,-32]:
   for xx in[x-1.5,x+1.5]:box('H open stone rail upright '+str(side)+str(xx),(xx,y,100.5),(.23,.42,1.0),'stone','island',.035,True)
   box('H open stone rail handrest '+str(side)+str(x),(x,y,101.04),(3.3,.53,.20),'stone','island',.035,True)

def oldbottom(x,n):
 r=math.hypot((x-100)/170,(n-820)/102.5)
 if r>1.000001:return None
 r=min(1,r)
 profile=[[0,-43],[.13,-38],[.32,-31],[.62,-18],[.87,-7],[1,-.5]]
 for(a,h),(b,k)in zip(profile,profile[1:]):
  if r<=b:return 100+h+(k-h)*(r-a)/(b-a)
 return 99.5

def bottom(x,n):
 old=oldbottom(x,n)
 if old is None:return None
 r=min(1,math.hypot((x-100)/170,(n-820)/102.5));a=math.atan2((n-820)/102.5,(x-100)/170)
 ridges=0
 for cx,cn,sx,sn,depth in[(-4,803,44,29,39),(109,850,39,34,28),(218,802,27,26,32)]:ridges+=depth*math.exp(-(((x-cx)/sx)**2+((n-cn)/sn)**2)*.7)
 fractures=(2.1+2.0*math.sin(a*7+r*8)**2+.8*math.sin(a*19-r*14)**2)*math.sin(math.pi*r)**.38
 return max(28,old-(ridges+fractures)*min(1,(1-r)*12))

def geology(floor):
 floorTree=BVHTree.FromObject(floor,bpy.context.evaluated_depsgraph_get());nr=30;ns=192
 BOTTOM.append((100,820,bottom(100,820)))
 for i in range(1,nr+1):
  r=i/nr
  for j in range(ns):a=j/ns*TAU;x=100+170*r*math.cos(a);n=820+102.5*r*math.sin(a);BOTTOM.append((x,n,bottom(x,n)))
 for j in range(ns):BOTTOMF.append((0,1+(j+1)%ns,1+j))
 for i in range(1,nr):
  a=1+(i-1)*ns;b=1+i*ns
  for j in range(ns):k=(j+1)%ns;BOTTOMF.extend([(a+j,a+k,b+k),(a+j,b+k,b+j)])
 v=list(BOTTOM);f=list(BOTTOMF);off=len(v)
 for x,n,z in BOTTOM:
  hit,_,_,_=floorTree.ray_cast(Vector((x,n,300)),Vector((0,0,-1)),250);v.append((x,n,hit.z-.20 if hit is not None else 99.8))
 f.extend(tuple(off+k for k in reversed(tri))for tri in BOTTOMF)
 for j in range(ns):a=1+(nr-1)*ns+j;b=1+(nr-1)*ns+(j+1)%ns;f.append((a,b,b+off,a+off))
 body=mesh('H three offset suspended mountain ridges',v,f,'rock')
 # Material bands follow large geological fracture planes, not random checker faces.
 body.data.materials.append(M['fracture']);body.data.materials.append(M['mineral'])
 for face in body.data.polygons:
  p=face.center;face.material_index=1 if face.normal.x>.68 and math.sin(p.y*.037+p.z*.063)>.2 else 2 if face.normal.z<-.3 and math.sin(p.x*.06+p.y*.04)>.93 else 0
 # Broad splintering outcrops interrupt the old perfectly flat upper rim.
 for index,(x,n,rx,rn,high)in enumerate([(-7,740,18,10,128),(104,727,22,8,110),(218,753,17,10,132),(-51,849,8,11,118),(213,884,14,9,121),(164,899,14,9,146)]):
  prism('H heaved rim fracture '+str(index),(x,n,96),(rx,rn),high-96,14,index+120,upper=True)
 # Hanging prismatic clusters vary in length and direction; broad rooted masses,
 # limited in count, replace the old 134 same-scale pasted boulders.
 for index,(x,n,rx,rn,length)in enumerate([(-11,797,15,10,18),(14,817,12,8,20),(97,839,13,9,20),(123,866,9,7,15),(211,806,10,8,15),(232,790,9,7,13)]):
  base=bottom(x,n)+length*.65;prism('H fractured hanging buttress '+str(index),(x,n,base),(rx,rn),length,12,index+330,upper=False)
 # Crystals use physical facets; sparse luminous seams live under the night root.
 for index in range(15):
  a=(index+.3)/15*TAU;r=.45+.35*(index%3)/2;x=100+170*r*math.cos(a);n=820+102.5*r*math.sin(a);z=bottom(x,n)+1.8
  prism('H suspended clear quartz '+str(index),(x,n,z),(1.0+index%3*.45,.9),4+index%4,6,index+900,upper=False,mat='crystal')
  tube('H restrained crystal seam '+str(index),[(x,n,z),(x+.25,n,z-3-index%4)],.045,'glow','night',6)
 return body

def prism(name,p,radii,height,sides,seed,upper=False,mat='rock'):
 rand=random.Random(seed);x,n,z=p;rx,rn=radii;v=[];f=[];profiles=[(1,0),(.91,.23),(.75,.69),(.28,1)]if upper else[(1,0),(.84,-.35),(.47,-.82),(.06,-1)]
 for ring,(r,t)in enumerate(profiles):
  for j in range(sides):a=j/sides*TAU+.07*math.sin(j*2+ring);k=.85+rand.random()*.3;v.append((x+rx*r*math.cos(a)*k+height*t*.08,n+rn*r*math.sin(a)*k,z+height*t+rand.uniform(-.25,.25)))
 for i in range(len(profiles)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple((len(profiles)-1)*sides+j for j in range(sides))]);return mesh(name,v,f,mat)

def water():
 # Visible raised reservoirs make the overflow physically credible, rather than
 # flowing uphill out of the existing basin (whose water lies two metres lower).
 for index,(x,n,dx,dn)in enumerate([(-30,766,-.62,-.78),(239,786,.85,-.53)]):
  box('H overflow cistern bed '+str(index),(x,n,100.4),(6,8,.8),'stone','island',.10,True)
  for side in[-1,1]:box('H cistern sidewall '+str(index)+str(side),(x+side*3.1,n,100.9),(.35,8,1.2),'stone','island',.06,True)
  v=[];f=[];rows=32;cols=8;length=50 if index==0 else 43
  for i in range(rows+1):
   t=i/rows;cx=x+dx*(4+9*t*t);cn=n+dn*(4+9*t*t);h=101-length*t
   for j in range(cols+1):u=j/cols*2-1;v.append((cx+u*2.3,cn+.18*math.sin(t*TAU*5+u*3),h+.16*math.sin(u*6+t*25)))
  for i in range(rows):
   for j in range(cols):a=i*(cols+1)+j;f.append((a,a+1,a+cols+2,a+cols+1))
  o=mesh('H hanging waterfall curtain '+str(index),v,f,'water');o['engine_effect']='scroll UV down curtain; no animation claimed in static GLB';o['runtime_camera_occluder']=False
  for j in range(5):tube('H waterfall braided foam '+str(index)+str(j),[(x+(j-2)*.8+dx*(4+9*(i/16)**2),n+dn*(4+9*(i/16)**2),101-length*i/16)for i in range(17)],.065,'foam','island',6)

# New skyline is structural/open, retaining every real old terminal room and
# doorway; it does not invent an inaccessible fake replacement castle interior.
def skyline():
 x,n=-52,842
 for sx in[-1,1]:
  for sn in[-1,1]:
   xx=x+sx*3.5;nn=n+sn*3.5;box('H air beacon stone foot '+str(sx)+str(sn),(xx,nn,102.7),(2.0,2.0,5.4),'stone',collider=True)
   tube('H air beacon tapered pier '+str(sx)+str(sn),[(xx,nn,105.4),(xx,nn,127),(x+sx*2.0,n+sn*2.0,148)],[.46,.35,.22],'stone')
 for level in[111,124,137,148]:
  for a in range(4):
   q=a/4*TAU+math.pi/4;r=4.9 if level<137 else 3.5;lathe('H pier capital '+str(level)+str(a),(x+r*math.cos(q),n+r*math.sin(q),level),[(.55,-.12),(.7,0),(.7,.25),(.4,.35)],'metal',sides=16)
  for sn in[-1,1]:tube('H beacon diagonal tracery '+str(level)+str(sn),[(x-3.5,n+sn*3.5,level),(x,n+sn*3.0,level+7),(x+3.5,n+sn*3.5,level)],[.12,.16,.12],'metal')
 lathe('H clock beacon open crown',(x,n,146),[(4.6,0),(4.9,.5),(4.6,1),(3.4,2),(2.7,9),(0,18)],'slate',sides=8)
 for a in range(8):
  q=a/8*TAU;tube('H crown raised seam '+str(a),[(x+4.8*math.cos(q),n+4.8*math.sin(q),146.5),(x+3.2*math.cos(q),n+3.2*math.sin(q),149),(x+2.7*math.cos(q),n+2.7*math.sin(q),155),(x,n,164)],[.075,.07,.055,.015],'metal')
 # Front clock face and three material layers are actual meshes; moderate
 # night enamel emission, with no extra real-time lights in the export.
 v=[(x,n-3.61,140.3)]+[(x+2.55*math.cos(j/64*TAU),n-3.61,140.3+2.55*math.sin(j/64*TAU))for j in range(64)];mesh('H air beacon clock enamel',v,[(0,j+1,(j+1)%64+1)for j in range(64)],'clock','landmark')
 tube('H clock physical frame',[(x+2.69*math.cos(j/64*TAU),n-3.65,140.3+2.69*math.sin(j/64*TAU))for j in range(65)],.12,'metal')
 for j in range(12):
  q=j/12*TAU;tube('H clock gilded index '+str(j),[(x+2.13*math.cos(q),n-3.7,140.3+2.13*math.sin(q)),(x+2.38*math.cos(q),n-3.7,140.3+2.38*math.sin(q))],.06,'metal')
 tube('H clock minute hand',[(x,n-3.76,140.3),(x-.68,n-3.76,142.15)],.07,'metal');tube('H clock hour hand',[(x,n-3.77,140.3),(x+1.35,n-3.77,140.65)],.09,'metal')
 # Four tall, differently tapered pinnacles frame the original open observatory.
 for i,(xx,nn,high)in enumerate([(-19,803,149),(-9,803,144),(-19,811,153),(-9,811,147)]):
  lathe('H observatory buttress turret '+str(i),(xx,nn,121),[(1.25,0),(1.35,.4),(.85,1),(.85,12),(1.25,12.5),(1.25,13.3),(.8,14),(.8,high-129),(0,high-121)],'stone',sides=12)
  for s in[-1,1]:tube('H flying crown rib '+str(i)+str(s),[(xx,nn,132),(xx+s*4,nn+1,136),(xx+s*3,nn+3,140),(xx,nn,high)],[.3,.24,.14,.04],'metal')
 # The broad four-spire gate supplies the winged silhouette. Do not add
 # decorative curved rods with no physical attachment above the old dome.

def open_gothic_gate():
 # A broad, genuinely open hall inside the flight-course loop, with its 16m
 # ground passage left free. This is a park landmark, not a fake closed house.
 x,n=120,760
 for sx in[-1,1]:
  for sn in[-1,1]:
   xx=x+sx*10;nn=n+sn*9
   lathe('H open hall clustered stone pier '+str(sx)+str(sn),(xx,nn,100),[(1.8,0),(2.1,.5),(1.55,1.3),(1.4,20.0),(1.85,20.6),(1.85,21.5)],'stone',sides=12)
   for dx,dn in[(.9,0),(-.9,0),(0,.9),(0,-.9)]:tube('H attached Gothic pier shaft '+str(sx)+str(sn)+str(dx)+str(dn),[(xx+dx,nn+dn,101),(xx+dx,nn+dn,119.8)],[.16,.12],'stone')
   lathe('H corner turret real copper collar '+str(sx)+str(sn),(xx,nn,121.5),[(1.9,0),(2.4,.5),(2.4,1.1),(1.75,1.5),(1.75,7.0),(2.2,7.5),(2.2,8.0)],'stone',sides=16)
   lathe('H corner turret steep blue roof '+str(sx)+str(sn),(xx,nn,129.5),[(2.5,0),(2.6,.4),(1.2,8.5),(.25,12.5),(0,14)],'slate',sides=12)
   for q in range(8):
    a=q/8*TAU;tube('H turret standing seam '+str(sx)+str(sn)+str(q),[(xx+2.55*math.cos(a),nn+2.55*math.sin(a),129.9),(xx+1.2*math.cos(a),nn+1.2*math.sin(a),138),(xx,nn,143.5)],[.04,.032,.012],'metal')
 def arch(name,axis,fixed,center):
  # Continuous two-centred pointed arch, with real stone thickness and open air.
  profile=[(-8,100),(-8,111)]
  profile.extend([(-8+16*t,111+11*(1-abs(2*t-1)**.72))for t in[j/40 for j in range(1,40)]])
  profile.extend([(8,111),(8,100)])
  for i,(a,b)in enumerate(zip(profile,profile[1:])):
   pa=Vector(a);pb=Vector(b);d=(pb-pa).normalized();off=Vector((-d.y,d.x))*.48;vv=[]
   for depth in[-.65,.65]:
    for point in[pa-off,pb-off,pb+off,pa+off]:vv.append((center+point.x,fixed+depth,point.y)if axis=='X'else(fixed+depth,center+point.x,point.y))
   mesh(name+' voussoir '+str(i),vv,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'stone','landmark')
 for side in[-1,1]:arch('H walk-through pointed north-south arcade '+str(side),'X',n+side*9,x);arch('H walk-through pointed east-west arcade '+str(side),'N',x+side*10,n)
 # Two layered hip roofs shelter the actual open hall; pitch faces and ribs have
 # thickness. Their 30m span creates readable mass between the four spires.
 v=[(x-12,n-11,121.7),(x+12,n-11,121.7),(x+12,n+11,121.7),(x-12,n+11,121.7),(x,n-7,132),(x,n+7,132)]
 roof=mesh('H open hall actual steep slate roof',v,[(0,1,4),(1,2,5,4),(2,3,5),(3,0,4,5)],'slate','landmark');mod=roof.modifiers.new('Actual roof sandwich edge','SOLIDIFY');mod.thickness=.25;bpy.context.view_layer.objects.active=roof;bpy.ops.object.modifier_apply(modifier=mod.name)
 for edge in[(0,4),(1,4),(2,5),(3,5),(4,5)]:tube('H roof physical raised copper seam '+str(edge),[v[edge[0]],v[edge[1]]],.08,'metal')
 for i in range(9):
  t=i/8;nn=n-7+14*t
  for side in[-1,1]:tube('H open vaulted roof structural rib '+str(i)+str(side),[(x+side*9.4,nn,119),(x+side*6.2,nn,124),(x,nn,130.8)],[.21,.18,.12],'stone')
 for side in[-1,1]:
  for i in range(9):
   xx=x-8+i*2;box('H carved castellated parapet '+str(side)+str(i),(xx,n+side*10.5,122.1),(1.1,.70,1.4),'stone',bevel=.06)


def select_root(root):
 bpy.ops.object.select_all(action='DESELECT')
 for o in[root,*root.children_recursive]:o.select_set(True)
 bpy.context.view_layer.objects.active=root

def merge(root,cell=80):
 groups={}
 for o in list(root.children_recursive):
  if o.type!='MESH':continue
  # Collapse existing modifiers, split only by real material, retain root phase.
  bpy.context.view_layer.objects.active=o
  for mod in list(o.modifiers):
   if mod.type!='ARMATURE':bpy.ops.object.modifier_apply(modifier=mod.name)
  if len(o.data.materials)>1:
   bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.separate(type='MATERIAL');bpy.ops.object.mode_set(mode='OBJECT')
 for o in list(root.children_recursive):
  if o.type!='MESH':continue
  anchor=root;ancestor=o.parent
  while ancestor and ancestor!=root:
   if 'NIGHT_ROOT'in ancestor.name or ancestor.name=='H_ISLAND_NIGHT':anchor=ancestor;break
   ancestor=ancestor.parent
  c=sum((o.matrix_world@Vector(p)for p in o.bound_box),Vector())/8;key=(o.data.materials[0].name if o.data.materials else'none',math.floor(c.x/cell)if cell else 0,math.floor(c.y/cell)if cell else 0,anchor.name)
  groups.setdefault(key,[]).append(o)
 for key,obs in groups.items():
  bpy.ops.object.select_all(action='DESELECT')
  for o in obs:o.select_set(True)
  bpy.context.view_layer.objects.active=obs[0]
  if len(obs)>1:bpy.ops.object.join()
  obs[0].name=re.sub(r'[^A-Za-z0-9_]+','_','H_BATCH_'+root.name+'_'+str(key));obs[0].parent=bpy.data.objects[key[3]]

def export(root,path):
 select_root(root);bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_vertex_color='ACTIVE')
 raw=path.read_bytes();import struct;g=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]]);return{'runtime':path.relative_to(ROOT).as_posix(),'runtimeSha256':sha(path),'bytes':len(raw),'triangles':sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']),'drawCalls':sum(len(m['primitives'])for m in g['meshes']),'materials':len(g.get('materials',[]))}

def build():
 OUT.mkdir(parents=True,exist_ok=True);(OUT/'textures').mkdir(exist_ok=True)
 if(OUT/'editable.blend').exists():raise RuntimeError('Increment H version; preserve existing source.')
 protected={p:sha(ROOT/p)for p in['assets/world-v1/terrain-structures.glb','assets/world-v1/landmark-sky.glb','assets/world-v1/regions/sky.glb','src/world-v1/terrain-rules.js','assets/production/world-v1/terrain/shared-terrain.json']}
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
 for key,name in[('island','H_ISLAND_SHARED'),('landmark','H_AIRCASTLE_SHARED'),('night','H_ISLAND_NIGHT')]:ROOTS[key]=node(name)
 for key,rgb,rough,metal,emission in[('rock',(.29,.36,.43),.86,0,0),('fracture',(.42,.47,.51),.89,0,0),('mineral',(.33,.39,.44),.61,.08,0),('stone',(.54,.57,.60),.78,0,0),('metal',(.23,.28,.32),.44,.72,0),('slate',(.07,.12,.19),.67,.15,0),('crystal',(.24,.45,.57),.24,.18,0),('glow',(.24,.48,.70),.4,0,1.2),('water',(.26,.48,.59),.20,.08,0),('foam',(.65,.77,.80),.48,0,0),('clock',(.72,.57,.31),.62,.1,.3)]:M[key]=material(key,rgb,rough,metal,emission)
 for key,tint in[('rock',(.58,.68,.80)),('fracture',(.77,.84,.90)),('mineral',(.62,.73,.78))]:M[key]=photographed_rock(key,tint)
 M['stone']=retained_building_pbr('stone');M['slate']=retained_building_pbr('slate')
 old=set(bpy.context.scene.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/terrain-structures.glb'));loaded=set(bpy.context.scene.objects)-old;floor=next(o for o in loaded if o.name=='sky-walkable-floor');originalFloor=np.array([tuple(floor.matrix_world@v.co)for v in floor.data.vertices],dtype='<f4');floorHash=hashlib.sha256(originalFloor.tobytes()).hexdigest();world=floor.matrix_world.copy();floor.parent=ROOTS['island'];floor.matrix_world=world
 for o in loaded:
  if o!=floor:bpy.data.objects.remove(o,do_unlink=True)
 # Replace surface response, preserve original support geometry and UV scale.
 ground_finish(floor);floor['H_support_vertices_sha256']=floorHash
 geology(floor);water();landing_furniture()
 old=set(bpy.context.scene.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/landmark-sky.glb'));loaded=set(bpy.context.scene.objects)-old
 for o in loaded:
  if o.parent not in loaded:world=o.matrix_world.copy();o.parent=ROOTS['landmark'];o.matrix_world=world
 skyline();open_gothic_gate();bpy.context.view_layer.update();assert hashlib.sha256(np.array([tuple(floor.matrix_world@v.co)for v in floor.data.vertices],dtype='<f4').tobytes()).hexdigest()==floorHash
 collisionMeshes=[]
 for ob in PARTS:
  if any(k in ob.name.lower()for k in['waterfall','quartz','seam','clock enamel','foam']):continue
  ob.data.calc_loop_triangles();bm=bmesh.new();bm.from_mesh(ob.data);closed=not any(e.is_boundary for e in bm.edges);bm.free()
  if not closed:continue
  vv=[tuple(ob.matrix_world@v.co)for v in ob.data.vertices];ff=[tuple(t.vertices)for t in ob.data.loop_triangles];collisionMeshes.append({'node':ob.name,'verticesNative':vv,'triangles':ff,'boundsNative':{'min':[min(p[k]for p in vv)for k in range(3)],'max':[max(p[k]for p in vv)for k in range(3)]}})
 write(OUT/'exact-solid-meshes.json',{'scope':'Actual closed new H solids, excluding water/foam/decorative quartz seams. Original collisions stay; this includes upper rim outcrops, hanging buttresses and new beacon structures.','coordinateContract':'native X,N,H; engine X,H,-N','meshes':collisionMeshes,'requiresIntegration':True})
 # Source is full geometry; original photo map and all new authored PBR maps packed.
 for im in bpy.data.images:
  if im.source=='FILE':
   _=im.pixels[0]
   if not im.packed_file:im.pack()
 bpy.ops.outliner.orphans_purge(do_recursive=True);bpy.context.scene.unit_settings.system='METRIC';source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source))
 # Runtime assembly: phase roots and spatial/material batching survive separately.
 for root in ROOTS.values():merge(root)
 stage=OUT/'staging';stage.mkdir(exist_ok=True);assets=[]
 for key in['island','landmark','night']:assets.append({'id':{'island':'sky-island-H-01','landmark':'sky-landmark-H-01','night':'sky-island-night-H-01'}[key],'rootNode':ROOTS[key].name,**export(ROOTS[key],stage/('sky-'+key+'-H-'+args.revision+'.glb'))})
 # Add old sky region into the distant district so its course/airship silhouette
 # survives, but neither old terrain island nor old landmark is exported twice.
 distant=node('H_SKY_DISTRICT_DISTANT');old=set(bpy.context.scene.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/regions/sky.glb'));loaded=set(bpy.context.scene.objects)-old
 for o in loaded:
  if o.parent not in loaded:world=o.matrix_world.copy();o.parent=distant;o.matrix_world=world
 for root in[ROOTS['island'],ROOTS['landmark']]:root.parent=distant
 for o in list(distant.children_recursive):
  if o.type=='MESH'and len(o.data.polygons)>120:
   bpy.context.view_layer.objects.active=o;m=o.modifiers.new('Distant silhouette preserving decimation','DECIMATE');m.ratio=.18;m.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=m.name)
 merge(distant,0)
 fartex=OUT/'far-textures';fartex.mkdir(exist_ok=True);images={n.image for o in distant.children_recursive if o.type=='MESH'for mat in o.data.materials if mat and mat.use_nodes for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image};replacements={}
 for im in images:
  if max(im.size[:])<=256:continue
  _=im.pixels[0];w,h=im.size[:];pixels=np.empty(w*h*4,dtype=np.float32);im.pixels.foreach_get(pixels);copy=bpy.data.images.new('H_far_private_'+im.name,width=w,height=h,alpha=True);copy.colorspace_settings.name=im.colorspace_settings.name;copy.pixels.foreach_set(pixels)
  scale=256/max(copy.size[:]);copy.scale(max(1,round(copy.size[0]*scale)),max(1,round(copy.size[1]*scale)));file=fartex/(bpy.path.clean_name(im.name)+'.png');copy.filepath_raw=str(file);copy.file_format='PNG';copy.save();new=bpy.data.images.load(str(file),check_existing=False);new.colorspace_settings.name=im.colorspace_settings.name;new.pack();replacements[im]=new
 for mat in {mat for o in distant.children_recursive if o.type=='MESH'for mat in o.data.materials if mat and mat.use_nodes}:
  for nd in mat.node_tree.nodes:
   if nd.type=='TEX_IMAGE'and nd.image in replacements:nd.image=replacements[nd.image]
 assets.append({'id':'sky-district-lod-H-01','rootNode':distant.name,**export(distant,stage/('sky-district-lod-H-'+args.revision+'.glb'))})
 # Exact underside mesh is the physics handoff. Existing analytic solid must be
 # extended to these triangle heights, not left with visually permeable new rock.
 write(OUT/'underside-solid.json',{'coordinateContract':'native X,N,H; engine X,H,-N','type':'height-mesh-solid-to-preserved-sky-floor','source':'H three offset suspended mountain ridges','vertices':BOTTOM,'triangles':BOTTOMF,'ceiling':100,'topMeshPreserved':True,'preserveExistingTerrainPonds':True,'use':'Extend old sky solid bottom to the triangle-sampled H bottom; never remove old solid. Above-floor/additional detached masses use separate colliders.','userApproved':False})
 # Dense columns are a compatible fallback for current box-collider ingestion.
 # Each box is inset using 9 height samples, and only extends below old solid.
 columns=[];step=5
 for x in np.arange(-65,267,step):
  for n in np.arange(720,920,step):
   probes=[(float(x+dx),float(n+dn))for dx in[.2,step/2,step-.2]for dn in[.2,step/2,step-.2]]
   if any(oldbottom(a,b)is None for a,b in probes):continue
   low=max(bottom(a,b)for a,b in probes)+.35;high=min(oldbottom(a,b)for a,b in probes)-.05
   if high-low<.6:continue
   columns.append({'id':'H:underside:'+str(len(columns)),'gameBounds':{'minX':float(x+.2),'maxX':float(x+step-.2),'minZ':float(-n-step+.2),'maxZ':float(-n-.2),'minY':low,'maxY':high}})
 write(OUT/'additional-colliders.json',{'scope':'Added lower-rock interior fallback columns. Prefer exact underside-solid triangles for tight flight collision. All original floor/colliders remain.','boxes':EXTRA+columns,'boxCount':len(EXTRA)+len(columns),'shellToleranceMetres':.6,'requiresIntegration':True,'notYetGameplayVerified':True})
 oldnodes=json.loads((ROOT/'output/sky-H-01/replacement-nodes.json').read_text(encoding='utf8'))['nodes'];points=[o.matrix_world@v.co for o in bpy.context.scene.objects if o.type=='MESH'for v in o.data.vertices]
 layout={'schemaVersion':1,'id':'sky-world-H-01','source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'assets':assets,'sharedNodes':['H_ISLAND_SHARED','H_AIRCASTLE_SHARED'],'nightNodes':['H_ISLAND_NIGHT'],'replace':[{'assetId':'terrain-structures','hideNodes':oldnodes},{'assetId':'landmark-sky','replaceEntireVisualAsset':True},{'assetId':'sky-landmark-lod-g-02','replaceEntireVisualAsset':True},{'assetId':'sky-landmark-lod-g','replaceEntireVisualAsset':True}],'preservedTopNode':'sky-walkable-floor','preservedTopWorldVerticesSha256':floorHash,'oldSourceSHA256':protected,'boundsNative':{'min':[min(p[k]for p in points)for k in range(3)],'max':[max(p[k]for p in points)for k in range(3)]},'collisionContract':'Original terrain remains, extend underside physical solid using underside-solid.json or inscribed fallback columns; new pillars/cisterns additionally require box colliders. Detached crystals are decorative and non-solid.','colliders':'assets/production/world-v1/sky-world-H-01/additional-colliders.json','undersideSurface':'assets/production/world-v1/sky-world-H-01/underside-solid.json','waterfallNodes':['H hanging waterfall curtain 0','H hanging waterfall curtain 1'],'waterfallState':'Actual static authored mesh. Runtime UV flow and mist are engine work pending integration.','sourceCredits':['Original H authored geometry and generated PBR textures.','Preserved old terminal geometry and retained CC0 photographs, credits at assets/production/entrance-lake-v2/textures/sources.json.'],'lod':{'switchDistance':430,'farAsset':'sky-district-lod-H-01','hideNearAssets':['sky-island-H-01','sky-landmark-H-01','sky'],'nightRootIndependent':True},'runtimeIntegrated':False,'sourceVisualReviewed':False,'userApproved':False,'remaining':['Day/night actual Blender source views and close review','CPU source/export and support vertices verification','Collision integration must include all new lower and above-floor rock masses','Native browser skyline/performance/flying validation','User style acceptance']};write(OUT/'layout.json',layout)
 if args.revision!='01':layout=json.loads(json.dumps(layout,ensure_ascii=False).replace('H-01','H-'+args.revision));write(OUT/'layout.json',layout)
 assert all(sha(ROOT/path)==digest for path,digest in protected.items());print('SKY_H_EXPORTED',json.dumps(layout['assets']),flush=True)

if args.render_only:raise RuntimeError('Renderer follows CPU source geometry review; use independent H source renderer.')
else:build()
