# Ending and rendering checks

## Escape and winners

After building, run `npm run test:escape` and `MOBILE=1 npm run test:escape`. These checks stage the first seven finds and positions. The last pickup, time award, key theft and run use the live rules and browser input. Check [difficulty](difficulty.jpg), [the push prompt](take-key.jpg), [mobile recoil](shove.jpg) and the [new escape film](../../client/public/videos/escape.mp4). Each player gets their own result. See [Hosteler](win.jpg), [Warden](warden-win.jpg), [Saboteur](assist-win.jpg) and [caught](caught-with-assist.jpg). The multiplayer test includes a confirmed report of the same Hosteler. An unrelated catch and an expired report are covered by the unit tests.

## Doorway and capture

After `npm run build`, run `npm run test:capture` in the project root. The test opens [the partly open door](mid-peek.jpg) with E, verifies [the clear threshold](open.jpg), gives the student a banned item and advances to inspection. The AI walks in and catches the player. The [jump scare](../../client/public/videos/caught.mp4) continues through room cleanup. Run `UHD=1 npm run test:capture` to verify the 3840 × 2160 source. [Watch the 4K preview with the CAUGHT IN 4K title](caught-preview-4k.mp4). The preview uses the totals from a test round. Live results come from the server. Check [the close-up](caught.jpg) and [the private result](caught-over.jpg). Run `npm run test:catch-room` to stage an early catch in a five-player room. Only the caught player sees the film. Skipping it returns to the waiting view, and the film stays dismissed at round end.

## Play through the ending

Start the production server and run `node tests/ending.mjs`. The test chooses Low in desktop Chrome, reloads, starts Hard Practice, pauses and resumes, then waits for the full round. It checks the [Warden win summary](warden-win.jpg), the 3.2-second transition without a title or countdown, [outro playback](outro.jpg), return to the menu and the saved preset. The supplied closing film runs for 16.8 seconds. In this test it played with sound enabled. Browser autoplay restrictions can still require a click.

Run `FULL=1 npm run test:multiplayer` with production running to check [private results](multiplayer.jpg) and independent skipping.

## Visual checks

- Check the white Inter [role reveal](role.jpg), [HUD](hud.jpg), [pickup prompt](pickup.jpg) and [flashlight view](flash.jpg) for legibility. The top clock belongs to the live match only.
- The [landscape](landscape.jpg) and [portrait](portrait.jpg) examples use Chrome touch emulation at 844 × 390 and 390 × 844. Physical phone performance remains untested.
- Compare the [student](03-student.jpg), [Warden](04-warden.jpg), [glasses](18-glasses.jpg) and [flashlight](39-torch.jpg) views with [the earlier gallery](../current/index.html). A strong flashlight can still saturate the brightest part of a uniform.
- The [idle](21-idle.jpg) view leaves the center clear. The [phone](07-phone.jpg) shows the game time. The [Practice prompt](hiding.jpg) changes when crouching under a bed. [Room 208](room-208.jpg) shows the wing from the corridor.
- Check the [group](25-group.jpg) and [crouch](29-crouch.jpg) views for the wrist, backpack and contact shadows. Fine finger contact can vary during movement.

## Measurement

The [sample](profile.json) covers the staged three-character Room 207 view on High in headless desktop Chrome on Apple M4 with ANGLE Metal. All 65 samples had a 1920 × 1080 drawing buffer and 235 draw calls. The instrumented immutable texture storage total was about 150 MiB. This excludes renderbuffers, driver allocations and storage outside the tracked WebGL functions. The sample represents one stationary view. Movement, shadow refreshes, other GPUs and six moving players can cost more.
