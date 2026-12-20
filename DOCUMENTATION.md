# Warden Aa Raha Hai! — Complete Technical Documentation & Deployment Guide

**Warden Aa Raha Hai! (Block C)** is a real-time 3D multiplayer survival-horror browser game for 5–6 players (plus solo Practice against an AI Warden). One Node.js process serves the React/Three.js frontend, runs an authoritative 60 Hz simulation backed by Rapier3D WASM physics, and keeps all rooms and match state strictly in memory (zero database or accounts).

---

## 1. Repository & Workspace Layout

The project uses **npm workspaces** (`client`, `server`) with TypeScript (`~5.9.3`) across `client/src`, `server/src`, `shared`, and `tests`.

```text
.
├── package.json                    # Root scripts, Rapier3D, dotenv, Vite/esbuild/tsx/Playwright
├── package-lock.json
├── tsconfig.json                   # Strict ES2022 + Bundler resolution across workspaces
├── render.yaml                     # Render Free Web Service Blueprint
├── .env.example                    # PORT, HOST, ALLOWED_ORIGINS, VITE_SERVER_URL, INVITE_ORIGIN
├── Start Warden Local.command      # macOS loopback launcher (127.0.0.1)
├── Start Warden.command            # macOS LAN Wi-Fi launcher (0.0.0.0)
├── scripts/
│   ├── render-start.sh             # Production Render startup wrapper
│   ├── caught-film.mjs             # FFmpeg builder for 1080p/4K jump-scare films
│   └── caught/                     # Source stills & synthesized sting audio script
├── shared/
│   ├── game.ts                     # RULES, Role/Phase/State types, shared velocity() math
│   ├── scene.ts                    # Metric hostel layout, hinges, ray(), target(), predict(), limitTravel()
│   └── bounds.json                 # 84 exported collision & trigger boxes from Blender
├── server/
│   ├── package.json                # Express ^5.1.0, Socket.IO ^4.8.1
│   └── src/
│       ├── index.ts                # HTTP server, /health, CORS, Vite dev middleware / static dist
│       ├── rooms.ts                # Lobby lifecycle, invites, rate limiter, 60 Hz loop, 30 Hz snapshots
│       ├── match.ts                # Role assignment, item spawns, interactables, noise, catch, results
│       ├── physics.ts              # Rapier3D world, capsule controller, door clearance, drops & impacts
│       └── ai.ts                   # Practice AI Warden (Brain state machine)
├── client/
│   ├── package.json                # React 19, Three.js 0.180, R3F 9, Drei 10, Postprocessing, Zustand 5, GSAP
│   ├── index.html                  # Preloads /art/menu.png
│   ├── vite.config.ts              # Vite 7 config (target: es2022)
│   ├── public/                     # Static assets served directly (~135 MiB total)
│   └── src/                        # Client UI, 3D world, shaders, animation, audio, state stores
├── blender/                        # Blender inspection, head/footwear/gear generators & REPORT.md
├── tests/                          # 14 unit, physics, multiplayer, browser & visual test scripts
└── review/                         # Staged visual galleries & Apple M1/M4 GPU profiles
```

---

## 2. Frontend Tech Stack & Architecture

### Core Packages ([client/package.json](file:///Users/digantapal/Downloads/THE%20ASSET/client/package.json))

