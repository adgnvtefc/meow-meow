// brain.js: what the cat decides to do next. Pure functions, no clock or files,
// so it can be tested with a fake hour and a seeded random.
//
// The cat has five needs, each 0 (fine) to 1 (urgent):
//   hunger, thirst, tired, bored, messy
// They drift with time and with what the cat does. The cat picks a goal by weighing
// its needs, the time of day and a bit of chance, then plans the steps to get there
// (jump down, walk, jump up) followed by the goal itself.
//
// An act is one step the page can draw on its own:
//   { kind, start, end, x0, y0, x1, y1, dir, spot, seed, needs, toy, food, fedAt }
// start/end are ms since 1970. x0,y0 → x1,y1 is where the cat is at the start and end.
// needs is the cat's needs when the act ends; the next plan starts from there.
// toy is where the yarn ball lies when the act ends (a play act also has toy0, where it was).
// food is how full the bowl is (0–1) when the act ends (an eat act also has food0), and fedAt
// when it was last filled. It's filled at BOWL.refills o'clock, Mac time.

import { FLOOR, WALK, SPOTS, TOY, BOWL, SUN, PLAY_MS, jumpMs, lastRefill, nextRefill, stretchDir, isDaylight, isNight, sunbeamNap, rainAt, localOf, perchAt, skyHour, dayOfYear, summerShift } from '../world.js';

const MIN = 60_000, HOUR = 60 * MIN;

// How fast each need grows per hour while awake (sleeping is handled in drift()).
const GROWTH = { hunger: 1 / 5, thirst: 1 / 3, tired: 1 / 4, bored: 1 / 0.4, messy: 1 / 1.5 };

// Extra effects per hour of each kind of act (negative = the act eases the need).
// Acts are short, so these are big: a 40 s meal is 0.67 of hunger, a 20 s groom 0.33 of mess.
const EFFECTS = {
  eat:     { hunger: -60, messy: +25 },
  drink:   { thirst: -200 },
  groom:   { messy: -60 },
  run:     { bored: -250, tired: +20, thirst: +15 },
  spin:    { bored: -400, tired: +20 },
  scratch: { bored: -100 },
  watch:   { bored: -25 },
  jump:    { bored: -60 },
  stretch: { tired: -20 },
  play:    { bored: -150, tired: +10 },
  beg:     { bored: -20 },
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// The needs after `ms` of doing `kind`.
export function drift(needs, kind, ms) {
  const h = ms / HOUR, out = { ...needs };
  if (kind === 'sleep') {
    out.tired -= h * 1.2;            // about 50 minutes of sleep from exhausted to fresh
    out.hunger += h * GROWTH.hunger * 0.5;
    out.thirst += h * GROWTH.thirst * 0.5;
  } else {
    for (const k in GROWTH) out[k] += h * GROWTH[k];
  }
  for (const [k, v] of Object.entries(EFFECTS[kind] || {})) out[k] += h * v;
  for (const k in out) out[k] = clamp01(out[k]);
  return out;
}

export const FRESH = { hunger: 0.2, thirst: 0.2, tired: 0.2, bored: 0.3, messy: 0.2 };

// The Mac's local hour (0–24, fractional) at time t.
const localHour = (t) => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };

const between = (rng, a, b) => a + (b - a) * rng();
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

// Weighted random choice from [[item, weight], ...].
function weighted(rng, entries) {
  const total = entries.reduce((s, [, w]) => s + Math.max(0, w), 0);
  let r = rng() * total;
  for (const [item, w] of entries) { r -= Math.max(0, w); if (r <= 0) return item; }
  return entries[entries.length - 1][0];
}

// ---------- goals ----------
// Each goal says how much the cat wants it right now, where it happens, and how long it lasts
// (in seconds). Durations are short in the day so visitors see things happen, longer at night.

