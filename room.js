// room.js: the room, drawn in code on a 160 × 96 canvas. No image files.
//
//   drawRoom(ctx, hour, t)       everything behind the cat
//   drawFront(ctx, what)         the bits that go in front of the cat (bed rim, a bowl)
//   drawLight(ctx, hour, {...})  the time of day over everything: dusk, night, the lamp, rain,
//                                and a moth at the lamp on summer evenings
//
// `hour` is the Mac's local hour (0–24, fractional); `t` is ms, for things that drift.

import { SPOTS, SUN, rainAt, snowyNight, BOX_SPAN } from './world.js';

const R = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

// Sky colour through the day, blended between these points.
const SKY = [
  [0, '#141a3f'], [5, '#1b2152'], [6.2, '#e8a37f'], [7.5, '#9fd3ee'],
  [16.5, '#9fd3ee'], [18, '#f2a27a'], [19.3, '#4a3d73'], [20.5, '#141a3f'], [24, '#141a3f'],
];
// How dark the room is through the day (0 = full daylight).
const DARK = [[0, 0.55], [5.5, 0.55], [7.5, 0], [16.5, 0], [18.5, 0.25], [20.5, 0.55], [24, 0.55]];

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function along(points, hour, mix) {
  for (let i = 0; i < points.length - 1; i++) {
    const [h0, a] = points[i], [h1, b] = points[i + 1];
    if (hour >= h0 && hour <= h1) return mix(a, b, (hour - h0) / (h1 - h0 || 1));
  }
  return points[0][1];
}
const mixHex = (a, b, f) => {
  const [x, y] = [hex(a), hex(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * f).toString(16).padStart(2, '0')).join('');
};
const mixNum = (a, b, f) => a + (b - a) * f;

const skyAt = (hour) => along(SKY, hour, mixHex);
export const darkAt = (hour) => along(DARK, hour, mixNum);
const lampOn = (hour) => darkAt(hour) > 0.12;
const sunOut = (hour) => hour >= SUN.up && hour < SUN.down;

// Where things are. The bed and bowls follow the cat's spots so they always line up.
const WIN = { x: 18, y: 12, w: 40, h: 36 };
const PANE = { x: 22, y: 16, w: 32, h: 28 };
const BED = { x: SPOTS.bed.x - 17, w: 30 };
const FOOD = SPOTS.food.x + 2, WATER = SPOTS.water.x + 2;   // where the cat's nose goes
const BOX = { x: BOX_SPAN[0], w: BOX_SPAN[1] - BOX_SPAN[0] + 1 };

