import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCat, createCatServer } from '../server/server.js';

// Every test gets a fresh temp folder: the real ~/.meowmeow is never touched.
const temps = [];   // every temp folder a test makes, removed when the tests finish
const tempDir = () => { const d = mkdtempSync(join(tmpdir(), 'meowmeow-')); temps.push(d); return d; };
const tempFile = () => join(tempDir(), 'state.json');
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });

async function serve(cat, now) {
  const server = createCatServer({ cat, now, log: () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

test('plans at least a minute ahead and saves it', () => {
  let t = 1_800_000_000_000;
  const file = tempFile();
  const cat = createCat({ file, now: () => t, log: () => {} });
  const acts = cat.acts();
  assert.ok(acts[acts.length - 1].end >= t + 60_000);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).acts.length, acts.length);
  t += 10 * 60_000;
  cat.advance();
  assert.ok(cat.acts()[0].start <= t && cat.acts()[0].end > t, 'first act is the current one');
});

test('a restart carries on from the saved plan', () => {
  let t = 1_800_000_000_000;
  const file = tempFile();
  const first = createCat({ file, now: () => t, log: () => {} });
  const current = first.acts()[0];
  const again = createCat({ file, now: () => t, log: () => {} });
  assert.deepEqual(again.acts()[0], current);
});

test('after a long time off, the cat is back where it was', () => {
  let t = 1_800_000_000_000;
  const file = tempFile();
  const first = createCat({ file, now: () => t, log: () => {} });
  const last = first.acts()[first.acts().length - 1];
  t += 3 * 24 * 3600e3;
  const again = createCat({ file, now: () => t, log: () => {} });
  assert.equal(again.acts()[0].x0, last.x1);
  assert.equal(again.acts()[0].start, t);
  assert.equal(again.acts()[0].toy, last.toy, 'the yarn ball is where it was left');
  // Days have passed, so the bowl has been filled since.
  const next = again.acts()[1];
  assert.equal(next.kind === 'eat' ? next.food0 : next.food, 1);
  assert.ok(next.fedAt > last.fedAt);
});

test('a broken state file starts fresh', () => {
  const file = tempFile();
  writeFileSync(file, '{nope');
  const cat = createCat({ file, log: () => {} });
  assert.ok(cat.acts().length > 0);
});

test('a state file that reads but holds a bad plan starts fresh', () => {
  const file = tempFile();
  writeFileSync(file, JSON.stringify({ acts: [{ kind: 'fly', start: 1, end: 2 }], recent: 'x' }));
  let said = '';
  const cat = createCat({ file, log: (m) => (said += m) });
  assert.ok(cat.acts().length > 1 && cat.acts().every((a) => a.kind !== 'fly'));
  assert.match(said, /starting fresh/);
});

test('a saved plan missing its needs, or a bad tally, starts fresh instead of crashing', () => {
  const t = 1_800_000_000_000;
  const file = tempFile();
  const day = createCat({ now: () => t, log: () => {} }).today().day;
  writeFileSync(file, JSON.stringify({
    acts: [{ kind: 'sit', start: t - 1000, end: t + 1000, x0: 75, y0: 92, x1: 75, y1: 92 }],
    recent: ['sit', 7], today: { day, sleepMs: '100', meals: 2 },
  }));
  const cat = createCat({ file, now: () => t, log: () => {} });
  assert.ok(cat.acts().length > 1 && cat.acts().every((a) => a.needs));
  assert.deepEqual(cat.today(), { day, meals: 2, sleepMs: 0, zoomies: 0, pounces: 0 });
});

test('if the clock goes back, the cat carries on now instead of waiting for it', () => {
  let t = 1_800_000_000_000;
  const cat = createCat({ now: () => t, log: () => {} });
  t -= 3_600_000;
  cat.advance();
  assert.ok(cat.acts()[0].start <= t && cat.acts()[0].end > t, 'there is an act happening now');
});

test('if planning throws, the server keeps answering and /health says so', async () => {
  let t = 1_800_000_000_000;
  const plan = createCat({ now: () => t, log: () => {} });
  let broken = false;
  const cat = { ...plan, advance: () => { if (broken) throw new Error('oops'); plan.advance(); } };
  const { base, close } = await serve(cat, () => t);
  try {
    broken = true;
    const res = await fetch(`${base}/v1/cat`);
    assert.equal(res.status, 200, 'still answers with the plan it has');
    assert.ok((await res.json()).acts.length > 0);
    t += 6000;
    assert.equal(await (await fetch(`${base}/health`)).text(), 'issues: the cat has stopped planning (oops)');
    broken = false;
    await fetch(`${base}/v1/cat`);
    assert.equal(await (await fetch(`${base}/health`)).text(), 'ok', 'and recovers');
  } finally { await close(); }
});

test('GET /v1/cat and /health', async () => {
  let t = 1_800_000_000_000;
  const cat = createCat({ file: tempFile(), now: () => t, log: () => {} });
  const { base, close } = await serve(cat, () => t);
  try {
    const health = await fetch(base + '/health');
    assert.equal(await health.text(), 'ok');
    const res = await fetch(base + '/v1/cat');
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const body = await res.json();
    assert.equal(body.now, t);
    assert.ok(body.acts.length > 0 && body.acts[0].end > t);
    assert.ok(body.acts[0].needs, 'the current act carries the needs');
    assert.equal(typeof body.tz, 'number');
    assert.equal(typeof body.today.meals, 'number', 'and today\'s tally');
    assert.equal((await fetch(base + '/nope')).status, 404);
    assert.equal((await fetch(base + '/v1/cat', { method: 'POST' })).status, 405);
  } finally { await close(); }
});

test("today's tally counts meals, sleep, zoomies and pounces, survives a restart, and resets at midnight", () => {
  let t = new Date('2026-12-11T08:00:00').getTime();
  const file = tempFile();
  const cat = createCat({ file, now: () => t, log: () => {} });
  const finished = [];
  // Run the cat through the day, a minute at a time, keeping every act that finishes.
  for (let i = 0; i < 14 * 60; i++) {
    const before = cat.acts().slice();
    t += 60_000; cat.advance();
    for (const a of before) if (a.end <= t && !cat.acts().includes(a)) finished.push(a);
  }
  const today = cat.today();
  assert.equal(today.day, '2026-12-11');
  assert.equal(today.meals, finished.filter((a) => a.kind === 'eat').length);
  assert.equal(today.pounces, finished.filter((a) => a.kind === 'play').length);
  const napping = cat.acts().find((a) => a.start <= t && t < a.end && a.kind === 'sleep');   // the nap in progress, so far
  assert.equal(today.sleepMs, finished.filter((a) => a.kind === 'sleep').reduce((ms, a) => ms + a.end - a.start, 0) + (napping ? t - napping.start : 0));
  assert.ok(today.meals > 0 && today.sleepMs > 0, 'it ate and slept');
  // Zoomies are bursts of runs; a run between two pounces is chasing the yarn ball.
  const all = [...finished, ...cat.acts()];
  const bursts = finished.filter((a, i) => a.kind === 'run' && finished[i - 1]?.kind !== 'run' && all[i + 1]?.kind !== 'play').length;
  assert.equal(today.zoomies, bursts);
  assert.ok(finished.some((a, i) => a.kind === 'run' && all[i + 1]?.kind === 'play'), 'it chased the ball at least once');

  const again = createCat({ file, now: () => t, log: () => {} });
  assert.deepEqual(again.today(), today, 'a restart keeps the tally');

  t = new Date('2026-12-12T00:30:00').getTime();
  assert.equal(again.today().day, '2026-12-12');
  assert.equal(again.today().meals, 0, 'a new day starts from nothing');
});

test('a sleep across midnight counts only its part after midnight', () => {
  const midnight = new Date('2026-12-12T00:00:00').getTime();
  const file = tempFile();
  const sleep = { kind: 'sleep', start: midnight - 40 * 60_000, end: midnight + 20 * 60_000, x0: 19, y0: 92, x1: 19, y1: 92, dir: 1, seed: 1,
    needs: { hunger: 0.2, thirst: 0.2, tired: 0.1, bored: 0.2, messy: 0.2 }, toy: 88, food: 1, fedAt: 0 };
  const sit = { ...sleep, kind: 'sit', start: sleep.end, end: sleep.end + 30_000 };
  writeFileSync(file, JSON.stringify({ acts: [sleep, sit], recent: [] }));
  let t = sleep.end + 1000;
  const cat = createCat({ file, now: () => t, log: () => {} });
  assert.equal(cat.today().day, '2026-12-12');
  assert.equal(cat.today().sleepMs, 20 * 60_000);
});

test('a nap in progress counts toward today so far, and only once when it ends', () => {
  const midnight = new Date('2026-12-12T00:00:00').getTime();
  const file = tempFile();
  const nap = { kind: 'sleep', start: midnight - 10 * 60_000, end: midnight + 30 * 60_000, x0: 19, y0: 92, x1: 19, y1: 92, dir: 1, seed: 1,
    needs: { hunger: 0.2, thirst: 0.2, tired: 0.1, bored: 0.2, messy: 0.2 }, toy: 88, food: 1, fedAt: 0 };
  writeFileSync(file, JSON.stringify({ acts: [nap], recent: [] }));
  let t = midnight + 12 * 60_000;
  const cat = createCat({ file, now: () => t, log: () => {} });
  assert.equal(cat.today().sleepMs, 12 * 60_000, 'the part since midnight, so far');
  t = nap.end + 1000;
  cat.advance();
  assert.equal(cat.today().sleepMs, 30 * 60_000, 'counted once, when finished');
});

test('acts that finished while the Mac was off still count', () => {
  const start = new Date('2026-12-11T10:00:00').getTime();
  const file = tempFile();
  const meal = { kind: 'eat', start, end: start + 20_000, x0: 111, y0: 92, x1: 111, y1: 92, dir: 1, seed: 1,
    needs: { hunger: 0.2, thirst: 0.2, tired: 0.1, bored: 0.2, messy: 0.2 }, toy: 88, food0: 1, food: 0.79, fedAt: 0 };
  writeFileSync(file, JSON.stringify({ acts: [meal], recent: [] }));
  const cat = createCat({ file, now: () => start + 3 * 3600_000, log: () => {} });
  assert.equal(cat.today().meals, 1);
});

test('a request line that is not a URL gets a 400, and the server carries on', async () => {
  const t = 1_800_000_000_000;
  const { base, close } = await serve(createCat({ now: () => t, log: () => {} }), () => t);
  try {
    const { port } = new URL(base);
    const status = await new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: 'http://[/v1/cat' }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject); req.end();
    });
    assert.equal(status, 400);
    assert.equal(await (await fetch(`${base}/health`)).text(), 'ok', 'still up');
  } finally { await close(); }
});

