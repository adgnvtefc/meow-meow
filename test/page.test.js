// The page's drawing logic, without a browser: poses, captions, speech, the yarn ball, the
// moon and the snow. It plays simulated plans frame by frame, the way the page would.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { poseAt, captionFor, toyAt, speechAt, bubbleAt, todayText, foodAt, titleFor } from '../cat.js';
import { drawBubble, drawPose } from '../sprites.js';
import { moonPhase, snowAt, lightsUp, leafAt, mothAt, birdAt, drawRoom, drawLight } from '../room.js';
import { skyHour, dayOfYear } from '../world.js';
import { rainAt } from '../world.js';
import { tourActs } from '../tour.js';
import { plan, wakeUp } from '../server/brain.js';
import { ROOM, TOY, SPOTS, WALK, FLOOR } from '../world.js';

function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function simulatedActs(n, seed) {
  const rng = seeded(seed);
  let last = wakeUp(Date.UTC(2026, 11, 7, 8)), acts = [];
  while (acts.length < n) { const p = plan(last, { rng }); acts.push(...p); last = p.at(-1); }
  return acts;
}

// Step through every act every 50 ms, as the page would, and check each frame.
function play(acts, hour, check) {
  let prevX = null;
  acts.forEach((a, i) => {
    for (let t = a.start; t < a.end; t += 50) {
      const at = poseAt(a, t, acts[i - 1] ?? null, hour);
      check({ a, t, at, prevX });
      prevX = at.x;
    }
  });
}

test('every frame has a pose, a place in the room, and no jumps', () => {
  for (const [acts, hour] of [[tourActs(0), 12], [tourActs(0), 23], [simulatedActs(800, 3), 12]]) {
    play(acts, hour, ({ a, at, prevX }) => {
      assert.ok(at.pose, `${a.kind} has a pose (${at.name})`);
      assert.ok(at.x >= 0 && at.x < ROOM.w && at.y > 0 && at.y <= ROOM.h, `${a.kind} at ${at.x},${at.y}`);
      if (prevX != null) assert.ok(Math.abs(at.x - prevX) <= 6, `${a.kind} jumped from ${prevX} to ${at.x}`);
    });
  }
});

test('every pixel of the cat stays inside the room', () => {
  // Several runs: an edge case (the tail at the very end of the floor) can hide in any one.
  for (const acts of [tourActs(0), ...[12, 1, 2, 3, 4, 5].map((seed) => simulatedActs(1500, seed))]) acts.forEach((a, i) => {
    for (const f of [0.1, 0.5, 0.9]) {
      const t = a.start + (a.end - a.start) * f;
      const at = poseAt(a, t, acts[i - 1] ?? null, 12);
      drawPose((x, y) => assert.ok(x >= 0 && x < ROOM.w && y >= 0 && y < ROOM.h,
        `${a.kind} (${at.name}) at ${a.x0},${a.y0} draws a pixel at ${x},${y}`), at.pose, at.x, at.y, at.dir);
    }
  });
});

test('captions are worded by the act and stay the same for its length', () => {
  const acts = simulatedActs(400, 5);
  for (const a of acts) {
    const first = captionFor([a], a.start, 12).replace(/\s·\s\d+\smin$/, '');
    const later = captionFor([a], a.end - 1, 12).replace(/\s·\s\d+\smin$/, '');
    assert.ok(first.length > 0);
    assert.equal(first, later, `${a.kind}: "${first}" became "${later}"`);
  }
  const eats = new Set([1, 2, 3, 4, 5, 6].map((seed) =>
    captionFor([{ kind: 'eat', start: 0, end: 9e4, x0: 111, y0: 92, x1: 111, y1: 92, dir: 1, seed }], 1000, 12)));
  assert.ok(eats.size > 1, 'eating is said more than one way');
  const watch = { kind: 'watch', start: 0, end: 9e4, x0: 38, y0: 47, x1: 38, y1: 47, dir: 1, seed: 1, spot: 'sill' };
  assert.equal(captionFor([watch], 1000, 22, 'snow'), 'Watching the snow fall');
  assert.equal(captionFor([watch], 1000, 14, 'rain'), 'Watching the rain');
  assert.equal(captionFor([watch], 1000, 18), 'Watching the sunset');
  assert.equal(captionFor([watch], 1000, 6.5), 'Watching the sunrise');
  assert.ok(!/snow|rain/.test(captionFor([watch], 1000, 22, '')));
  const beg = { ...watch, kind: 'beg', x0: 99, y0: 92, x1: 99, y1: 92, spot: 'bowlside' };
  assert.equal(captionFor([beg], 1000, 6.5), 'Waiting for breakfast');
  assert.equal(captionFor([beg], 1000, 17), 'Waiting for dinner');
});

test('the yarn ball moves only while being batted, and ends where the act says', () => {
  for (const a of simulatedActs(1500, 8)) {
    const start = toyAt(a, a.start), end = toyAt(a, a.end);
    assert.equal(end.x, a.toy);
    assert.equal(end.rolling, false);
    if (a.kind !== 'play') assert.equal(start.x, a.toy);
    assert.ok(end.x >= TOY.minX && end.x <= TOY.maxX);
  }
});

