# Chiclet

A 3D village catching game for phones, based on the Bengali street game we played as kids. 4–8 players; bots fill the empty seats.

*Created by Avijit Bose*

**Play now:** https://chiclet.avibose000.workers.dev (also on the [Friend's Night](https://friends-night.avibose000.workers.dev) hub)

| Title | Menu | In a round |
|---|---|---|
| ![Title screen](docs/screenshots/1-title.webp) | ![Menu with the kids](docs/screenshots/2-menu.webp) | ![Playing as the Chiclet](docs/screenshots/3-play.webp) |

## How to play
- One kid is the **Chiclet** (glowing red). Touch someone and they become the next Chiclet. Getting close counts: bodies touching or about a hand's reach apart. A new Chiclet counts for 2 s and can't catch back the kid who caught them for 3 s (that kid's name tag shows a green 🛡 SAFE).
- **RUN** sprints while your bar lasts. The Chiclet runs and sprints a little faster than everyone and also has a short **DASH**.
- **Bots: Easy, Medium or Hard**, picked in the waiting room before a match with bots: on Easy the bots run clearly slower than people, on Medium a little slower, on Hard just as fast. It never changes a person's speed.
- **HIDE** in a haystack for up to 8 s. If the Chiclet stands next to your haystack for a second, you're found and caught.
- If the Chiclet catches nobody for a while (60 s by default), **CALL CHICLET!** appears. After the call, everyone must touch the Chiclet within 15 s. The last one to touch (or anyone who never does) becomes the next Chiclet.
- Points: catch +3, first touch after a call +2, Chiclet +1/s during a call; at the end −1 for every 2 s you were the Chiclet.

Maps: Village day, Lantern night. Phone: hold it sideways (the PLAY tap goes full screen and turns the screen where the phone allows it; otherwise the game shows sideways by itself). Left thumb moves, right thumb looks. Computer: WASD, mouse drag, Shift run, Space dash, E hide, C call.

## Run locally
```
npm install
npm start          # http://localhost:8080
npm test                # rules tests (node --test)
node tools/simtest.js   # headless bot matches
```

## Deploy (Cloudflare Workers, free)
Every push to `main` deploys automatically (Cloudflare Workers Builds is connected to this repo, deploy command `npx wrangler deploy`). By hand: `npx wrangler@4 deploy`. Static files are served as assets; `/ws` goes to one Durable Object per room (`worker.mjs`), which runs the same `js/shared/room.js` as the Node server.

## Credits
Characters and animations: Quaternius *Universal Base Characters* and *Universal Animation Library* (CC0), reshaped into stylized kids by `tools/blender/build_kids.py`. three.js (MIT).
