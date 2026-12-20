# Warden Aa Raha Hai! · Game handoff

**Pitch** — The Warden is coming. A group of students must find eight banned objects, take the Warden’s key and escape a hostel wing during a storm. One student is secretly working with the Warden.

This is an existing browser game. A Node server runs the simulation, including solo practice. A browser renders the 3D world, predicts the local player's movement and interpolates the other players. No Blender installation is needed to play.

## What a round feels like

The players see the Room 207 opening film, then an illustrated menu. In practice, pick Easy (5:00), Normal (3:00), Hard (1:30) or Very Hard (1:00) to face an AI Warden alone. The multiplayer host can select the same times. Fill five or six seats and ready up. A private five-second reveal precedes the clock.

| Role | Objective |
| --- | --- |
| 3 or 4 Hostelers | Search Rooms 204, 206, 207, 208 and 210. Earn ten seconds for each distinct pickup. After eight finds, push the Warden for the key using E or Use. Run through the gate past 210. Each Hosteler must escape individually. |
| 1 Saboteur | Look like any student. Report a visible Hosteler within seven metres. Win if the Warden catches a reported target during the 12-second window. |
| 1 Warden | Patrol and peek before inspection. Enter after 45 seconds, a full noise meter or the eighth find. Catch eligible students and prevent every escape. |

Four items begin in Room 207. Each other room contains one. Look for the kettle, speaker, pizza box, energy drink, cigarette pack, bottle, charger and tablet pouch. Carry one at a time. Crouch to hide it under a bed, try an open almirah in 207 or use an appropriate bin. The kettle and pizza box are too large for bins. Running, switching lights and dropping objects can give you away. Dropped bottles shatter on the server. The pile stays exposed until a Hosteler with free hands uses E to clean it up. Cleanup counts as hiding the bottle.

**Controls** — WASD and mouse to move and look, E or left click to interact, F for light, Q to drop, right click to inspect, hold C to crouch, hold either Shift to sprint, Tab for objectives and Esc for settings. V switches first-person and shoulder view. B changes shoulders. The host must allow shoulder view in multiplayer. Practice enables it automatically.

**Room doors** use signed fractions. Positive angles open into rooms and negative angles open into the corridor. Use the signed value with `hinge` and its absolute value for light, visibility and open checks. The server keeps the same direction through a peek or a partially completed swing.

**Mobile fullscreen** is requested on the first touch click on the intro, main menu or start button. The document root stays mounted across films and the game. The manifest supports a home-screen launch. No service worker caches the multiplayer client.

**Touch controls** — Drag the left stick to move, swipe the scene to look and tap Sprint or Crouch to toggle. Sprint shows stamina in its outer ring. Use highlights when an interaction is available. Inspect is a hold action. Drop appears while carrying. Test these controls with `TEST_SERVER=http://127.0.0.1:5186 npm run test:mobile` against the development server.

## Key theft and escape

The first pickup sets `Item.foundAt` permanently for the round. Hiding remains a defensive option. Each first find extends the shared deadline without moving inspection. After the eighth find the HUD points to the Warden. A visible, aimed push drops the carried object, gives the key to the pusher and sends the Warden into a 2.2-second stagger. Approach the exit to unlock it automatically, then keep moving to cross the threshold. Other Hostelers can follow. If the holder is caught or disconnects, the key transfers to an active Hosteler. An absent Warden forfeits the key after the reconnect grace period and eight finds.

## Doorway and readable controls

Opening Room 207 while the Warden peeks cancels the reaching animation. In Practice he steps back and watches the door until inspection. The panel stops if a player physically blocks the swing. Step clear to let it finish. The Warden and active students keep 0.76 m between their centres. The same movement constraint runs on the server and client. A collision alone never qualifies someone for a catch.

The white Inter overlay in `client/src/game/hud.css` covers the clock, role, objective, location, inventory, interaction hints and noise. Keep the illustrated menu and its original type treatment. Check [current captures](review/ending/README.md) when changing either view.

## Round ending and local settings

