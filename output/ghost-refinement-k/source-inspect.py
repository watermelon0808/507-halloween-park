import bpy,json
from mathutils import Vector
p='assets/production/world-v1/ghost-refinement-k/pearl-03/editable.blend'
bpy.ops.wm.open_mainfile(filepath=p)
for o in bpy.data.objects:
 if o.type=='MESH':
  b=[o.matrix_world@Vector(c) for c in o.bound_box]
  print('SRC_MESH',json.dumps({'name':o.name,'location':list(o.location),'parent':o.parent.name if o.parent else None,'worldmin':[min(c[i] for c in b) for i in range(3)],'worldmax':[max(c[i] for c in b) for i in range(3)],'keys':{k.name:k.value for k in o.data.shape_keys.key_blocks} if o.data.shape_keys else None}))
