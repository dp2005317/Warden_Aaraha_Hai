# Room 207 character assets

Open **Room207.blend** to inspect the Warden and both student appearances at two detail levels. Each face has Blink, Alarm, Scowl and JawOpen shape keys. Set Blink on both the skin and the eyes to preview a closed lid. The packed atlas is an interpretation of the three user-supplied character references made with built-in image generation. See [the prompt](prompt.txt) and [texture](atlas.png). Changing the layout requires new landmark coordinates in `heads.py`.

**Hands_and_pack.blend** contains a 17-joint hand and the backpack in the chest bind pose. The game mirrors the palm, assigns a separate skeleton to each hand and drives the wrists from the body rig. It adds gaze, skin response, cloth shading and pack movement in Three.js. The Blender files contain the parts you can edit. The complete assembled characters appear in the [in-game gallery](../../review/current/index.html).

## Rebuild from the project root

These commands use Blender 5.3 on macOS and the project's npm dependencies. The generator scripts overwrite both Blender files and the exports. Save any manual edits separately before regenerating.

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
node --import tsx blender/scripts/hand-rest.mjs
"$BLENDER" --background --factory-startup --disable-autoexec --python-exit-code 1 -P blender/scripts/heads.py
"$BLENDER" --background --factory-startup --disable-autoexec --python-exit-code 1 -P blender/scripts/gear.py
sips -s format jpeg -s formatOptions 97 blender/heads/atlas.png --out client/public/models/portraits/atlas.jpg
node blender/scripts/pack-heads.mjs
npm test
npm run build
```

The intermediate files live in `blender/exports`. The browser loads the compressed files in `client/public/models/portraits` and `client/public/models/equipment`. Keep the exported object names, vertex colours, UVs and joint names intact. The head exports use glTF Y-up and the hand and backpack exports retain the body's Z-up coordinates.
