import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, wakeUp, drift, FRESH, lastRefill, nextRefill } from '../server/brain.js';
import { FLOOR, WALK, SPOTS, KINDS, TOY, BOWL, SUN, rainAt, localOf, skyHour, sunTimes, dayOfYear, summerShift } from '../world.js';

// A repeatable random, so failures can be replayed.
const seeded = (s) => () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const day = new Date('2026-12-11T00:00:00').getTime();
const atHour = (h) => () => h;

function simulate(hours, { seed = 1, hourAt, from = day } = {}) {
  const rng = seeded(seed), recent = [], acts = [];
  let last = wakeUp(from);
  while (last.end < from + hours * 3600e3) {
    const next = plan(last, { rng, recent, hourAt });
    if (next.goal) { recent.push(next.goal); recent.splice(0, recent.length - 4); }   // as the server keeps it
    acts.push(...next);
    last = next[next.length - 1];
  }
  return acts;
}

test('acts follow on from each other in time and place', () => {
  for (const seed of [1, 2, 3]) {
    const acts = simulate(24, { seed });
    let prev = acts[0];
    for (const a of acts.slice(1)) {
      assert.equal(a.start, prev.end, `${a.kind} starts when ${prev.kind} ends`);
      assert.equal(a.x0, prev.x1); assert.equal(a.y0, prev.y1);
      assert.ok(a.end >= a.start);
      assert.ok(a.kind in KINDS, a.kind);
      prev = a;
    }
  }
});

test('the cat walks only on the floor, only within the room, and jumps to change level', () => {
  for (const a of simulate(24, { seed: 4 })) {
    if (a.kind === 'walk' || a.kind === 'run' || a.kind === 'play') {
      assert.equal(a.y0, FLOOR); assert.equal(a.y1, FLOOR);
      assert.ok(a.x1 >= WALK.minX && a.x1 <= WALK.maxX, `x ${a.x1}`);
    } else if (a.kind !== 'jump') {
      assert.equal(a.y0, a.y1, `${a.kind} stays at one height`);
      assert.equal(a.x0, a.x1, `${a.kind} stays in place`);
    }
    if (a.y1 !== FLOOR) assert.ok(Object.values(SPOTS).some((s) => s.perch && s.y === a.y1), `y ${a.y1} is a perch`);
  }
});

test('eating and drinking happen at the bowls, scratching at the post, watching on the sill', () => {
  const where = { eat: 'food', drink: 'water', scratch: 'post', watch: 'sill' };
  for (const a of simulate(24, { seed: 5 })) {
    if (where[a.kind]) {
      const s = SPOTS[where[a.kind]];
      assert.equal(a.y0, s.y, a.kind);
      if (!s.range) assert.equal(a.x0, s.x, a.kind);
    }
  }
});

test('the cat sleeps most of the night and is mostly up in the afternoon', () => {
  const share = (h) => {
    const acts = simulate(6, { seed: 6, hourAt: atHour(h) });
    const total = acts.reduce((s, a) => s + a.end - a.start, 0);
    return acts.filter((a) => a.kind === 'sleep').reduce((s, a) => s + a.end - a.start, 0) / total;
  };
  assert.ok(share(2) > 0.6, `night ${share(2)}`);
  assert.ok(share(14) < 0.4, `afternoon ${share(14)}`);
});

test('a hungry cat usually goes and eats, and eating makes it less hungry', () => {
  let ate = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const last = { ...wakeUp(day), needs: { ...FRESH, hunger: 1 } };
    const eat = plan(last, { rng: seeded(seed), hourAt: atHour(14) }).find((a) => a.kind === 'eat');
    if (eat) { ate++; assert.ok(eat.needs.hunger < 0.8); }
  }
  assert.ok(ate >= 14, `ate ${ate} of 20 times`);
});

