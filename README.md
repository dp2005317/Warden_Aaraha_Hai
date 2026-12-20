# WARDEN AA RAHA HAI!

A browser horror game for five or six individual players, plus solo practice. One Node process serves the game and keeps live rooms in memory. The supplied Room 207 movie, artwork and processed models are included in the project.

**[Game summary and next steps](GAME_HANDOFF.md)** · **[AI agent instructions](AGENTS.md)** · **[Play across networks and deploy for free](DEPLOY.md)**

The [current graphics gallery](review/current/index.html) shows the illustrated menu, the three character faces, first-person grips and both third-person shoulders. The [previous gallery](review/second/index.html) covers the earlier models.

## Play

Open **http://localhost:5173** while the server is running. On macOS, **Start Warden Local.command** starts the server for this Mac only and installs missing dependencies on the first run. Keep its terminal open while playing. To host for friends on the same trusted Wi-Fi, stop the local server with Ctrl+C, then double-click **Start Warden.command**. The following commands also start a network-accessible server. Run them inside the folder containing this README. Use Node 22.12+ or a newer compatible release and npm. This copy was tested with Node 26 on macOS.

```sh
npm install
npm run build
npm start
```

For development, use `npm run dev` instead of the build and start commands. Both modes use port 5173 by default. Stop the running process with Ctrl+C before changing modes. Use Chrome with WebGL 2 and hardware acceleration. Practice also connects to the game server. Online players open the host's public HTTPS address directly.

1. Watch the 60.5 second opening or press **Esc**, **Enter** or **Space** to skip it. If the browser starts muted, click the video or **Enable sound**. Use the arrow keys and Enter or point and click on the menu.
2. To play alone, choose **Practice**, select a difficulty and start. To play together, choose **Create room**, enter a nickname and share the QR code or link with friends on the same network. They can also open the game on that host and enter the five-character code. Guest Wi-Fi isolation and firewalls can block local connections.
3. Everyone must finish loading and select **Ready up**. The host selects **Start match**. Five seats and first-person view are the defaults. A host can enable a sixth seat or shoulder view independently when creating the room. Your role is private for five seconds before play begins. Click inside the game for mouse look. On devices with restricted pointer lock, drag to look.
4. **How to play → Items** includes an interactive viewer of the eight original GLBs. Select a row, drag to rotate and scroll to zoom.

| Input | Action |
| --- | --- |
| WASD and mouse | Move and look |
| E or left click | Use the object under the crosshair |
| F | Phone light or Warden torch |
| Q | Release the carried item |
| Right mouse button | Hold to examine the item |
| C | Hold to crouch |
| Either Shift | Hold while moving to sprint. Release to recover stamina |
| V / B | Toggle shoulder camera / change shoulder in practice or when enabled by the host |
| Tab | Hold to see the objective and item checklist |
| Esc | Release mouse capture and open settings. Practice pauses. Multiplayer keeps running |

Rebind keys or enable **Touch controls** under **Settings → Controls**. The old default key pair updates automatically. Custom bindings take priority.

**Playing on a phone**

Tap the intro or choose a mode to enter fullscreen on supported phones. **Settings → Display → Toggle fullscreen** lets you exit or try again. The game stays playable in a tab if the browser declines the request. On iPhone, open the game in Safari and choose **Share → Add to Home Screen**. Enable **Open as Web App** if shown, then launch Warden from the icon. The game still needs a live server. Use a URL reachable from the phone.

Drag the left stick and swipe the scene with your other thumb to look. Tap **Sprint** or **Crouch** once to turn it on and again to walk. Choosing one turns the other off. The ring around Sprint shows stamina. Stop moving to recover it. Tap **Use** when the hand lights up. While carrying an item, hold **Inspect** or tap **Drop**. The camera and shoulder buttons appear when allowed. Tap the checklist for objectives and the pause icon for Settings. See [landscape](review/ending/landscape.jpg) and [portrait](review/ending/portrait.jpg).

Touch devices start on Low with adaptive resolution. Display presets change render resolution and effects. A texture change takes effect on the next load. Sustained slow frames reduce resolution and can suspend ambient occlusion and bloom. Resolution and effects recover when frame times allow.

## Hostel Escape

The server assigns one role to each player. There are no bots in multiplayer. A five-second private reveal precedes play. Choose a difficulty in Practice or when creating a room. Easy starts at 5:00, Normal at 3:00, Hard at 1:30 and Very Hard at 1:00. Practice defaults to Normal and multiplayer defaults to Hard. Difficulty also controls the AI in Practice. A catch or escape settles that player’s fate. When the clock expires or the last Hosteler is caught or escapes, everyone gets an individual outcome.