test('speech bubbles are rare, short and always inside the room', () => {
  let frames = 0, spoken = 0;
  const said = new Set();
  play(simulatedActs(800, 11), 12, ({ a, t, at }) => {
    frames++;
    const words = speechAt(a, t, 12);
    if (!words) return;
    spoken++; said.add(words);
    drawBubble((x, y) => assert.ok(x >= 0 && x < ROOM.w && y >= 0 && y < ROOM.h, `"${words}" pixel at ${x},${y}`),
      words, at.x + 4 * at.dir, at.y - at.pose.h + 1, at.dir);
  });
  assert.ok(spoken > 0 && spoken / frames < 0.03, `bubble in ${spoken} of ${frames} frames`);
  for (const w of ['mew', 'prr']) assert.ok(said.has(w), `it says "${w}" sometimes`);
});

test('the fairy lights are up in December only', () => {
  assert.equal(lightsUp(Date.UTC(2026, 11, 1)), true);
  assert.equal(lightsUp(Date.UTC(2026, 11, 31, 23)), true);
  assert.equal(lightsUp(Date.UTC(2027, 0, 1)), false);
  assert.equal(lightsUp(Date.UTC(2026, 6, 15)), false);
});

test('the moon follows its real phases', () => {
  // A full moon on 25 January 2024 at 17:54 UTC, and a new moon on 11 January 2024 at 11:57 UTC.
  const full = moonPhase(Date.UTC(2024, 0, 25, 17, 54)), dark = moonPhase(Date.UTC(2024, 0, 11, 11, 57));
  assert.ok(Math.abs(full - 0.5) < 0.03, `full moon phase ${full}`);
  assert.ok(dark < 0.03 || dark > 0.97, `new moon phase ${dark}`);
});

test('snow falls only on some winter nights, after dark, and stays on the sill until noon', () => {
  const DAY = 86_400_000;
  const nights = (y, m) => Array.from({ length: 28 }, (_, d) => snowAt(Date.UTC(y, m, d + 1, 22), 22).falling).filter(Boolean).length;
  assert.equal(nights(2026, 6), 0, 'none in July');
  const dec = nights(2026, 11);
  assert.ok(dec >= 4 && dec <= 16, `${dec} snowy nights in December`);
  const snowy = Array.from({ length: 60 }, (_, d) => Date.UTC(2026, 11, 1 + d, 22)).find((t) => snowAt(t, 22).falling);
  assert.ok(snowAt(snowy + 10 * 3_600_000, 8).ledge, 'still on the sill at 8 the next morning');
  assert.ok(!snowAt(snowy + 10 * 3_600_000, 8).falling, 'not falling by day');
  assert.equal(snowAt(snowy + 16 * 3_600_000, 14).ledge, snowAt(snowy + DAY, 22).falling, 'gone by the afternoon unless it snows again');
  assert.equal(snowAt(Date.UTC(2026, 6, 4, 22), 22, true).falling, true, 'the ?snow test setting forces it');
});

test('rain: about one day in five from March to November, one shower of 2–5 hours, none in winter', () => {
  const HOUR = 3_600_000, DAY = 24 * HOUR;
  let rainy = 0, days = 0;
  for (let d = Date.UTC(2026, 2, 1); d < Date.UTC(2026, 11, 1); d += DAY, days++) {
    const hours = Array.from({ length: 24 * 6 }, (_, i) => rainAt(d + i * HOUR / 6) > 0);
    const wet = hours.filter(Boolean).length / 6;
    if (!wet) continue;
    rainy++;
    const first = hours.indexOf(true) / 6, starts = hours.filter((r, i) => r && !hours[i - 1]).length;
    assert.equal(starts, 1, 'one shower a day');
    // (Sampled every 10 minutes, and rain is 0 at the very start as it fades in.)
    assert.ok(first >= 6 && first <= 20.2, `starts at ${first}`);
    assert.ok(wet >= 1.8 && wet <= 5, `lasts ${wet} h`);
  }
  assert.ok(rainy / days > 0.12 && rainy / days < 0.3, `${rainy} rainy days of ${days}`);
  for (let d = Date.UTC(2026, 11, 1); d < Date.UTC(2027, 2, 1); d += HOUR) assert.equal(rainAt(d), 0, 'no rain in winter');
  // It comes on gently.
  const wet = Array.from({ length: 300 * 24 }, (_, i) => Date.UTC(2026, 3, 1) + i * HOUR).find((t) => rainAt(t) === 1);
  let start = wet; while (rainAt(start - 60_000) > 0) start -= 60_000;
  start -= 60_000;   // the shower's first minute, where it's still 0
  assert.ok(rainAt(start + 5 * 60_000) > 0.4 && rainAt(start + 5 * 60_000) < 0.6, 'half strength 5 minutes in');
});