Practice freezes the simulation and AI while Settings is open. Multiplayer continues. Rounds end on timeout or once all Hostelers are caught or have escaped. A caught player sees a 1.6-second Warden jump scare once. If the round continues, that player returns to the waiting view. The last catch can reach the browser through the private summary alone. Room cleanup happens immediately. Keep the Warden’s eyes natural. His hand grabs the camera before the cut to black. Escaping plays a 5.2-second montage in 1080p or 720p. The edit combines intro footage, a 3D chase and two photographic stills. See [the edit notes](client/public/videos/credits.md#escape-through-the-gate). The private card names the winning role, retains CAUGHT IN 4K for a caught Hosteler and shows a Saboteur win only for a confirmed catch of the same reported Hosteler within 12 seconds. A Hosteler who escapes can win alongside the Saboteur. Run `npm run test:escape` after building and repeat with `MOBILE=1`. It stays for 3.2 seconds, with no visible countdown or spoiler title. The supplied 16.8-second closing film starts automatically, then the illustrated menu returns. After building, use `npm run test:capture` for the doorway and catch. Use `npm run test:catch-room` to verify an early catch stays private. Run `node tests/ending.mjs` against the production server for a full timeout. See [film sources and rebuild instructions](client/public/videos/credits.md). Only preferences persist across reloads.

## Current direction and assets

- Aim for realistic, tense survival horror with readable faces and low light. The owner wants the original [Warden illustration](client/public/art/menu.png) on the menu. Keep character models in gameplay.
- The three Blender heads have two detail levels, expression shapes, separate eyes and hair. One student has 3D glasses. The face texture was generated from supplied references. The likenesses are approximations. See [editable files and generation notes](blender/heads/README.md).
- The hand has a 17-joint rig, individual fingers and item-specific poses. The pack has padded straps, canvas, a front pocket, fitted zippers and brass hardware. Movement includes wrist lag, crouch smoothing, sprint changes, shoulder collision and a close-range hand adjustment.
- The game uses recorded shoes, boots, keys, hinges, rain and thunder alongside recorded knocks, breathing, heartbeat, metal and glass. The score mixes a dark string bed with a proximity and inspection layer built from recorded cello. See [audio sources](client/public/audio/credits.md). The recordings work offline once served locally. Menu navigation is silent. Pickup and hiding use cloth recordings. Keys are reserved for the final find, key transfers and the exit. Inspection uses a knock.
- Practice uses a clearance grid in `server/src/navigation.ts` for the Warden. A blocked leaf waits for the player to step clear and resumes automatically. Movement, sliding and reversing are checked on both sides of contact.
- The WebGL renderer uses cached shadow maps, a projected soft shadow under actors and torch bounce at the first obstacle. Lighting includes a soft window grille pattern on the Room 207 floor and warm reflected light around the desk. Contact shadows share one instanced draw. Distant footwear and pack hardware use fewer triangles. The adaptive pixel budget targets 60 FPS. Touch devices start at one rendered pixel per CSS pixel on Low, with a limit for large screens. See [the mobile checks and profiles](review/mobile/README.md). [Footwear.blend](blender/heads/Footwear.blend) and the GLB are generated by `blender/scripts/footwear.py`. Run the browser checks after editing light shaders or equipment.
- [The gallery](review/current/index.html) includes 27 staged captures. The [three-character profile](review/current/profile.json) measured about 30 FPS on an Apple M1 in headless Chrome with a 1920 × 1080 viewport. High had reduced the internal buffer to 1132 × 637. This is one scene, not a guaranteed minimum or a mobile benchmark.

## How to continue

1. **Test with friends across networks.** Follow [DEPLOY.md](DEPLOY.md). Start with one room. Verify invitations, private roles, reconnection, timing and cleanup on actual Wi-Fi and mobile data. The project has no confirmed live public deployment.
2. **Reduce the first download.** Measure a cold load with browser networking tools. The opening film and high-detail models dominate the transfer. Try a smaller video, earlier skipping and staged model downloads. Keep the source film and compare quality and time to first control.
3. **Improve frame pacing.** Profile the crowded corridor, both shoulder views and moving flashlights. Compare frame times, resolution and memory on a phone and laptop. Check that the pack stays on the torso and fingers stay on each prop across all eight grips.
4. **Playtest the rules before expanding.** Track where a group gets stuck, how often the last key transfers and whether players hear approaching boots clearly. Compare the four starting times with the same eight-item challenge.

These are proposed priorities. Public load capacity, mobile performance and restricted-network behavior remain unverified. There is no account system, saved progression or database. Avoid restarting the server during a game.

## Prompt for the next AI agent

> Continue the existing Warden Aa Raha Hai! project. Read AGENTS.md, GAME_HANDOFF.md, README.md and DEPLOY.md first. Inspect the current files and preserve my edits. Keep the illustrated Warden menu, original characters, realistic hands and pack, both camera modes, spatial audio, private multiplayer roles, Warden collision, student control of the door during a peek, white HUD and jump scare and CAUGHT IN 4K sequence. Start by reproducing the current build and testing the part you will change. My next goal is [insert one goal]. Implement it in this project, test it, rebuild the launcher files and give me a short summary with evidence, remaining issues and how to try it. Ask before publishing the game or uploading the project.