const GOALS = {
  eat:     { want: (n) => n.hunger > 0.35 ? 8 * n.hunger ** 3 : 0, where: () => 'food', secs: [25, 60] },
  drink:   { want: (n) => n.thirst > 0.35 ? 8 * n.thirst ** 3 : 0, where: () => 'water', secs: [10, 22] },
  sleep:   {
    // At night the cat mostly sleeps whatever its needs say; in the day it naps when tired,
    // and sooner when it's raining. (A little less at night than it might be, so it sometimes
    // wakes for a drink, a snack or zoomies.)
    want: (n, h, wet) => isNight(h) ? 0.6 + 8 * n.tired : 4 * Math.max(0, n.tired - (wet ? 0.1 : 0.4)),
    // `sunny`: no rain now or in the next 10 minutes, and the sun still full then, so there's a
    // sunbeam for a whole nap.
    // `sky`: the hour by the sun (world.js skyHour), for the sunbeam and daylight at the window.
    where: (rng, h, sunny, sky = h) => isNight(h) ? weighted(rng, [['bed', 6], ['couch', 2], ['tree', 1], ['box', 1]])
      : weighted(rng, [['sunbeam', sunbeamNap(sky) && sunny ? 4 : 0], ['couch', 3], ['bed', 2], ['box', 1.5], ['sill', isDaylight(sky) ? 1.5 : 0], ['tree', 1]]),
    secs: (rng, h, wet) => isNight(h) ? [15 * 60, 40 * 60] : wet ? [5 * 60, 12 * 60] : [3 * 60, 9 * 60],
  },
  groom:   { want: (n) => 0.15 + 1.6 * n.messy, where: (rng) => weighted(rng, [['here', 4], ['couch', 1], ['tree', 1]]), secs: [10, 26] },
  run:     {
    // Zoomies: when bored and not tired, most in the morning and evening, and the famous
    // burst in the small hours (2–4), which comes bored or not.
    want: (n, h) => {
      if (n.tired >= 0.6) return 0;
      const smallHours = h >= 2 && h < 4;
      const lively = smallHours || (h >= 6 && h < 9) || (h >= 18 && h < 21);
      return Math.max(n.bored, smallHours ? 0.5 : 0) * (lively ? 1.4 : 0.6);
    },
    where: () => 'here', secs: [0, 0],
  },
  spin:    { want: (n) => n.tired < 0.7 ? 0.05 + 0.5 * n.bored : 0, where: () => 'here', secs: [2, 4] },
  play:    { want: (n, h) => n.tired < 0.7 ? (isNight(h) ? 0.3 : 1) * (0.1 + 0.9 * n.bored) : 0, where: () => 'toy', secs: [0, 0] },
  scratch: { want: (n) => 0.1 + 0.8 * n.bored, where: () => 'post', secs: [5, 12] },
  watch:   { want: (n, h) => (isNight(h) ? 0.15 : 0.6) * (0.2 + n.bored), where: () => 'sill', secs: [30, 90] },
  loaf:    { want: (n) => 0.3 + 0.5 * n.tired, where: (rng) => weighted(rng, [['here', 3], ['rug', 1], ['couch', 2], ['tree', 1.5], ['box', 2]]), secs: [20, 70] },
  sit:     { want: () => 0.5, where: () => 'here', secs: [5, 18] },
  beg:     { want: () => 0, where: () => 'bowlside', secs: [30, 70] },   // only instead of eat, when the bowl is empty
  wander:  { want: () => 0.5, where: () => 'random', secs: [4, 12] },
  stretch: { want: () => 0.12, where: () => 'here', secs: [2.6, 2.6] },
  yawn:    { want: (n) => 0.25 * n.tired, where: () => 'here', secs: [2.4, 2.4] },
};

// Where the cat can do a goal when it's 'here' but up on a perch: only resting things.
const PERCH_OK = new Set(['sit', 'loaf', 'sleep', 'groom', 'yawn', 'watch']);

