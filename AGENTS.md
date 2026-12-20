# Working on Warden Aa Raha Hai!

Read [GAME_HANDOFF.md](GAME_HANDOFF.md) for the current game, design direction and next work. See [README.md](README.md) for the rules, controls and test commands, and [DEPLOY.md](DEPLOY.md) for hosting. The owner's current request sets the scope. Treat the roadmap as suggestions.

## Start here

1. Work from the root containing the lockfile. Check existing local changes before editing. A downloaded folder might have no Git metadata.
2. Use Node 22.12+ and npm. Run `npm ci --include=dev` in a fresh checkout. This project uses npm workspaces. Run commands at the root.
3. For a local dev server run `HOST=127.0.0.1 PORT=5186 npm run dev`. Open http://127.0.0.1:5186 and skip the intro with Escape. Practice is the fastest way to see a match. Use Chrome with hardware acceleration and WebGL 2.
4. For a production check run `npm run build` and then `HOST=127.0.0.1 npm start`. The macOS launchers reuse existing dist files. Rebuild after edits and restart the server for server-side changes. Never edit generated dist files.

## Code map

| Area | Files to inspect |
| --- | --- |
| Screens and UI | `client/src/App.tsx`, `screens/Title.tsx`, `screens/Pages.tsx`, `screens/Settings.tsx`, `game/Hud.tsx`, `game/hud.css`, `style.css` under `client/src` |
| Input, camera and hands | `client/src/game/controller.ts`, `firstPerson/`, `thirdPerson/ShoulderCamera.ts`, `animation/` |
| Rendering | `client/src/game/World.tsx`, `Wing.ts`, `actors.ts`, `characters/`, `graphics/`, `assets.ts` |
| Films and results | `client/src/stores/session.ts`, `App.tsx`, `screens/Title.tsx`, `screens/Pages.tsx`, `scripts/caught-film.mjs`, [media notes](client/public/videos/credits.md) |
| Audio | `client/src/game/audio.ts`, `recordings.ts`, `client/public/audio/credits.md` |
| Session and settings | `client/src/stores/session.ts` and `settings.ts` |
| Simulation | `shared/game.ts` has rules, types and movement. `shared/scene.ts` and `shared/bounds.json` define interactions, pivots and solids |
| Network and gameplay | `server/src/index.ts` serves HTTP and Socket.IO. `rooms.ts` owns lobbies and ticks. `match.ts`, `physics.ts` and `ai.ts` handle gameplay, Rapier and practice |
| Art and hosting | `blender/heads/README.md`, `blender/REPORT.md`, `client/public/`, `render.yaml`, `scripts/render-start.sh` |

## Preserve these behaviors

- The server decides roles, item ownership, reach, catches, timers and results. Match the client's prediction to shared movement math. Update visuals and collision together when changing geometry.
- Keep Saboteur identity private. Student appearance is independent of role. Send each role, report and result to the intended recipient. Never broadcast reconnect secrets or add them to invite links, logs or saved files.
- Live state belongs to one Node process. A disconnect has a 15-second grace period. A reload loses the in-memory credential. Preserve cleanup of rooms, physics and client state at match end.
- Keep the illustrated Warden visible in the menu after loading. Preserve V and B in practice, the multiplayer host's camera setting, and the touch controls. Check hand contact, shoulder clearance and camera clipping in tight spaces.
- Use the included runtime assets for ordinary builds. The head and gear generators can overwrite editable sources. Save manual changes separately. The original whole-hostel pipeline needs external inputs described in the Blender report. Do not run it to set up a checkout.
- Keep attribution and source notes with new media. Confirm publication scope with the owner before uploading art, opening a tunnel or deploying a public service.

## Doorway, HUD and ending