// local: the Mac's local time as ms (t shifted by its timezone), for the date.
// food: how full the food bowl is, 0–1. snow: snowAt()'s answer, if already worked out.
// rain: how hard it's raining, 0–1 (rainAt). lights: the December fairy lights are up.
// month: 0–11, for the plant's spring blossoms and autumn leaves. clock: the Mac's clock hour
// for the wall clock, when `hour` is the sky's (world.js skyHour). drift: the time for the
// background's steady motion (falling rain and snow, clouds, dust, twinkling); hold it still
// for someone who asked their device to reduce motion. For testing, moon: 0–1 sets the moon's phase.
export function drawRoom(ctx, hour, t, { clock: clockAt = hour, drift = t, local = t, food = 1, snow = snowAt(local, hour), rain = rainAt(local), lights = lightsUp(local), month = new Date(local).getUTCMonth(), moon: forceMoon = null } = {}) {
  // Wall, skirting, floorboards.
  R(ctx, 0, 0, 160, 74, '#ecdfca');
  R(ctx, 0, 54, 160, 18, '#e4d5bd'); R(ctx, 0, 53, 160, 1, '#d3c1a6');
  R(ctx, 0, 72, 160, 2, '#8a6248');
  R(ctx, 0, 74, 160, 22, '#c19a72');
  for (let y = 74, n = 0; y < 96; y += 5, n++) {
    R(ctx, 0, y, 160, 1, '#a9825c');
    for (let x = (n % 2) * 12 + 5; x < 160; x += 24) R(ctx, x, y, 1, 5, '#a9825c');
  }

  // The window and what's outside it.
  R(ctx, WIN.x, WIN.y, WIN.w, WIN.h, '#b79c80');
  R(ctx, WIN.x + 1, WIN.y + 1, WIN.w - 2, WIN.h - 2, '#fbf5ea');
  const sky = rain ? mixHex(skyAt(hour), darkAt(hour) > 0.3 ? '#22283a' : '#8f9aa8', 0.75 * rain) : skyAt(hour);
  R(ctx, PANE.x, PANE.y, PANE.w, PANE.h, sky);
  ctx.save();
  ctx.beginPath(); ctx.rect(PANE.x, PANE.y, PANE.w, PANE.h); ctx.clip();
  outside(ctx, hour, t, drift, sky, snow, forceMoon ?? moonPhase(t), rain, month === 9 || month === 10);
  ctx.restore();
  R(ctx, 37, PANE.y, 2, PANE.h, '#fbf5ea'); R(ctx, PANE.x, 29, PANE.w, 2, '#fbf5ea');
  // Snow piled against the bottom of the panes, outside.
  if (snow.ledge) for (let x = PANE.x; x < PANE.x + PANE.w; x++) {
    if (x === 37 || x === 38) continue;
    R(ctx, x, PANE.y + PANE.h - 2 + ((x * 5) % 7 === 0 ? -1 : 0) + ((x * 3) % 4 === 0 ? 1 : 0), 1, 3, '#f4f7fb');
  }
  R(ctx, 16, 47, 44, 3, '#fbf5ea'); R(ctx, 16, 50, 44, 1, '#b79c80');

  // Plant.
  R(ctx, 4, 62, 10, 10, '#c9785a'); R(ctx, 3, 61, 12, 2, '#b5654a');
  R(ctx, 8, 46, 2, 16, '#3c7349');
  for (const [x, y, w, h] of [[4, 50, 4, 3], [10, 47, 4, 3], [5, 56, 3, 3], [10, 54, 5, 3], [7, 43, 4, 4]]) R(ctx, x, y, w, h, '#4f8f5d');
  // In spring (March to May) it flowers: a pink blossom on the tip of each leaf.
  if (month >= 2 && month <= 4) for (const [x, y] of [[4, 50], [13, 47], [5, 56], [14, 54], [8, 43]]) {
    R(ctx, x, y, 1, 1, '#f4a6c0'); R(ctx, x + (x < 9 ? 1 : -1), y, 1, 1, '#fbd3e1'); R(ctx, x, y - 1, 1, 1, '#e0789c');
  }

  // Cat tree, standing forward on the floor so the cat can reach its trunk (the scratching
  // post): base, trunk wrapped in rope, platform. Drawn after the rug, below.

  // Shelf.
  R(ctx, 98, 28, 38, 2, '#8a6248'); R(ctx, 98, 30, 38, 1, '#d3c1a6');
  for (const [x, y, w, h, c] of [[101, 20, 3, 8, '#c8695a'], [104, 21, 2, 7, '#4d7ea8'], [106, 19, 3, 9, '#e0b85a'], [109, 22, 4, 6, '#6f9a8d'], [126, 23, 6, 5, '#c9785a'], [127, 18, 4, 5, '#4f8f5d']]) R(ctx, x, y, w, h, c);

  if (lights) fairyLights(ctx, drift, false);
  if (month === 9) pumpkin(ctx, false);
  clock(ctx, clockAt);

  // Couch: back, arms, seat cushions (the cat sits on row 65), front.
  R(ctx, 94, 50, 48, 12, '#55796e'); R(ctx, 96, 52, 44, 10, '#6f9a8d');
  R(ctx, 92, 57, 6, 17, '#55796e'); R(ctx, 138, 57, 6, 17, '#55796e');
  R(ctx, 98, 62, 40, 7, '#86b0a3'); R(ctx, 117, 62, 1, 7, '#6f9a8d');
  R(ctx, 98, 69, 40, 1, '#55796e'); R(ctx, 98, 70, 40, 4, '#6f9a8d');

  // Floor lamp.
  R(ctx, 151, 40, 1, 33, '#6b5646'); R(ctx, 148, 72, 7, 2, '#6b5646');
  const shade = lampOn(hour) ? '#ffe9a8' : '#f3d28a';
  R(ctx, 147, 32, 9, 8, shade); R(ctx, 148, 31, 7, 1, shade);

  // Rug.
  R(ctx, 44, 81, 62, 10, '#c8695a'); R(ctx, 46, 80, 58, 1, '#c8695a'); R(ctx, 46, 91, 58, 1, '#c8695a');
  R(ctx, 47, 83, 56, 1, '#e9c9a8'); R(ctx, 47, 88, 56, 1, '#e9c9a8');

  // Sunlight on the floor and the rug, in the middle of the day (over the rug, under the
  // furniture standing on it). It slides from right to left as the sun
  // crosses the sky, but always covers the sunbeam spot (x 50) where the cat naps.
  if (sunOut(hour) && rain < 1) {
    const a = Math.min(1, (hour - SUN.up) * 2, (SUN.down - hour) * 2) * 0.28 * (1 - rain);
    const s = Math.round((12.25 - hour) * 2);
    ctx.fillStyle = `rgba(255, 236, 170, ${a.toFixed(3)})`;
    ctx.beginPath(); ctx.moveTo(26 + s, 74); ctx.lineTo(58 + s, 74); ctx.lineTo(72 + s, 92); ctx.lineTo(34 + s, 92); ctx.closePath(); ctx.fill();
    // Dust drifting slowly through the light below the window, glinting now and then.
    for (let i = 0; i < 9; i++) {
      const y = 52 + ((drift / (5200 + i * 700) + i * 0.37) % 1) * 22;            // sinking
      const x = 26 + s + ((i * 7) % 30) + (y - 52) * 0.5 + Math.sin(drift / 2300 + i * 2) * 2;   // along the slant of the light
      const glint = (Math.sin(drift / 800 + i * 5) + 1) / 2;
      R(ctx, Math.round(x), Math.round(y), 1, 1, `rgba(255, 248, 220, ${(a * 1.6 * (0.35 + 0.65 * glint)).toFixed(3)})`);
    }
  }

  // Cat tree (see above).
  R(ctx, 65, 88, 22, 4, '#9a6f55'); R(ctx, 65, 88, 22, 1, '#b4876a');
  R(ctx, 73, 40, 6, 48, '#d9c3a0');
  for (let y = 42; y < 88; y += 3) R(ctx, 73, y, 6, 1, '#bfa37c');
  R(ctx, 63, 36, 26, 4, '#b55d4c'); R(ctx, 63, 40, 26, 1, '#8e4638');

  // Cat bed (its front rim is in drawFront).
  R(ctx, BED.x, 85, BED.w, 6, '#8e4638');
  R(ctx, BED.x + 2, 83, BED.w - 4, 3, '#b55d4c');
  R(ctx, BED.x + 3, 85, BED.w - 6, 3, '#f0d9c0');
  drawFront(ctx, 'bed');

  // Cardboard box: the flaps folded out, the dark inside, and the front (in drawFront, since
  // it hides the cat's lower half when it's in there).
  R(ctx, BOX.x - 3, 79, 4, 1, '#b98549'); R(ctx, BOX.x - 2, 80, 4, 1, '#b98549'); R(ctx, BOX.x - 1, 81, 3, 2, '#b98549');
  R(ctx, BOX.x + BOX.w - 1, 79, 4, 1, '#b98549'); R(ctx, BOX.x + BOX.w - 2, 80, 4, 1, '#b98549'); R(ctx, BOX.x + BOX.w - 2, 81, 3, 2, '#b98549');
  R(ctx, BOX.x + 1, 80, BOX.w - 2, 1, '#a06f3c');
  R(ctx, BOX.x + 1, 81, BOX.w - 2, 2, '#6e4a2a');
  drawFront(ctx, 'box');

  // Bowls.
  bowl(ctx, FOOD, '#d86a5a', '#a8483c');
  kibble(ctx, FOOD, food);
  bowl(ctx, WATER, '#4d7ea8', '#bfe3f5');
}