test('the yarn ball stays on the floor and only moves when the cat plays with it', () => {
  let toy = TOY.home, played = 0;
  for (const a of simulate(48, { seed: 8 })) {
    assert.ok(a.toy >= TOY.minX && a.toy <= TOY.maxX, `toy at ${a.toy}`);
    if (a.kind === 'play') {
      played++;
      assert.equal(a.toy0, toy, 'the ball starts where it was left');
      assert.ok(Math.abs(a.x1 - a.toy0) <= 6, 'the cat lands on the ball');
    } else {
      assert.equal(a.toy, toy, `${a.kind} doesn't move the ball`);
    }
    toy = a.toy;
  }
  assert.ok(played > 5, `played ${played} times in two days`);
});

test('needs stay between 0 and 1', () => {
  const n = drift({ ...FRESH, hunger: 0.9 }, 'sit', 100 * 3600e3);
  for (const v of Object.values(n)) assert.ok(v >= 0 && v <= 1);
  assert.equal(drift({ ...FRESH, tired: 0.1 }, 'sleep', 3600e3).tired, 0);
});

test('the food bowl is filled at 7 and 18, emptied by meals, and waited at when empty', () => {
  const hourAt = (t) => new Date(t).getHours() + new Date(t).getMinutes() / 60;
  // The last refill before 10:30 is 7:00; before 6:00 it's 18:00 the day before.
  assert.equal(new Date(lastRefill(day + 10.5 * 3600e3, hourAt)).getHours(), 7);
  assert.equal(new Date(lastRefill(day + 6 * 3600e3, hourAt)).getHours(), 18);

  let food = 1, fedAt = 0, ate = 0, waited = 0;
  for (const a of simulate(72, { seed: 6, hourAt })) {
    assert.ok(a.food >= 0 && a.food <= 1, `bowl at ${a.food}`);
    if (a.fedAt !== fedAt) {
      assert.equal(a.food === 1 || a.kind === 'eat', true, 'a refill fills the bowl');
      assert.ok(BOWL.refills.includes(new Date(a.fedAt).getHours()), 'filled at a refill hour');
      fedAt = a.fedAt; food = a.kind === 'eat' ? a.food0 : a.food;
    }
    if (a.kind === 'eat') {
      ate++;
      assert.equal(a.food0, food, 'a meal starts with what was in the bowl');
      assert.ok(a.food < a.food0, 'and eats some of it');
      assert.ok(a.food0 >= 0.15, 'the cat only eats from a bowl with food in it');
    } else if (a.kind === 'beg') {
      waited++;
      assert.ok(a.food < 0.15, 'it waits only by an empty bowl');
      assert.equal(a.x0, SPOTS.bowlside.x);
    } else {
      assert.equal(a.food, food, `${a.kind} leaves the bowl alone`);
    }
    food = a.food;
  }
  assert.ok(ate > 10, `ate ${ate} meals in three days`);
  assert.ok(waited < ate, `waited ${waited} times, ate ${ate} times`);
});

test('the bowl is filled once at each refill hour, even across a clock change', () => {
  // A clock that goes back an hour at 02:00 on day 1 (local time = t + offset).
  const change = Date.UTC(2026, 10, 1, 9);
  const hourAt = (t) => { const local = t + (t < change ? -7 : -8) * 3600e3; return ((local / 3600e3) % 24 + 24) % 24; };
  for (let t = change - 30 * 3600e3; t < change + 30 * 3600e3; t += 10 * 60_000) {
    const filled = lastRefill(t, hourAt);
    assert.ok(filled <= t && t - filled < 24 * 3600e3);
    assert.ok([7, 18].includes(Math.round(hourAt(filled) * 60) / 60), `filled at ${hourAt(filled)}`);
  }
});