- **Three Hostelers** (four in a six-player room) search Rooms 204, 206, 207, 208 and 210 for a kettle, speaker, pizza box, energy drink, cigarette pack, alcohol bottle, tangled charger and fictional tablet pouch. Four objects start in 207 and one starts in each other room. Hold Tab for the checklist. Aim at a nearby item and press E. You can carry one at a time. The first pickup of each item adds ten seconds to the shared clock, up to 80 seconds. Dropping and retrieving it cannot earn a second bonus.
- Crouch, face a bed and aim low to hide an item underneath. You can also open an almirah in 207 and aim inside, or use a bin. The bins reject the kettle and pizza box.
- After eight finds, follow the Warden arrow. Face him within two metres and press **E** or tap **Use**. You release any carried item and shove him back, taking the key. His recovery takes 2.2 seconds. Hiding items helps keep you safe during the search but is optional.
- Run down the corridor past 210. The key opens the gate as you approach. Run into the lit doorway to escape. Each Hosteler must get out individually. A stolen key transfers to another active Hosteler if its holder is caught or disconnects. If the Warden stays disconnected beyond the 15-second grace period, an active Hosteler receives the key after all eight finds.
- **One Saboteur** blends in with the students. Aim at a visible Hosteler within seven metres and press E. The Warden receives their name and last known room. The radio takes four seconds to recharge. You win if the Warden catches a reported Hosteler within 12 seconds of the report.
- **One Warden** patrols the corridor and can peek through doors. Inspection begins at 45 seconds, 100% noise or the eighth find, whichever comes first. You can then enter the rooms and catch a Hosteler carrying an item or under an active report. Once the key is stolen, all active Hostelers are eligible. Face a visible target within 1.95 metres and press E. You win if nobody escapes.
- Practice always assigns the human the Hosteler role. The AI uses patrol waypoints, hearing, field of view, occlusion and short-term memory. There is no AI Saboteur. If you open Room 207 during a peek, the Warden steps aside until inspection. Give the door room to swing. You can slide around the Warden if there is space. Walking into him alone does not count as a catch.

## Match data

The game has no accounts, database or match history. Display, sound and control preferences persist in browser storage under `room207.settings` when available. Lobby data and reconnect credentials stay in memory. A player can reconnect within 15 seconds of a brief network interruption. Reloading the tab discards the credential. The host role transfers on disconnect in the lobby. A disconnected player releases any held item. Departing players are never replaced by bots.

At the end of the round, the server sends each player an individual result without nicknames, IDs or room codes. It immediately destroys the room, roster, reconnect tokens, reports and simulation. Each client clears its session and game state.

If you get caught, only you see the 1.6-second Warden jump scare with synchronized sound. The game uses [4K](client/public/videos/caught-4k.mp4) on high-resolution displays with a [1080p fallback](client/public/videos/caught.mp4). Press Esc, Enter, Space or **Skip** to dismiss it. If your teammates are still playing, you return to the waiting view.

Escaping plays a [5.2-second montage of the chase, gate and courtyard](client/public/videos/escape.mp4) with a [smaller phone edition](client/public/videos/escape-mobile.mp4). Each player sees their own film once and can skip it. After the round and any film finish, the private result names the winner for 3.2 seconds. Caught Hostelers keep **CAUGHT IN 4K** above the winning role. The Saboteur also wins if the Warden caught the exact reported Hosteler during the report window. The 16.8-second spoiler plays automatically without a countdown or title prompt. Esc, Enter, Space or **Skip outro** returns to the menu. If autoplay is muted, use **Enable sound**. Abandoned sessions and inactive lobbies also expire. The game cannot remove copies of invite links saved outside the app, such as in a clipboard or message.

## Architecture and assets

The React client uses Three.js, React Three Fiber, Drei, postprocessing, Zustand, GSAP, Tailwind, Socket.IO and Web Audio. The server uses Express, Socket.IO and Rapier. It runs 60 Hz fixed steps, publishes up to 30 snapshots per second, and controls ownership, movement, noise, role assignment, contact sounds, catches and deadlines. Clients send inputs and context requests. They predict local movement and interpolate remote poses. Only the Warden is visually identifiable. Student appearances are assigned independently of role.