- A student using Room 207 during a peek takes control of the door. Cancel the Warden's reach, let the AI step aside, and keep it from changing the student's choice before inspection. Check both opening and closing. Match the swing, hand, prompt, camera and physics to the same hinge.
- Keep active students and the Warden apart with `limitTravel` in `shared/scene.ts`. Apply it in Rapier movement, local prediction and render smoothing. Preserve sliding and backing out. Caught, escaped and offline players do not block movement. Keep catch eligibility separate from body contact.
- Keep the four starting times in `shared/game.ts` aligned with Practice and room creation. A first pickup grants the team ten seconds once per item. Keep inspection independent and update client expiry on deadline changes. After eight finds, validate key theft with server reach and visibility. Resolve shove motion against the same walls and active players as movement. Keep the gate trigger and sliding panels aligned.
- Keep C for crouch and either Shift for sprint by default. Respect custom bindings. Preserve simultaneous joystick, swipe and action input in `client/src/game/Touch.tsx`. Check 44 px minimum action targets, safe areas, the stamina ring and carried items in both orientations. Reset input on blur, rotation and pause.
- Gameplay uses locally bundled white Inter, tabular clock digits and high-contrast key prompts. Keep the illustrated menu's styling separate. Check a dark room, a lit wall, held items, both shoulders and touch layouts.
- Only the caught player sees the 1.6 s jump scare, once. Keep the Warden human, with dark brown eyes. End on the hand grabbing the lens, then black. Preserve the red-lit silhouette and white CAUGHT IN 4K heading. Use the 4K source on high-resolution screens with a 1080p fallback. Keep the victim out of the room's catch sound, since the film has its own mix. Other players finish their round. During the final catch the private result can arrive before the last snapshot. Keep the film mounted through cleanup and accept either event. Never keep a room alive for video playback.
- On timeout or once every Hosteler is caught or out, show the private winning role for `RULES.results` (3.2 s) after any catch or escape film. Keep CAUGHT IN 4K for a caught Hosteler. Show a Saboteur win only for a catch of the reported Hosteler within 12 seconds. Keep identities private. Play the 5.2-second escape film once per escaping player with a smaller mobile source. Start `outro.mp4` automatically, then return to the menu. Keep the film title, countdown and Play now prompt off the card. Preserve local skip controls and audio settings. Practice pauses in Settings. Multiplayer continues.

## Verify the relevant paths

- Baseline checks are `npm test` and `npm run build`. For room or protocol changes add `npm run test:rooms` which runs its own server.
- With the dev server above, run `TEST_SERVER=http://127.0.0.1:5186 npm run test:play` for movement, inventory, hiding, camera switching, sprint and audio. It imports dev modules. Avoid source edits during this test.
- Run `TEST_SERVER=http://127.0.0.1:5186 npm run test:mobile` for Chrome touch emulation. See [the mobile checks](review/mobile/README.md) for the six-player Low scene, frame budget and test conditions. Verify phone performance on a physical device before making frame rate claims.
- For visuals use `TEST_SERVER=http://127.0.0.1:5186 ONLY=03,04,09,18,21,25,26,29 PORTRAITS=1 LEVEL=2 CAPTURES=/tmp/warden-review node tests/visual.mjs`. Compare against [the reference captures](review/current/index.html). These are staged views. Also play a round.
- With a production server on 5173 use `npm run test:browser` for menu and practice, `npm run test:live` for a full five-client round and `PLAYERS=6 npm run test:live` for six. The latter two use strict local timing. Each needs about 95 seconds. Use [the hosting check](DEPLOY.md#verify-the-link) for a remote service.
- After building, run `npm run test:escape` and `MOBILE=1 npm run test:escape` for the last pickup, shove, escape, winner and outro. Run `npm run test:capture` and `UHD=1 npm run test:capture` for 1080p and 4K. It starts its own loopback server, stages the clock and item, uses E during a real peek and follows the AI catch through room cleanup. Run `npm run test:catch-room` for a staged early catch with five Chrome clients, including Skip, waiting and no replay. With production running, use `node tests/ending.mjs` for a real-time timeout and `FULL=1 npm run test:multiplayer` for individual results and independent video playback. Compare [gameplay and ending captures](review/ending/README.md).
- Browser checks expect desktop Chrome. State the hardware, preset and test scene for performance claims. Separate checks actually run from checks pending. Keep reports short and include changed paths and known issues.
