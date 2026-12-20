# Room 207 · lighting and movement

Open [the interactive comparison](index.html) and drag the divider to compare the same camera position. Captures come from the running renderer. Animation, rain and the timing of adaptive resolution may differ between frames.

- The window adds a layer of falling beads on High and Ultra. A pair of soft light changes follows the storm recording. Disabling motion suppresses those changes. Individual dust particles catch the selected beam.
- Camera movement accounts for crouching and standing teammates. The flashlight converges toward the sight line and resets its aim on activation. Light slots fade near their selection boundary. Prop shadows check the surface underneath the rotated object.
- Characters breathe at different rates, glance at visible nearby players and show exertion in the jaw. Skin, cloth and facial details use the existing models. Distant actors share the lower-detail head geometry, keeping their animated expressions and current skeleton.

## Reproduce

Run the dev server on 127.0.0.1 port 5186. From the root in a second terminal run the following.

```sh
ONLY=01,02,03,04,06,07,09,13,18,21,25,26,29,35,39 PORTRAITS=1 LEVEL=2 CAPTURES=/tmp/warden-compare node tests/visual.mjs
```

For each run the test ends with three characters in Room 207. The profiles cover 65 frames each in headless Chrome on Apple M1 with ANGLE Metal, a 1920 × 1080 viewport and an adaptive 1132 × 637 buffer on High.

| Profile | Triangles per frame | Average FPS |
| --- | ---: | ---: |
| [Previous](before/profile.json) | 680,125 | 44.4 |
| [Updated](after/profile.json) | 403,033 | 43.1 |

FPS uses 1000 divided by mean frame duration in milliseconds. These short samples measure a stationary viewpoint. They cannot predict frame rate on phones, other computers or during a busy chase.
