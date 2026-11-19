"""Assemble the authored modules on a working copy, or verify/render a saved revision."""
from pathlib import Path
import bpy, json, sys

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import studio, motion

def actor_objects(scene):
    rig=scene.objects['HARRY_PLAYER_RIG']
    children=set(rig.children_recursive)
    def attached(o):
        return o in children or any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers)
    return [o for o in scene.objects if (o==rig or attached(o))
            and not o.hide_render and o.visible_get()]

def assemble():
    import portrait, wardrobe
    s=bpy.context.scene
    if s.name!='HARRY18_REVIEW' or Path(bpy.data.filepath).resolve()!=(HERE/'harry.blend').resolve():
        raise RuntimeError('Open the new revision working copy first')
    portrait.apply()
    wardrobe.apply()
    clips=motion.author()
    wardrobe.add_ride_corrective()
    wardrobe.finish_lower_hem()
    wardrobe.finish_underarm_knit()
    studio.setup()
    s.name='Harry • First year'
    # Broom meshes retained as a disabled reference set in the authoring scene.
    keep={o.name for o in actor_objects(s)}
    for o in list(s.objects):
        if o.name in keep or o.name=='BROOM_MODEL' or o.name.startswith('broom-'):
            continue
        if (o.name.startswith(('Harry','H18','H19')) and o.type in ('CURVES','MESH')
            and (o.hide_render or not o.visible_get())):
            bpy.data.objects.remove(o,do_unlink=True)
    for im in bpy.data.images:
        if im.source=='FILE' and im.users and not im.packed_file:
            im.pack()
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.view_layer.update()
    # Open the new source on the character, with native actions in the Action Editor.
    rig=s.objects['HARRY_PLAYER_RIG']
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True); bpy.context.view_layer.objects.active=rig
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                sp=area.spaces.active
                sp.region_3d.view_rotation=s.camera.rotation_euler.to_quaternion()
                sp.region_3d.view_distance=2.62
                sp.region_3d.view_location=(0,.01,.83)
                sp.overlay.show_overlays=False
                sp.shading.type='MATERIAL'
    # The immediately preceding 18 study is already the immutable recovery copy.
    prev=bpy.context.preferences.filepaths.save_version
    try:
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'harry.blend'),compress=True)
    finally: bpy.context.preferences.filepaths.save_version=prev
    return clips

def export():
    s=bpy.context.scene; rig=s.objects['HARRY_PLAYER_RIG']
    rig.animation_data.action=bpy.data.actions['idle']; s.frame_set(1)
    obs=actor_objects(s)
    if not any(o.name=='Harry19_Wand' for o in obs):raise ValueError('Missing wand')
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:o.select_set(True)
    bpy.context.view_layer.objects.active=rig
    path=HERE/'harry.glb'
    result=bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,use_active_scene=True,
        export_yup=True,export_animations=True,export_skins=True,export_apply=True,
        export_all_influences=False,export_extras=False,export_animation_mode='ACTIONS',
        export_current_frame=True,export_rest_position_armature=False,export_frame_range=False,
        export_force_sampling=True,export_anim_slide_to_zero=True,export_materials='EXPORT')
    if result!={'FINISHED'}:raise RuntimeError(str(result))
    return path

def mesh_checks():
    import importlib.util
    s=bpy.context.scene; rig=s.objects['HARRY_PLAYER_RIG']
    rig.animation_data.action=bpy.data.actions['idle']; s.frame_set(1)
    mesh=[o.name for o in actor_objects(s) if o.type=='MESH' and o.name!='Harry19_Wand']
    loc = Path('C:/Users/ROG/Desktop/GPT SKILL LIST/skills/blender-asset-qa/scripts')
    sys.path.insert(0,str(loc))
    import qa_check
    report=qa_check.run(objects=mesh,profile='game',eps=.001,tol=.002,max_tris=500000,uv=True)
    (HERE/'checks/whole-character.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    rig.animation_data.action=bpy.data.actions['cast']; s.frame_set(28)
    report=qa_check.run(objects=['Harry19_Wand'],profile='game',eps=.0002,tol=.002,uv=True)
    (HERE/'checks/held-wand.json').write_text(json.dumps(report,indent=2),encoding='utf8')

def visual_check():
    sys.path.insert(0,'C:/Users/ROG/Desktop/GPT SKILL LIST/skills/blender-asset-qa/scripts')
    import review_shots
    s=bpy.context.scene; r=s.objects['HARRY_PLAYER_RIG'];r.animation_data.action=bpy.data.actions['idle'];s.frame_set(1)
    names=[o.name for o in actor_objects(s) if o.type=='MESH' and o.name!='Harry19_Wand']
    for mode in ('random','wire'):
        review_shots.run(objects=names,out=str(HERE/'checks'/(mode+'.png')),views=['back','right','front','three_quarter'],mode=mode,res=400)

if __name__=='__main__':
    task=sys.argv[sys.argv.index('--')+1:]
    if task==['export']:export()
    elif task==['qa']:mesh_checks()
    elif task==['wire']:visual_check()
    elif task and task[0]=='render':studio.render(task[1:] or list(studio.SHOTS),HERE/'captures')