test('autumn leaves fall past the window now and then, inside the panes', () => {
  let shown = 0;
  for (let t = 0; t < 23000 * 40; t += 100) {
    const leaf = leafAt(t);
    if (!leaf) continue;
    shown++;
    assert.ok(leaf.x >= 22 && leaf.x + 1 < 22 + 32, `leaf x ${leaf.x}`);
    assert.ok(leaf.y >= 14 && leaf.y < 16 + 28 + 2, `leaf y ${leaf.y}`);
  }
  const share = shown / (23000 * 40 / 100);
  assert.ok(share > 0.2 && share < 0.3, `a leaf is in view ${(share * 100).toFixed(0)}% of the time`);
});

test('the summer moth circles the lampshade, inside the room', () => {
  let shown = 0;
  for (let t = 0; t < 30000 * 40; t += 50) {
    const moth = mothAt(t);
    if (!moth) continue;
    shown++;
    assert.ok(moth.x - 1 >= 140 && moth.x + 1 < 160, `moth x ${moth.x}`);
    assert.ok(moth.y - 1 >= 26 && moth.y < 44, `moth y ${moth.y}`);
  }
  assert.equal(shown, 40 * 240, 'in view 12 seconds of every 30');
});

test('a stretch on the couch stays on the couch', () => {
  let stretches = 0;
  for (const seed of [1, 2, 3, 4]) {
    const acts = simulatedActs(4000, seed);
    acts.forEach((a, i) => {
      if (a.kind !== 'stretch' || a.y0 !== SPOTS.couch.y) return;
      stretches++;
      const at = poseAt(a, a.start + 1300, acts[i - 1], 12);
      drawPose((x) => assert.ok(x >= 92 && x <= 144, `stretch at ${a.x0} facing ${a.dir} reaches x ${x}`), at.pose, at.x, at.y, at.dir);
    });
  }
  assert.ok(stretches > 5, `it stretched on the couch ${stretches} times`);
});

test('on a summer evening, a cat on the couch facing the lamp may chatter at the arriving moth', () => {
  const loaf = { kind: 'loaf', start: 0, end: 60_000, x0: 124, y0: SPOTS.couch.y, x1: 124, y1: SPOTS.couch.y, dir: 1, seed: 4 };
  assert.equal(speechAt(loaf, 500, 21, true), 'ek ek');
  assert.notEqual(speechAt(loaf, 500, 21, false), 'ek ek', 'not without the moth');
  assert.notEqual(speechAt({ ...loaf, dir: -1 }, 500, 21, true), 'ek ek', 'not facing away from the lamp');
  assert.notEqual(speechAt({ ...loaf, y0: 92, y1: 92 }, 500, 21, true), 'ek ek', 'not from the floor');
  const at = poseAt(loaf, 500, null, 21);
  drawBubble((x, y) => assert.ok(x >= 0 && x < ROOM.w && y >= 0 && y < ROOM.h, `bubble pixel at ${x},${y}`),
    'ek ek', at.x + 4 * at.dir, at.y - at.pose.h + 1, at.dir);
});

test('the Today line words the tally plainly, and wraps only between parts', () => {
  const day = (o) => ({ day: '2026-12-11', meals: 0, sleepMs: 0, zoomies: 0, pounces: 0, ...o });
  const MIN = 60_000, plain = (s) => s.replaceAll('\u00a0', ' ');
  assert.equal(todayText(day({})), '', 'nothing yet: hidden');
  assert.equal(todayText(day({ sleepMs: 59_999 })), '', 'under a minute asleep says nothing');
  assert.equal(plain(todayText(day({ meals: 1, sleepMs: 45 * MIN }))), 'Today: 1 meal · 45 min asleep');
  assert.equal(plain(todayText(day({ sleepMs: 60 * MIN }))), 'Today: 1 h asleep');
  assert.equal(plain(todayText(day({ sleepMs: 130 * MIN + 59_000 }))), 'Today: 2 h 10 min asleep');
  assert.equal(plain(todayText(day({ meals: 4, zoomies: 1, pounces: 12 }))), 'Today: 4 meals · 1 burst of zoomies · 12 pounces');
  assert.equal(plain(todayText(day({ zoomies: 3, pounces: 1 }))), 'Today: 3 bursts of zoomies · 1 pounce');
  const text = todayText(day({ meals: 2, sleepMs: 70 * MIN }));
  assert.equal(text.split(' ').length, 3, 'breakable spaces only after "Today:" and after each ·');
  assert.ok(text.includes('\u00a0· '), 'so a · ends its line, never starts one');
});

