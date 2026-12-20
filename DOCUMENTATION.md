# Warden Aa Raha Hai! — Full Technical Documentation, Test Report & Visual/Bug Audit

**Warden Aa Raha Hai! (Block C)** is a real-time 3D multiplayer survival-horror browser game for 5–6 human players (plus solo Practice against an AI Warden). An authoritative Node.js + Rapier3D physics server runs the simulation in memory while a React + Three.js (`@react-three/fiber`) WebGL2 client renders the hostel wing, predicts local movement, and interpolates remote actors.

---

> **Historical audit.** The measurements and findings below describe an earlier build. For current behavior, see [the handoff](GAME_HANDOFF.md), [agent instructions](AGENTS.md) and [ending checks](review/ending/README.md). The latest changes include door handoff during peeks, Warden collision, white Inter gameplay text and a caught-player film before the private result.

## 1. Test Execution Summary

All automated test suites listed below were executed against the unmodified workspace on macOS (Apple M1, Node v26.0.0, Chrome headless via Playwright with `--enable-unsafe-swiftshader` / ANGLE Metal):

| Suite / Command | Scope | Outcome | Notes |
| --- | --- | --- | --- |
| `npm test` | `tests/game.test.ts` & `tests/graphics.test.ts` | **PASS (27 / 27)** | 640.8 ms; covers rules, spawns, Rapier drops, hiding, AI, reports, key transfer, hand skeleton/IK, shoulder camera, packed heads |
| `npm run build` | TypeScript (`tsc --noEmit`), Vite client bundle, esbuild server bundle | **PASS** | `client/dist/assets/index-*.js` (1,467.49 kB) + `World-*.js` (300.16 kB), `server/dist/index.js` (61.7 kB) |
| `npm run test:rooms` | `tests/reconnect.ts` against loopback Socket.IO server | **PASS** | Verified host transfer, 15s reconnect credential, synchronized doors/lights/pickups/hides, key transfer, and 20 match disposals |
| `TEST_SERVER=http://127.0.0.1:5186 npm run test:play` | `tests/play.mjs` live Practice match in Chrome | **PASS** | Verified intro skip, practice start, movement, item pickup, RMB inspect, crouch-hiding under bed, door open, flashlight, shoulder swap (`V`/`B`), and Web Audio decoding (`rain, dread, boots, keys, shoes, breath, creak, impact`, 7 footsteps) |
| `TEST_SERVER=http://127.0.0.1:5186 npm run test:browser` | `tests/browser.mjs` UI & menu tour in Chrome | **PASS** | Verified intro video, Create/Join/How to Play/Exhibit items/Settings/Exit pages, Practice start, pointer lock (`Locked true`), flashlight, desk pickup prompt, and pause menu |
| `TEST_SERVER=http://127.0.0.1:5186 node tests/wing.mjs` | `tests/wing.mjs` cross-room navigation | **PASS** | Walked out of Room 207, crossed corridor, opened Room 208, and aimed at Tablet pouch |
| `TEST_SERVER=http://127.0.0.1:5186/ npm run test:multiplayer` | `tests/multiplayer.mjs` 5-browser lobby & role start | **PASS** | 5 Chromium contexts joined via code & `?room=` link, readied up, started match, received private `[HOSTELER x3, SABOTEUR, WARDEN]` roles |
| `TEST_SERVER=http://127.0.0.1:5186 ONLY=03,04,09,18,21,25,26,29 PORTRAITS=1 LEVEL=2 CAPTURES=/tmp/warden-review node tests/visual.mjs` | Staged visual captures (`LEVEL=2` High) & GPU profile | **PASS** | Captured 9 staged frames + `profile.json`; 0 console/page errors |

> [!NOTE]
> `npm run test:live` (full 95s real-time match) and `PLAYERS=6 npm run test:multiplayer` were not run in this pass.

### Observed Apple M1 WebGL2 GPU Profile (`LEVEL=2` High, 1920×1080 viewport)

From `tests/visual.mjs` (`CAPTURES=/tmp/warden-review/profile.json`, ANGLE Metal Renderer on Apple M1):
- **Internal render buffer (after adaptive scaling):** `1132 × 637` (scaled down from `1920 × 1080`)
- **Frame time:** `48.7 ms` (sampled end-state; `~28–32.5 ms` in `review/current/profile.json`)
- **CPU frame submission time:** `4.5 ms`
- **Async GPU elapsed query (`EXT_disjoint_timer_query_webgl2`):** `98.85 ms` (`~56–57 ms` in `review/current/profile.json`)
- **Draw calls:** `549` | **Triangles:** `549,099`
- **Live geometries:** `365` (peaking at `391`) | **Textures:** `250` (peaking at `275`)
- **Immutable WebGL texture memory:** `688,721,160` bytes (`~656.8 MiB`)

