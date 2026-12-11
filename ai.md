# ai.md — Chiclet (handoff)

Owner: **Avijit Bose**. Read `../ai.md` and `C:\claude_work\SKILLS-AND-RULES.md` first (they live only on the owner's PC; in a cloud session, follow the rules in this file: everything free with no card, "Created by Avijit Bose" credit on every screen, never add the "Bachao" save button, keep this file current).

**What it is:** a 3D village catching (tag) game for phones, 4–8 players, bots fill the empty seats. One kid is the Chiclet and catches others by touching them. If nobody is caught for `callAfter` seconds (45/60/90/120, default 60), a CALL CHICLET button appears. When the Chiclet calls, everyone must touch the Chiclet within 15 s. The last to touch, or the farthest of those who never touch, becomes the next Chiclet.
**Rules the owner approved (2026-12-12):** a new Chiclet freezes for 2 s; no catching back for 3 s; a 15 s call limit; the Chiclet gets +1/s during a call; a walled village field with obstacles, a sprint bar and a Chiclet dash; scoring: catch +3, first touch after a call +2, final score = bonus − 1 per 2 s as Chiclet; haystack hiding (8 s max, found if the Chiclet stands next to it for 1 s); a night map. **The owner rejected the "Bachao" save button: don't add it.** Art style: stylized and polished, better than 7 Guti.

## Structure
- `js/shared/` (runs on the server AND in the browser): `config.js` (numbers, maps, collision), `room.js` (rules, scoring, snapshots, transport-agnostic), `bots.js`, `cast.js` (10 kids).
- Client: `js/main.js` (UI flow, render loop, automatic quality), `game.js` (prediction, interpolation, HUD, camera), `kids.js` (merges each kid into 1 skinned mesh: toon shader, patterns, rim, outline), `world.js` (map, mostly one merged mesh), `input.js`, `audio.js`, `net.js` (OnlineConn = WebSocket; LocalConn = a Room in the browser for solo play).
- Server: `server/server.js` (Node + ws, `npm start`, port 8080); `worker.mjs` + `wrangler.jsonc` (Cloudflare, one Durable Object per room code).
- Models: `tools/blender/build_kids.py` (Blender 4.5) builds `models_src/built/{boy,girl,anims}.glb` from 7 Guti's Quaternius CC0 packs (`../7guti/models_src/quaternius`). Shorter limbs (baked as the new rest pose), a 1.42× head, a younger face, slimmer body. Boys are built from the female base (softer faces) with a flat chest. Then `sh tools/compress_models.sh` → `models/chars` (3.4 MB).
- Tests: `node tools/simtest.js` (headless bot matches). Bots catch someone about every 12–25 s.

## Status (2026-12-12)
Built in one session. Checked: headless bot matches; the menu, solo lobby and a solo match running in the desktop browser with no console errors (screenshot looked right).
**NOT checked yet:** real phones / FPS, online rooms (two tabs / two phones), the Cloudflare deploy, haystack hide/call flows driven by a human, the result screen, a close-up review of the character faces in the game, the ?fps=1 overlay. **Live: https://chiclet.avibose000.workers.dev** GitHub: `Avijit0104/chiclet` (branch main; this file is committed so cloud sessions can read it). Pushes to main deploy automatically (see Auto-deploy below). The night map was checked and brightened on 2026-12-12.
Checked live: /healthz ok, models served, an online room over wss (create, a second player joins, start, the guest gets ~20 snapshots/s), the menu at phone size (812×375) with no console errors.
Still not checked: real phones / FPS, a full human-played online match. On the Friend's Night hub since 2026-12-12 (Desi classics; card + screenshots in `../friends_night/hub/games/chiclet/`, screenshots taken with headless Chrome on `?demo=1` / `?demo=1&map=night`). Later fixes the same day: brighter moonlit night map (it was nearly black), no name tag within 3 m of the camera.

## Auto-deploy (2026-12-12)
Cloudflare Workers Builds is connected to GitHub Avijit0104/chiclet, branch `main`, deploy command `npx wrangler deploy`, root `/`, no build command, preview builds on. Every push to main deploys (first build 83d873d → version 78347a36, OK). The free build machines can take ~5 min to start. `npx wrangler@4 deploy` by hand still works.
