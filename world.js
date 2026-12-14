// world.js: the room's layout, shared by the cat's brain (server) and the page.
// Everything is in room pixels: the room is 160 × 96, x goes right, y goes down.
// A cat position is the middle of its feet: x is its centre, y is the row it stands on.

export const ROOM = { w: 160, h: 96 };

// The floor line the cat walks along, and how far it can walk.
export const FLOOR = 92;
export const WALK = { minX: 19, maxX: 141, speed: 14, runSpeed: 46 };   // at either end, its tail just fits

// Places the cat does things. Floor spots are walked to; perches are jumped up to.
//   x, y    where the cat stands there
//   dir     which way it faces there (1 right, -1 left), if it matters
//   range   for perches wide enough to land anywhere along them
export const SPOTS = {
  bed:     { x: 19,  y: FLOOR, dir: 1 },       // the cat bed, bottom left (curls up facing right to fit)
  sunbeam: { x: 50,  y: FLOOR },               // the patch of sun under the window (daytime only)
  rug:     { x: 75,  y: FLOOR },
  post:    { x: 64,  y: FLOOR, dir: 1 },       // scratching post (the cat tree's trunk)
  food:    { x: 111, y: FLOOR, dir: 1 },
  bowlside: { x: 99, y: FLOOR, dir: 1 },       // sitting beside the food bowl, waiting for it to be filled
  water:   { x: 123, y: FLOOR, dir: 1 },
  couch:   { x: 119, y: 66, perch: true, range: [114, 124] },
  sill:    { x: 38,  y: 47, perch: true, range: [32, 44] },
  tree:    { x: 76,  y: 36, perch: true, range: [76, 76] },
  box:     { x: 141, y: FLOOR - 2, perch: true, range: [141, 141], dir: -1 },   // a cardboard box, bottom right: hopped into, not walked into
};

// The yarn ball: where it starts, and how far along the floor it can roll
// (between the bed and the bowls, so it never ends up in either).
export const TOY = { home: 88, minX: 38, maxX: 102 };

// The food bowl: filled at these hours of the Mac's day, and how much of it one meal eats.
export const BOWL = { refills: [7, 18], perMeal: 0.21 };

// What the cat can be doing. The server only ever sends these names; the page draws them.
//   moves   it changes the cat's position (from x0,y0 to x1,y1)
export const KINDS = {
  sit: {}, loaf: {}, sleep: {}, groom: {}, stretch: {}, yawn: {}, spin: {},
  scratch: {}, drink: {}, watch: {},
  eat: {},    // also has food0 → food, the bowl before and after
  beg: {},    // waiting by the empty food bowl
  walk: { moves: true }, run: { moves: true }, jump: { moves: true },
  play: { moves: true },   // stalk, pounce and bat the yarn ball: also has toy0 → toy
};

// The name of the perch at height y, or null on the floor.
export const perchAt = (y) => Object.keys(SPOTS).find((k) => SPOTS[k].perch && SPOTS[k].y === y) ?? null;

// A stretch reaches this far behind the cat's anchor (sprites.js POSES.stretch.ax): near a wall
// it faces away from the wall to fit.
export const STRETCH_REACH = 27;
export const stretchDir = (x, dir) => x - STRETCH_REACH < 0 ? -1 : x + STRETCH_REACH > ROOM.w ? 1 : dir;

// The cat and room as they were when an act began: where it was, the spot it was in (an act
// that moves names the place it's going, so the start's spot is the perch it left, if any), and
// the yarn ball and food bowl before it played or ate. For rewinding to an act's start.
export const startOf = (a) => ({
  ...a, x1: a.x0, y1: a.y0,
  spot: a.x0 === a.x1 && a.y0 === a.y1 ? a.spot : perchAt(a.y0),
  toy: a.toy0 ?? a.toy, food: a.food0 ?? a.food,
});

// Is a cat standing at (x, y) in its bed?
export const inBed = (x, y) => y === FLOOR && Math.abs(x - SPOTS.bed.x) <= 2;

// The cardboard box's left and right edges, and whether the box's front should hide the cat's
// lower half: resting in the box, or over it while hopping in or out (not just jumping past).
export const BOX_SPAN = [SPOTS.box.x - 10, SPOTS.box.x + 15];
export const behindBox = (act, x, y) => act.kind === 'jump'
  ? (act.y0 === SPOTS.box.y || act.y1 === SPOTS.box.y) && x >= BOX_SPAN[0]
  : y === SPOTS.box.y && Math.abs(x - SPOTS.box.x) <= 3;

