// Chiclet on Cloudflare Workers (free plan). Static files are served from the assets; /ws goes to one
// Durable Object per room (named by its code), which runs the same Room code as server/server.js.
// The object stays awake only while a room has people in it: an empty room stops its timer and closes.
import { DurableObject } from 'cloudflare:workers';
import { Room, makeCode } from './js/shared/room.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/healthz') return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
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
    const pair = new WebSocketPair();
    const ws = pair[1];
    ws.accept();
    if (!this.room) {
      if (!url.searchParams.get('new')) { ws.send(JSON.stringify({ t: 'noroom' })); ws.close(1000, 'no room'); return new Response(null, { status: 101, webSocket: pair[0] }); }
      this.room = new Room(code, { onEmpty: () => { this.room = null; } });
      this.idleCheck();
    }
    const room = this.room;
    const id = this.nextConn++;
    room.connect(id, (m) => { try { ws.send(JSON.stringify(m)); } catch { /* closed */ } });
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string' || ev.data.length > 4096) return;
      try { room.message(id, JSON.parse(ev.data)); } catch { /* ignore */ }
    });
    const bye = () => room.disconnect(id);
    ws.addEventListener('close', bye);
    ws.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  idleCheck() {
    clearInterval(this.idleTimer);
    let quietSince = Date.now();
    this.idleTimer = setInterval(() => {
      const r = this.room;
      if (!r) return clearInterval(this.idleTimer);
      if (r.phase !== 0 && r.phase !== 4) quietSince = Date.now();
      if (Date.now() - quietSince > IDLE_MS) { r.broadcast({ t: 'closed' }); r.stop(true); clearInterval(this.idleTimer); }
    }, 60_000);
  }
}