test("when saving fails, /health says so without naming the folder (it's public)", async () => {
  const t = 1_800_000_000_000;
  const dir = tempDir();
  mkdirSync(join(dir, 'state.json.tmp'));   // a folder where the temporary file should go: writing it fails
  const logged = [];
  const cat = createCat({ file: join(dir, 'state.json'), now: () => t, log: (m) => logged.push(m) });
  const { base, close } = await serve(cat, () => t);
  try {
    const health = await (await fetch(`${base}/health`)).text();
    assert.match(health, /^issues: can't save state: E[A-Z]+$/);
    assert.ok(!health.includes(dir), 'no path in /health');
    assert.ok(logged.some((m) => m.includes(dir)), 'the log has the details');
  } finally { await close(); }
});

test('one visitor asking too fast is slowed down without crowding out the others', async () => {
  const t = 1_800_000_000_000;   // the clock stands still, so every request falls in the same second
  const { base, close } = await serve(createCat({ now: () => t, log: () => {} }), () => t);
  try {
    const ask = (ip) => fetch(`${base}/v1/cat`, { headers: { 'x-forwarded-for': `6.6.6.6, ${ip}` } }).then((r) => r.status);
    const greedy = [];
    for (let i = 0; i < 7; i++) greedy.push(await ask('203.0.113.7'));
    assert.deepEqual(greedy, [200, 200, 200, 200, 200, 429, 429], 'five a second from one visitor');
    // Every request above starts with the same forged 6.6.6.6: going by the last entry, this is someone else.
    assert.equal(await ask('198.51.100.2'), 200, 'someone else still gets the cat');
    const crowd = [];
    for (let i = 0; i < 40; i++) crowd.push(await ask(`192.0.2.${i}`));
    assert.equal(crowd.filter((s) => s === 429).length, 6, 'and 40 a second in all (the greedy one\'s refused requests not counted)');
  } finally { await close(); }
});

test("a visitor flooding the server can't lock everyone else out", async () => {
  const t = 1_800_000_000_000;
  const { base, close } = await serve(createCat({ now: () => t, log: () => {} }), () => t);
  try {
    const ask = (ip) => fetch(`${base}/v1/cat`, { headers: { 'x-forwarded-for': ip } }).then((r) => r.status);
    for (let i = 0; i < 45; i++) await ask('203.0.113.7');
    assert.equal(await ask('198.51.100.2'), 200);
  } finally { await close(); }
});

test('if the clock goes back mid-jump, the cat starts again where the jump began, not on the perch', async () => {
  const { startOf } = await import('../world.js');
  const jump = { kind: 'jump', start: 0, end: 900, x0: 62, y0: 92, x1: 76, y1: 36, spot: 'tree', toy: 50, food: 0.5,
    toy0: 50, food0: 0.5 };
  assert.deepEqual([startOf(jump).x1, startOf(jump).y1, startOf(jump).spot], [62, 92, null]);
  const down = { ...jump, x0: 76, y0: 36, x1: 62, y1: 92, spot: null };
  assert.equal(startOf(down).spot, 'tree', 'jumping down starts on the perch it left');
  const meal = { kind: 'eat', start: 0, end: 900, x0: 120, y0: 92, x1: 120, y1: 92, spot: 'bowl', food0: 0.8, food: 0.59, toy: 30 };
  assert.deepEqual([startOf(meal).food, startOf(meal).spot], [0.8, 'bowl'], 'the bowl as it was before the meal');
  const pounce = { kind: 'play', start: 0, end: 900, x0: 60, y0: 92, x1: 64, y1: 92, spot: 'toy', toy0: 70, toy: 95, food: 1 };
  assert.equal(startOf(pounce).toy, 70, 'the ball where it was before the pounce');
});

test('after midnight the tally carries on counting the new day', () => {
  let t = new Date('2026-12-11T20:00:00').getTime();
  const cat = createCat({ file: tempFile(), now: () => t, log: () => {} });
  for (let i = 0; i < 16 * 60; i++) { t += 60_000; cat.advance(); }   // to noon the next day
  const today = cat.today();
  assert.equal(today.day, '2026-12-12');
  assert.ok(today.sleepMs > 60 * 60_000, `it has slept since midnight (${Math.round(today.sleepMs / 60_000)} min)`);
});

test('the clock going back mid-jump, through the server: the cat starts again on the floor', () => {
  let t = new Date('2026-12-11T14:00:00').getTime(), s = 7;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cat = createCat({ now: () => t, rng, log: () => {} });
  let jump = null;
  for (let i = 0; i < 200_000 && !jump; i++) {
    t += 200; cat.advance();
    const a = cat.acts()[0];
    if (a.kind === 'jump' && a.y1 < a.y0 && t > a.start) jump = a;
  }
  assert.ok(jump, 'found a jump up');
  t -= 10 * 60_000; cat.advance();
  const now = cat.acts()[0];
  assert.deepEqual([now.x0, now.y0], [jump.x0, jump.y0], 'where the jump began');
  assert.equal(now.spot, null, 'not named after the perch it was jumping to');
});

test('a saved plan with one bad act, or an act ending before it starts, starts fresh', () => {
  let t = 1_800_000_000_000;
  const good = createCat({ file: tempFile(), now: () => t, log: () => {} }).acts();
  for (const bad of [{ ...good[1], kind: 'fly' }, { ...good[1], end: good[1].start - 1000 }]) {
    const file = tempFile();
    writeFileSync(file, JSON.stringify({ acts: [good[0], bad], recent: [] }));
    let said = '';
    const cat = createCat({ file, now: () => t, log: (m) => (said += m) });
    assert.match(said, /starting fresh/);
    assert.ok(cat.acts().every((a) => a.kind !== 'fly' && a.end >= a.start));
  }
});

test('the state file is readable only by its owner, and remembers the last four goals', async () => {
  const { statSync } = await import('node:fs');
  let t = 1_800_000_000_000;
  const file = tempFile();
  const cat = createCat({ file, now: () => t, log: () => {} });
  for (let i = 0; i < 6 * 60; i++) { t += 60_000; cat.advance(); }
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).recent.length, 4);
});