| Technology | Version | Purpose |
| --- | --- | --- |
| **React & React DOM** | `^19.2.0` | Screen routing, menus, lobby, settings, and live HUD overlays |
| **Three.js** | `0.180.0` | WebGL2 3D rendering, skeletal animation, custom `onBeforeCompile` GLSL shaders, shadows, PMREM environment maps |
| **@react-three/fiber (R3F)** | `^9.4.0` | Declarative Three.js canvas & `useFrame` game loop |
| **@react-three/drei** | `^10.7.6` | `useTexture` (menu shader), `useGLTF` & `OrbitControls` (3D item exhibit) |
| **@react-three/postprocessing** & **postprocessing** | `^3.0.4` / `6.38.0` | `EffectComposer` pipeline (`SSAO`, `Bloom`, `ToneMapping` ACES Filmic, `HueSaturation`, `FXAA`, `Vignette`, `Noise`) |
| **MeshoptDecoder & KTX2Loader** | Three `0.180.0` addons | Runtime decoding of Meshopt-compressed `.glb` geometry and Basis/KTX2 GPU textures (`/basis/`) |
| **Zustand** | `^5` | State stores for session/snapshots (`session.ts`), settings (`settings.ts`), HUD (`controller.ts`), and asset loading (`assets.ts`) |
| **GSAP** | `^3.13.0` | UI transitions and active menu indicator animation |
| **Tailwind CSS & `@tailwindcss/vite`** | `^4.1.17` | Utility layout styling paired with [style.css](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/style.css) and [hud.css](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/hud.css) |
| **QRCode** | `^1.5.4` | Generates scannable lobby invite QR codes in-browser |
| **Fontsource** | `^5.2.x` | Self-hosted offline fonts: Inter Variable (HUD), Barlow Condensed (headings), IBM Plex Mono (timers/labels) |
| **Socket.IO Client** | `^4.8.1` | Real-time WebSocket + HTTP polling fallback communication with server |
| **Web Audio API** | Browser native | `HRTF` 3D positional audio, raycasted occlusion filtering, stereo convolution reverb, and recorded object handling |

### Frontend Modules Breakdown

#### Screens, Routing & State (`client/src/`)
- [App.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/App.tsx): Screen state machine (`intro`, `menu`, `create`, `join`, `practice`, `guide`, `settings`, `exit`, `lobby`, `game`, `results`, `outro`), lazy-loads `World` while in lobby/entry screens, unlocks `AudioContext` on user gesture, and renders `CaptureFilm` over the game during a player catch.
- [stores/session.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/stores/session.ts): Manages Socket.IO connection, `?room=` invite URL parsing, in-memory reconnect credentials, server clock offset estimation (`serverTime()`), 12-frame snapshot ring buffer (`frames`), and match expiry timers.
- [stores/settings.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/stores/settings.ts): Four display presets (**Low / Medium / High / Ultra**), FOV (`75–105°`), mouse sensitivity, audio sliders (`volume`, `music`, `ambient`, `effects`), touch toggle, and rebindable keyboard controls.
- [screens/Title.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/screens/Title.tsx):
  - `Film`: Plays `intro.mp4` (`60.5 s`) and `outro.mp4` (`16.8 s`) with autoplay fallback, mute toggle, and `Esc`/`Enter`/`Space` skip.
  - `CaptureFilm`: Plays the `1.6 s` catch jump-scare (`caught-4k.mp4` on >=2560px displays with `caught.mp4` fallback) using `caught.webp` poster and `Skip` control.
  - `Title`: Projects `menu.png` onto a fullscreen GLSL shader that dynamically animates the red brushstroke highlight over menu rows alongside floating dust particles.
- [screens/Pages.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/screens/Pages.tsx): Room creation/joining, Practice difficulty selector, Lobby with QR code + copyable invite link, Rules/Items/Controls guide, Settings, Results summary, and Exit screen.
- [screens/Exhibit.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/screens/Exhibit.tsx): Interactive 3D studio viewer (`RoomEnvironment` PMREM + 3 directional lights + `OrbitControls`) for inspecting all 8 contraband `.glb` files.
- [screens/Settings.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/screens/Settings.tsx): Display, Sound, and Controls configuration tabs.

#### 3D World, Shaders, Characters & Input (`client/src/game/`)
- [assets.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/assets.ts): Preloads environment, character, equipment, and portrait `.glb` files (selecting `LOD0`, `_lod1`, or `_lod2` by texture quality) with `MeshoptDecoder` and `KTX2Loader` (`/basis/`), and deduplicates shared GPU textures across models.
- [World.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/World.tsx):
  - Instantiates `complete_hostel`, `Wing`, `Actor` instances, contraband props, and `Beam` SpotLights.
  - Uses a dynamic `PointLight` slot pool (`8` or `10` slots) ranked by distance and door visibility, plus `SpotLight` shadow caching (`needsUpdate` only on motion/change) and shader compilation warm-up during role reveal.
  - Captures a `PMREMGenerator` environment probe for metallic reflections and scales `environmentIntensity` dynamically.
  - Runs `Scale` + `Post` (`EffectComposer` + `NormalBudget` using `EffectGroup` + `CopyPass`) to adaptively scale DPR (`0.59–1.0`) and toggle SSAO/Bloom (`economy`) when FPS drops below `32`.
