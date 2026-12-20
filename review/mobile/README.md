# Mobile controls and lighting

In Practice, try moving with the left thumb, swiping with the right and tapping Sprint. Tap Crouch to stop sprinting and get low. Release the stick to recover stamina. Hold Inspect after picking up an item. Rotate while carrying it and make sure the hand, item and controls stay visible.

[Menu](menu.jpg) · [Landscape](../ending/landscape.jpg) · [Sprint](sprint.jpg) · [Portrait](../ending/portrait.jpg) · [Inspect](inspect.jpg)

[Window and desk light](01-night.jpg) · [Corridor](02-corridor.jpg) · [Phone light](39-torch.jpg)

## What was measured

Desktop Chrome on an Apple M4 with ANGLE Metal, 65 samples per view. Low used an 844 × 390 touch viewport at device scale factor 2. The camera was in Room 207 with six characters including the viewer, the local phone and the Warden’s flashlight on. High used a 1920 × 1080 desktop viewport with the overhead light on and three characters in view. Values are medians. Browser frame intervals clustered near 16.7 ms. GPU timer queries return asynchronously and can repeat a reading across frames.

| Run | Drawing buffer | Draw calls | Triangles | GPU time | Frame interval |
| --- | --- | ---: | ---: | ---: | ---: |
| [Low before](low-before.json) | 422 × 195 | 253 | 334,163 | 4.63 ms | 16.6 ms |
| [Low at the same resolution](low-equal.json) | 422 × 195 | 230 | 301,655 | 4.05 ms | 16.7 ms |
| [Low with new defaults](low-final.json) | 844 × 390 | 230 | 301,655 | 6.59 ms | 16.7 ms |
| [High before](high-before.json) | 1574 × 885 | 238 | 306,006 | 18.05 ms | 16.7 ms |
| [High with new defaults](high-final.json) | 1920 × 1080 | 218 | 283,452 | 23.86 ms | 16.7 ms |

The [new Low view](after.jpg) rendered four times as many pixels as the [earlier view](before.jpg). Both new default views used more GPU time at the higher resolution. At equal resolution Low took about 13% less GPU time in this sample. These are short stationary scenes. Real phone frame rates, memory pressure, battery life and thermal throttling remain unmeasured.

## Repeat locally

Run the dev server from the project root in a separate terminal. Run each check on its own.

```sh
export TEST_SERVER=http://127.0.0.1:5186
npm run test:mobile
npm run test:play
MOBILE=1 LEVEL=0 PORTRAITS=1 ONLY=01,02,07,17,25,39 CAPTURES=/tmp/warden-low node tests/visual.mjs
MOBILE=1 LEVEL=0 RENDER_PERCENT=50 PORTRAITS=1 ONLY=01,02,07,17,25,39 CAPTURES=/tmp/warden-half node tests/visual.mjs
LEVEL=2 PORTRAITS=1 ONLY=01,02,03,04,07,09,18,21,25,26,29,39 CAPTURES=/tmp/warden-high node tests/visual.mjs
```

The mobile test uses Chrome emulation and a live Practice round. The visual script stages scenes. It records the last selected view in profile.json. Check the actual drawing buffer because adaptive resolution can change during the run.