test('sunbeam naps start and end in full sun, never in the rain', () => {
  let naps = 0;
  const spring = new Date('2026-04-01T00:00:00').getTime();
  const rainyHours = Array.from({ length: 14 * 24 }, (_, h) => rainAt(localOf(spring + h * 3600e3))).filter(Boolean).length;
  assert.ok(rainyHours > 3, 'it rained in the spring fortnight');
  const summer = new Date('2026-06-15T00:00:00').getTime();
  // By the sky's hour, which is what the page draws the sunbeam by (world.js skyHour).
  const skyAt = (t) => skyHour(new Date(t).getHours() + new Date(t).getMinutes() / 60 + new Date(t).getSeconds() / 3600, dayOfYear(localOf(t)), summerShift(t));
  for (const a of [...simulate(24 * 14, { seed: 9 }), ...simulate(24 * 14, { seed: 9, from: spring }), ...simulate(24 * 14, { seed: 9, from: summer })]) {
    if (a.kind !== 'sleep' || a.spot !== 'sunbeam') continue;
    naps++;
    const h0 = skyAt(a.start), h1 = skyAt(a.end);
    assert.ok(h0 >= SUN.up + 0.5 && h1 <= SUN.down - 0.5, `sunbeam nap from sky hour ${h0.toFixed(2)} to ${h1.toFixed(2)}`);
    assert.ok(!rainAt(localOf(a.start)) && !rainAt(localOf(a.end)), 'no sunbeam nap in the rain');
  }
  assert.ok(naps > 5, `only ${naps} sunbeam naps in a fortnight`);
});

test('waiting by the empty bowl ends when dinner comes, and then the cat eats', () => {
  // A hungry cat by an empty bowl at 17:59:40, less than a wait (30 s or more) before dinner.
  // Try seeds until it chooses to wait.
  const at = (hm) => new Date(`2026-12-11T${hm}`).getTime();
  const last = { kind: 'sit', start: at('17:59:30'), end: at('17:59:40'), x0: SPOTS.bowlside.x, y0: FLOOR, x1: SPOTS.bowlside.x, y1: FLOOR,
    dir: 1, seed: 1, needs: { hunger: 0.9, thirst: 0.1, tired: 0.1, bored: 0.1, messy: 0.1 }, toy: TOY.home, food: 0.05, fedAt: at('07:00:00') };
  let waited = 0;
  for (let seed = 1; seed < 400 && waited < 20; seed++) {
    const rng = seeded(seed);
    const wait = plan(last, { rng }).find((a) => a.kind === 'beg');
    if (!wait) continue;
    waited++;
    assert.equal(wait.end, at('18:00:00'), 'the wait ends at dinner');
    const next = plan(wait, { rng });
    assert.equal(next.find((a) => a.kind === 'eat')?.food0, 1, 'and the cat eats from the full bowl');
  }
  assert.equal(waited, 20, 'twenty seeds chose to wait, and each ate when dinner came');
});

test('the cat naps more by day when it rains', () => {
  const from = new Date('2026-04-01T00:00:00').getTime();
  const acts = simulate(24 * 120, { seed: 4, from });
  const share = { wet: [0, 0], dry: [0, 0] };
  let i = 0;
  // Sample every 10 s on the clock, so every act counts by its real length.
  for (let t = from; t < acts[acts.length - 1].end; t += 10_000) {
    while (acts[i].end <= t) i++;
    const h = new Date(t).getHours();
    if (h < 9 || h >= 17) continue;
    const k = rainAt(localOf(t)) > 0 ? 'wet' : 'dry';
    share[k][0]++;
    if (acts[i].kind === 'sleep') share[k][1]++;
  }
  const wet = share.wet[1] / share.wet[0], dry = share.dry[1] / share.dry[0];
  assert.ok(share.wet[0] > 360 * 20, 'at least 20 rainy daytime hours');
  assert.ok(wet > dry * 1.3, `asleep ${(wet * 100).toFixed(0)}% in the rain, ${(dry * 100).toFixed(0)}% when dry`);
});

test('wandering mostly carries on the way the cat is facing, rather than turning straight back', () => {
  const rng = seeded(5), recent = [];
  let last = wakeUp(day), onward = 0, back = 0;
  while (last.end < day + 3 * 86_400_000) {
    const next = plan(last, { rng, recent, hourAt: atHour(14) });
    if (next.goal) { recent.push(next.goal); recent.splice(0, recent.length - 4); }
    // A wander: a walk and then a sit, from the floor with room ahead.
    const walk = next[0];
    const ahead = last.dir === 1 ? WALK.maxX - last.x1 : last.x1 - WALK.minX;
    if (next.goal === 'sit' && walk.kind === 'walk' && last.y1 === FLOOR && ahead >= 30) {
      if (Math.sign(walk.x1 - walk.x0) === last.dir) onward++; else back++;
    }
    last = next[next.length - 1];
  }
  assert.ok(onward + back > 100, `enough wanders to judge (${onward + back})`);
  assert.ok(onward / (onward + back) > 0.7, `${onward} onward, ${back} back`);
});