- [Wing.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/Wing.ts): Strips the placeholder east corridor wall from `Block_C` and builds Rooms `204, 206, 208, 210` (beds, tables, chairs, bins, notices, ceiling fans, lights, room signs) and the exit gate (`KEY REQUIRED` / `USE KEY` / `ESCAPE`).
- [controller.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/controller.ts): Pointer-lock mouse look, `30 Hz` volatile input emission, local client prediction & reconciliation (`localPlayer()`), and `95 ms` buffered interpolation (`interpolated()`) for remote players.
- [Hud.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/Hud.tsx): Role badge, unique finds, bonus indicator, countdown timer, location & inspection status, directional exit compass (`↑ ↖ ← ...`), Saboteur/Warden radio alerts, crosshair context prompts, animated noise waveform, `Tab` objective checklist, and mobile touch controls (`Touch`).
- **Graphics Shaders (`client/src/game/graphics/`):**
  - [Surfaces.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Surfaces.ts): Subdivides corridor terrazzo slabs into 40 cm tiles with mortar joints and adds procedural height-based plaster wear/dampness on walls.
  - [Lighting.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Lighting.ts): Injects early-out distance/normal culling into Three.js's `#include <lights_fragment_begin>` shader chunk so out-of-range lights skip GGX evaluation.
  - [Atmosphere.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Atmosphere.ts): Torch `glare()` billboard shader, `reflector()` radial hotspot/ring `DataTexture`, and falling `rain()` line segments.
  - [Weather.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Weather.ts): `skyLight()` thunder flashes synced to `rain.mp3`, `windowRain()` beaded glass droplets shader on Room 207's window, and `roomDust()` shaft-lit particles.
  - [Glass.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Glass.ts): Deterministic client-side instanced glass shards, bottle neck lathe rim, and amber liquid spill when the alcohol bottle shatters.
  - [Contact.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Contact.ts) & [Detail.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Detail.ts): Dynamic support-height contact shadows for dropped items, and runtime Meshopt index simplification (`prepareDetail` / `gearDetail`) for distant gear/hands.
  - [MenuScene.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/MenuScene.tsx) & [Profile.tsx](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/graphics/Profile.tsx): Staged 3D Warden door-peek menu scene (used for visual benchmarking) and `?profile` WebGL2 GPU timer query diagnostics.
- **Characters, Hands & Animation (`client/src/game/`):**
  - [actors.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/actors.ts): Clones character rigs, strips original rigid hands/head/footwear, crops head/collar in first-person, drives `AnimationMixer` clips, solves foot placement IK, and connects arm reach targets.
  - [characters/Likeness.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/characters/Likeness.ts), [Groom.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/characters/Groom.ts), [Portrait.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/characters/Portrait.ts), [Pack.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/characters/Pack.ts), [Footwear.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/characters/Footwear.ts): Binds replacement morph-target heads (`Blink`, `Alarm`, `Scowl`, `JawOpen`), procedural skin/pore/eye-cornea/hair-strand/cloth-crease/footwear-sole shaders, spring-damped hair & backpack sway, and ankle-centered shoes/boots (`Campus` / `DutyBoot`).
  - [firstPerson/Hand.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/firstPerson/Hand.ts), [Holding.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/firstPerson/Holding.ts), [Locomotion.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/firstPerson/Locomotion.ts), [animation/TwoBone.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/animation/TwoBone.ts), [thirdPerson/ShoulderCamera.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/thirdPerson/ShoulderCamera.ts): 17-bone articulated hands with per-item grips, critically damped wrist spring + obstacle retraction, stride bob/roll/FOV kick, analytic 2-bone IK, and raycasted over-the-shoulder camera (`V`/`B`).