- `shared/scene.ts` and `shared/bounds.json` describe the metric scene, interaction volumes, furniture hinges and the conversion from Blender axes. The east table legs were attached to the west drawer in the supplied master. The import process places them back in desk coordinates in the web copy. The live manifest adds support at the threshold and aligns the cot top with the bedding.
- [Blender inspection and export notes](blender/REPORT.md) cover the ten checkpoints, packed master, working copy, export and validation commands. The shipped models and media are sufficient for local play. The Blender inputs are only needed for regeneration.
- The title keeps the supplied illustrated Warden visible after preloading finishes. In-game faces, hands and the student backpack use [these Blender sources and export instructions](blender/heads/README.md).
- The [current gallery](review/current/index.html) contains 27 staged captures. Its [frame measurements](review/current/profile.json) cover the three-character view on High with adaptive resolution. The [original graphics review](review/README.md) and [17-scene gallery](review/index.html) document an earlier build. Each player uses a single rig at the selected texture quality. High and Ultra use KTX2 for the main environment and character textures. See [media notes](client/public/videos/credits.md). Runtime hands follow the character's wrist transforms and have individual finger joints.
- [Recorded sound sources and edits](client/public/audio/credits.md) cover student shoes, Warden boots, keys, hinges, weather and horror cues. The Effects slider controls footsteps, glass, doors, heartbeat and scares. Ambient controls the storm and breathing. Score controls a 96-second dark string bed and an independent bowed cello layer that rises near the Warden, during inspection and in the last 20 seconds. Menus are silent. A knock announces inspection. The key jingle plays only for key and exit events. Pickups and hiding use recorded fabric movement. The opening uses the supplied soundtrack.
- The project uses the user's artwork, likenesses, video and models. Verify distribution rights before any release. No deployment is configured to run automatically.

## Checks

```sh
npm test
npm run test:rooms
```

After building, run `npm run test:escape` and `MOBILE=1 npm run test:escape` for the final pickup, push, sprint, film, victory and outro. These tests stage seven finds and use normal controls for the last one. See [the escape and victory captures](review/ending/README.md).

The first suite covers hand skinning, arm reach and camera collision. It also exercises all five rooms, item races, hiding, dynamic drops, inspection, private reports, key transfer, AI, individual escape and timers. The second opens a temporary loopback server for reconnection, synchronized doors, lights, pickups, crouched hiding and repeated cleanup.

After `npm run build`, use `npm run test:capture` to open the door during a peek, trigger a catch and check the jump scare, CAUGHT IN 4K title and spoiler in Chrome. Use `UHD=1 npm run test:capture` to check the 3840 × 2160 version. Use `npm run test:catch-room` to verify the film plays once for the caught player while the others keep playing. Both checks run their own temporary servers. See [the visual review](review/ending/README.md) and [media credits](client/public/videos/credits.md).

With a server running, use the following commands. Browser checks require an installed Google Chrome. The live suite runs a real-time five-client match for about 95 seconds.

```sh
npm run test:live
PLAYERS=6 npm run test:live
PLAYERS=6 npm run test:multiplayer
npm run test:browser
node tests/ending.mjs
FULL=1 npm run test:multiplayer
```

With the development server on port 5186, run `node tests/fullscreen.mjs` to check first-tap fullscreen, manual exit, denied requests, standalone launch detection and desktop behavior. After a build, `node --import tsx tests/doors.mjs` stages a local Warden and exercises the five doors in Chrome using both views.

`TEST_SERVER=http://127.0.0.1:5186 npm run test:mobile` runs a Chrome touch simulation against the dev server on port 5186. It checks simultaneous input, stamina, item actions, interruption and portrait and landscape sizing. See [the test scenes and rendering measurements](review/mobile/README.md).

`npm run test:play` runs against **development mode** because it reads the local client state to aim at randomized items. Use `node tests/wing.mjs` in the same mode to walk from 207 to 208 and collect an object. Interactions use browser events and the normal authoritative server. Browser test captures go to the local temporary folder on macOS. A match simulation is not a performance benchmark. Cross-device LAN play, mobile hardware, frame-rate targets and long-duration heap behavior require separate testing.

## Hosting

See [DEPLOY.md](DEPLOY.md) for a temporary link from your Mac, a free Render deployment using [render.yaml](render.yaml), bandwidth estimates and a two-network checklist.

The built client is in `client/dist`. The Node entry point is `server/dist/index.js`. The default server serves both HTTP assets and Socket.IO. For split hosting, set `VITE_SERVER_URL` before building and set `ALLOWED_ORIGINS` on the server to the frontend origin. Set `INVITE_ORIGIN` to override automatic LAN link selection. See `.env.example`. Use one server process per room pool. Configure WebSocket support, HTTPS and appropriate asset size limits for the 16 MB intro and large GLBs. A server restart clears all rooms.
