# Play Warden from different networks

**For a stable address, use one Render Free Web Service.** Your Mac can be off once the service is live. For a single playtest without a hosting account, [share a temporary link from your Mac](#temporary-link-from-your-mac). Neither option has been published by preparing this project.

The game needs a running Node server even in practice. One process serves the built website, handles Socket.IO and owns the live matches in memory. A static file host alone cannot run this game. Friends only need a compatible browser, hardware-accelerated WebGL 2 and a working connection to the host.

| Where people play | What to use | Who must stay online |
| --- | --- | --- |
| Alone on this Mac | Double-click **Start Warden Local.command** and open http://localhost:5173 | This Mac |
| Same trusted Wi-Fi | Stop the local-only server. Double-click **Start Warden.command** and share the lobby QR code | This Mac |
| Different Wi-Fi or mobile networks for one session | Temporary Cloudflare Quick Tunnel | This Mac and the tunnel |
| Different networks over multiple sessions | One Render Free Web Service with a stable HTTPS URL | Render wakes the service on demand |

## Deploy on Render

### 1. Prepare the project

If you received `Warden-Handoff.zip`, unzip it first. Open Terminal in the folder containing `render.yaml`, `package.json`, `client` and `server`. On macOS you can type `cd ` and drag that folder into Terminal, then press Return. If working in the existing project folder, use it directly.

Use Node 22.12+ and npm for local checks. These are the same build steps the host will use.

```sh
npm ci --include=dev
npm run build
npm test
```

Keep `client/public` intact. Express serves the output of the Vite build. You do not need to upload installed packages, prebuilt dist folders or a Blender installation.

### 2. Put the source in a private GitHub repository

Sign in at [GitHub](https://github.com/new) and create an empty **private** repository called `warden-aa-raha-hai`. Leave the README, license and .gitignore options empty. A private repository still produces a publicly reachable game when deployed. Confirm you are comfortable distributing the included artwork, character likenesses, audio, models and video before publishing.

The intro is about 15 MiB and the largest hostel model is about 20 MiB. GitHub limits browser uploads to 25 MiB per file and regular Git files to 100 MiB. Both fit through Git. Keep local originals in the ignored source-media folder out of the upload. [GitHub file limits](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)

For a fresh copy, run these commands from the project root. If this is already a Git repository, keep its branch and remote settings and use your existing Git workflow. [GitHub's command-line guide](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

```sh
git init -b main
git add .
git status --short
```

Check that the list includes `render.yaml`, `scripts/render-start.sh`, `package-lock.json`, both MP4s in `client/public/videos` and the Basis decoder in `client/public/basis`. Leave out any credentials, the handoff ZIP, installed packages and local .env files. The supplied .gitignore covers these standard paths. The sample `.env.example` is safe to include. Replace YOUR_USERNAME with your own GitHub username.

```sh
git commit -m "Prepare Warden for online play"
git remote add origin https://github.com/YOUR_USERNAME/warden-aa-raha-hai.git
git push -u origin main
```

If you prefer a graphical upload, after the local commit add the existing Git repository to [GitHub Desktop](https://docs.github.com/en/desktop/adding-and-cloning-repositories/adding-an-existing-project-to-github-using-github-desktop) and publish it privately instead of creating a remote manually.

### 3. Create the web service

1. Open the [Render dashboard](https://dashboard.render.com/), sign in and choose **New → Blueprint**. Connect the GitHub repository. Allow access to that repository when prompted.
2. Choose the `main` branch and the root [render.yaml](render.yaml). Call the Blueprint `warden`. Review the proposed resources. Expect **one web service on the Free plan** and no database. If the dashboard shows a paid resource, stop and check the plan before continuing.
3. The file selects **Singapore** as a starting region for players in South Asia. If most players are elsewhere, change `region` to a [supported region](https://render.com/docs/blueprint-spec#region) closer to them before first deployment.
4. Select **Deploy Blueprint**. Wait for the build and health check to finish. Open the service and copy the exact HTTPS address Render assigns. The example addresses below are placeholders. [Render Blueprint setup](https://render.com/docs/infrastructure-as-code)
5. Open the address on your phone with Wi-Fi switched off and on a laptop using Wi-Fi. Continue with [the checks below](#verify-the-link).

If you use **New → Web Service** manually, use the same settings below. Choose one setup method to avoid creating duplicate services.

| Setting | Value |
| --- | --- |
| Source | Project repository, root directory left blank |
| Runtime and instance | Node, Free, one instance |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `sh scripts/render-start.sh` |
| Health check path | `/health` |
| Environment | `NODE_VERSION=24.x` |
| Auto deploy | Off for ordinary code pushes |

Render provides [the listening port](https://render.com/docs/web-services#port-binding) and [RENDER_EXTERNAL_URL](https://render.com/docs/environment-variables). The [start script](scripts/render-start.sh) uses that address for room invites and allowed browser origins. Leave `HOST`, `PORT`, `VITE_SERVER_URL`, `ALLOWED_ORIGINS` and `INVITE_ORIGIN` unset for the standard deployment. HTTPS and [WebSocket connections](https://render.com/docs/websocket) use the same public host.

If you later add a custom domain, set `INVITE_ORIGIN` to its full HTTPS origin and `ALLOWED_ORIGINS` to a comma-separated list of the permitted origins. Use no paths or trailing slashes. Leave `VITE_SERVER_URL` unset for a single service. Rebuild if you ever change the client-side server URL.

### Free hosting limits

- [Render Free](https://render.com/docs/free) is intended for testing and hobby projects. After 15 idle minutes the service can sleep. Allow roughly one minute to wake it by opening the site before inviting everyone. The workspace shares 750 free instance hours per month.
- [Render Hobby bandwidth](https://render.com/docs/outbound-bandwidth) currently includes **5 GB per month across the workspace**, including WebSocket responses. With a payment method, overages can cost money. Without one, free services can be suspended until the next month. Check the dashboard's usage and billing settings before inviting a large group.
- This build has about 144 MiB of static output across all quality levels. An individual browser loads a subset. For budgeting, if a first visit transfers 150 MB, five new players use about 750 MB before match traffic. Caching, video skipping and graphics quality change that amount. One local five-player round sent about 6.8 MB of snapshot JSON per player before protocol overhead. Repeated visits with a warm cache should use less than fresh installs.
- Start with one group. The real-time physics server has not been load-tested on the free instance. Restarts, sleep and deploys discard memory. Schedule updates between rounds. For a normal code push choose **Manual Deploy → Deploy latest commit** in the service. Changes to the Blueprint itself can also trigger updates. [Render deployment controls](https://render.com/docs/deploys)

## Temporary link from your Mac

Useful for one game night. A [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) provides a temporary public address without a domain or hosting account. It is intended for testing and has a 200 concurrent request limit. Anyone with the address can access the website. Share it only with your group. You do not need to change router settings.

1. Install [cloudflared through Homebrew](https://formulae.brew.sh/formula/cloudflared) once, then start a separate **production** game on loopback port 5174 from the project root. This avoids the Mac-only launcher's localhost invite settings. The empty environment variables below let the server form invites from the public browser origin.

```sh
brew install cloudflared
npm run build
HOST=127.0.0.1 PORT=5174 INVITE_ORIGIN='' ALLOWED_ORIGINS='' npm start
```

2. Confirm http://127.0.0.1:5174 shows the game. Open a second Terminal window and run the following command. Only expose the production server you just verified.

```sh
cloudflared tunnel --url http://127.0.0.1:5174
```

3. Open the printed `https://…trycloudflare.com` address **on the host as well as on the other devices**. Create the room from that address. Check that the lobby link starts with the same public address. If necessary, share the public address and the five-character code separately.
4. Keep the Mac awake, connected and both windows open. Press Ctrl+C in the tunnel window first and then in the game window to end sharing. The next tunnel gets a different address. A public tunnel exposes the game even if the source repository is private.

## Verify the link

1. Visit `https://YOUR-HOST/health`. Expect `{"ok":true}`. Then open the root address and skip the intro with Escape.
2. On the host select **Create room**. Five seats are the default. Select six only if you have six people. Enable shoulder camera if desired. Send the lobby link or QR, or send the public homepage plus the room code. Keep the tab open.
3. On a second network, open the invite, use a different nickname and join. Both people should see the same lobby. Two people can check the lobby. The match starts only after every seat is filled and everyone has selected **Ready up**. The host selects **Start match**. For one player choose **Practice**.
4. Confirm the private reveal, movement, audio and result screen on all devices. A brief lost connection has a 15-second grace period. Refreshing the tab loses the in-memory reconnect credential.

Optional developer check for a single service you operate, run after installing dependencies. Replace the example URL. The test checks the health response, partial media downloads and invite origin, joins by both WebSocket and polling, then disconnects.

```sh
TEST_SERVER=https://YOUR-HOST node tests/hosting.mjs
```

| Problem | What to check |
| --- | --- |
| Invite points at localhost or a private IP | Create a fresh room from the public address. On Render verify the provided start script and remove stale environment overrides. |
| Page loads but joining fails | Check the service is awake, the origin matches exactly and both players opened the same service. Socket.IO tries polling after a failed WebSocket connection. Some school or work networks block both. Try mobile data. |
| Ready button stays disabled | Let all models finish downloading. Check for missing files in the deploy and available bandwidth. Try a lower graphics preset on the next load. |
| Room disappears | A restart, room expiry or finished round clears it. Create a new room. Keep one server instance until the in-memory architecture changes. |
| Online lag or slow graphics | Choose a host region near the players for network latency. Reduce display quality for low frame rates. These are different problems. |
