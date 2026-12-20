"""Run in background Blender, with --disable-autoexec. Never save to a source path."""
import bpy, bmesh, json, os, shutil
from collections import Counter
from pathlib import Path

out = Path(__file__).resolve().parents[1]
base = Path(os.getenv('WARDEN_SOURCE',out.parent.parent/'WARDEN-Block-C-Full'))
master = base/'assets/blender/warden_master.blend'
work = out/'working'
work.mkdir(exist_ok=True)
copy = work/master.name
shutil.copyfile(master, copy)
report = {}
def vector(v):
    return [round(x,5) for x in v]

for path in [*sorted((base/'checkpoints').glob('*.blend')),copy]:
    bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False)
    scene=bpy.context.scene
    scene.frame_set(1)
    objects=list(scene.objects)
    checks=Counter()
    samples={}
    def flag(key,name):
        checks[key]+=1
        if checks[key]<=6:samples.setdefault(key,[]).append(name)
    meshes=set()
    for o in objects:
        if o.type!='MESH':continue
        if any(abs(s-1)>.001 for s in o.scale):flag('nonUnitScale',o.name)
        if o.data in meshes:continue
        meshes.add(o.data)
        if not o.data.uv_layers:flag('noUV',o.name)
        if len(o.data.polygons)>50000:flag('largeMesh',o.name)
        if o.find_armature() and any(abs(sum(g.weight for g in v.groups)-1)>.002 for v in o.data.vertices):flag('weightSum',o.name)
        bm=bmesh.new()
        bm.from_mesh(o.data)
        if any(not e.is_manifold for e in bm.edges):flag('openOrNonManifold',o.name)
        elif bm.faces and bm.calc_volume(signed=True)<0:flag('negativeVolume',o.name)
        if any(f.calc_area()<1e-12 for f in bm.faces):flag('zeroArea',o.name)
        bm.free()
    for i in bpy.data.images:
        if not i.packed_file and i.source=='FILE' and not Path(bpy.path.abspath(i.filepath)).is_file():flag('missing',i.name)
    data=report[path.name]=dict(types=dict(Counter(o.type for o in objects)),units=scene.unit_settings.scale_length,
        checks=dict(checks),examples=samples,rigs={o.name:[b.name for b in o.data.bones] for o in objects if o.type=='ARMATURE'},
        morphs={k.name:[b.name for b in k.key_blocks] for k in bpy.data.shape_keys},
        materials=[m.name for m in bpy.data.materials],images=len(bpy.data.images),actions=[a.name for a in bpy.data.actions])
    if path==copy:
        data['transforms']={o.name:[o.parent.name if o.parent else None,vector(o.matrix_world.translation),vector(o.dimensions)] for o in objects if o.type!='MESH' or o.find_armature() or o.name.startswith('UCX_')}
    print(path.name,data['types'],checks,flush=True)
(out/'quality.json').write_text(json.dumps(report,indent=1))

# The generated east support assembly has desk-local coordinates but the drawer as its parent.
# Reparent without a world-space compensation. This restores height and makes the legs stationary.
drawer=scene.objects['Drawer_-1']
desk=scene.objects['Study_table']
repairs=[]
for obj in list(drawer.children):
    if obj.name.startswith(('Square leg','Brace','UCX_Leg')) and obj.location.x>1:
        obj.parent=desk
        repairs.append(obj.name)
bpy.context.view_layer.update()
assert len(repairs)==5,repairs
for name in repairs:
    o=scene.objects[name]
    assert abs(o.matrix_world.translation.x-1.237)<.001
    if 'leg' in name.lower():assert abs(o.matrix_world.translation.z-.38)<.001
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(copy),compress=True)
report[master.name]['workingCopyReparented']=repairs
(out/'quality.json').write_text(json.dumps(report,indent=1))