test('an awake cat comes for fresh food soon after a refill, and only has a taste if it is not hungry', () => {
  const hourAt = (t) => new Date(t).getHours() + new Date(t).getMinutes() / 60;
  const acts = simulate(14 * 24, { seed: 3, hourAt });
  let awake = 0, soon = 0;
  for (let d = 0; d < 13; d++) for (const h of BOWL.refills) {
    const fill = day + d * 86_400_000 + h * 3_600_000;
    const now = acts.find((a) => a.start <= fill && fill < a.end);
    if (!now || now.kind === 'sleep') continue;
    awake++;
    const meal = acts.find((a) => a.kind === 'eat' && a.start >= fill);
    if (meal && meal.start - fill < 20 * 60_000) soon++;
  }
  assert.ok(awake >= 15, `enough refills while awake (${awake})`);
  assert.ok(soon / awake >= 0.8, `ate within 20 minutes after ${soon} of ${awake}`);
  const tastes = acts.filter((a) => a.kind === 'eat' && a.needs.hunger === 0 && a.food0 - a.food < BOWL.perMeal - 0.01);
  assert.ok(tastes.length > 0, 'some meals are just a taste');
  for (const a of tastes) assert.ok(a.food0 - a.food <= BOWL.perMeal * 0.4 + 0.01);
});

test('the sun rises and sets by the date, and the sky hour follows it', () => {
  const near = (h, hh, mm) => Math.abs(h - (hh + mm / 60)) < 0.25;
  const dec = sunTimes(344, 0), jun = sunTimes(171, 1);
  assert.ok(near(dec.rise, 7, 19) && near(dec.set, 16, 41), `December: ${dec.rise} to ${dec.set}`);
  assert.ok(near(jun.rise, 5, 30) && near(jun.set, 20, 30), `June: ${jun.rise} to ${jun.set}`);
  for (const [day, shift] of [[344, 0], [79, 1], [171, 1]]) {
    const { rise, set } = sunTimes(day, shift);
    assert.ok(Math.abs(skyHour(rise, day, shift) - 6.6) < 1e-9 && Math.abs(skyHour(set, day, shift) - 18.2) < 1e-9);
    assert.equal(skyHour(0, day, shift), 0);
    let prev = -1;
    for (let h = 0; h < 24; h += 0.1) { const s = skyHour(h, day, shift); assert.ok(s > prev && s < 24); prev = s; }
  }
  assert.ok(skyHour(17, 344, 0) > 18, 'a December 17:00 is dusk');
  assert.ok(skyHour(18, 171, 1) < 16.5, 'a June 18:00 is still full day');
});

test('in winter, a sunbeam nap started late still ends before the sunbeam fades', () => {
  // Each minute from 14:30 to 14:50 on 11 December: by the sky's hour, the last stretch when a
  // sunbeam nap may start (the day is stretched in winter, so a 9-minute nap covers more sky).
  const skyAt = (at) => skyHour(new Date(at).getHours() + new Date(at).getMinutes() / 60 + new Date(at).getSeconds() / 3600, dayOfYear(localOf(at)), summerShift(at));
  let naps = 0;
  for (let m = 30; m <= 50; m++) {
    const t = new Date(`2026-12-11T14:${m}:00`).getTime();
    for (let seed = 1; seed <= 60; seed++) {
      const tired = { ...wakeUp(t - 5000), end: t, kind: 'sit' };
      tired.needs = { ...tired.needs, tired: 0.95, bored: 0, hunger: 0, thirst: 0, messy: 0 };
      for (const a of plan(tired, { rng: seeded(seed) })) {
        if (a.kind !== 'sleep' || a.spot !== 'sunbeam') continue;
        naps++;
        assert.ok(skyAt(a.end) <= SUN.down - 0.5, `a nap from 14:${m} ends at sky hour ${skyAt(a.end).toFixed(3)}`);
      }
    }
  }
  assert.ok(naps > 50, `naps still go to the sunbeam until then (${naps})`);
});