function bowl(ctx, cx, colour, inside) {
  R(ctx, cx - 4, 86, 9, 1, inside);
  R(ctx, cx - 5, 87, 11, 3, colour);
  R(ctx, cx - 4, 90, 9, 1, colour);
}

// Kibble in the food bowl: a little heap when full, a few bits when low, none when empty.
// The pieces go in this order, the heap's middle first, so it shrinks from the edges in.
const KIBBLE = [[0, 85], [-1, 86], [1, 86], [0, 86], [-1, 85], [1, 85], [-2, 86], [2, 86], [0, 84],
  [-3, 86], [3, 86], [-2, 85], [2, 85], [-4, 86], [4, 86], [-1, 84], [1, 84]];
function kibble(ctx, cx, level) {
  const n = Math.round(Math.max(0, Math.min(1, level)) * KIBBLE.length);
  KIBBLE.slice(0, n).forEach(([dx, y], i) => R(ctx, cx + dx, y, 1, 1, (dx + y + i) % 3 ? '#8a5a3a' : '#a8774c'));
}

// The parts that go in front of the cat when it's in the bed or has its head in a bowl.
export function drawFront(ctx, what) {
  if (what === 'bed') {
    R(ctx, BED.x, 87, BED.w, 4, '#8e4638');
    R(ctx, BED.x + 1, 87, BED.w - 2, 1, '#b55d4c');
  }
  if (what === 'box') {
    R(ctx, BOX.x, 83, BOX.w, 9, '#c8955a');
    R(ctx, BOX.x, 83, BOX.w, 1, '#ddb27a');            // the top edge catching the light
    R(ctx, BOX.x + 12, 84, 3, 4, '#e3cc98');           // a strip of tape
    R(ctx, BOX.x + 2, 89, 5, 1, '#a9773f'); R(ctx, BOX.x + 2, 90, 3, 1, '#a9773f');   // a scribble of marker
    R(ctx, BOX.x, 91, BOX.w, 1, '#a9773f');
  }
  if (what === 'food') { R(ctx, FOOD - 5, 87, 11, 3, '#d86a5a'); R(ctx, FOOD - 4, 90, 9, 1, '#d86a5a'); }
  if (what === 'water') { R(ctx, WATER - 5, 87, 11, 3, '#4d7ea8'); R(ctx, WATER - 4, 90, 9, 1, '#4d7ea8'); }
}