test('the page shows the bowl refilled on the hour, but not twice on the night the clocks go back', () => {
  const H = 3_600_000;
  // The page's clock: a fixed offset from the server, here UTC−5.
  const est = (t) => (((t / 60_000 - 300) % 1440) + 1440) % 1440 / 60;
  const fedAt = Date.UTC(2026, 9, 31, 22);   // 18:00 on 31 October, still summer time (UTC−4)
  const nap = { kind: 'sleep', start: fedAt + 4 * H, end: fedAt + 20 * H, food: 0.37, fedAt };
  // Overnight: the page's clock puts last night's 18:00 at 23:00 UTC, an hour after fedAt. Not a new refill.
  assert.equal(foodAt(nap, Date.UTC(2026, 10, 1, 7), est), 0.37, '2:00 on 1 November: as the cat left it');
  // 7:00 (12:00 UTC) is a real refill, though the brain hasn't planned since.
  assert.equal(foodAt(nap, Date.UTC(2026, 10, 1, 12, 5), est), 1, 'just after breakfast time: full');
  // Without the page's clock (the tour), and while eating, it goes by the act.
  assert.equal(foodAt(nap, Date.UTC(2026, 10, 1, 12, 5)), 0.37);
  const meal = { kind: 'eat', start: 0, end: 1000, food0: 1, food: 0.79, fedAt: -20 * H };
  assert.equal(foodAt(meal, 500, est), 0.895, 'halfway through a meal');
});

// A stand-in canvas that records what's drawn, so two frames can be compared.
function recorder() {
  const calls = [];
  const ctx = {
    fillStyle: '', globalAlpha: 1, globalCompositeOperation: 'source-over',
    fillRect(...a) { calls.push([this.fillStyle, this.globalAlpha, this.globalCompositeOperation, ...a].join()); },
    createRadialGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() { calls.push('fill ' + this.fillStyle); },
  };
  return { ctx, calls };
}

test('with reduce motion, the background holds still while what passes by still moves', () => {
  const frame = (hour, t, drift, weather) => {
    const { ctx, calls } = recorder();
    drawRoom(ctx, hour, t, { drift, lights: true, month: 11, snow: { falling: false, ledge: false }, rain: 0, ...weather });
    drawLight(ctx, hour, { t, drift, lights: true, month: 11, rain: weather.rain ?? 0 });
    return calls.join('\n');
  };
  const snowyNight = { snow: { falling: true, ledge: true } }, rainyDay = { rain: 1 }, sunnyDay = {};
  const quiet = [1_000_000 + 10_000, 1_000_000 + 13_100];   // two moments with no bird or leaf
  for (const t of quiet) assert.equal(birdAt(t, 11), null);
  for (const [hour, weather] of [[21, snowyNight], [11, rainyDay], [11, sunnyDay]]) {
    assert.notEqual(frame(hour, quiet[0], quiet[0], weather), frame(hour, quiet[1], quiet[1], weather), 'normally the background moves');
    assert.equal(frame(hour, quiet[0], 20_000, weather), frame(hour, quiet[1], 20_000, weather), `held still at ${hour}:00`);
  }
  // The bird still flies past when the background is held.
  const birdTime = 1_000_000;
  assert.ok(birdAt(birdTime, 11));
  assert.notEqual(frame(11, birdTime, 20_000, sunnyDay), frame(11, quiet[0], 20_000, sunnyDay));
});

test("the tab title says what the cat is doing, without the minutes, so it doesn't change every minute", () => {
  const nap = { kind: 'sleep', start: 0, end: 3_600_000, x0: 120, y0: SPOTS.couch.y, x1: 120, y1: SPOTS.couch.y, dir: 1, seed: 1 };
  const early = captionFor([nap], 2 * 60_000, 23), late = captionFor([nap], 29 * 60_000, 23);
  assert.notEqual(early, late, 'the caption counts the minutes');
  assert.equal(titleFor(early), titleFor(late));
  assert.ok(!/min/.test(titleFor(late)) && titleFor(late).endsWith(' · meowmeow'), titleFor(late));
  assert.equal(titleFor(''), 'meowmeow');
});

test('snow on the window ledge lasts until noon by the clock, even when the winter sky runs ahead', () => {
  const local = Date.UTC(2026, 11, 2, 11, 45);   // 11:45 on a December morning
  const sky = skyHour(11.75, dayOfYear(local), 0);
  assert.ok(sky > 12, `the sky's hour is past noon (${sky.toFixed(2)})`);
  assert.equal(snowAt(local, sky, true, 11.75).ledge, true, 'still on the ledge at 11:45');
  assert.equal(snowAt(local, skyHour(12.1, dayOfYear(local), 0), true, 12.1).ledge, false, 'gone after noon');
});

test('the page holds the cat where its plan starts if the clock is a little behind it, and where it ends if ahead', async () => {
  const { actAt } = await import('../cat.js');
  const acts = [
    { kind: 'jump', start: 10_000, end: 11_000, x0: 76, y0: 92, x1: 62, y1: 36, spot: 'tree', dir: 1, toy: 40, food: 1 },
    { kind: 'sit', start: 11_000, end: 20_000, x0: 62, y0: 36, x1: 62, y1: 36, spot: 'tree', dir: 1, toy: 40, food: 1 },
    { kind: 'jump', start: 20_000, end: 21_000, x0: 62, y0: 36, x1: 35, y1: 92, spot: null, dir: -1, toy: 40, food: 1 },
  ];
  const early = actAt(acts, 5_000).act;
  assert.deepEqual([early.kind, early.x0, early.y0, early.spot], ['sit', 76, 92, null], 'on the floor where the plan starts');
  const late = actAt(acts, 30_000).act;
  assert.deepEqual([late.kind, late.x0, late.y0], ['sit', 35, 92], 'where the plan ends');
  assert.equal(actAt(acts, 15_000).act, acts[1]);
  assert.equal(actAt(acts, 15_000).prev, acts[0]);
  assert.equal(actAt(acts, 30_000, false).act, null, 'nothing held while the Mac is away');
  assert.equal(actAt(acts, 15_000, false).act, acts[1], 'but an act in progress still shows');
});

