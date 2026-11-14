import bpy,json
p='C:/Users/ROG/Desktop/507/halloween-park/assets/production/world-v1/shops-h2/five-03/legacy-common/editable.blend'
with bpy.data.libraries.load(p,link=False)as(src,dst):
 print('NAMES',json.dumps([n for n in src.objects if any(x in n.lower()for x in['road','pavement','main street','mainstreet','path','ground'])][:100]))


