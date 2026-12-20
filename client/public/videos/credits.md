# Local game media

The owner supplied the opening and closing films. The closing film is an unchanged copy of `Honest-Visions-Original-Beat.mp4`. It runs for 16.8 seconds at 1080p with stereo AAC audio. The opening film keeps the original 60.5-second running time and audio. It was encoded for web playback using FFmpeg, H.264 at CRF 23, a maximum width of 1600 pixels and fast start.

The jump scare uses the owner’s [Warden](../art/warden-at-door.png) and new artwork made with OpenAI image generation. The edit cuts between illustrated poses with camera recoil and an abrupt blackout. We scaled the source stills for [1080p](caught.mp4) and [3840 × 2160](caught-4k.mp4) output. Both films are 48 frames at 30 fps, H.264 with stereo AAC. The game draws the CAUGHT IN 4K title and personal result over [the silhouette](../art/caught.webp) at the display resolution.

The offline mix combines a synthesized vocal, sub bass and impact tail with [credited CC0 recordings](../audio/credits.md) of breath, impact and a hinge. The source art and prompts live in `scripts/caught/ART.md`. To render both sizes to temporary files, run `node scripts/caught-film.mjs /tmp/caught-preview.mp4` from the project root with FFmpeg and libx264. Set `FFMPEG` to the executable path if needed. Omitting the output argument replaces both game clips.

Gameplay uses the bundled Inter variable font under the [SIL Open Font License](../fonts/inter-OFL.txt).

The high-detail hostel, Hosteler, Saboteur and Warden GLBs use the existing Meshopt geometry with KTX2 mipmaps. Colour uses ETC1S up to 1024 pixels. Packed material maps use linear ETC1S and normal maps use UASTC up to 512 pixels. The smaller model levels retain the original textures. The decoder files in [basis](../basis/README.md) are from Three.js 0.180.0 and use the included Apache 2.0 license.

Local originals are backed up outside the served tree in `source-media/`. Repackaging from the original Blender exports replaces the compressed GLBs. Save new artist work separately. Confirm rights before distributing any media.

## Escape chase

[Escape](escape.mp4) and the [mobile edition](escape-mobile.mp4) use the project's own Hostelers, satchels, hands, footwear, Warden, hallway and run animations. The three tracking shots use new camera paths, a running arm pose, moving lights and a rain-lit gate. The film has 156 frames at 30 fps, H.264 video and stereo AAC audio. The [result background](escape.jpg) comes from the final shot. The mix combines a synthesized bass pulse with the [credited recordings](../audio/credits.md) of rain, pursuit music, panting, shoes, boots, keys, a latch, a creak and an impact.

To rebuild, start the Vite game server on port 5186. Run `node scripts/escape-film.mjs /tmp/escape.mp4` with Chrome and FFmpeg available. Set `FFMPEG` to the binary path if needed. Use `PREVIEW=1` to check a selection of shots, `FRAMES` to change the frame folder and `REUSE=1` to encode existing full-resolution frames. Omitting the output path replaces the game editions and the result background.