test('the yarn ball rolls away from the cat, bounces short of it, and is hooked out of a corner', () => {
  let plays = 0, hooks = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const rng = seeded(seed);
    let last = wakeUp(Date.UTC(2026, 11, 7, 8));
    for (let n = 0; n < 2500;) {
      const p = plan(last, { rng });
      for (const a of p) {
        n++;
        if (a.kind !== 'play') continue;
        plays++;
        assert.ok(a.toy >= TOY.minX && a.toy <= TOY.maxX, `ball at ${a.toy}`);
        assert.notEqual(a.toy, a.toy0, 'the ball always moves');
        const corner = Math.abs((a.dir > 0 ? TOY.maxX : TOY.minX) - a.toy0) < 8;
        if (corner) { hooks++; assert.ok((a.toy - a.toy0) * a.dir < 0, 'hooked back out of the corner'); }
        else assert.ok((a.toy - a.x1) * a.dir >= 6, `the ball stops beyond the cat (cat ${a.x1}, ball ${a.toy0} → ${a.toy})`);
      }
      last = p.at(-1);
    }
  }
  assert.ok(plays > 100 && hooks > 0, `${plays} plays, ${hooks} hooks`);
});

test('a stretch after a nap faces away from a wall, and the next acts keep that facing', async () => {
  const { STRETCH_REACH } = await import('../world.js');
  const { POSES } = await import('../sprites.js');
  assert.equal(STRETCH_REACH, POSES.stretch.ax, 'the brain knows the sprite\'s reach');
  const nap = { ...wakeUp(1_800_000_000_000), kind: 'sleep', x0: SPOTS.bed.x, x1: SPOTS.bed.x, dir: 1, spot: 'bed' };
  const p = plan(nap, { rng: seeded(1) });
  assert.equal(p[0].kind, 'stretch');
  assert.equal(p[0].dir, -1, 'by the left wall it faces right-to-left');
});

test('a stretch on the couch only where it fits on the seat', () => {
  for (const [x, dir, fits] of [[122, 1, true], [121, 1, false], [114, -1, true], [115, -1, false]]) {
    const nap = { ...wakeUp(1_800_000_000_000), kind: 'sleep', x0: x, x1: x, y0: SPOTS.couch.y, y1: SPOTS.couch.y, dir, spot: 'couch' };
    assert.equal(plan(nap, { rng: seeded(1) })[0].kind === 'stretch', fits, `x ${x} facing ${dir}`);
  }
});

test('on 1 March after a snowy night, the shower waits until noon and keeps its length', async () => {
  const { snowyNight } = await import('../world.js');
  const HOUR = 3_600_000;
  let checked = 0;
  for (let year = 2000; year < 2200; year++) {
    const day = Date.UTC(year, 2, 1);
    if (!snowyNight(day)) continue;
    const wet = [];
    for (let m = 0; m < 24 * 60; m += 10) if (rainAt(day + m * 60_000) > 0) wet.push(m);
    if (!wet.length) continue;
    checked++;
    assert.ok(wet[0] > 12 * 60, `${year}: no rain before noon`);
    const hours = (wet.at(-1) + 10 - (wet[0] - 10)) / 60;   // samples every 10 min; the first is past the fade-in
    assert.ok(hours >= 2 || wet.at(-1) >= 24 * 60 - 10, `${year}: a whole shower (${hours} h), unless midnight cuts it`);
  }
  assert.ok(checked > 3, `${checked} snowy-then-rainy 1 Marches checked`);
});

// The cat's habits, over many seeded plans from the same moment.
function firstGoals(at, needs, extra = {}, seeds = 300) {
  const counts = {};
  for (let seed = 1; seed <= seeds; seed++) {
    const from = { ...wakeUp(at - 4000), end: at, kind: 'sit', ...extra };
    from.needs = { ...from.needs, ...needs };
    const p = plan(from, { rng: seeded(seed) });
    const goal = p.goal ?? p.at(-1).kind;
    counts[goal] = (counts[goal] || 0) + 1;
  }
  return counts;
}

