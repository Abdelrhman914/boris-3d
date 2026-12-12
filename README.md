# Neon Apex — 3D multiplayer racing (browser, room codes)

Self-hosted 3D racing game: you create a room on one device, your friend opens the link or types
the 4-letter code on another device, and you race each other live.

## What's in it

* **4 circuits** with different lengths and corner profiles (the host picks one in the lobby, everyone loads it)
  | Circuit | Length | Character |
  | --- | --- | --- |
  | Neon Apex | ~870 m | medium, fast sweepers |
  | Long Haul Ridge | ~1490 m | long, late hairpins |
  | Switchback Alley | ~1085 m | hard, tight turns |
  | Night Speedway | ~1530 m | very fast, wide sweepers |
* **Drifting** — the tyres lose grip when you steer hard at speed or brake into a corner, so the car
  slides. The rear tyres lay **black skid marks** on the asphalt that fade away after ~3.8 s.
* **Speed ramps during the race** — top speed starts at ~240 km/h and climbs to ~370 km/h over the
  first minute of racing, so late laps are quicker.
* **Engine + tyre audio** (WebAudio, no files): pitch-tracked engine with 5 simulated gears, tyre
  screech while drifting, beeps for the start lights, a thud when you hit the barrier, a chime at the
  finish. Toggle with the SOUND button in the HUD; the choice is remembered.
* **Start lights** on the gantry: **red → yellow → green**, green is the moment you get control.
* **Lap timing per driver** — every lap split is recorded and sent to the server, so the HUD shows
  your LAST / BEST lap and the results list each driver's best lap next to their total time.
* Up to 6 racers, 3 laps, live position board + minimap, results screen, WebSocket netcode with an
  automatic HTTP-polling fallback.

## Controls

| Action | Keyboard | Phone |
| --- | --- | --- |
| Accelerate | `W` (or `↑`) | GAS pad |
| Reverse | `S` (or `↓`) | BRAKE pad while stopped |
| Brake hard | `Space` | BRAKE pad |
| Steer | `A` / `D` (or `←` / `→`) | arrow pads |

Phone pad order (left to right): **▶ · ◀ · BRAKE · GAS** — the ▶ pad is the leftmost one and
steers right, the ◀ pad sits to its right and steers left, exactly as the arrows point.

## Publish it on a permanent free URL

The repo is already deployment-ready: `Dockerfile`, `render.yaml`, a `/healthz` endpoint, and it
listens on `$PORT`. There is **no build step and no dependency install** (three.js and `ws` are
vendored), so any container host runs it as-is.

### Option A — Render (free web service, permanent `*.onrender.com` URL)
1. Put this folder in a GitHub repo (on github.com: **New repository → uploading an existing file**
   and drag in `server.js`, `public/`, `vendor/`, `package.json`, `Dockerfile`, `render.yaml`).
   Do **not** upload `node_modules`.
2. Go to <https://render.com> → **Get Started** → sign in with GitHub (no card required).
3. **New + → Blueprint** → pick the repo → Render reads `render.yaml` → **Apply**.
   (Alternative: **New + → Web Service → Docker → Free plan**.)
4. Wait for the first build (~1 min). Your link is `https://<service-name>.onrender.com`.
   Everyone can open it; the room codes work exactly like before.

*Free tier behaviour:* the service sleeps after 15 minutes with no traffic. The **URL stays the
same forever**; the first visitor after a sleep waits ~30–60 s for it to wake up, then it's instant
for everyone in that race. WebSockets are supported, so racing is live.

### Option B — Hugging Face Spaces (free, no card, permanent `*.hf.space` URL)
1. <https://huggingface.co> → **New → Space** → SDK: **Docker** → Blank.
2. Upload the same files (drag-and-drop in the Files tab, or git push).
3. Space builds itself; your link is `https://<user>-<space>.hf.space`.
   Sleeps after ~48 h of no traffic, wakes on the next visit.

### Option C — always on, no sleeping at all (no cold start)
* **Your own computer / mini PC + a named Cloudflare tunnel**: keep `node server.js` running
  (or as a service) and run `cloudflared tunnel create neurace`, point its config at
  `http://localhost:3000`, then `cloudflared tunnel route dns neurace apex.yourdomain.com`.
* Or a free-forever VM (Oracle Cloud "Always Free" ARM instance) with `node server.js` behind nginx.
* Or ngrok's free **static domain** on your PC: `ngrok http --domain=<your-static-domain> 3000`.

All three need hardware that stays on, but there is no sleep and no time limit.

> Any free host that runs a Node process keeps your **URL** permanently — what differs is whether it
> sleeps when idle. The game itself is tiny (a few MB and a few MB of RAM), so every option above
> comfortably fits a free plan.

## Play with a friend over the internet

The quickest way to get a shareable URL is a Cloudflare quick tunnel (no account needed):

```bash
node server.js &                                  # game on :3000
cloudflared tunnel --url http://127.0.0.1:3000    # prints a https://<name>.trycloudflare.com URL
```

Send that URL to your friend. Then in-game: **Create a room** → **Copy invite link** (it becomes
`https://<tunnel>/?room=CODE`) → send that, or just tell them the 4-letter code.
The tunnel address changes every time cloudflared restarts, and it only lives while both processes run.
WebSockets work through trycloudflare, and the game falls back to HTTP polling if anything blocks them.

## Run it

```bash
node server.js        # or: npm start
```

Then open <http://localhost:3000>. To play from two devices on the same wifi, open
`http://<your-computer-ip>:3000` on the second device (both must reach the machine running the
server). To play over the internet, run it on any host that gives you a public URL.

## How a race works

1. **Device A** — name, colour, **Create a room** → you get a 4-letter code.
2. **Device B** — open the invite link (`…/?room=CODE`) or type the code → **Join**.
3. Host picks a circuit (everyone's 3D world switches to it), then presses **Start race**.
4. Lights: red → yellow → **green = go**. 3 laps. Positions, laps, last/best lap update live.
5. Results show finishing order, total time and best lap. Host → **Back to lobby** to run it again.

## Files

| Path | What it is |
| --- | --- |
| `server.js` | static server + rooms/lobbies/tracks/lap splits + WebSocket + polling API |
| `public/index.html` | menu, lobby (with circuit picker), HUD, results |
| `public/style.css` | UI styling |
| `public/game.js` | world/track builder, drift physics, skid marks, audio, netcode, HUD |
| `public/vendor/three.module.min.js` | three.js r160 (vendored — works offline) |
| `vendor/ws` | `ws` library vendored, so `npm install` is not required |
| `shots/` | screenshots (lobby, start lights, drifting, skid marks, results) |

## Notes

* Rooms live in server memory; restarting the server clears them.
* The lobby, roster, start times, track choice and lap splits are server-side; car movement is
  simulated on each client and broadcast ~20×/s (plenty for a friendly race).
* Port defaults to `3000`; override with `PORT=8080 node server.js`.
* Each circuit is a closed centripetal Catmull-Rom spline, validated so the road never overlaps itself.