// The sun by the date. The room's light (room.js), the sunbeam and these hours were drawn for a
// day with sunrise at 6:36 and sunset at 18:12. skyHour stretches the Mac's clock hour so the
// real sunrise and sunset for the date land there: dark by half past four in December, light
// until half past eight in June. Worked out for 40° north, a mid-northern latitude, with the sun
// highest at noon (13:00 in summer time). `day` is the day of the year (0–365); `shift` is 1 in
// summer time, else 0.
const RISE0 = 6.6, SET0 = 18.2;
export function sunTimes(day, shift = 0) {
  const rad = Math.PI / 180, lat = 40 * rad;
  const decl = -23.44 * rad * Math.cos(2 * Math.PI * (day + 10) / 365);
  const cos = (Math.sin(-0.833 * rad) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl));
  const half = Math.acos(Math.max(-1, Math.min(1, cos))) * 12 / Math.PI;   // hours from noon to sunset
  return { rise: 12 + shift - half, set: 12 + shift + half };
}
export function skyHour(hour, day, shift = 0) {
  const { rise, set } = sunTimes(day, shift);
  if (hour < rise) return hour * RISE0 / rise;
  if (hour < set) return RISE0 + (hour - rise) * (SET0 - RISE0) / (set - rise);
  return SET0 + (hour - set) * (24 - SET0) / (24 - set);
}
// The day of the year (0–365) for a local time in ms (the Mac's local time as if it were UTC).
export const dayOfYear = (local) => Math.floor((local - Date.UTC(new Date(local).getUTCFullYear(), 0, 1)) / 86_400_000);

// Daylight by the Mac's local hour: when the brain lets the cat nap on the windowsill.
export const isDaylight = (hour) => hour >= 8 && hour < 17;

// The sun through the window lies on the floor from 8:00 to 16:30, fading in over the first
// half hour and out over the last (room.js draws it). A sunbeam nap, 9 minutes at most, only
// starts when it will end in full sun.
export const SUN = { up: 8, down: 16.5 };
export const sunbeamNap = (hour) => hour >= SUN.up + 0.5 && hour <= SUN.down - 0.5 - 0.15;
export const isNight = (hour) => hour >= 21 || hour < 6;

// Weather, picked from the date so everyone sees the same and the brain and the page agree.
// `local` is the Mac's local time as ms, as if it were UTC.
const DAY = 86_400_000, HOUR = 3_600_000;

// A number from a number, the same everywhere: for picking weather from the date.
const hash = (n) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };

// Snow: about one night in three from December to February. A night runs from noon to noon.
// (room.js draws it falling after dark and lying on the outside sill until noon.)
export function snowyNight(local) {
  const night = Math.floor((local - DAY / 2) / DAY);
  const month = new Date(night * DAY).getUTCMonth();
  return (month === 11 || month <= 1) && hash(night) % 3 === 0;
}

// Rain: about one day in five from March to November (winter has snow instead; and on the
// morning of 1 March, if February's last night was snowy, the shower waits until noon):
// one shower of 2–5 hours (cut short at midnight), starting on the hour between 6:00 and 20:00, picked from the date
// so the brain knows there's no sunbeam. It comes on and clears over 10 minutes.
// Returns how hard it's raining, 0–1.
export function rainAt(local) {
  const day = Math.floor(local / DAY), month = new Date(local).getUTCMonth();
  if (month === 11 || month <= 1 || hash(day * 3 + 1) % 5 !== 0) return 0;
  let from = day * DAY + (6 + (hash(day * 3 + 2) % 15)) * HOUR;
  if (snowyNight(day * DAY)) from = Math.max(from, day * DAY + 12 * HOUR);
  const to = Math.min(from + (2 + (hash(day * 3 + 3) % 4)) * HOUR, (day + 1) * DAY);
  if (local < from || local >= to) return 0;
  return Math.min(1, (local - from) / (10 * 60_000), (to - local) / (10 * 60_000));
}

// The Mac's local time as if it were UTC, for rainAt. Only right on the Mac (the brain).
export const localOf = (t) => t - new Date(t).getTimezoneOffset() * 60_000;
// 1 if the Mac's clock is on summer time at t, else 0 (on the Mac: the page gets it from the server).
export const summerShift = (t) => {
  const y = new Date(t).getFullYear();
  const standard = Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset());
  return (standard - new Date(t).getTimezoneOffset()) / 60;
};

// Shared timing the brain plans with and the page draws by (here so the page needn't load the brain).
const MIN = 60_000;   // (HOUR is above)
const localHour = (t) => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };

// A play act: wiggle 1.1 s, pounce 0.4 s, land, then watch the ball roll.
export const PLAY_MS = 2400;

// When the bowl was last filled, at or before t: the latest refill hour that has passed.
// Counting back by the clock is off by an hour across a clock change, so check the clock
// at the answer and step by however far it's out. The clock is read to the minute, so the
// answer is too (timezones are whole minutes).
const toMinute = (t) => Math.floor(t / MIN) * MIN;
export function lastRefill(t, hourAt = localHour) {
  const h = hourAt(t);
  const r = BOWL.refills.reduce((best, r) => ((h - r + 24) % 24 < (h - best + 24) % 24 ? r : best));
  const at = t - Math.round(((h - r + 24) % 24) * HOUR);
  const out = ((hourAt(at) - r + 36) % 24) - 12;   // hours the clock moved in between
  return Math.min(t, toMinute(at - Math.round(out * HOUR)));
}

// When the bowl is next filled, after t (the same way, forwards).
export function nextRefill(t, hourAt = localHour) {
  const h = hourAt(t);
  return Math.min(...BOWL.refills.map((r) => {
    const at = t + Math.round((((r - h + 24) % 24) || 24) * HOUR);
    const out = ((hourAt(at) - r + 36) % 24) - 12;
    return Math.max(t + 1, toMinute(at - Math.round(out * HOUR)));
  }));
}

// How long a jump takes, from the height it covers.
export const jumpMs = (dy) => 700 + Math.abs(dy) * 6;
