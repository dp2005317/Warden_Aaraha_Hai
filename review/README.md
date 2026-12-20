# Room 207 graphics review · earlier build

[See the current character and camera review](second/index.html). Measurements below predate that revision.

[Open the offline gallery](index.html) · [Blender audit](../blender/REPORT.md) · [Play and controls](../README.md)

This is a playable graphics upgrade. The close-ups still fall short of the painted references, particularly in facial anatomy, skin shading and hair. For this Mac, start with Low for responsiveness or Medium for more detail. Use High for inspecting materials.

## Evidence and comparison with supplied art

Frames 01–14 and 16–17 use the game renderer with controlled client snapshots and the HUD hidden. Frame 15 shows the running menu. The gallery also includes eight live practice captures from two browser runs using server-authorized actions. The staged frames show poses and lighting. They cannot establish that transitions are smooth throughout a match.

| Views | What changed and what remains visible |
| --- | --- |
| [01 Night](01-night.jpg) · [13 Fluorescent](13-fluorescent.jpg) | The amber desk lamp, cooler rainy window, grille shadows and floor reflections bring the two-bed room closer to the night artwork. The playable layout appears wider. Corners are flatter and the floor looks especially glossy under the tube light. |
| [02 Corridor](02-corridor.jpg) · [12 Entry](12-entry.jpg) | The moving torch and doorway light separate the uniform from the walls. The hall is warmer and more evenly lit than the blue-green silhouette painting. |
| [03 Student](03-student.jpg) · [04 Warden](04-warden.jpg) · [05 Hair](05-hair.jpg) | Added eye motion, blinking, expression blending, skin roughness and moving strands around the hairline. Strong lighting painted into the portraits doubles up with the desk lamp. Eyes can look fixed, the hair mass remains dense and the Warden's moustache reads as a clump at close range. |
| [06 Kettle](06-kettle.jpg) · [07 Phone](07-phone.jpg) | The metal picks up the study lamp and room reflections. The right hand closes around the handle and the left thumb crosses the phone. The first-person angle hides several fingertips. Wrist seams and contact errors can show during turns and reaches. |
| [08 Crouch](08-crouch.jpg) · [10 Almirah](10-locker.jpg) · [14 Inspection](14-inspection.jpg) | Lowered the pelvis, adjusted support and arm targets, and paused the practice Warden for inspection. The pose reads as a low squat. The reference shows a deeper search under the cot. Fingers can miss the latch from awkward angles. |
| [09 Shoulder](09-shoulder.jpg) · [16 Body](16-body.jpg) | The same avatar drives both views. The camera pulls forward at obstructions. Sleeves can expose the first-person crop and the character can obscure short-range targets. |
| [11 Door crack](11-crack.jpg) · [15 Menu](15-menu.jpg) | The lit face, door edge, torch, dust and red backlight follow the supplied Warden and title compositions. Adjusted the plate and hand placement. The live face has less depth than the illustration. The original title artwork appears during loading. |
| [17 Six characters](17-six.jpg) | Two active torches, four other students and one Warden share the room with the viewer. With two supplied student bases, repeated faces and clothing remain visible. |

## Measurements

Headless Chrome reported ANGLE Metal on Apple M4. The viewport was 1920 × 1080. The internal render size changed with load. Each run sampled 65 animation callbacks after a 3.8 second warmup in scene 17, with one rendering client. Values are medians except the last resolution and estimated texture allocation.

| Preset and raw samples | Internal pixels at end | Frame interval ms | CPU ms | GPU query ms | Draw calls | Triangles | Textures MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Low](low/profile.json) | 1152 × 648 | 16.7 | 4.4 | 12.54 | 546 | 352,586 | 107 |
| [Medium](medium/profile.json) | 1632 × 918 | 19.0 | 4.7 | 49.76 | 947 | 700,996 | 240 |
| [High](profile.json) | 1497 × 842 | 21.7 | 5.8 | 52.11 | 1,212 | 1,529,956 | 738 |
| [Ultra](ultra/profile.json) | 1697 × 954 | 33.4 | 7.0 | 86.00 | 1,210 | 1,529,954 | 678 |