// A bird crosses the window for 4 seconds out of every 37, by day. Everyone sees the same bird
// at the same moment, and a cat watching the window reacts to it (cat.js).
export const BIRD = { every: 37000, crossing: 4000 };   // a bird crosses the window for 4 s every 37 s (by day)
export function birdAt(t, hour) {
  if (hour != null && darkAt(hour) >= 0.45) return null;
  const cycle = t % BIRD.every;
  if (cycle >= BIRD.crossing) return null;
  return {
    cycle,   // ms into its 4 s crossing
    x: PANE.x - 3 + Math.floor(cycle / 4000 * (PANE.w + 6)),
    y: 24 + Math.round(Math.sin(cycle / 300) * 1.5),
    up: Math.floor(cycle / 180) % 2 === 0,
  };
}

// An autumn leaf falling past the window for 6 seconds out of every 23, swaying as it goes.
const LEAF_COLOURS = ['#d9822b', '#c4452f', '#e2b13c'];
export function leafAt(t) {
  const cycle = t % 23000;
  if (cycle >= 6000) return null;
  const n = Math.floor(t / 23000), f = cycle / 6000;
  return {
    x: PANE.x + 6 + (n * 11) % (PANE.w - 20) + Math.round(Math.sin(f * 9) * 3 + f * 6),
    y: PANE.y - 2 + Math.floor(f * (PANE.h + 4)),
    tip: Math.sin(f * 9) > 0,
    colour: LEAF_COLOURS[n % 3],
  };
}

// A round wall clock above the shelf showing the Mac's time, so visitors anywhere can see
// why it's light or dark in the room.
const CLOCK = { x: 118, y: 11 };
function clock(ctx, hour) {
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
    const d = Math.hypot(dx, dy);
    if (d < 4.3) R(ctx, CLOCK.x + dx, CLOCK.y + dy, 1, 1, '#fbf5ea');
    else if (d < 5.4) R(ctx, CLOCK.x + dx, CLOCK.y + dy, 1, 1, '#7a5a44');
  }
  for (const [dx, dy] of [[0, -3], [3, 0], [0, 3], [-3, 0]]) R(ctx, CLOCK.x + dx, CLOCK.y + dy, 1, 1, '#c8b89f');
  const hand = (turns, length, colour) => {
    const a = turns * 2 * Math.PI;
    // Rounded the same way in every direction, so the hand is as long pointing down as up.
    const round = (v) => Math.sign(v) * Math.round(Math.abs(v));
    for (let r = 0; r <= length; r += 0.5) R(ctx, CLOCK.x + round(Math.sin(a) * r), CLOCK.y - round(Math.cos(a) * r), 1, 1, colour);
  };
  hand((hour % 1), 3.6, '#5a4a40');      // minutes
  hand((hour % 12) / 12, 2.4, '#3a2f2a'); // hours
}