test('turning round shows the cat\'s front for any act, and after getting up if it does both', () => {
  const walk = { kind: 'walk', start: 0, end: 1000, x0: 80, y0: 92, x1: 64, y1: 92, dir: -1 };
  const scratch = { kind: 'scratch', start: 1000, end: 4000, x0: 64, y0: 92, x1: 64, y1: 92, dir: 1 };
  assert.equal(poseAt(scratch, 1050, walk).name, 'sit', 'arriving the other way round');
  assert.match(poseAt(scratch, 1300, walk).name, /^scratch/);
  const loaf = { kind: 'loaf', start: -5000, end: 0, x0: 64, y0: 92, x1: 64, y1: 92, dir: 1 };
  const away = { kind: 'walk', start: 0, end: 3000, x0: 64, y0: 92, x1: 30, y1: 92, dir: -1 };
  assert.equal(poseAt(away, 100, loaf).name, 'crouch', 'gets up first');
  assert.equal(poseAt(away, 100, loaf).dir, 1, 'still facing the old way');
  assert.equal(poseAt(away, 300, loaf).name, 'sit', 'then turns round');
  assert.equal(poseAt(away, 300, loaf).x, 64, 'before it moves');
});

test('a ball that bounces rolls to the bed or bowls and back, never past them', () => {
  const a = { kind: 'play', start: 0, end: 2400, x0: 50, y0: 92, x1: 44, y1: 92, dir: -1, toy0: 48, toy: 44, wall: TOY.minX };
  const xs = [];
  for (let t = 1500; t <= 2200; t += 25) xs.push(toyAt(a, t).x);
  assert.equal(Math.min(...xs), TOY.minX, 'reaches the edge');
  assert.equal(xs.at(-1), 44, 'and ends where the act says');
  assert.ok(xs.every((x) => x >= TOY.minX && x <= 48));
});

test('the moon is dark when new, half lit at both quarters, and whole only around full', () => {
  const lit = (phase) => {
    const { ctx, calls } = recorder();
    drawRoom(ctx, 0, 0, { moon: phase, rain: 0, lights: false, month: 5, snow: { falling: false, ledge: false } });
    return calls.filter((c) => c.startsWith('#f6eec0,')).length;
  };
  assert.equal(lit(0), 0); assert.equal(lit(0.02), 0); assert.equal(lit(0.98), 0);
  assert.equal(lit(0.25), 22); assert.equal(lit(0.75), 22);
  assert.equal(lit(0.5), 37);
  assert.ok(lit(0.4) < 37 && lit(0.6) < 37, 'not full for days either side');
});

test('the minute hand is the same length pointing every way', () => {
  const hand = (hour) => {
    const { ctx, calls } = recorder();
    drawRoom(ctx, 12, 0, { clock: hour, rain: 0, lights: false, month: 5, snow: { falling: false, ledge: false } });
    return new Set(calls.filter((c) => c.startsWith('#5a4a40,'))).size;
  };
  const lengths = [0, 0.25, 0.5, 0.75].map((m) => hand(12 + m));
  assert.ok(lengths.every((n) => n === lengths[0]), `pixels at :00 :15 :30 :45: ${lengths}`);
});

test('the sunbeam falls on the rug: drawn after it, before the furniture on it', () => {
  const { ctx, calls } = recorder();
  drawRoom(ctx, 12, 0, { rain: 0, lights: false, month: 5, snow: { falling: false, ledge: false } });
  const rug = calls.findIndex((c) => c.startsWith('#c8695a,'));
  const sun = calls.findIndex((c) => c.startsWith('fill rgba(255, 236, 170'));
  const tree = calls.findIndex((c) => c.startsWith('#9a6f55,'));
  assert.ok(rug >= 0 && rug < sun && sun < tree, `rug ${rug}, sunlight ${sun}, cat tree ${tree}`);
});

// A stand-in canvas that keeps where each 1×1 pixel of a colour and each path point went.
function points() {
  const px = [], path = [];
  const ctx = {
    fillStyle: '', globalAlpha: 1, globalCompositeOperation: 'source-over',
    fillRect(x, y, w, h) { if (w === 1 && h === 1) px.push([this.fillStyle, x, y]); },
    createRadialGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, closePath() {},
    moveTo(x, y) { path.push([this.fillStyle, x, y]); }, lineTo(x, y) { path.push([this.fillStyle, x, y]); }, fill() {},
  };
  return { ctx, px, path };
}
const still = { rain: 0, lights: false, month: 5, snow: { falling: false, ledge: false } };