- CPU time covers JavaScript scene update through render submission. The frame interval comes from the render loop. GPU values are the latest available asynchronous WebGL elapsed-time queries. Values can repeat and differ substantially from callback spacing. Use them as diagnostics only. Draws and triangles include shadow and postprocessing passes.
- Texture estimates sum tracked live WebGL immutable allocations, including mipmaps. They exclude renderbuffers, other allocation paths and driver overhead. High traversed the full gallery before measurement. The other presets traversed 06, 09 and 17, so cache histories differ. Ultra dropped from 1822 × 1024 during sampling. The High and Ultra results indicate substantial graphics cost.
- An earlier six-peer loopback run recorded 2,846 snapshots and 7,722,456 bytes of serialized snapshot payload for one receiving peer over the reveal and match, about 81 kB/s. This excludes protocol overhead, uploads and asset downloads. Minor animation and targeting changes followed that run.
- These samples do not establish sustained 60 FPS at native 1080p, a stable 30 FPS floor on older devices, consistent moving-shadow performance, bounded long-session GPU memory or six-device LAN performance.

## Checks performed

- The production build and 21 automated tests passed. Coverage includes finger joint chains and skin weights, arm reach, camera obstructions, physical drops, room traversal, ownership, noise, hiding, reports, catches, escape and timers.
- Five connected test clients observed the same door, light switch, flashlight, locker, eight pickups, crouched hides and key award. Reconnect, host transfer, cleanup and 20 practice world disposals were exercised. Some interactions used controlled server positions.
- Six Chrome contexts joined and rendered a match with private roles. A separate six-peer Socket.IO run covered the five-second reveal, 90-second match and cleanup. The six browsers were not timed through a full round.
- In live practice, browser input tested movement, pickup, inspection, hiding, phone light and both shoulders. A second run crossed the corridor and collected an item in 208.

## Remaining limits

- The existing skinned characters use runtime surface effects, ribbon hair and secondary motion. A higher fidelity pass needs neutral skin textures, refined facial geometry and deformation, individual hair grooms and cloth fitting. Skin scattering and cloth response are approximations. Lower detail levels lose facial morphs.
- Finger poses are authored per grip with wrist and arm IK. Reach is clamped within the skeleton while gameplay retains the original interaction distances. Each fingertip lacks independent contact solving. Wall clearance, clothing intersections, planted feet, sliding and transitions need more testing across all item, door and camera combinations.
- The shoulder camera checks furniture and eye visibility. Thin obstacles and moving doors need further adversarial angle testing. Shadows have finite resolution. Leaks can occur near edges. Torch projection detail is limited by texture sampler availability. The room probe, particles and shaft effects approximate reflections and fog. The supplied JPEG material maps remain in use.
- The host can opt into a sixth seat and shoulder view separately. Five players and first person remain the multiplayer defaults. There is no deployment.

## Reproduce locally

Start the development server from the project root in one terminal.

```sh
HOST=127.0.0.1 PORT=5186 npm run dev
```

In a second terminal run the following commands. Gallery reruns write to a separate folder. The last scene selected supplies the profile.

```sh
export TEST_SERVER=http://127.0.0.1:5186
npm test
npm run test:rooms
npm run test:play
node tests/wing.mjs
PLAYERS=6 npm run test:multiplayer
PLAYERS=6 npm run test:live
CAPTURES=review/rerun node tests/visual.mjs
LEVEL=0 ONLY=06,09,17 CAPTURES=review/rerun/low node tests/visual.mjs
LEVEL=1 ONLY=06,09,17 CAPTURES=review/rerun/medium node tests/visual.mjs
LEVEL=3 ONLY=06,09,17 CAPTURES=review/rerun/ultra node tests/visual.mjs
```

The title capture precedes the preset change on every run. Compare the preset controls on frames 06, 09 and 17 only.
