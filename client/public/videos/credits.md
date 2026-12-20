# Local game media

The owner supplied the opening and closing films. The closing film is an unchanged copy of `Honest-Visions-Original-Beat.mp4`. It runs for 16.8 seconds at 1080p with stereo AAC audio. The opening film keeps the original 60.5-second running time and audio. It was encoded for web playback using FFmpeg, H.264 at CRF 23, a maximum width of 1600 pixels and fast start.

The jump scare uses the owner’s [Warden](../art/warden-at-door.png) and new artwork made with OpenAI image generation. The edit cuts between illustrated poses with camera recoil and an abrupt blackout. We scaled the source stills for [1080p](caught.mp4) and [3840 × 2160](caught-4k.mp4) output. Both films are 48 frames at 30 fps, H.264 with stereo AAC. The game draws the CAUGHT IN 4K title and personal result over [the silhouette](../art/caught.webp) at the display resolution.

The offline mix combines a synthesized vocal, sub bass and impact tail with [credited CC0 recordings](../audio/credits.md) of breath, impact and a hinge. The source art and prompts live in `scripts/caught/ART.md`. To render both sizes to temporary files, run `node scripts/caught-film.mjs /tmp/caught-preview.mp4` from the project root with FFmpeg and libx264. Set `FFMPEG` to the executable path if needed. Omitting the output argument replaces both game clips.

Gameplay uses the bundled Inter variable font under the [SIL Open Font License](../fonts/inter-OFL.txt).

The high-detail hostel, Hosteler, Saboteur and Warden GLBs use the existing Meshopt geometry with KTX2 mipmaps. Colour uses ETC1S up to 1024 pixels. Packed material maps use linear ETC1S and normal maps use UASTC up to 512 pixels. The smaller model levels retain the original textures. The decoder files in [basis](../basis/README.md) are from Three.js 0.180.0 and use the included Apache 2.0 license.

Local originals are backed up outside the served tree in `source-media/`. Repackaging from the original Blender exports replaces the compressed GLBs. Save new artist work separately. Confirm rights before distributing any media.

## Escape through the gate

[Desktop film](escape.mp4) · [Phone edition](escape-mobile.mp4) · [Result background](escape.jpg)

The 5.2-second cut mixes footage and photographic stills in the opening film’s widescreen format. Both editions run for 156 frames at 30 fps with H.264 video and stereo AAC. The phone edition is 1280 × 720 and the desktop edition is 1920 × 1080.

| Frames | Source |
| --- | --- |
| 0–19 | Running shoes from the original in-game chase render |
| 20–38 | The Warden and his flashlight from the owner’s intro at 6.43 seconds |
| 39–61 | New still of the brass key in a chained gate |
| 62–74 | The Hosteler’s eyes from the intro at 50.98 seconds |
| 75–112 | The original 3D tracking shot through the exit |
| 113–155 | New still of the two Hostelers in the courtyard with the Warden behind the gate |

The [lock](../../../scripts/escape/lock.png) and [courtyard](../../../scripts/escape/courtyard.png) stills were generated with OpenAI image generation for this game. The edit adds a moving layer of rain and a brief change in exposure at the gate. The courtyard also supplies the result background. The mix uses the owner’s intro score at 49.06 seconds and [credited recordings](../audio/credits.md) of rain, shoes, boots, breath, keys, a latch, heartbeat, hinge and impact.

Run `node scripts/escape-film.mjs /tmp/escape.mp4` from the project root with FFmpeg and libx264 to preview the two editions and poster. Omit the path to update the in-game files. Set `FFMPEG` to specify the binary. The edit reads the shipped intro and the silent [chase master](../../../scripts/escape/chase.mp4). To regenerate only that 3D master, start the development server on port 5186 and run `node scripts/escape/render-chase.mjs` with Chrome. The optional `FRAMES`, `PREVIEW` and `REUSE` settings apply to that 3D pass.