- **Spatial Audio (`client/src/game/`):**
  - [audio.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/audio.ts) & [recordings.ts](file:///Users/digantapal/Downloads/THE%20ASSET/client/src/game/recordings.ts): Web Audio mixer (`master` → dynamics compressor limiter → `fx`, `bed`, `score`), `HRTF` 3D panning, line-of-sight wall/door low-pass muffling (`640 Hz` behind walls), a short stereo room response, and 22 locally hosted WAV/MP3 clips. Menu navigation is silent. Cloth movements, cardboard impacts, crinkles and plastic drops have distinct recordings. Inspection uses a door knock. Keys play only on key or exit events.

---

## 3. Backend Tech Stack & Simulation Architecture

### Core Packages ([package.json](file:///Users/digantapal/Downloads/THE%20ASSET/package.json), [server/package.json](file:///Users/digantapal/Downloads/THE%20ASSET/server/package.json))

| Technology | Version | Purpose |
| --- | --- | --- |
| **Node.js** | `22.12+` (`24.x` on Render, tested on `26.0.0`) | Single-process runtime hosting HTTP, WebSockets, physics, and match state in memory |
| **Express** | `^5.1.0` | Serves `/health`, `client/dist` static files, or Vite dev middleware |
| **Socket.IO** | `^4.8.1` | Authoritative room lobbies, rate-limited input/action handling, private events (`role`, `report`, `results`), and `30 Hz` state snapshots |
| **@dimforge/rapier3d-compat** | `0.19.3` | Server-side WASM rigid-body and character-controller physics simulation |
| **dotenv** | `^17.2.3` | Reads `.env` configuration |
| **esbuild** / **tsx** | `^0.27.0` / `^4.20.6` | Bundles `server/dist/index.js` for production; runs TypeScript directly in dev/tests |

### Backend Modules & Real-Time Protocol

1. **HTTP & Entrypoint ([server/src/index.ts](file:///Users/digantapal/Downloads/THE%20ASSET/server/src/index.ts)):**
   - Exposes `GET /health` → `{"ok":true}` for Render health checks.
   - Enforces `ALLOWED_ORIGINS` on Socket.IO CORS and `allowRequest` handshake validation when set.
   - In `--dev` mode, mounts Vite middleware on the shared HTTP server; in production, serves `client/dist` via `express.static`.
   - Handles `SIGTERM` for graceful room/HTTP shutdown.

2. **Room Lifecycle & Tick Loop ([server/src/rooms.ts](file:///Users/digantapal/Downloads/THE%20ASSET/server/src/rooms.ts)):**
   - Generates 5-character room codes (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`) and builds LAN or public invite links (`invitation()`).
   - Enforces per-socket token-bucket rate limiting (`budget = 100`, refills `0.06/ms`, `maxHttpBufferSize: 16384`).
   - Runs a `6 ms` timer driving a **60 Hz fixed-timestep accumulator** (`acc` capped at `200 ms`).
   - Publishes rounded state snapshots at **30 Hz** via `io.to(r.code).volatile.emit('snapshot', snapshot)` (excluding roles, Saboteur identity, and secrets).
   - Supports 15-second reconnect grace (`RULES.reconnect`), automatic host transfer on lobby disconnect, 30-minute inactive lobby expiry, and immediate room/physics disposal (`destroy()`) once results emit.

3. **Match Rules & Privacy ([server/src/match.ts](file:///Users/digantapal/Downloads/THE%20ASSET/server/src/match.ts)):**
   - Assigns roles (`Warden`, `Saboteur`, `3–4 Hostelers` in multiplayer; `Hosteler` vs `ai` `Superintendent` in Practice).
   - Spawns 4 items in Room 207 and 4 items in Rooms `204/206/208/210`.
   - Uses shared difficulty times (5:00, 3:00, 1:30 or 1:00), one ten-second bonus per distinct item and an independent 45-second inspection. After eight finds a Hosteler can push the Warden, take the key and run through the exit. See [current rules](README.md#hostel-escape) and [the ending checks](review/ending/README.md).
   - Validates `use`, `drop`, `flash`, and `pause` commands (`pause` freezes simulation time in Practice only).
   - Handles bottle shattering (`brokenAt` timestamp on hard impact — remains evidence and can still be hidden), noise accumulation (`100%` unlocks inspection early), key transfer on carrier catch/disconnect, early match resolution when all Hostelers are caught/escaped, and private anonymized `Summary` generation.

4. **Rapier3D Physics ([server/src/physics.ts](file:///Users/digantapal/Downloads/THE%20ASSET/server/src/physics.ts)):**
   - Builds fixed wall/furniture colliders from `shared/scene.ts`, dynamic hinge colliders for 9 doors (`Door207_Hinge`, 4 almirah doors, 4 wing doors), sensor capsules for players, and dynamic rigid bodies with CCD (`maxCcdSubsteps = 3`) for the 8 items.
   - Uses `limitTravel()` + `controller.computeColliderMovement()` (autostep `0.105 m`, snap-to-ground `0.1 m`) to move players smoothly while separating active bodies without blocking caught/escaped/offline players.
   - Sweeps shape-casts for item drops (`drop()`), computes contact-force impact noise (`drainContactForceEvents`), and recovers out-of-bounds/trapped items (`recover()`).

5. **Practice AI Warden ([server/src/ai.ts](file:///Users/digantapal/Downloads/THE%20ASSET/server/src/ai.ts)):**
   - Difficulty-scaled `Brain` (`Easy`, `Normal`, `Hard`, `Very Hard`) with `Patrol`, `Listen`, `Investigate`, `Approach door`, `Peek`, `Enter room`, `Search`, `Chase`, `Inspect`, and `Catch` states, waypoint obstacle avoidance (`clear()`), and doorway etiquette when a student opens Room 207 mid-peek.

---

## 4. Assets, Media & Verification Suites

### Served Static Footprint (`client/public/`, ~135 MiB)
- `models/` (**91 MiB**): `environment/` (`29M` total across `LOD0`/`lod1`/`lod2`), `characters/` (`32M` across Hosteler/Saboteur/Warden LODs), `contraband/` (`18M` across 8 props), `portraits/` (`6.8M` for `heads.glb`, `heads_far.glb`, `atlas.jpg`, previews), `equipment/` (`4.9M` for phone, torch, hand, pack, footwear). High-detail `LOD0` models use Meshopt + KTX2/Basis Universal textures (`client/public/basis/`, `592K`).
- `videos/` (**22 MiB**): `intro.mp4` (`15M`, 60.5s H.264), `caught-4k.mp4` (`4.4M`), `caught.mp4` (`1.6M`), `outro.mp4` (`1.1M`).
- `art/` (**16 MiB**): 8 illustrated PNG backgrounds (`menu.png`, etc.) + `caught.webp`.
- `audio/` (**6.1 MiB**): 22 active local 32 kHz WAV/MP3 recordings + [credits.md](file:///Users/digantapal/Downloads/THE%20ASSET/client/public/audio/credits.md).
- `source-media/` (excluded from Git & builds): Original uncompressed `63M` `intro.mp4`, `29M` `complete_hostel.glb`, and `pack.cjs`.

### Test & Verification Scripts ([tests/](file:///Users/digantapal/Downloads/THE%20ASSET/tests/))
- `npm test`: Runs `tests/game.test.ts` + `tests/graphics.test.ts` (**40 / 40 tests** covering simulation rules, physics, pause, shatter, separation, IK, shoulder camera, footwear, shards, and Blender rigs).
- `npm run test:rooms`: `tests/reconnect.ts` (loopback Socket.IO reconnect, host transfer, room cleanup).
- `npm run test:browser`, `npm run test:play`, `node tests/wing.mjs`, `npm run test:multiplayer`: Headless Chrome Playwright checks for UI, live Practice controls/audio, cross-room traversal, and 5–6 client multiplayer lobbies.
- `tests/capture.mjs`, `tests/ending.mjs`, `tests/glass.mjs`, `tests/visual.mjs`, `tests/live.ts`, `tests/hosting.mjs`: End-to-end catch film, real-time timeout, glass fracture, staged visual/GPU profiling, 95s live load, and deployed HTTPS verification.

---

## 5. How It Is Deployed (All Environments)

Because the game runs an **in-memory Node + Socket.IO + Rapier3D physics server** even in Practice mode, **a static-only host (like GitHub Pages or plain Vercel static) cannot run it**. One Node process must stay running and serve WebSocket connections.

### Environment Variables ([.env.example](file:///Users/digantapal/Downloads/THE%20ASSET/.env.example))

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5173` | HTTP & Socket.IO listening port |
| `HOST` | `0.0.0.0` | Bind interface (`127.0.0.1` for local-only, `0.0.0.0` for LAN/cloud) |
| `ALLOWED_ORIGINS` | unset (permissive) | Comma-separated permitted CORS/Socket.IO origins (no trailing slash) |
| `INVITE_ORIGIN` | auto-detected | Overrides invite/QR base URL (`rooms.ts` otherwise picks `en0`/LAN IP on localhost) |
| `VITE_SERVER_URL` | unset (same origin) | Build-time frontend env var only needed when hosting client & server on separate domains |

### Option A: Local Mac / Development
- **Dev server (HMR + server):** `HOST=127.0.0.1 PORT=5186 npm run dev`
- **Production local:** `npm run build && HOST=127.0.0.1 npm start` (or double-click `Start Warden Local.command`).

### Option B: Same Trusted Wi-Fi (LAN)
- Run `npm run build && npm start` (or double-click `Start Warden.command`).
- Binds `0.0.0.0:5173`; `rooms.ts` detects your Mac's local IPv4 address (`192.168.x.x` / `10.x.x.x`) to generate the lobby QR code and join link.

### Option C: Temporary Public Internet Link (Cloudflare Quick Tunnel)
```sh
npm run build
HOST=127.0.0.1 PORT=5174 INVITE_ORIGIN='' ALLOWED_ORIGINS='' npm start
# In a second terminal:
cloudflared tunnel --url http://127.0.0.1:5174
```
Share the printed `https://*.trycloudflare.com` URL and create the room from that public origin so invites point to the tunnel.

### Option D: Cloud Deployment on Render (Recommended Production Setup)
Configured via [render.yaml](file:///Users/digantapal/Downloads/THE%20ASSET/render.yaml) and [scripts/render-start.sh](file:///Users/digantapal/Downloads/THE%20ASSET/scripts/render-start.sh):
- **Service type:** 1 Node Web Service (`warden-aa-raha-hai`), **Free plan**, **Singapore** region, `NODE_VERSION=24.x`.
- **Build command:** `npm ci --include=dev && npm run build` (runs `tsc --noEmit`, builds `client/dist`, bundles `server/dist/index.js`).
- **Start command:** `sh scripts/render-start.sh` — automatically exports `HOST=0.0.0.0`, `INVITE_ORIGIN=$RENDER_EXTERNAL_URL`, and `ALLOWED_ORIGINS=$INVITE_ORIGIN`, then executes `node server/dist/index.js`.
- **Health check:** `GET /health` → `{"ok":true}`.
- **Deploy trigger:** `autoDeployTrigger: 'off'` (use **Manual Deploy → Deploy latest commit** in Render Dashboard between matches so live rooms aren't wiped mid-round).
- **Render Free Limits to Know:**
  - Services sleep after **15 minutes of inactivity** (~1 min cold wake time).
  - **5 GB/month** outbound bandwidth across the workspace (including WebSocket snapshots & static models/videos).
  - **Single instance only:** Because rooms and physics live in process memory without Redis/DB, do not scale horizontally across multiple instances.
- **Verify live deployment:**
  ```sh
  TEST_SERVER=https://YOUR-SERVICE.onrender.com node tests/hosting.mjs
  ```

### Option E: Split Hosting (Separate Static CDN + Node Socket.IO Server)
1. Build the client with `VITE_SERVER_URL=https://api.your-domain.example npm run build`.
2. Host `client/dist` on your HTTPS frontend origin.
3. Run `node server/dist/index.js` on a single persistent Node host with `ALLOWED_ORIGINS=https://your-frontend.example` and `INVITE_ORIGIN=https://your-frontend.example` with WebSocket upgrades enabled.