---

## 2. Identified Glitches & Bugs

### A. Visual & Character Rendering Glitches (Observed in Captures & Shader Code)

1. **Detached Watch / Bracelet Ring on Character Left Wrist**
   - **Where:** `client/src/game/actors.ts` (lines 106–113) & `client/src/game/firstPerson/Holding.ts` (lines 303–312)
   - **Symptom:** Observed in `25-group.jpg`, `27-hall.jpg`, `39-torch.jpg` (bottom-left corner), and `24-box.jpg` (left wrist). A floating grey ring/watchband hovers around the left wrist slightly detached from the replacement hand mesh.
   - **Root Cause:** `actors.ts` strips the original finger bones and rigid `Hand*` skin mesh (`o.material.name !== 'skin' || pos.getZ(a) < 0.84 || skinWeight > 0.999`), leaving the non-skin wristwatch/cuff mesh weighted to `ForearmL`/`HandL`. When `Holding.ts` overwrites the `HandL` bone orientation (`orient(wrist, ...)`), the non-skin wrist accessory detaches from the procedural/sculpted replacement hand.

2. **First-Person "Zombie Claw" Idle Hands Blocking Lower Viewport**
   - **Where:** `client/src/game/firstPerson/Holding.ts` (lines 273–315)
   - **Symptom:** Observed in `21-idle.jpg`, `warden-hall.jpg`, `warden-wing-item.jpg`, and `11-crack.jpg`. Whenever the student is empty-handed with the flashlight off, both hands hover prominently in front of the lower viewport with fingers curled stiffly.
   - **Root Cause:** When `type === -1 && !p.flash`, `Holding.ts` enables `both = true` and places both hands in a permanent `"low, asymmetric guard"` pose at `(±0.22, -0.187, -0.31)` relative to the eye, directly inside the vertical FOV.

3. **Awkward Third-Person Student Idle Pose ("Chest Salute")**
   - **Where:** `client/src/game/firstPerson/Holding.ts` (lines 264–271) & `client/src/game/characters/Pack.ts` (lines 10–11)
   - **Symptom:** Observed in `25-group.jpg` and `03-student.jpg` (bottom-right). Both standing students hold their right hand awkwardly in front of their collarbone/shoulder, while their left arm hangs straight down.
   - **Root Cause:** `Holding.ts` attempts to IK-attach the right wrist to `GripStrap` (`new T.Vector3(-0.155, -0.146, 1.347)` in `Pack.ts` + offset `(0.005, -0.074, -0.028)`). The target sits slightly clear of the backpack strap and twists the wrist/elbow awkwardly.

4. **Severe Neck-to-Head Skin Tone & Lighting Mismatch**
   - **Where:** `client/src/game/characters/Likeness.ts` (`dermis`, lines 73–86) vs `client/src/game/characters/Portrait.ts` (`skin`, lines 68–79)
   - **Symptom:** Observed clearly in `39-torch.jpg`, `03-student.jpg`, and `04-warden.jpg`. Under flashlight illumination, the Warden's neck blows out to pale white while his face remains warm brown; in softer light, a dark horizontal band appears across the upper throat.
   - **Root Cause:** `Likeness.ts` applies custom irradiance compression (`direct / (1. + .39 * peak)`) and warm bounce to `Dermis`, whereas `Portrait.ts` applies a completely different tone curve (`throatLight / (1. + throatLight * 1.9)`) multiplied by `(1. - .63 * throat)` on the body `skin` material.

5. **Blocky Shoulders & Blotchy Cloth Shading on Uniforms**
   - **Where:** `client/src/game/characters/Portrait.ts` (`fabric`, lines 82–100)
   - **Symptom:** Observed in `04-warden.jpg`, `25-group.jpg`, `39-torch.jpg`, and `11-crack.jpg`. The Warden's shoulders show hard polygonal facets, bright specular button/zipper speckles down the chest seam, and mottled blotches.
   - **Root Cause:** `Portrait.ts` computes screen-space derivatives (`dFdx(-vViewPosition)`, `dFdy(-vViewPosition)`) of a high-frequency sine function (`sin(119.*fold) + .41*cos(221.*fold+...)`) and multiplies `diffuseColor.rgb` by `.94 + .17 * crease`. On a low-poly torso with sharp collar/shoulder topology, this exaggerates polygon faceting and produces high-frequency aliasing.