// Choose the next goal. `recent` is the last few goal names, to avoid repeating; `wet`:
// it's raining; `fresh`: the bowl was just refilled, and like any cat it comes for fresh food
// whether it's hungry or not.
function chooseGoal(needs, hour, recent, rng, skip = null, wet = false, fresh = false) {
  const entries = Object.entries(GOALS).filter(([name]) => name !== skip).map(([name, g]) => {
    let w = g.want(needs, hour, wet);
    if (fresh && name === 'eat') w = Math.max(w, 1.6);
    const repeats = recent.filter((r) => r === name).length;
    if (recent[recent.length - 1] === name && name !== 'sleep') w *= 0.15;
    w *= 0.6 ** repeats;
    return [name, w];
  });
  return weighted(rng, entries);
}

// ---------- planning ----------

const spotOf = (name) => SPOTS[name];

function act(kind, start, ms, from, to, dir, needs, rng, spot = null) {
  return {
    kind, start, end: start + Math.round(ms),
    x0: from.x, y0: from.y, x1: to.x, y1: to.y, dir, spot,
    seed: Math.floor(rng() * 1e9),
    needs: drift(needs, kind, ms),
  };
}

const clampX = (x) => Math.max(WALK.minX, Math.min(WALK.maxX, x));
const JUMP_DX = 14;   // how far from a perch the cat takes off / lands on the floor

// Where to stand to pounce on a ball at toyX, coming from x: 14 pixels short of it,
// on the near side unless that's off the floor.
function approach(toyX, x) {
  let d = toyX >= x ? 1 : -1;
  let at = toyX - 14 * d;
  if (at < WALK.minX || at > WALK.maxX) { d = -d; at = toyX - 14 * d; }
  return { x: clampX(at), dir: d };
}


export { lastRefill, nextRefill };   // (they live in world.js: the page uses them too)

