// Chiclet on Cloudflare Workers (free plan). Static files are served from the assets; /ws goes to one
// Durable Object per room (named by its code), which runs the same Room code as server/server.js.
// The object stays awake only while a room has people in it: an empty room stops its timer and closes.
// /live tells the Friend's Night hub how many people are playing, and which waiting rooms anyone may join
// ("Let anyone join" in the lobby): each room reports to one small ChicletLive object, which adds them up.
import { DurableObject } from 'cloudflare:workers';
import { Room, makeCode, listOpen } from './js/shared/room.js';

const LIVE_HEADERS = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const LIVE_BEAT_MS = 60_000;   // a room with people in it reports its head count at least this often
const LIVE_STALE_MS = 150_000; // a report older than this no longer counts (the room shut down without saying)
let liveCache = { at: 0, body: null };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/healthz') return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
    if (url.pathname === '/live') {
      // for the Friend's Night hub's cards (any site may read it); kept 15 s per Worker instance
      if (!liveCache.body || Date.now() - liveCache.at > 15_000) {
        try {
          const r = await env.LIVE.get(env.LIVE.idFromName('live')).fetch('https://live/count');
          liveCache = { at: Date.now(), body: await r.text() };
        } catch { liveCache = { at: Date.now(), body: '{"rooms":0,"players":0,"open":[]}' }; }
      }
      return new Response(liveCache.body, { headers: LIVE_HEADERS });
    }
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      let code = String(url.searchParams.get('room') || '').toUpperCase();
      const fresh = !!url.searchParams.get('new');
      if (fresh) code = makeCode();
      if (!/^[A-Z]{4}$/.test(code)) return new Response('Bad room', { status: 400 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: 'apac' });
      const fwd = new URL(request.url);
      fwd.searchParams.set('room', code);
      if (fresh) fwd.searchParams.set('new', '1');
      return stub.fetch(new Request(fwd, request));
    }
    return env.ASSETS.fetch(request);
  },
};

const IDLE_MS = 15 * 60_000; // lobbies and finished rooms close after 15 min without a match

export class ChicletRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    this.nextConn = 1;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const code = url.searchParams.get('room');
    this.code = code;
    const pair = new WebSocketPair();
    const ws = pair[1];
    ws.accept();
    if (!this.room) {
      if (!url.searchParams.get('new')) { ws.send(JSON.stringify({ t: 'noroom' })); ws.close(1000, 'no room'); return new Response(null, { status: 101, webSocket: pair[0] }); }
      this.room = new Room(code, { onEmpty: () => { this.room = null; this.report(); } });
      this.idleCheck();
    }
    const room = this.room;
    const id = this.nextConn++;
    // a snapshot goes to everyone in the room: turn it into text once, not once per person
    room.connect(id, (m) => { try { ws.send(this.encode(m)); } catch { /* closed */ } });
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string' || ev.data.length > 4096) return;
      let m = null;
      try { m = JSON.parse(ev.data); room.message(id, m); } catch { /* ignore */ }
      // moves and pings (20+ a second each) never change the head count, so they skip the live report
      if (!m || (m.t !== 'mv' && m.t !== 'ping')) this.report();
    });
    const bye = () => { room.disconnect(id); this.report(); };
    ws.addEventListener('close', bye);
    ws.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  encode(m) {
    if (m !== this.lastMsg) { this.lastMsg = m; this.lastText = JSON.stringify(m); }
    return this.lastText;
  }

  // Tell ChicletLive about this room (head count, open switch, host, lobby or playing) as soon as any of it
  // changes, e.g. the match starts, the room fills or the host turns "Let anyone join" off, and every minute
  // while people are in it, so it isn't dropped.
  report(beat = false) {
    const info = this.room ? this.room.liveInfo() : { players: 0 };
    const sig = JSON.stringify(info);
    if (!beat && sig === this.reported) return;
    this.reported = sig;
    const live = this.env.LIVE.get(this.env.LIVE.idFromName('live'));
    const body = JSON.stringify({ room: this.code, t: Date.now(), ...info });
    this.ctx.waitUntil(live.fetch('https://live/report', { method: 'POST', body }).catch(() => {}));
  }

  idleCheck() {
    clearInterval(this.idleTimer);
    let quietSince = Date.now();
    this.idleTimer = setInterval(() => {
      const r = this.room;
      if (!r) return clearInterval(this.idleTimer);
      if (r.humans().length) this.report(true);
      if (r.phase !== 0 && r.phase !== 4) quietSince = Date.now();
      if (Date.now() - quietSince > IDLE_MS) { r.broadcast({ t: 'closed' }); r.stop(true); clearInterval(this.idleTimer); }
    }, 60_000);
  }
}

// Adds up the rooms' head counts for /live and lists the open waiting rooms. Each report is kept in storage
// with its time, so it survives this object being put to sleep; reports that stop coming in fall out after
// LIVE_STALE_MS.
export class ChicletLive extends DurableObject {
  async fetch(request) {
    const now = Date.now();
    if (request.method === 'POST') {
      let m = {};
      try { m = await request.json(); } catch { /* ignore */ }
      const room = String(m.room || '');
      if (!/^[A-Z]{4}$/.test(room)) return new Response('Bad room', { status: 400 });
      const num = (v, hi) => Math.max(0, Math.min(hi, Number(v) | 0));
      const players = num(m.players, 64);
      if (!players) { await this.ctx.storage.delete(room); return new Response('ok'); }
      const t = Number(m.t) || 0;
      const old = await this.ctx.storage.get(room);
      if (old && t && old.t > t) return new Response('old'); // an older report that arrived late
      await this.ctx.storage.put(room, { players, at: now, t, conn: num(m.conn, 64), open: m.open === true, lobby: m.lobby === true,
        host: String(m.host || '').slice(0, 40), max: num(m.max, 64), born: Number(m.born) || 0 });
      return new Response('ok');
    }
    let rooms = 0, players = 0;
    const stale = [], all = [];
    for (const [room, v] of await this.ctx.storage.list()) {
      if (!v || now - v.at > LIVE_STALE_MS) stale.push(room);
      else { rooms++; players += v.players; all.push({ room, ...v }); }
    }
    if (stale.length) await this.ctx.storage.delete(stale.slice(0, 128));
    return Response.json({ rooms, players, open: listOpen(all) });
  }
}