6. **Harsh Hairline Seams, Alpha-Discarded Ribbon Edges & Invisible Glasses**
   - **Where:** `client/src/game/characters/Groom.ts` (line 26) & `client/src/game/characters/Likeness.ts` (lines 180–191)
   - **Symptom:** Observed in `03-student.jpg`, `04-warden.jpg`, and `18-glasses.jpg`. Hair edges show stair-stepped hard cutouts and an abrupt forehead seam (`04-warden.jpg`); glasses lenses (`opacity: 0.026`) are almost invisible.
   - **Root Cause:** `Groom.ts` uses hard `discard` without `alphaToCoverage` or soft blending, and adds strong cool rim tint (`(.14 + .87 * rim) * vec3(.75, .86, 1.)`).

7. **Window Sill Striped Noise / Z-Fighting & Flat Red Exterior Window**
   - **Where:** `client/public/models/environment/complete_hostel.glb` (`Sill`, `distant` material) & `client/src/game/World.tsx` (lines 125–128)
   - **Symptom:** Observed in `warden-desk.jpg`, `23-bottle.jpg`, `24-box.jpg`, `33-charger.jpg`, `34-pouch.jpg`, and `03-student.jpg`. The inner window sill exhibits alternating dark/light striped artifacts across its length. Outside the window, a neighboring building's window (`distant` material) appears as a flat solid red rectangle, and tree foliage cards show bright blue silhouettes.

8. **Corridor Exit Wall Gap / End-of-Hall Framing & Missing Wing Contact Shadows**
   - **Where:** `client/src/game/Wing.ts` (lines 105–119) & `client/src/game/World.tsx` (lines 313–321)
   - **Symptom:** Observed in `warden-hall.jpg` and `27-hall.jpg`. At the east end of the corridor (`x = 7.31`), the `EXIT` / `KEY REQUIRED` door frame sits slightly proud of the corridor end grille/wall, leaving dark gaps around the sides. In Rooms 204/206/208/210 (`warden-wing-item.jpg`), furniture lacks floor contact shadows, whereas Room 207 beds have oversized `2.12m × 3.57m` black radial blobs (`29-crouch.jpg`) extending well past the `1.34m × 2.38m` cots.

9. **Contraband Model & Grip Artifacts**
   - **Alcohol bottle (`amber_bottle.glb`):** Sawtooth jagged label border and unlit solid-black cap (`warden-Alcoholbottle.jpg`, `23-bottle.jpg`).
   - **Tablet pouch (`tablet_pouch.glb`):** Appears semi-ghosted/washed out when held in front of the hand (`34-pouch.jpg`).
   - **Tangled charger (`charging_wires.glb`):** Coiled wire hangs partially clear of the palm (`33-charger.jpg`).
   - **Pizza box (`pizza_box.glb`):** Left watch clips into view; thumbs sit slightly stiff/detached from box sides (`24-box.jpg`).
   - **Phone screen (`Holding.ts` lines 48–67):** Static `CanvasTexture` hardcodes `"02:00"` and `"FLASHLIGHT ON"` at creation, never updating time or state.

10. **Baked Room 207 Reflections on Dark-Room Metals**
    - **Where:** `client/src/game/World.tsx` (lines 486–515)
    - **Symptom:** Observed in `09-shoulder.jpg` and `warden-wing-item.jpg`. Metallic props (kettle `envMapIntensity: 2.45`, metal dustbins) reflect a bright blue/amber Room 207 environment even when Room 207 lights are off or inside dark wing rooms.

---

### B. Gameplay, Networking, Input & State Glitches

1. **All User Settings & Keybindings Wiped on Load and After Every Match**
   - **Where:** `client/src/stores/settings.ts` (lines 40–48) & `client/src/stores/session.ts` (line 82)
   - **Symptom:** Custom graphics presets, FOV, mouse sensitivity, volume sliders, and rebound keys reset to defaults on every page load (`clearSettings()` runs at module import) and at the end of every match (`clearPrivate()` calls `clearSettings()`). While clearing session credentials/room state is intentional for privacy, resetting local display/audio/keybind preferences forces players to reconfigure settings before every round.

2. **No Early Match Termination When All Hostelers Are Decided**
   - **Where:** `server/src/match.ts` (lines 304–340)
   - **Symptom:** Even if all Hostelers are caught or have escaped (including solo Practice when the sole player is caught or escapes early), the match never ends early. Players must wait out the full 90-second timer (`RULES.duration`) before seeing results. Additionally, line 305 (`if (now >= this.start + RULES.duration + RULES.results) return 'destroy'`) is unreachable because `rooms.ts` (line 282) calls `destroy(r)` immediately when `tick()` returns `'results'`.