// Plan the steps after `last` (the act that ends where we start). Returns one or more acts.
export function plan(last, { rng = Math.random, hourAt = localHour, recent = [] } = {}) {
  let t = last.end, needs = last.needs, dir = last.dir || 1, toy = last.toy ?? TOY.home;
  let food = last.food ?? 1, fedAt = last.fedAt ?? 0;
  const filled = lastRefill(t, hourAt);
  if (filled > fedAt + MIN) { food = 1; fedAt = filled; }
  let pos = { x: last.x1, y: last.y1 };
  const out = [];
  const push = (a) => {
    if (a.toy == null) a.toy = toy;
    if (a.food == null) a.food = food;
    a.fedAt = fedAt;
    out.push(a); t = a.end; needs = a.needs; pos = { x: a.x1, y: a.y1 }; dir = a.dir; toy = a.toy; food = a.food;
  };

  // After a long sleep: stretch, and often yawn, before anything else. Near a wall it faces away
  // from it, to fit. On the couch too, where a stretch fits on the seat without hanging over an
  // arm (it reaches back further than forward): facing right from x 122, left only at x 114.
  const couchStretch = pos.y === SPOTS.couch.y && (dir === 1 ? pos.x >= 122 : pos.x <= 114);
  if (last.kind === 'sleep' && (pos.y === FLOOR || couchStretch)) {
    push(act('stretch', t, 2600, pos, pos, pos.y === FLOOR ? stretchDir(pos.x, dir) : dir, needs, rng));
    if (rng() < 0.6) push(act('yawn', t, 2400, pos, pos, dir, needs, rng));
    out.goal = 'stretch';
    return out;
  }

  const hour = hourAt(t);
  const wet = rainAt(localOf(t)) > 0;
  // Dinner came while it was waiting by the bowl: it eats.
  const fresh = food === 1 && t - fedAt < 15 * MIN;   // refilled in the last 15 minutes, untouched
  let goal = last.kind === 'beg' && food === 1 ? 'eat' : chooseGoal(needs, hour, recent, rng, null, wet, fresh);
  // Hungry, but the bowl is empty: sometimes it waits by the bowl, otherwise it gives up for now.
  // Waiting counts as trying to eat, so it doesn't wait again straight away.
  let tried = goal;
  if (goal === 'eat' && food < 0.15) {
    if (rng() < 0.25) goal = 'beg';
    else goal = tried = chooseGoal(needs, hour, recent, rng, 'eat', wet);
  }
  const g = GOALS[goal];
  // The hour by the sun (world.js skyHour), now and when a nap starting now would be over.
  const skyAt = (at) => skyHour(hourAt(at), dayOfYear(localOf(at)), summerShift(at));
  const sky = skyAt(t), later = t + 10 * MIN;
  const sunny = !rainAt(localOf(t)) && !rainAt(localOf(later)) && skyAt(later) <= SUN.down - 0.5;
  let where = g.where(rng, hour, sunny, sky);
  const onPerch = pos.y !== FLOOR;

  // Resolve the destination.
  let target;   // { x, y, dir?, name }
  if (where === 'here') {
    if (onPerch && !PERCH_OK.has(goal)) where = 'random';
    else target = { x: pos.x, y: pos.y, name: onPerch ? perchAt(pos.y) : null };
  }
  if (where === 'toy') target = { ...approach(toy, pos.x), y: FLOOR, name: null };
  if (where === 'random') {
    // Wandering mostly carries on the way the cat is facing, when there's room ahead, rather
    // than turning straight back the way it came.
    const ahead = dir === 1 ? WALK.maxX - pos.x : pos.x - WALK.minX;
    const onward = goal === 'wander' && pos.y === FLOOR && ahead >= 30 && rng() < 0.75;
    let x;
    do { x = between(rng, WALK.minX, WALK.maxX); } while (Math.abs(x - pos.x) < 24 || (onward && Math.sign(x - pos.x) !== dir));
    target = { x: Math.round(x), y: FLOOR, name: null };
  } else if (!target) {
    const s = spotOf(where);
    const x = s.range ? Math.round(between(rng, s.range[0], s.range[1])) : s.x;
    // Already on this perch: stay where it is.
    if (s.perch && pos.y === s.y) target = { x: pos.x, y: s.y, name: where };
    else target = { x, y: s.y, dir: s.dir, name: where };
  }

  // 1. Down from a perch if the target isn't this perch.
  if (onPerch && target.y !== pos.y) {
    const d = target.x >= pos.x ? 1 : -1;
    const land = { x: clampX(pos.x + d * JUMP_DX), y: FLOOR };
    push(act('jump', t, jumpMs(land.y - pos.y), pos, land, d, needs, rng));
  }
  // 2. Walk (or for zoomies, run) along the floor to the takeoff point or the target.
  const goingUp = target.y !== FLOOR && target.y !== pos.y;
  let takeoff = target.x;
  if (goingUp) {
    const side = pos.x <= target.x ? -1 : 1;
    takeoff = clampX(target.x + side * JUMP_DX);
  }
  if (goal === 'run') {
    // Zoomies: dash to the far end of the room and back partway.
    const far = pos.x < (WALK.minX + WALK.maxX) / 2 ? WALK.maxX : WALK.minX;
    const back = Math.round(between(rng, WALK.minX + 20, WALK.maxX - 20));
    for (const x of [far, back]) {
      const to = { x, y: FLOOR };
      push(act('run', t, Math.abs(x - pos.x) / WALK.runSpeed * 1000, pos, to, x >= pos.x ? 1 : -1, needs, rng));
    }
    out.goal = tried;
    return out;
  }
  if (pos.y === FLOOR && Math.abs(takeoff - pos.x) >= 1) {
    const to = { x: takeoff, y: FLOOR };
    push(act('walk', t, Math.abs(takeoff - pos.x) / WALK.speed * 1000, pos, to, takeoff >= pos.x ? 1 : -1, needs, rng));
  }
  // 3. Up onto a perch.
  if (goingUp) {
    const to = { x: target.x, y: target.y };
    push(act('jump', t, jumpMs(target.y - pos.y), pos, to, target.x >= pos.x ? 1 : -1, needs, rng, target.name));
  }
  if (goal === 'play') {
    // One to three rounds of: pounce on the ball, bat it away, run after it.
    const rounds = 1 + Math.floor(rng() * 3);
    for (let r = 0; r < rounds; r++) {
      const d = toy >= pos.x ? 1 : -1;
      if (r > 0) {
        const to = { x: approach(toy, pos.x).x, y: FLOOR };
        // A dash after it; a short way is a walk (a run that short is over before it starts).
        const far = Math.abs(to.x - pos.x) >= 20, kind = far ? 'run' : 'walk';
        if (Math.abs(to.x - pos.x) >= 1) push(act(kind, t, Math.abs(to.x - pos.x) / (far ? WALK.runSpeed : WALK.speed) * 1000, pos, to, to.x >= pos.x ? 1 : -1, needs, rng));
      }
      const land = { x: clampX(toy - 4 * d), y: FLOOR };
      // Hit away from the cat. Past the bed or the bowls it bounces back off them, but never
      // back as far as the cat: it stops at least 6 px beyond where the cat landed. A ball
      // already against them is hooked back out past the cat instead, into the room.
      let rolled = Math.round(toy + d * between(rng, 14, 34)), wall = null;
      const edge = d > 0 ? TOY.maxX : TOY.minX;
      if (Math.abs(edge - toy) < 8) rolled = Math.round(toy - d * between(rng, 20, 34));
      else if ((rolled - edge) * d > 0) {
        wall = edge;
        const back = edge - (rolled - edge), near = land.x + 6 * d;
        rolled = d > 0 ? Math.max(back, Math.min(edge, near)) : Math.min(back, Math.max(edge, near));
      }
      const a = act('play', t, PLAY_MS, pos, land, d, needs, rng);
      a.toy0 = toy; a.toy = rolled;
      if (wall != null && wall !== toy) a.wall = wall;
      push(a);
    }
    out.goal = goal;
    return out;
  }
  if (goal === 'wander') goal = 'sit';
  // 4. The goal itself.
  const range = typeof g.secs === 'function' ? g.secs(rng, hour, wet) : g.secs;
  let ms = between(rng, range[0], range[1]) * 1000;
  // Waiting for dinner ends when dinner comes: the next plan finds the bowl full and eats.
  if (goal === 'beg') ms = Math.max(5000, Math.min(ms, nextRefill(t, hourAt) - t));
  // Facing: the spot's way if it has one (in the box it always faces out into the room).
  const faceDir = target.dir ?? SPOTS[target.name]?.dir ?? (goal === 'watch' ? 1 : dir);
  const a = act(goal, t, ms, pos, pos, faceDir, needs, rng, target.name);
  if (goal === 'eat') {
    // A meal eats a quarter of a full bowl; a nearly empty bowl is finished, and only eases
    // hunger as much as there was food. Come for fresh food without being hungry, it has a taste.
    const taste = needs.hunger <= 0.35;
    const ate = Math.min(food, taste ? BOWL.perMeal * 0.4 : BOWL.perMeal);
    a.food0 = food; a.food = Math.round((food - ate) * 100) / 100;
    a.needs = drift(needs, ate < BOWL.perMeal ? 'beg' : 'eat', ms);
    if (taste) a.needs.hunger = 0;   // full, for now
    else if (ate < BOWL.perMeal) a.needs.hunger = Math.max(0, needs.hunger - ate * 2);
  }
  push(a);
  out.goal = tried === 'eat' ? 'eat' : goal;
  return out;
}

// The first act for a cat that has just arrived (no saved state), or that was away
// (the Mac was off) since `last`: it's sitting where it was, needs grown by the gap.
export function wakeUp(now, last = null) {
  const pos = last ? { x: last.x1, y: last.y1 } : { x: SPOTS.rug.x, y: FLOOR };
  const needs = last ? drift(last.needs, 'sit', Math.max(0, now - last.end)) : { ...FRESH };
  return { kind: 'sit', start: now, end: now + 4000, x0: pos.x, y0: pos.y, x1: pos.x, y1: pos.y,
    dir: last?.dir ?? 1, spot: last?.spot ?? null, seed: 1, needs, toy: last?.toy ?? TOY.home,
    food: last?.food ?? 1, fedAt: last?.fedAt ?? 0 };
}