test('the moon is lit on the right while waxing and the left while waning', () => {
  const side = (phase) => {
    const { ctx, px } = points();
    drawRoom(ctx, 0, 0, { ...still, moon: phase });
    return px.filter(([c]) => c === '#f6eec0').map(([, x]) => x - 48);
  };
  assert.ok(side(0.25).every((dx) => dx >= 0) && side(0.25).some((dx) => dx > 0), 'first quarter: right');
  assert.ok(side(0.75).every((dx) => dx <= 0) && side(0.75).some((dx) => dx < 0), 'last quarter: left');
});

test('the wall clock tells the time: at 3:00 the hour hand points right and the minute hand up', () => {
  const { ctx, px } = points();
  drawRoom(ctx, 15, 0, { ...still, clock: 15 });
  const hour = px.filter(([c]) => c === '#3a2f2a').map(([, x, y]) => [x - 118, y - 11]);
  const minute = px.filter(([c]) => c === '#5a4a40').map(([, x, y]) => [x - 118, y - 11]);
  assert.ok(hour.some(([dx, dy]) => dx >= 2 && dy === 0), `hour hand ${JSON.stringify(hour)}`);
  assert.ok(minute.some(([dx, dy]) => dy <= -3 && dx === 0), `minute hand ${JSON.stringify(minute)}`);
});

test('the sunbeam slides from right to left through the day, fading in and out at its ends', () => {
  const beam = (hour) => {
    const { ctx, path } = points();
    drawRoom(ctx, hour, 0, still);
    const pts = path.filter(([c]) => c.startsWith('rgba(255, 236, 170'));
    return { x: pts.length ? Math.min(...pts.map(([, x]) => x)) : null, a: pts.length ? Number(pts[0][0].split(',')[3].slice(0, -1)) : 0 };
  };
  assert.ok(beam(9).x > beam(15).x, 'further right in the morning');
  assert.ok(beam(8.2).a < beam(12).a && beam(16.3).a < beam(12).a, 'fainter just after it starts and before it goes');
});

test('the ball only moves once the pounce lands', () => {
  const a = { kind: 'play', start: 0, end: 2400, x0: 60, y0: 92, x1: 70, y1: 92, dir: 1, toy0: 74, toy: 100 };
  assert.equal(toyAt(a, 1400).x, 74);
  assert.ok(toyAt(a, 1700).x > 74);
});

test('settling into the bed it kneads first; a stretch after sleep starts sitting, not crouched', () => {
  const sit = { kind: 'sit', start: -1000, end: 0, x0: SPOTS.bed.x, y0: 92, x1: SPOTS.bed.x, y1: 92, dir: 1 };
  const bed = { kind: 'sleep', start: 0, end: 60_000, x0: SPOTS.bed.x, y0: 92, x1: SPOTS.bed.x, y1: 92, dir: 1, spot: 'bed', seed: 1 };
  assert.match(poseAt(bed, 500, sit).name, /^knead/);
  const stretch = { ...bed, kind: 'stretch', start: 60_000, end: 62_600, dir: -1 };
  assert.notEqual(poseAt(stretch, 60_050, bed).name, 'crouch');
});

test('a jump into the box lands facing out of it, and the loaf there needs no turn', () => {
  const jump = { kind: 'jump', start: 0, end: 700, x0: 127, y0: 92, x1: SPOTS.box.x, y1: SPOTS.box.y, dir: 1, spot: 'box' };
  assert.equal(poseAt(jump, 690).dir, SPOTS.box.dir);
  const loaf = { kind: 'loaf', start: 700, end: 5000, x0: SPOTS.box.x, y0: SPOTS.box.y, x1: SPOTS.box.x, y1: SPOTS.box.y, dir: SPOTS.box.dir, spot: 'box' };
  assert.notEqual(poseAt(loaf, 750, jump).name, 'sit', 'no turn');
});

test('captions follow the clock, the sky and what comes next', () => {
  const cap = (acts, t, hour, weather = '', sky = hour) => captionFor(acts, t, hour, weather, sky).replace(/\s·\s\d+\smin$/, '');
  const one = (kind, ms = 30_000, extra = {}) => [{ kind, start: 0, end: ms, x0: 60, y0: 92, x1: 60, y1: 92, dir: 1, seed: 1, ...extra }];
  assert.equal(cap(one('beg'), 1, 6.5), 'Waiting for breakfast');
  assert.equal(cap(one('beg'), 1, 17.5), 'Waiting for dinner');
  assert.equal(cap(one('beg'), 1, 10), 'Waiting by the empty food bowl');
  assert.equal(cap(one('sleep', 16 * 60_000), 1, 13), 'Asleep');
  assert.equal(cap(one('sleep', 14 * 60_000), 1, 13), 'Napping');
  assert.equal(cap(one('run', 3000, { x1: 120 }), 1, 3.5), 'Middle-of-the-night zoomies');
  assert.notEqual(cap(one('run', 3000, { x1: 120 }), 1, 6), 'Middle-of-the-night zoomies');
  const sill = { y0: SPOTS.sill.y, y1: SPOTS.sill.y, spot: 'sill' };
  assert.equal(cap(one('watch', 30_000, sill), 1, 19, '', 18), 'Watching the sunset', 'by the sky, not the clock');
  assert.notEqual(cap(one('watch', 30_000, sill), 1, 18, '', 16), 'Watching the sunset');
  const run = { kind: 'run', start: 0, end: 500, x0: 40, y0: 92, x1: 60, y1: 92, dir: 1 };
  const play = { kind: 'play', start: 500, end: 2900, x0: 60, y0: 92, x1: 70, y1: 92, dir: 1, toy0: 74, toy: 100 };
  assert.equal(cap([run, play], 100, 12), 'Going after the yarn ball');
  const into = { kind: 'jump', start: 0, end: 700, x0: 127, y0: 92, x1: SPOTS.box.x, y1: SPOTS.box.y, dir: 1 };
  const out = { kind: 'jump', start: 0, end: 700, x0: SPOTS.box.x, y0: SPOTS.box.y, x1: 127, y1: 92, dir: -1 };
  assert.equal(cap([into], 100, 12), 'Hopping into the box');
  assert.equal(cap([out], 100, 12), 'Hopping out of the box');
});