// The yarn ball, sitting on the floor at x (its middle), with a loose end trailing.
// While rolling, its wound stripes turn.
const YARN = [
  ['.kkkk.', 'kpqpqk', 'kqpqpk', 'kpqpqk', '.kkkk.'],
  ['.kkkk.', 'kqpqpk', 'kpqpqk', 'kqpqpk', '.kkkk.'],
];
const YARN_COLOURS = { k: '#7a2f45', p: '#e07a93', q: '#c4566f' };
export function drawToy(ctx, x, rolling, t) {
  const frame = YARN[rolling ? Math.floor(t / 80) % 2 : 0];
  frame.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') R(ctx, x - 3 + i, 87 + j, 1, 1, YARN_COLOURS[c]); }));
  if (!rolling) { R(ctx, x + 3, 91, 3, 1, '#c4566f'); R(ctx, x + 6, 90, 2, 1, '#c4566f'); }
}

// Snow on a snowy night (world.js picks which): it falls after dark and stays on the outside
// sill until noon.
// hour: the sky's hour, for darkness; clock: the Mac's clock hour, as a snowy night runs from
// noon to noon by the clock.
export function snowAt(local, hour, force = null, clock = hour) {
  const snowy = force ?? snowyNight(local);
  const dark = darkAt(hour) > 0.3;
  return { falling: snowy && dark, ledge: snowy && (dark || clock < 12) };
}

// How lit the moon is: 0 new, 0.5 full, back to 1. From a known new moon and the length of a lunar month.
export function moonPhase(t) {
  const NEW = Date.UTC(2000, 0, 6, 18, 14), MONTH = 29.530588853 * 86_400_000;
  return (((t - NEW) / MONTH) % 1 + 1) % 1;
}

// The moon, a 7-pixel disc, lit on the right while waxing and the left while waning.
function moon(ctx, cx, cy, phase) {
  const r = 3.3, edge = Math.cos(2 * Math.PI * phase);
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    if (dx * dx + dy * dy > r * r) continue;
    const w = Math.sqrt(r * r - dy * dy), terminator = Math.round(w * edge * 1e6) / 1e6;   // exactly 0 at the quarters
    // A pixel is lit if its middle is past the terminator: dark at new moon, half at the quarters.
    const lit = phase < 0.5 ? dx >= terminator : dx <= -terminator;
    R(ctx, cx + dx, cy + dy, 1, 1, lit ? '#f6eec0' : 'rgba(246, 238, 192, 0.12)');
  }
}