test('at night it sleeps most of the time, mostly in its bed', () => {
  let asleep = 0, total = 0;
  const spots = {};
  for (let night = 0; night < 6; night++) {   // 22:00 to 06:00, six nights
    const rng = seeded(4 + night), start = new Date('2026-12-10T22:00:00').getTime() + night * 86_400_000, end = start + 8 * 3_600_000;
    let last = wakeUp(start);
    while (last.end < end) {
      const p = plan(last, { rng });
      for (const a of p) {
        const ms = Math.min(a.end, end) - a.start; if (ms <= 0) continue;
        total += ms;
        if (a.kind === 'sleep') { asleep += ms; spots[a.spot] = (spots[a.spot] || 0) + 1; }
      }
      last = p.at(-1);
    }
  }
  assert.ok(asleep / total > 0.8, `asleep ${Math.round(asleep / total * 100)}% of the night`);
  const most = Object.entries(spots).sort((a, b) => b[1] - a[1])[0][0];
  assert.equal(most, 'bed', `naps by place: ${JSON.stringify(spots)}`);
});

test('an exhausted cat gets no zoomies; a rested one sometimes does at 3:30 in the morning', () => {
  const day = new Date('2026-12-11T15:00:00').getTime(), small = new Date('2026-12-11T03:30:00').getTime();
  const calm = { hunger: 0, thirst: 0, messy: 0, bored: 1 };
  assert.ok(!firstGoals(day, { ...calm, tired: 0.9 }).run, 'no zoomies when exhausted');
  assert.ok(firstGoals(small, { ...calm, tired: 0.05 }).run > 0, 'small-hours zoomies happen');
});

test('fresh food draws the cat for a while after it is filled, not for hours', () => {
  const refill = new Date('2026-12-11T07:00:00').getTime();   // a refill hour (world.js BOWL)
  const fed = { hunger: 0.1, thirst: 0, messy: 0, bored: 0.3, tired: 0.2 };
  const fresh = firstGoals(refill + 5 * 60_000, fed, { food: 1, fedAt: refill }).eat || 0;
  const stale = firstGoals(refill + 60 * 60_000, fed, { food: 1, fedAt: refill }).eat || 0;
  assert.ok(fresh > 3 * stale && fresh > 30, `eats ${fresh}/300 soon after a refill, ${stale}/300 an hour later`);
});

test('it pounces from about 14 px away, landing just short of the ball', () => {
  let last = wakeUp(Date.UTC(2026, 11, 7, 14)), n = 0;
  const rng = seeded(9);
  while (n < 200) {
    const p = plan(last, { rng });
    for (const a of p) if (a.kind === 'play') { n++; assert.equal(Math.abs(a.x1 - a.x0) <= 12, true, `pounce ${a.x0} → ${a.x1}`); }
    last = p.at(-1);
  }
});

test('it rarely does the same thing twice in a row (sleep aside)', () => {
  let last = wakeUp(Date.UTC(2026, 11, 7, 14)), prev = null, repeats = 0, goals = 0;
  const rng = seeded(11);
  let recent = [];
  for (let i = 0; i < 3000; i++) {
    const p = plan(last, { rng, recent });
    if (p.goal) { recent = [...recent, p.goal].slice(-4); if (p.goal !== 'sleep') { goals++; if (p.goal === prev) repeats++; } prev = p.goal; }
    last = p.at(-1);
  }
  assert.ok(repeats / goals < 0.15, `${repeats} of ${goals} repeated straight away`);
});

test('late at night, sleep is a barely tired cat\'s top pick', () => {
  const at = new Date('2026-12-11T23:30:00').getTime();   // outside the 2–4 a.m. zoomies window
  const goals = firstGoals(at, { hunger: 0.1, thirst: 0.1, messy: 0.1, bored: 0.3, tired: 0.15 });
  // About 120/300 as tuned (sleep is the top pick); a weak night pull drops it to about 36.
  assert.ok((goals.sleep || 0) > 80 && goals.sleep === Math.max(...Object.values(goals)), `chose sleep ${goals.sleep || 0}/300: ${JSON.stringify(goals)}`);
});