test('a twitch, a tail flick and the end of a spin are never a one-frame sliver', () => {
  // Every run of one pose lasts at least 60 ms (two frames at 30 a second), sampled every 10 ms.
  const shortest = (act) => {
    let run = 0, last = null, min = Infinity;
    for (let e = 0; e < act.end - act.start; e += 10) {
      const p = poseAt(act, act.start + e, null, 12), key = p.name + p.dir;
      if (key === last) run += 10; else { if (last !== null && run > 0) min = Math.min(min, run); run = 10; last = key; }
    }
    return min;
  };
  for (let seed = 1; seed <= 40; seed++) {
    const at = { start: 0, x0: 60, y0: 92, x1: 60, y1: 92, dir: 1, seed };
    assert.ok(shortest({ ...at, kind: 'sleep', end: 60_000 }) >= 60, `sleep, seed ${seed}`);
    assert.ok(shortest({ ...at, kind: 'sit', end: 30_000 }) >= 60, `sit, seed ${seed}`);
    assert.ok(shortest({ ...at, kind: 'spin', end: 2000 + seed * 50 }) >= 60, `spin, seed ${seed}`);
  }
});

test('no sliver either when an act opens by getting up or turning round, or in a loaf', () => {
  const shortest = (act, prev) => {
    let run = 0, last = null, min = Infinity;
    for (let e = 0; e < act.end - act.start; e += 5) {
      const p = poseAt(act, act.start + e, prev, 12), key = p.name + p.dir;
      if (key === last) run += 5; else { if (last !== null) min = Math.min(min, run); run = 5; last = key; }
    }
    return min;
  };
  const at = { x0: 60, y0: 92, x1: 60, y1: 92 };
  for (let seed = 1; seed <= 40; seed++) {
    const loaf = { ...at, kind: 'loaf', start: -5000, end: 0, dir: -1, seed };
    const walk = { ...at, kind: 'walk', start: -2000, end: 0, x0: 40, dir: 1 };
    const sleep = { ...at, kind: 'sleep', start: -9000, end: 0, dir: 1 };
    assert.ok(shortest({ ...at, kind: 'sit', start: 0, end: 30_000, dir: 1, seed }, loaf) >= 60, `sit after a loaf, seed ${seed}`);
    assert.ok(shortest({ ...at, kind: 'loaf', start: 0, end: 30_000, dir: 1, seed }, walk) >= 60, `loaf after a walk, seed ${seed}`);
    assert.ok(shortest({ ...at, kind: 'spin', start: 0, end: 2000 + seed * 50, dir: 1, seed }, sleep) >= 60, `spin after sleep, seed ${seed}`);
  }
});

test("the page's files never load the server's code (what they share lives in world.js)", async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['app.js', 'cat.js', 'room.js', 'sprites.js', 'tour.js', 'world.js', 'index.html']) {
    const text = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /from\s+['"][./]*server\//, `${f} imports from server/`);
  }
});

test('the begging cat: no sliver in its swishes or blinks, even after getting up; no speech outside the act', () => {
  const at = { x0: 60, y0: 92, x1: 60, y1: 92, dir: 1 };
  const loaf = { ...at, kind: 'loaf', start: -5000, end: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const beg = { ...at, kind: 'beg', start: 0, end: 30_000, seed };
    let run = 0, last = null, min = Infinity;
    for (let e = 0; e < 30_000; e += 5) {
      const p = poseAt(beg, e, loaf, 12), key = p.name + p.dir;
      if (key === last) run += 5; else { if (last !== null) min = Math.min(min, run); run = 5; last = key; }
    }
    assert.ok(min >= 60, `beg, seed ${seed}: a pose lasted ${min} ms`);
  }
  const loafing = { ...at, kind: 'loaf', start: 10_000, end: 40_000, seed: 1 };
  for (let t = 0; t < 10_000; t += 50) assert.equal(speechAt(loafing, t, 12), null);
});

