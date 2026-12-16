// Rules tests: catching (the room's own check and a touch claimed by the Chiclet's phone), the call, and the
// bots' difficulty speeds.   npm test   (node --test tools/rules.test.js)
// Bots are held still (botStep does nothing) and kids are placed by hand, so each rule is checked on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room, wasNear } from '../js/shared/room.js';
import { C, PHASE, cleanSettings, maxSpeed, botSpeed, BOT_SPEED, SETTINGS } from '../js/shared/config.js';

const DT = 0.05;
const put = (p, x, z) => { p.x = x; p.z = z; };
function run(r, secs) { for (let t = 0; t < secs - 1e-9; t += DT) r.step(DT); }
const evs = (r, e) => r.events.filter((x) => x.e === e);

// A room in PLAY with n kids: the Chiclet (a person, done counting) at the origin, the others far away in a row.
function room(n = 4, settings = {}) {
  const r = new Room('TEST');
  r.run = () => {}; r.broadcast = () => {}; r.sendTo = () => {};
  r.settings = cleanSettings({ ...r.settings, players: n, ...settings });
  r.start();
  r.botStep = () => {};
  run(r, C.COUNTDOWN + 0.01);
  const [ch, ...runners] = r.players;
  r.setChic(ch, 0);
  for (const p of runners) p.frozenT = 0;   // the random first Chiclet may still be counting
  ch.bot = false; ch.ai = null;
  put(ch, 0, 8);
  runners.forEach((p, i) => put(p, -20 + i * 8, -16));
  r.step(DT);
  r.events = [];
  return { r, ch, runners };
}

test('a touch catches from a hand\'s reach (wider than before), not from further away', () => {
  const { r, ch, runners: [a] } = room();
  assert.ok(C.TAG_R >= 1.4, 'catching is forgiving');
  put(a, 0, 8 + C.TAG_R + 0.2);
  r.step(DT);
  assert.equal(evs(r, 'catch').length, 0);
  put(a, 0, 8 + C.TAG_R - 0.1);
  r.step(DT);
  assert.equal(evs(r, 'catch').length, 1);
  assert.equal(a.chic, true);
  assert.equal(ch.chic, false);
});

test('a touch the Chiclet\'s phone saw counts, even if the runner has moved on in the room since', () => {
  const { r, ch, runners: [a] } = room();
  put(a, 1.2, 9);                    // touching on the Chiclet's screen...
  r.step(DT);                         // (too close: the room's own check would catch here too, so step it away)
  r.events = []; a.chic = false; ch.chic = true; a.immuneT = 0; ch.frozenT = 0;
  // replay: the runner was near for a moment, then ran on 3 m before the phone's claim arrived
  a.hist = [[r.simT - 0.3, 1.2, 9]];
  put(a, 4.5, 9);
  r.claim(ch, { t: 'tag', id: a.id, x: 0, z: 8 });
  assert.equal(evs(r, 'catch').length, 1);
  assert.equal(a.chic, true);
});

test('a claimed touch is checked: too long ago, or never that close, does not catch', () => {
  const { r, ch, runners: [a] } = room();
  put(a, 6, 8);
  a.hist = [[r.simT - C.REWIND - 0.3, 0.5, 8], [r.simT - 0.2, 5, 8]];
  r.claim(ch, { t: 'tag', id: a.id, x: 0, z: 8 });
  assert.equal(evs(r, 'catch').length, 0);
  assert.equal(ch.chic, true);
});

test('a claim follows the rules: no catching back, not while counting, only the Chiclet, not bots', () => {
  const { r, ch, runners: [a, b] } = room();
  put(a, 3, 8); a.hist = [[r.simT, 0.5, 8]];
  a.immuneT = 2; a.immuneFrom = ch.id;
  r.claim(ch, { id: a.id, x: 0, z: 8 });
  assert.equal(evs(r, 'catch').length, 0, 'just passed it on: safe');
  a.immuneT = 0;
  ch.frozenT = 1;
  r.claim(ch, { id: a.id, x: 0, z: 8 });
  assert.equal(evs(r, 'catch').length, 0, 'counting');
  ch.frozenT = 0;
  b.bot = false; b.ai = null;
  r.claim(b, { id: a.id, x: 0, z: 8 });
  assert.equal(evs(r, 'catch').length, 0, 'only the Chiclet catches');
  ch.bot = true;
  r.claim(ch, { id: a.id, x: 0, z: 8 });
  assert.equal(evs(r, 'catch').length, 0, 'bots never claim');
  ch.bot = false;
  r.claim(ch, { id: a.id, x: 0, z: 8 });
  assert.equal(evs(r, 'catch').length, 1);
});