3. **Wing Room Interior Culling Bug (`z > 2.85`)**
   - **Where:** `client/src/game/Wing.ts` (line 125)
   - **Symptom:** `const visible = z > 2.85 || doors[5 + i] > 0.001` makes **all four** wing rooms (`204, 206, 208, 210`) visible simultaneously whenever the local player steps into any single wing room (`z > 2.85`), even if the other three doors are shut.

4. **Pause / Pointer-Lock Conflict & Unpaused Solo Practice**
   - **Where:** `client/src/game/controller.ts` (lines 52–59, 114–143)
   - **Symptom:**
     - Losing pointer lock for any reason (including pressing `Esc` during the 5s role reveal or browser pointer-lock revocation) immediately opens the Settings/Pause overlay (`pause()`).
     - Pressing `Esc` to resume calls `requestPointerLock()` right after `Esc`-exit, which browsers often reject during the ~1.5s pointer-lock security cooldown. Because `.catch(() => {})` ignores rejection, the UI closes pause while `captured` remains `false`, leaving the player unlocked with `"Click to look around"` mid-chase.
     - Opening Pause in solo Practice does not freeze the server simulation timer or AI Warden (`Esc` warns `"The timer keeps running"` even in solo play).

5. **Client Prediction & Interpolation Edge Cases**
   - **Where:** `client/src/game/controller.ts` (lines 180–247) & `server/src/match.ts` (lines 183–187)
   - **Details:**
     - `interpolated(s)` uses `serverTime() - 95` without guarding `b.time === a.time` (division by zero -> `NaN`) and snaps forward to `s` if snapshot jitter exceeds `95 ms`, causing remote-player rubber-banding.
     - `s.items` (physics-dropped props) and `s.doors` are not interpolated between 30 Hz server snapshots, causing visible 30 Hz stepping on high-refresh monitors.
     - `localPlayer()` does not immediately predict `body.crouch` or `enableAutostep` vertical stepping (`0.105 m` in Rapier vs rigid `y + h/2 > 0.12` block in `predict()`), leading to minor reconciliation nudges on thresholds/crouch transitions.
     - In `match.ts` (`act()`), `if (this.lastInput.get(id) === s.time)` checks exact equality with the 60 Hz tick timestamp. If a tick occurs between the client's `input` and `act` packets (sent back-to-back in `controls.use()`), the server evaluates `target()` with the prior tick's aim instead of the latest `facing`.

6. **Dynamic `<EffectComposer>` Re-Mount Hitch Under Load**
   - **Where:** `client/src/game/World.tsx` (lines 527–575)
   - **Symptom:** When FPS drops below `32` (`Scale`), `setEconomy(true)` causes React to unmount/remount postprocessing passes (`SSAO`, `Bloom`, `SMAA`/`FXAA`), triggering a frame-time spike precisely when performance is already struggling.

7. **Repository Duplicate Folder (`Warden/`)**
   - **Where:** Root workspace `/Users/digantapal/Downloads/THE ASSET/Warden/`
   - **Symptom:** Contains a nearly identical duplicate copy of the entire repository (`diff -rq` shows only `Warden`, `blender/exports`, and `__pycache__` differ), adding unnecessary disk bloat.

---

## 3. Graphics & Performance Improvement Plan

### High-Impact Performance Optimizations (Targeting 60 FPS on Apple M1 / Laptops)

