# Local game media

The owner supplied the opening and closing films. The closing film is an unchanged copy of `Honest-Visions-Original-Beat.mp4`. It runs for 16.8 seconds at 1080p with stereo AAC audio. The opening film keeps the original 60.5-second running time and audio. It was encoded for web playback using FFmpeg, H.264 at CRF 23, a maximum width of 1600 pixels and fast start.

The jump scare uses the owner’s [Warden](../art/warden-at-door.png) and new artwork made with OpenAI image generation. The edit cuts between illustrated poses with camera recoil and an abrupt blackout. We scaled the source stills for [1080p](caught.mp4) and [3840 × 2160](caught-4k.mp4) output. Both films are 48 frames at 30 fps, H.264 with stereo AAC. The game draws the CAUGHT IN 4K title and personal result over [the silhouette](../art/caught.webp) at the display resolution.

The offline mix combines a synthesized vocal, sub bass and impact tail with [credited CC0 recordings](../audio/credits.md) of breath, impact and a hinge. The source art and prompts live in `scripts/caught/ART.md`. To render both sizes to temporary files, run `node scripts/caught-film.mjs /tmp/caught-preview.mp4` from the project root with FFmpeg and libx264. Set `FFMPEG` to the executable path if needed. Omitting the output argument replaces both game clips.

Gameplay uses the bundled Inter variable font under the [SIL Open Font License](../fonts/inter-OFL.txt).

The high-detail hostel, Hosteler, Saboteur and Warden GLBs use the existing Meshopt geometry with KTX2 mipmaps. Colour uses ETC1S up to 1024 pixels. Packed material maps use linear ETC1S and normal maps use UASTC up to 512 pixels. The smaller model levels retain the original textures. The decoder files in [basis](../basis/README.md) are from Three.js 0.180.0 and use the included Apache 2.0 license.

Local originals are backed up outside the served tree in `source-media/`. Repackaging from the original Blender exports replaces the compressed GLBs. Save new artist work separately. Confirm rights before distributing any media.