test('a claim cannot move the Chiclet far: a far-off claimed position falls back to the room\'s own', () => {
  const { r, ch, runners: [a] } = room();
  put(a, -15, -16); a.hist = [];
  r.claim(ch, { id: a.id, x: -15, z: -15.5 });
  assert.equal(evs(r, 'catch').length, 0);
});

test('during a call, a runner\'s phone can claim touching the Chiclet', () => {
  const { r, ch, runners: [a, b] } = room();
  r.sinceCatch = r.settings.callAfter;
  r.startCall(ch);
  a.bot = false; a.ai = null;
  put(a, 3, 8); a.hist = [];
  ch.hist = [[r.simT - 0.2, 2, 8]];
  r.claim(a, { id: ch.id, x: 3, z: 8 });
  assert.equal(a.touched, true);
  assert.equal(evs(r, 'touch').length, 1);
  assert.equal(b.touched, false);
});

test('wasNear looks at now and the recent past only', () => {
  const q = { x: 10, z: 0, hist: [[0.5, 0, 0], [1.5, 5, 0]] };
  assert.equal(wasNear(q, { x: 0, z: 0 }, 1, 0.4), true);
  assert.equal(wasNear(q, { x: 0, z: 0 }, 1, 0.6), false);
  assert.equal(wasNear(q, { x: 10, z: 0.5 }, 1, 9), true);
});

test('difficulty: bots run slower on Easy, a little slower on Medium, as fast as people on Hard', () => {
  assert.deepEqual(SETTINGS.bots.options, ['easy', 'medium', 'hard']);
  assert.ok(BOT_SPEED.easy < BOT_SPEED.medium && BOT_SPEED.medium < BOT_SPEED.hard);
  assert.equal(BOT_SPEED.hard, 1);
  assert.ok(BOT_SPEED.easy <= 0.85, 'clearly slower');
  assert.ok(BOT_SPEED.medium >= 0.85 && BOT_SPEED.medium < 1, 'a little slower');
  const moved = (level, spr) => {
    const r = new Room('TEST');
    r.run = () => {}; r.broadcast = () => {}; r.sendTo = () => {};
    r.settings = cleanSettings({ players: 4, bots: level });
    r.start();
    run(r, C.COUNTDOWN + 0.01);
    const b = r.players.find((p) => !p.chic);
    b.frozenT = 0; put(b, -20, -3); b.stam = C.STAM_MAX; b.tired = false;
    b.ai.think = 99; b.ai.avoidT = 0; b.ai.dir = [1, 0]; b.ai.speed = 1; b.ai.spr = spr; b.ai.lastPos = null;
    b.ai.stuckT = -99;
    r.botStep(b, 0.5);
    return b.x + 20;
  };
  for (const spr of [false, true]) {
    const full = maxSpeed(false, spr, false) * 0.5;
    assert.ok(Math.abs(moved('hard', spr) - full) < 1e-6, 'hard = full speed');
    assert.ok(Math.abs(moved('medium', spr) - full * BOT_SPEED.medium) < 1e-6);
    assert.ok(Math.abs(moved('easy', spr) - full * BOT_SPEED.easy) < 1e-6);
  }
});

test('difficulty never slows a person', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const { r, runners: [a] } = room(4, { bots: level });
    a.bot = false; a.ai = null;
    put(a, -10, 10);
    const realNow = Date.now;
    let fake = 1e6; Date.now = () => fake;
    a.lastMv = fake;
    fake += 100;
    const step = maxSpeed(false, true, false) * 0.1;   // a full sprint for 0.1 s
    r.move(a, { x: -10 + step, z: 10, ry: 0, spr: true });
    Date.now = realNow;
    assert.ok(Math.abs(a.x - (-10 + step)) < 1e-6, level + ': moved the full distance');
  }
  assert.equal(botSpeed('nonsense'), 1);
});

test('the bots setting is cleaned like the others (default Medium)', () => {
  assert.equal(cleanSettings({}).bots, 'medium');
  assert.equal(cleanSettings({ bots: 'easy' }).bots, 'easy');
  assert.equal(cleanSettings({ bots: 'superfast' }).bots, 'medium');
});

test('the Chiclet is a little faster than runners, so a person can catch', () => {
  assert.ok(maxSpeed(true, false, false) > maxSpeed(false, false, false));
  assert.ok(maxSpeed(true, true, false) > maxSpeed(false, true, false));
  assert.equal(PHASE.PLAY, 2);
});
