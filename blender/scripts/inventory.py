"""Read-only audit of the master and all earlier saves. Run with Blender -b -noaudio -P."""
from pathlib import Path
import json
import bpy
from collections import Counter
root=Path(__file__).resolve().parents[2]
data={}
for file in sorted((root.parent/'checkpoints').glob('*.blend')) + list((root.parent/'assets/blender').glob('*.blend')):
    bpy.ops.wm.open_mainfile(filepath=str(file), load_ui=False, use_scripts=False)
    scene=bpy.context.scene
    scene.frame_set(1)
    objects=list(scene.objects)
    entry=data[file.name]=dict(types=dict(Counter(o.type for o in objects)),units=scene.unit_settings.scale_length,
        assemblies=[o.name for o in objects if o.parent is None or o.name.startswith(('HIDE_', 'UCX_', 'Pickup_'))],
        rigs={o.name:len(o.data.bones) for o in objects if o.type=='ARMATURE'},
        materials=[m.name for m in bpy.data.materials],images=[i.name for i in bpy.data.images],actions=[a.name for a in bpy.data.actions])
    print(file.name,entry['types'],entry['rigs'],len(entry['materials']),len(entry['images']),len(entry['actions']))
(root/'blender/inventory.json').write_text(json.dumps(data, indent=1))