// Clouds by day, stars and the moon by night, snow, and now and then a bird. t is for what
// passes by (the bird, a leaf); drift for the steady motion (see drawRoom).
function outside(ctx, hour, t, drift, sky, snow, phase, rain = 0, autumn = false) {
  const dark = darkAt(hour);
  if (dark > 0.3) {
    const a = Math.min(1, (dark - 0.3) * 4);
    ctx.globalAlpha = a * (1 - rain);   // clouds hide the stars and moon when it rains
    for (const [x, y] of [[25, 19], [31, 24], [27, 34], [41, 28], [50, 38], [35, 40], [43, 18], [52, 33]]) {   // none behind the moon
      const twinkle = Math.sin(drift / 900 + x * 7) > 0.6 ? '#ffffff' : '#c9d2f5';
      R(ctx, x, y, 1, 1, twinkle);
    }
    if (!snow.falling) moon(ctx, 48, 21, phase);
    ctx.globalAlpha = 1;
  }
  if (snow.falling) {
    // Flakes drift down and sway, each on its own column and speed.
    for (let i = 0; i < 22; i++) {
      const speed = 0.004 + (i % 5) * 0.0012;
      const y = PANE.y + ((drift * speed + i * 37) % (PANE.h + 2)) - 1;
      const x = PANE.x + ((i * 13) % PANE.w) + Math.round(Math.sin(drift / 700 + i) * 1.2);
      R(ctx, x, Math.floor(y), 1, 1, i % 3 ? '#ffffff' : '#dfe6f5');
    }
  }
  if (rain) {
    // Streaks falling fast and slightly slanted, and drops on the glass sliding slowly down.
    const night = dark > 0.3;
    for (let i = 0; i < Math.round(26 * rain); i++) {
      const y = PANE.y - 4 + ((drift * (0.07 + (i % 3) * 0.012) + i * 41) % (PANE.h + 6));
      const x = PANE.x + ((i * 11 + Math.floor(y / 6)) % PANE.w);
      R(ctx, x, Math.floor(y), 1, 3, night ? 'rgba(150, 170, 210, 0.55)' : 'rgba(235, 242, 250, 0.7)');
    }
    [25, 31, 42, 46, 51].forEach((x, i) => {   // drops sliding down the glass, clear of the bar at x 37–38
      const y = PANE.y + ((drift * (0.0025 + i * 0.0007) + i * 53) % PANE.h);
      R(ctx, x, Math.floor(y), 1, 2, night ? 'rgba(170, 190, 230, 0.6)' : 'rgba(250, 252, 255, 0.85)');
    });
  }
  if (dark < 0.45) {
    ctx.globalAlpha = 1 - dark * 2;
    // Clouds drift right across the panes, one pixel every two seconds.
    for (const [w, y, speed, offset] of [[9, 20, 1 / 2000, 0], [7, 36, 1 / 2600, 23], [5, 26, 1 / 3400, 11]]) {
      const x = PANE.x - w + ((drift * speed + offset) % (PANE.w + w));
      const cloud = rain ? mixHex('#ffffff', '#aab3bf', rain) : '#ffffff';
      R(ctx, Math.floor(x), y, w, 2, cloud); R(ctx, Math.floor(x) + 2, y - 1, w - 4, 1, cloud);
    }
    // In autumn (October and November) a leaf drifts down past the window now and then.
    const leaf = autumn && !rain ? leafAt(t) : null;
    if (leaf) { R(ctx, leaf.x, leaf.y, 2, 1, leaf.colour); R(ctx, leaf.x + (leaf.tip ? 1 : 0), leaf.y - 1, 1, 1, leaf.colour); }
    const bird = birdAt(t);
    if (bird) {
      // Wings up (a V) or down (a flat ^), flapping.
      const wing = bird.up ? [-1, 0, 1, 0, -1] : [1, 0, 0, 0, 1];
      wing.forEach((dy, i) => R(ctx, bird.x + i, bird.y + dy, 1, 1, '#3b3a44'));
    }
    ctx.globalAlpha = 1;
  }
}

// A moth circling the lampshade for 12 seconds out of every 30, wings flickering, on summer
// evenings (June to August, once the lamp is on). Each visit loops a little differently.
export function mothAt(t) {
  const cycle = t % 30000;
  if (cycle >= 12000) return null;
  const n = Math.floor(t / 30000), a = cycle / 1000 * (2.2 + (n % 3) * 0.4) + n;
  return {
    x: Math.round(151 + Math.cos(a) * 6 + Math.sin(a * 2.7) * 1.5),
    y: Math.round(35 + Math.sin(a * 1.3) * 5 + Math.cos(a * 3.1)),
    up: Math.floor(cycle / 70) % 2 === 0,
  };
}
const mothOut = (hour, month, rain) => month >= 5 && month <= 7 && hour >= 18 && lampOn(hour) && !rain;
// The moth has just come to the lamp (the first 1.6 seconds of a visit): a cat on the couch may chatter at it.
export const mothArriving = (t, hour, month, rain) => mothOut(hour, month, rain) && t % 30000 < 1600;