test('by day, every tour shows the cat chattering at a bird, whenever it starts', () => {
  for (let k = 0; k < 74; k += 3) {   // start times across two bird cycles
    const start = 1_800_000_000_000 + k * 1000, w = tourActs(start).find((a) => a.kind === 'watch');
    let said = false;
    for (let t = w.start; t < w.end && !said; t += 50) said = speechAt(w, t, 12) === 'ek ek';
    assert.ok(said, `tour starting ${k} s in`);
    assert.ok(w.end - w.start <= 42_000, 'not kept waiting long');
    const night = tourActs(start, { birds: false }).find((a) => a.kind === 'watch');
    assert.equal(night.end - night.start, 7000, 'at night, when no birds fly, no waiting for one');
  }
});

test("chattering at a bird from the sill, the bubble hides neither the cat nor the bird's path", () => {
 for (let sx = SPOTS.sill.range[0]; sx <= SPOTS.sill.range[1]; sx++) {   // anywhere on the sill
  const act = { kind: 'watch', start: 0, end: 7000, x0: sx, y0: SPOTS.sill.y, x1: sx, y1: SPOTS.sill.y, dir: 1, seed: 2, spot: 'sill' };
  const cat = new Set();
  for (let t = 0; t < 7000; t += 40) { const at = poseAt(act, t, null, 12); drawPose((x, y) => cat.add(`${x},${y}`), at.pose, at.x, at.y, at.dir); }
  const at = poseAt(act, 3000, null, 12), b = bubbleAt('ek ek', act, at, at.y), px = [];
  drawBubble((x, y) => px.push([x, y]), 'ek ek', b.x, b.y, b.dir);
  // Every pixel the bird is drawn on as it crosses (room.js: 5 wide, a pixel above and below its y).
  const path = [];
  for (let t = 0; t < 4000; t += 20) { const bird = birdAt(t, 12); for (let dy = -1; dy <= 1; dy++) for (let dx = 0; dx <= 4; dx++) path.push(`${bird.x + dx},${bird.y + dy}`); }
  const onPath = new Set(path);
  assert.equal(px.filter(([x, y]) => cat.has(`${x},${y}`)).length, 0, `not over the cat (at x ${sx})`);
  assert.equal(px.filter(([x, y]) => onPath.has(`${x},${y}`)).length, 0, `not over the bird's path (at x ${sx})`);
  assert.ok(px.every(([x, y]) => x >= 0 && x < ROOM.w && y >= 0), 'inside the room');
 }
});

test('chattering at the moth from the couch, the bubble never covers the moth as it arrives', () => {
  const moth = new Set();   // every pixel the moth is drawn on in the first 1.6 s of 100 visits (room.js)
  for (let n = 0; n < 100; n++) for (let c = 0; c < 1600; c += 20) {
    const m = mothAt(n * 30_000 + c), wy = m.y - (m.up ? 1 : 0);
    for (const [x, y] of [[m.x, m.y], [m.x - 1, wy], [m.x + 1, wy]]) moth.add(`${x},${y}`);
  }
  for (const kind of ['sit', 'loaf']) for (let x = SPOTS.couch.range[0]; x <= SPOTS.couch.range[1]; x++) {
    const act = { kind, start: 0, end: 30_000, x0: x, y0: SPOTS.couch.y, x1: x, y1: SPOTS.couch.y, dir: 1, seed: 2, spot: 'couch' };
    const at = poseAt(act, 5000, null, 20), b = bubbleAt('ek ek', act, at, at.y), px = [];
    drawBubble((bx, by) => px.push([bx, by]), 'ek ek', b.x, b.y, b.dir);
    assert.equal(px.filter(([bx, by]) => moth.has(`${bx},${by}`)).length, 0, `${kind} at x ${x}`);
  }
});

test('a "mew", "prr" or "meow" bubble never covers the cat, wherever it is and whichever way it faces', () => {
  const places = Object.entries(SPOTS).filter(([, s]) => s.perch).map(([name, s]) => [name, s.y, s.range]);
  places.push([null, FLOOR, [WALK.minX, WALK.maxX]]);
  for (const [spot, y, [lo, hi]] of places) for (let x = lo; x <= hi; x++) for (const dir of [1, -1]) {
    for (const [kind, words] of [['sit', 'mew'], ['loaf', 'prr'], ['eat', 'meow']]) {
      const act = { kind, start: 0, end: 20_000, x0: x, y0: y, x1: x, y1: y, dir, seed: 2, spot };
      const at = poseAt(act, 5000, null, 12), cat = new Set();
      drawPose((a, b) => cat.add(`${a},${b}`), at.pose, at.x, at.y, at.dir);
      const b = bubbleAt(words, act, at, at.y), px = [];
      drawBubble((a, c) => px.push([a, c]), words, b.x, b.y, b.dir);
      assert.equal(px.filter(([a, c]) => cat.has(`${a},${c}`)).length, 0, `${kind} at ${spot ?? 'floor'} x ${x}`);
    }
  }
});