1. **Reduce Active Dynamic Lights & Shadow Maps (Biggest GPU Bottleneck)**
   - **Current state:** `World.tsx` evaluates **8–10 `PointLight`s** + **2 static `SpotLight`s** (`key`, `desk`) + **1 `HemisphereLight`** + **1 camera `fill` light** + **up to 6 player `SpotLight`s** (`Beam`). Every `Beam` sets `castShadow = !!shadow || local || p.warden` and `needsUpdate = true` every frame—up to **7 shadow-casting SpotLights per frame**.
   - **Improvements:**
     - Limit real-time SpotLight shadows to **at most 2 lights** at once: `key` (or toggled room light) + the nearest/local active flashlight (and Warden's torch when within range/visible), disabling `castShadow` on distant/occluded student phone lights.
     - Update `light.shadow.needsUpdate = true` only when the actor's position/orientation actually changed beyond a small epsilon, or throttle distant shadow updates to 15–20 Hz.
     - Reduce the dynamic `lamps` pool from `8–10` to `4–6` nearest *unoccluded* lights (filter wing room lights individually per room door `doors[5 + i]`, not by `doors.some(...)`).

2. **Eliminate Double-Actor Allocation & Reduce Draw Calls (`549` -> `< 250`)**
   - **Current state:** `World.tsx` instantiates **two full `Actor` rigs** (`near` + `far`) per remote player when `textures < 2`, clones prop materials per item, and runs `SSAO` (`enableNormalPass`) which doubles geometry draw calls.
   - **Improvements:**
     - Share materials across identical props/clones where uniforms don't differ per instance.
     - Use a single `Actor` per player and swap only `SkinnedMesh` LOD geometry (or skip `lod2` duplication on desktop), avoiding 11 full `AnimationMixer` + `Portrait` + `Pack` + `Holding` instances.
     - Merge static wing corridor/room wall and floor boxes (`buildWing` in `Wing.ts`) into 2–3 static meshes (`moss`, `lime`, `stone`, `slab`) instead of ~35 separate `BoxGeometry` draw calls.
     - Pre-allocate scratch `THREE.Vector3` / `Quaternion` / `Euler` objects outside `useFrame` loops (`World.tsx`, `actors.ts`, `Holding.ts`, `TwoBone.ts`) to eliminate per-frame GC allocations.

3. **Optimize Post-Processing & Texture Memory (`~657 MiB` -> `< 250 MiB`)**
   - **Improvements:**
     - Keep `<EffectComposer>` mounted stably and toggle pass intensity/opacity via uniforms/refs instead of unmounting/remounting passes when `economy` triggers.
     - Default **High** (`preset 2`) to `SMAA` + half-res or N8AO/lightweight AO (or disable `SSAO` on High and reserve it for Ultra), as `SSAO` + `enableNormalPass` at `100%+` DPR is the primary cause of the `~56–99 ms` GPU frame time on Apple M1.
     - Downsize uncompressed/large textures in `complete_hostel.glb` (`29 MiB`) and character GLBs (`9.9–11 MiB` each) using KTX2/Basis Universal GPU-compressed textures (reduces both download size and VRAM footprint by ~4–6×).

### High-Impact Visual Quality Improvements

1. **Fix Character Seams, Skin Shading & Hair**
   - Unify the tone curve between `Likeness.ts` (`dermis`) and `Portrait.ts` (`skin`), and replace the abrupt `1 - 0.63 * throat` dark multiplier with a smooth collar ambient occlusion gradient so flashlights never create a pale-white neck under a brown face.
   - Remove or smooth the procedural `sin(119 * fold)` derivative normal perturbation in `Portrait.ts` and enable smooth vertex normals / subtle normal map on shoulders so uniforms don't look faceted.
   - Switch `Groom.ts` hair ribbons to `alphaToCoverage = true` (when MSAA is active) or dithered/soft alpha feathering, and blend the hairline base softly into the scalp texture.
   - Increase `Lenses` Fresnel reflection (`MeshPhysicalMaterial` with `transmission` or `opacity: 0.14` + `clearcoat: 1`) so glasses visibly catch corridor/phone highlights.

2. **Clean Up First-Person & Third-Person Poses**
   - Hide or lower empty-handed first-person arms out of the idle viewport (bring hands up only during sprint, crouch, interaction reach, phone light, or item hold).
   - Strip or re-weight the left-wrist watch accessory in `actors.ts` when swapping in `Holding`'s `HandL` mesh so no floating ring appears.
   - Adjust `GripStrap` target in `Pack.ts` / `Holding.ts` so the idle third-person student arm rests naturally at their side or cleanly grips the shoulder strap without hovering.

3. **Polish Lighting, Contact Shadows & Environment Details**
   - Replace static bright Room 207 PMREM reflection probe (`World.tsx` lines 486–515) with a dimmer neutral/night probe (or scale `scene.environmentIntensity` dynamically with `lit` and player room location `z`) so metals don't glow in dark rooms.
   - Fix `Sill` UVs in Room 207 and replace the flat red `distant` window outside Room 207 with a subtle dimly lit rain-streaked courtyard building window.
   - Close the east corridor end wall behind the `EXIT` door (`Wing.ts`) so no gaps appear around the doorframe, and add properly sized `1.34m × 2.38m` contact shadows under beds in both Room 207 and Rooms 204/206/208/210.
   - Tighten `Bloom` `luminanceThreshold` (`1.04` -> `1.25`) or clamp floor `roughnessFactor` floor (`0.23` -> `0.34`) in `Surfaces.ts` to reduce blown-out terrazzo floor glare spots.

---

## 4. Full Technical Architecture & Game Documentation

### 4.1 Tech Stack & Dependencies

| Layer | Technologies |
| --- | --- |
| **Client UI & State** | React 19, TypeScript, Tailwind CSS v4, Zustand, GSAP, `qrcode` |
| **3D & Audio** | Three.js, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `postprocessing`, `MeshoptDecoder`, Web Audio API (`HRTF` Panner + Convolver reverb + SpeechSynthesis) |
| **Networking** | Socket.IO (`socket.io` / `socket.io-client`) over WebSocket with HTTP long-polling fallback |
| **Server & Physics** | Node.js (22.12+ / tested on 26.0.0), Express, `@dimforge/rapier3d-compat` (`0.19.3`) |
| **Build & Test** | Vite 7, `esbuild`, `tsx`, `node --test`, Playwright (Chromium) |

### 4.2 Repository Structure

```text
.
├── client/
│   ├── index.html                  # Root HTML entry, preloads /art/menu.png
│   ├── vite.config.ts              # Vite build config (target es2022)
│   ├── public/                     # Static media served by Express/Vite (~188 MiB total)
│   │   ├── art/                    # 8 PNG illustrations (16 MiB total; menu.png = 2.2 MiB)
│   │   ├── audio/                  # 8 recorded WAV/MP3 clips (2.4 MiB) + credits.md
│   │   ├── models/                 # GLBs + portrait textures (107 MiB total)
│   │   └── videos/intro.mp4        # 60.5s opening film (63 MiB)
│   └── src/
│       ├── App.tsx                 # Screen router, lazy-loads World, unlocks Web Audio
│       ├── style.css               # UI typography, menu overlay, HUD, touch controls, responsive rules
│       ├── stores/
│       │   ├── session.ts          # Socket.IO client, clock sync, snapshot buffer, reconnect credential
│       │   └── settings.ts         # Presets (Low/Med/High/Ultra), keybindings, volume, FOV
│       ├── screens/
│       │   ├── Title.tsx           # Intro video player & interactive illustrated menu shader
│       │   ├── Pages.tsx           # Create/Join/Practice, Lobby (QR), Guide, Results, Options, Exit
│       │   ├── Settings.tsx        # Display, Sound, Controls tabs + key rebinding
│       │   └── Exhibit.tsx         # 3D OrbitControls showcase for the 8 contraband GLBs
│       └── game/
│           ├── World.tsx           # R3F Canvas, lighting pool, Flashlights, Postprocessing, Adaptive DPR
│           ├── Wing.ts             # Procedural Rooms 204/206/208/210, Exit gate & room culling
│           ├── Hud.tsx             # Role HUD, timer, noise waveform, compass, reveal/checklist, Touch UI
│           ├── controller.ts       # Pointer lock, input polling (30 Hz), prediction & interpolation
│           ├── actors.ts           # Character assembly, animation mixer, leg IK, first-person crop
│           ├── assets.ts           # GLB/texture preloader & shared texture pooling
│           ├── audio.ts            # Spatial HRTF audio, door occlusion LPF, reverb, Hindi speech
│           ├── recordings.ts       # AudioBuffer loader, randomized footstep slots, rain/dread loops
│           ├── animation/TwoBone.ts# Analytic 2-bone limb IK solver
│           ├── characters/         # Likeness.ts (dermis/corneas), Groom.ts (hair), Pack.ts, Portrait.ts
│           ├── firstPerson/        # Hand.ts (17-bone rig + grips), Holding.ts (spring/IK), Locomotion.ts
│           ├── thirdPerson/        # ShoulderCamera.ts (raycast retraction, shoulder swap)
│           └── graphics/           # Atmosphere.ts (glare/reflector/rain), MenuScene.tsx, Profile.tsx, Surfaces.ts
├── server/src/
│   ├── index.ts                    # Express HTTP, /health, CORS/origin checks, Vite dev / static dist
│   ├── rooms.ts                    # Room lifecycle, rate limiter, 60 Hz sim loop, 30 Hz rounded snapshots
│   ├── match.ts                    # Role assignment, item spawns, interactables, noise, catches, win logic
│   ├── physics.ts                  # Rapier3D world, capsule character controller, door clearance, item drops
│   └── ai.ts                       # Practice Warden AI state machine (Patrol/Peek/Listen/Investigate/Chase/Catch)
├── shared/
│   ├── game.ts                     # Constants (RULES), types (State, Player, Item, Input), shared velocity math
│   ├── scene.ts                    # Metric room layout, wing builder, hinges, raycaster, target(), predict()
│   └── bounds.json                 # 84 exported collision & trigger volumes from Blender
├── tests/                          # Unit, integration, live multiplayer, browser, and visual test scripts
├── blender/                        # Blender inspection scripts, gear/head generators & REPORT.md
├── review/                         # Reference galleries (index.html, current/, second/)
├── render.yaml & scripts/          # Render Free Blueprint & startup script
└── Start Warden*.command           # macOS local & LAN launchers
```

### 4.3 Gameplay Rules & Mechanics (`shared/game.ts`, `shared/scene.ts`, `server/src/match.ts`)

#### Timing & Session Rules (`RULES` in `shared/game.ts`)
- **Players:** `5` default (`RULES.minPlayers`) or `6` optional (`RULES.maxPlayers`) in multiplayer; `1` human + `1` AI Warden (`Superintendent`) in Practice.
- **Role Reveal (`RULES.reveal`):** `5,000 ms` private role screen before movement/actions unlock.
- **Match Duration (`RULES.duration`):** `90,000 ms` (90 seconds).
- **Inspection Unlock (`RULES.inspection`):** `45,000 ms` (45 seconds), OR immediately if `noise >= 100`, OR immediately when all 8 items are hidden and the exit key is awarded.
- **Results Screen (`RULES.results`):** The current build shows CAUGHT IN 4K for a caught Hosteler or Game Over for everyone else for `3,200 ms` after any catch film. The spoiler then plays automatically before the menu returns.
- **Reconnect Grace (`RULES.reconnect`):** `15,000 ms` in-memory credential window (lost on tab reload).

#### Roles & Win Conditions
| Role | Count (5p / 6p) | Objective & Abilities | Win Condition |
| --- | --- | --- | --- |
| **Hosteler** | 3 / 4 (1 in Practice) | Search Rooms `204, 206, 207, 208, 210` for 8 contraband items. Carry 1 at a time (`weight` slows speed by `1 - 0.16 * mass`). Hide under beds (must crouch), in Room 207 almirahs (door open `>= 0.65`), or in dustbins (rejects kettle & pizza box). Last hider receives the **Exit Key**. Unlock the gate past Room 210 (`x: 7.23, z: 1.575`) and escape individually. | Escape through the unlocked exit gate before time expires. |
| **Saboteur** | 1 / 1 (none in Practice) | Visually identical to Hostelers. Cannot pick up or hide items. Aim at a visible Hosteler within `7 m` and press Interact (`E`) to privately radio their name and room to the Warden (`4 s` cooldown; `12 s` catch window). | At least 1 Hosteler is caught by the Warden while under an active report (`this.assisted > 0`). |
| **Warden** | 1 / 1 (AI in Practice) | Identifiable by khaki uniform and warm torch (`51` intensity, `11 m` range). Before Inspection starts, confined to Corridor (`0.46 <= z <= 2.68`) and can **peek** doors (`0.135` open angle). Once Inspection starts, enter any room and catch eligible Hostelers within `1.95 m` (`held item`, `active report`, OR `key/unlocked`). | Zero Hostelers escape (`escaped === 0`). |

#### Contraband Items (`shared/scene.ts`)
Four items spawn randomly across Room 207 pads and four spawn across the wing room beds (`escapePads`):

| ID | Label | Weight (kg) | Friction | Bounce | Bin Allowed | Sound Kind |
| --- | --- | ---: | ---: | ---: | --- | --- |
| 0 | Electric kettle | 0.90 | 0.43 | 0.12 | No | `metal` |
| 1 | Bluetooth speaker | 0.60 | 0.58 | 0.13 | Yes | `plastic` |
| 2 | Pizza box | 0.25 | 0.86 | 0.04 | No | `card` |
| 3 | Energy drink | 0.35 | 0.36 | 0.28 | Yes | `can` |
| 4 | Cigarette pack | 0.04 | 0.67 | 0.06 | Yes | `card` |
| 5 | Alcohol bottle | 0.65 | 0.36 | 0.19 | Yes | `glass` |
| 6 | Tangled charger | 0.18 | 0.78 | 0.05 | Yes | `plastic` |
| 7 | Tablet pouch | 0.035 | 0.65 | 0.04 | Yes | `foil` |

#### Movement, Stamina & Noise
- **Speed (`shared/game.ts` `velocity()`):** Walk `2.25 m/s`, Crouch `1.08 m/s`, Sprint `4.05 m/s` (scaled by `1 - weight * 0.16`).
- **Stamina:** Drains at `24/s` while sprinting, regenerates at `13/s` when not holding sprint.
- **Noise Events (`match.ts`):**
  - Student footsteps: Crouch `+0.2`, Walk `+1.5`, Sprint `+4.0` (decays at `3/s` continuously).
  - Actions: Pickup `+3`, Hide `+5`, Almirah `+7`, Open room door `+8`, Close room door `+25`, Light off `+3`, Light on `+12`.
  - Dynamic drop (`Q`): Impact force scaled `5–35` (`35–50` if loud), reduced to `34%` on `Bed`/`Blanket`/`Pillow`.

### 4.4 Network Protocol (`server/src/rooms.ts` & `client/src/stores/session.ts`)

- **Simulation Rate:** `60 Hz` fixed-timestep accumulator (`6 ms` interval, `acc` capped at `200 ms`).
- **Snapshot Rate:** `30 Hz` (`volatile.emit('snapshot', ...)`), coordinates rounded to `0.0001 m` (`round()`).
- **Rate Limiting:** Per-socket token bucket (`budget = 100`, refills `0.06/ms`, `maxHttpBufferSize = 16384` bytes).
- **Client → Server Events:**
  - `enter`: `{ mode: 'create' | 'join' | 'practice', name, code?, six?, thirdPerson?, difficulty?, secret? }`
  - `ready`: Toggle lobby ready state
  - `start`: Host starts match when `players.length === capacity` and all ready/online
  - `input`: `{ seq, forward, right, yaw, pitch, crouch, sprint }` (sent at `30 Hz` + on key state changes)
  - `act`: `{ seq, command: 'flash' | 'use' | 'drop', expected? }` (monotonic `seq` checked per member)
  - `clock` / `leave`
- **Server → Client Events:**
  - `member`: `{ code, id, secret }`
  - `lobby`: `Lobby` state (roster, host, QR/invite link, capacity, `thirdPerson`)
  - `role`: `{ role, state, thirdPerson }` (sent privately per socket)
  - `snapshot`: Public `State` (never includes `role` or `Saboteur` identity)
  - `report`: Private `Report` `{ name, location, until }` sent only to Warden and Saboteur
  - `sound`: `{ source, kind, strength }` spatial audio trigger
  - `results`: Private `Summary` without player names, IDs, or room codes
  - `issue` / `closed`

### 4.5 Graphics, Audio & Asset Pipeline

- **Display Presets (`client/src/stores/settings.ts`):**
  - **Low (`0`):** `60%` resolution, `0` global shadows (local/Warden torches still cast), `lod2` textures/models, no AO/Bloom/Beams/AA/Grain (default on coarse pointer/mobile).
  - **Medium (`1`):** `85%` resolution, `512` shadows, `lod1` models, Bloom + Beams + SMAA + Grain.
  - **High (`2`, desktop default):** `100%` resolution, `1024` shadows, full `LOD0` models + `heads.glb` morphs, SSAO + Bloom + Beams + SMAA + Grain.
  - **Ultra (`3`):** `130%` resolution, `2048` shadows, full `LOD0`, `multisampling={2}` instead of SMAA, SSAO + Bloom + Beams + Grain.
- **Asset Transfer Footprint (`client/public/`):** `188 MiB` total (`63 MiB` `intro.mp4`, `107 MiB` GLBs/textures, `16 MiB` PNG illustrations, `2.4 MiB` audio). High/Ultra clients load `~70+ MiB` of GLBs (`complete_hostel.glb` `29M`, `hosteler.glb` `9.9M`, `saboteur.glb` `11M`, `warden.glb` `10M`, `heads.glb` `5.0M`, plus equipment & `lod2` models).
- **Audio Engine (`client/src/game/audio.ts` & `recordings.ts`):** Uses `HRTF` 3D panning, line-of-sight wall/door occlusion (`visible()` drops LPF cutoff from `14,000 Hz` to `550 Hz`), procedural `0.83 s` stereo convolution reverb, randomized 400 ms footfall slots (`shoes.wav`, `boots.wav`), continuous `rain.mp3` & `dread.mp3` crossfaded by window proximity and Warden distance, synthesized oscillators/filtered noise fallback, and optional `hi-IN` local Web SpeechSynthesis alerts.

### 4.6 Running, Testing & Deployment

- **Environment Variables (`.env.example`):** `PORT` (`5173`), `HOST` (`0.0.0.0`), `ALLOWED_ORIGINS`, `VITE_SERVER_URL`, `INVITE_ORIGIN`.
- **Local Development:** `HOST=127.0.0.1 PORT=5186 npm run dev` (Express + Vite middleware on single port).
- **Production Build & Start:** `npm run build && npm start` (or double-click `Start Warden Local.command` / `Start Warden.command` on macOS).
- **Render Hosting (`render.yaml` & `scripts/render-start.sh`):** Free Node 24 web service in `singapore` region, `/health` probe, auto-sets `INVITE_ORIGIN` and `ALLOWED_ORIGINS` from `RENDER_EXTERNAL_URL`. Note Render Free sleeps after 15 idle minutes and includes 5 GB monthly workspace outbound bandwidth.