// Darken the room for the time of day, then let the lamp light it back up.
// lights and t: the fairy lights are up, and the time, so they keep twinkling in the dark
// (drift, if given, for the twinkling: see drawRoom).
// rain: how hard it's raining, 0–1: a gray day is a little dimmer.
// month: 0–11, for the summer moth and the October pumpkin's glowing face.
export function drawLight(ctx, hour, { lights = false, t = 0, drift = t, rain = 0, month = 0 } = {}) {
  const dark = darkAt(hour);
  if (rain && dark < 0.3) R(ctx, 0, 0, 160, 96, `rgba(60, 70, 92, ${(0.12 * rain * (1 - dark / 0.3)).toFixed(3)})`);
  if (dark <= 0) return;
  const dusk = hour > 12 ? Math.max(0, 1 - Math.abs(hour - 18.2) / 1.6) : Math.max(0, 1 - Math.abs(hour - 6.6) / 1.2);
  if (dusk > 0) R(ctx, 0, 0, 160, 96, `rgba(255, 130, 70, ${(0.14 * dusk).toFixed(3)})`);
  R(ctx, 0, 0, 160, 96, `rgba(16, 20, 54, ${dark.toFixed(3)})`);
  if (lampOn(hour)) {
    const on = Math.min(1, (dark - 0.12) * 4);
    ctx.globalCompositeOperation = 'lighter';
    // Warm light around the lampshade, fading out across the room.
    const glow = ctx.createRadialGradient(151, 38, 2, 151, 38, 70);
    glow.addColorStop(0, `rgba(255, 196, 120, ${(0.34 * on).toFixed(3)})`);
    glow.addColorStop(0.35, `rgba(255, 186, 110, ${(0.13 * on).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255, 180, 100, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(70, 0, 90, 96);
    ctx.globalCompositeOperation = 'source-over';
    R(ctx, 147, 32, 9, 8, '#ffe9a8'); R(ctx, 148, 31, 7, 1, '#ffe9a8');
    const moth = mothOut(hour, month, rain) ? mothAt(t) : null;
    if (moth) {   // a body with a wing either side, up or down: pale in the lamplight, a dark shape against the shade
      const lit = moth.x >= 147 && moth.x <= 155 && moth.y >= 32 && moth.y <= 39;   // over the shade
      const wing = lit ? '#7a6a54' : '#efe3c8';
      R(ctx, moth.x, moth.y, 1, 1, lit ? '#5a4c3a' : '#8a7a62');
      R(ctx, moth.x - 1, moth.y - (moth.up ? 1 : 0), 1, 1, wing);
      R(ctx, moth.x + 1, moth.y - (moth.up ? 1 : 0), 1, 1, wing);
    }
  }
  if (lights && dark > 0.2) fairyLights(ctx, drift, true);
  if (month === 9 && dark > 0.2) {
    pumpkin(ctx, true);
    R(ctx, 115, 23, 9, 6, `rgba(255, 180, 80, ${(0.18 * Math.min(1, (dark - 0.2) * 3)).toFixed(3)})`);   // a soft glow
  }
}

// A jack-o'-lantern on the shelf for October (by the Mac's date). Its carved face is dark by day
// and glows after dark (drawn again over the night by drawLight).
function pumpkin(ctx, glowing) {
  if (!glowing) {
    R(ctx, 119, 22, 1, 2, '#5a7a3a');                                          // stem
    R(ctx, 117, 24, 5, 1, '#e07a2f'); R(ctx, 116, 25, 7, 2, '#e07a2f'); R(ctx, 117, 27, 5, 1, '#e07a2f');
    R(ctx, 119, 24, 1, 4, '#c4621f');                                          // a ridge
  }
  const face = glowing ? '#ffd36a' : '#7a3a12';
  R(ctx, 117, 25, 1, 1, face); R(ctx, 121, 25, 1, 1, face);                   // eyes
  R(ctx, 118, 26, 3, 1, face);                                                // grin
}

// Fairy lights strung in two loops under the shelf, up for December (by the Mac's date).
export const lightsUp = (local) => new Date(local).getUTCMonth() === 11;
const BULB_COLOURS = ['#ff6b6b', '#ffd166', '#6bd18f', '#6ba8ff'];
const WIRE = [];
for (let x = 98; x <= 135; x++) WIRE.push([x, 31 + Math.round(2.2 * Math.sin(Math.PI * ((x - 98) % 19) / 19))]);
const BULBS = WIRE.filter(([x]) => (x - 99) % 4 === 0).map(([x, y], i) => ({ x, y: y + 1, c: BULB_COLOURS[i % 4], i }));
// glowing: drawn over the night's darkness, bright, each twinkling on its own beat, with a halo.
function fairyLights(ctx, t, glowing) {
  if (!glowing) for (const [x, y] of WIRE) R(ctx, x, y, 1, 1, '#5d6b4e');
  for (const b of BULBS) {
    const twinkle = 0.55 + 0.45 * Math.sin(t / 650 + b.i * 1.7);
    if (!glowing) { R(ctx, b.x, b.y, 1, 1, b.c); continue; }
    ctx.globalAlpha = twinkle;
    R(ctx, b.x, b.y, 1, 1, b.c);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.18 * twinkle;
    R(ctx, b.x - 1, b.y - 1, 3, 3, b.c);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}
