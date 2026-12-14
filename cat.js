// cat.js: turns an act from the server into what to draw at a given moment:
// which pose, where, facing which way. Also the words under the room.
//
//   poseAt(act, t, prev, hour)    { pose, x, y, dir, zzz }   prev: the act before, for transitions
//   captionFor(acts, t, hour, weather)   'Napping in a sunbeam · 4 min' (weather: 'snow', 'rain' or '')
//   toyAt(act, t)               { x, rolling } where the yarn ball is
//   foodAt(act, t)              how full the food bowl is, 0–1

import { POSES } from './sprites.js';
import { perchAt, inBed, SPOTS, startOf, lastRefill } from './world.js';
import { BIRD, birdAt } from './room.js';

const lerp = (a, b, f) => a + (b - a) * f;
// A repeatable 0–1 number from an act's seed and a step number, for small variations.
const chance = (seed, n) => {
  let h = Math.imul(seed ^ Math.imul(n + 1, 2654435761), 1597334677);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
// An occasional thing (a blink, a tail flick) happens once in each `every` ms, for `length` ms,
// at a moment picked from the seed. It starts at least `length` (and 420 ms) into its slot, so
// never during an act's opening turn or getting up, or right after the last one; and it's skipped
// unless it finishes at least `length` before the act ends at `dur` ms, so it's never cut short
// or run into the next act's. into(): how far into it time e is, or -1 if it isn't happening.
const into = (seed, e, every, length, salt, dur = Infinity) => {
  const slot = Math.floor(e / every), pad = Math.max(length, 420);
  const at = pad + chance(seed + salt, slot) * (every - pad - 2 * length), d = e - slot * every - at;
  return d >= 0 && d < length && e - d + 2 * length <= dur ? d : -1;
};
const sometimes = (seed, e, every, length, salt, dur) => into(seed, e, every, length, salt, dur) >= 0;

const LYING = new Set(['loaf', 'sleep']);
const TURN_MS = 140, GET_UP_MS = 260;

// How far along a walk or run is. After turning round or getting up, it sets off once that's done
// (and moves a little faster to arrive on time), rather than snapping forward. It speeds up at the
// start and slows to a stop at the end over `ramp` ms (at most 30% of the way each), cruising a
// little faster in between so it still arrives on time.
function moveProgress(e, dur, hold, ramp) {
  if (!(hold && dur > hold * 2)) hold = 0;
  const q = Math.max(0, e - hold) / (dur - hold), a = Math.min(0.3, ramp / (dur - hold));
  const top = 1 / (1 - a);   // cruising speed, as a share of the average
  if (q < a) return top * q * q / (2 * a);
  if (q > 1 - a) return 1 - top * (1 - q) * (1 - q) / (2 * a);
  return top * (q - a / 2);
}

// The length of a step for this move: close to `step`, but fitting whole cycles of `frames` steps
// into the distance, so the move ends on its first frame. A move too short for half a cycle keeps
// the plain step, rather than scrambling through a whole cycle in a pixel or two.
function stride(act, step, frames) {
  const d = Math.abs(act.x1 - act.x0), cycles = Math.round(d / (frames * step));
  return cycles ? d / (frames * cycles) : step;
}

export function poseAt(act, t, prev = null, hour = null) {
  const dur = Math.max(1, act.end - act.start);
  const e = Math.max(0, Math.min(dur, t - act.start)), p = e / dur;
  const { seed = 1 } = act;
  let x = act.x0, y = act.y0, dir = act.dir || 1, name = 'sit', zzz = false;
  const blink = sometimes(seed, e, 3800, 160, 1, dur);
  const pose = (n) => ({ pose: POSES[n], name: n, x: Math.round(x), y: Math.round(y), dir, zzz });

  // In-between moments, so the cat doesn't snap from one pose to the next:
  // turning round shows its front for a moment; lying down and getting up pass through a crouch.
  // Any change of facing turns round, after getting up if it does both. (A jump that has to get
  // up first is already late leaving: it doesn't turn too, so it isn't late landing.)
  const moving = act.kind === 'walk' || act.kind === 'run';
  const gettingUp = prev && LYING.has(prev.kind) && !LYING.has(act.kind) && act.kind !== 'stretch';
  const turning = !!prev?.dir && endDir(prev) !== act.dir && !(gettingUp && act.kind === 'jump');
  const turnFrom = gettingUp ? GET_UP_MS : 0;
  const hold = moving ? turnFrom + (turning ? TURN_MS : 0) : 0;
  if (prev) {
    if (gettingUp && e < GET_UP_MS) { dir = endDir(prev) || dir; return pose('crouch'); }
    if (turning && e >= turnFrom && e < turnFrom + TURN_MS) return pose('sit');
    if (LYING.has(act.kind) && !LYING.has(prev.kind) && e < GET_UP_MS && sleepIntro(act) !== 'knead') return pose('crouch');
  }

  switch (act.kind) {
    case 'walk':
      x = lerp(act.x0, act.x1, moveProgress(e, dur, hold, 180));
      // A step about every 1.8 px walked (130 ms at walking pace), so the feet slow with the body,
      // stretched a touch so the walk is whole strides and ends standing (walk0).
      name = ['walk0', 'walk1', 'walk2', 'walk3'][Math.floor(Math.abs(x - act.x0) / stride(act, 1.8, 4)) % 4];
      if (name === 'walk0' && blink) name = 'walkBlink';
      break;
    case 'run':
      x = lerp(act.x0, act.x1, moveProgress(e, dur, hold, 160));
      name = Math.floor(Math.abs(x - act.x0) / stride(act, 3.2, 2)) % 2 ? 'run1' : 'run0';   // a bound about every 3.2 px (70 ms at full tilt)
      break;
    case 'jump': {
      const crouch = 220, land = 160;
      if (e < crouch) { name = 'crouch'; break; }
      if (e > dur - land) {
        name = 'crouch'; x = act.x1; y = act.y1;
        if (perchAt(y) === 'box') dir = SPOTS.box.dir;   // lands already facing out, its back end inside the box
        break;
      }
      const q = (e - crouch) / (dur - crouch - land);
      const up = act.y0 - act.y1;   // positive when jumping up
      const arc = up > 0 ? 8 + up * 0.15 : 5;
      x = lerp(act.x0, act.x1, q);
      y = lerp(act.y0, act.y1, q) - arc * 4 * q * (1 - q);
      name = 'leap';
      break;
    }
    case 'sit': {
      // The tail flicks one way, then the other, 350 ms each (timed from the flick's start, so neither is a sliver).
      const tail = into(seed, e, 5200, 700, 2, dur);
      // A blink that would come within 100 ms of a flick is skipped whole, so neither cuts the other up.
      const b = into(seed, e, 3800, 160, 1, dur), from = e - b;
      const blinks = b >= 0 && into(seed, from - 100, 5200, 700, 2, dur) < 0 && into(seed, from + 260, 5200, 700, 2, dur) < 0;
      name = blinks ? 'sitBlink' : tail >= 0 ? (tail < 350 ? 'sitTail1' : 'sitTail2') : 'sit';
      break;
    }
    case 'beg': {
      // Waiting by the empty bowl: an impatient tail, swishing for 1.4 s every 3 s (from 400 ms in,
      // after any getting up). It blinks only in the still part between swishes, clear of both.
      const w = e - 400, swish = w >= 0 && w % 3000 < 1400;
      const b = into(seed, e, 3800, 160, 1, dur), from = (e - b - 400 + 3000) % 3000;
      const blinks = b >= 0 && from >= 1500 && from + 160 <= 2900;
      name = swish ? (Math.floor((w % 3000) / 280) % 2 ? 'sitTail1' : 'sitTail2') : blinks ? 'sitBlink' : 'sit';
      break;
    }
    case 'loaf':
      // Now and then a slow blink: a cat's way of saying it's comfortable.
      // A blink that would come within 100 ms of it is skipped whole, as when sitting.
      const b = into(seed, e, 3800, 160, 1, dur), from = e - b;
      const blinks = b >= 0 && into(seed, from - 100, 9000, 1400, 3, dur) < 0 && into(seed, from + 260, 9000, 1400, 3, dur) < 0;
      name = sometimes(seed, e, 9000, 1400, 3, dur) ? 'loafHappy' : blinks ? 'loafBlink' : 'loaf';
      break;
    case 'sleep': {
      // In the bed it kneads first ("making biscuits"); in the sunbeam it stretches out flat.
      const intro = sleepIntro(act);
      if (intro === 'knead' && e < 3200) { name = Math.floor(e / 230) % 2 ? 'knead1' : 'knead0'; break; }
      if (intro === 'knead' && e < 3460) { name = 'crouch'; break; }
      const flat = intro === 'sprawl';
      // Now and then an ear flicks, as if dreaming.
      // It breathes every 1.7 s. Once in 8 breaths an ear twitches, in the middle of one breath
      // (never the first or last of the 8): three beats of 140 ms, on-off-on, so no frame is a sliver.
      const BREATH = 1700, n = Math.floor(e / BREATH), group = Math.floor(n / 8);
      const pick = group * 8 + 1 + Math.floor(chance(seed + 5, group) * 6);
      const beat = n === pick ? e - n * BREATH - (BREATH - 420) / 2 : -1;
      const fits = n * BREATH + (BREATH + 420) / 2 + 140 <= dur;   // over well before the sleep ends
      const twitch = fits && beat >= 0 && beat < 420 && Math.floor(beat / 140) !== 1;
      name = (flat ? 'sprawl' : 'sleep') + (twitch ? 'Twitch' : '') + (n % 2);
      zzz = e > 1500;
      break;
    }
    case 'groom': {
      // Lick the paw a few times, then wash the face with it, and repeat.
      const cycle = e % 4200;
      if (cycle < 2600) name = Math.floor(cycle / 320) % 2 ? 'groomPaw' : 'groomLick';
      else name = Math.floor(cycle / 260) % 2 ? 'groomWash2' : 'groomWash1';
      if (e < 250 || dur - e < 250) name = 'sitBlink';
      break;
    }
    case 'stretch':
      // The brain faces it away from a wall it would reach into (world.js stretchDir).
      name = e < 200 || dur - e < 350 ? 'sitBlink' : 'stretch';
      break;
    case 'yawn':
      name = e < 300 || (e > 1800 && e < 2100) ? 'sitBlink' : e <= 1800 ? 'yawn' : 'sit';
      break;
    case 'spin': {
      // Four views a turn: right side, front, left side, back. It spins whole turns only (so the
      // last view isn't a sliver), then sits facing out for the rest.
      // Its clock starts once any getting up or turning round is over.
      const lead = turnFrom + (turning ? TURN_MS : 0), se = e - lead;
      const TURN = 4 * 95, turns = Math.max(0, Math.floor((dur - lead - 300) / TURN));
      const step = Math.floor(se / 95) % 4;
      name = ['walk0', 'sit', 'walk0', 'back'][step];
      dir = step === 2 ? -dir : dir;
      if (se >= turns * TURN) { name = 'sit'; dir = act.dir || 1; }
      break;
    }
    case 'play': {
      // Stalk with a butt wiggle, pounce onto the ball, then watch it roll away.
      if (e < 1100) { name = 'crouch'; x = act.x0 - (Math.floor(e / 90) % 2) * dir; break; }
      if (e < 1500) {
        const q = (e - 1100) / 400;
        x = lerp(act.x0, act.x1, q); y = act.y0 - 5 * 4 * q * (1 - q); name = 'leap'; break;
      }
      x = act.x1;
      // (A blink waits until it's standing again, so the crouch doesn't cut one short.)
      const b = into(seed, e, 3800, 160, 1, dur);
      name = e < 1700 ? 'crouch' : b >= 0 && e - b >= 1760 ? 'walkBlink' : 'walk0';
      break;
    }
    case 'scratch':
      name = Math.floor(e / 170) % 2 ? 'scratch1' : 'scratch0';
      break;
    case 'eat':
      name = Math.floor(e / 380) % 2 ? 'eat1' : 'eat0';
      break;
    case 'drink':
      name = Math.floor(e / 260) % 2 ? 'drink1' : 'drink0';
      break;
    case 'watch': {
      // A bird! Every 125 ms: ears flick, or the tail lashes from one side (watch0) to the other (watch3).
      // Timed from the bird's own crossing (32 beats in its 4 s), so no beat is a sliver.
      const bird = birdAt(t, hour);
      if (bird) {
        const beat = Math.floor(bird.cycle / 125);
        name = beat % 3 === 0 ? 'watchTwitch' : beat % 2 ? 'watch0' : 'watch3';
        break;
      }
      // The tail sways one frame every 380 ms, starting over when a bird leaves (so the bird
      // doesn't leave a sliver of a frame). Now and then (one frame in 16) an ear twitches
      // instead, unless that frame is cut short by the act ending or the next bird arriving.
      const since = t % BIRD.every - BIRD.crossing;   // ms since the last bird left
      const se = since >= 0 && birdAt(t - since - 1, hour) ? Math.min(e, since) : e;
      const f = Math.floor(se / 380), from = t - (se - f * 380);
      const twitch = f % 16 === 1 + Math.floor(chance(seed + 4, Math.floor(f / 16)) * 14)
        && e - (se - f * 380) + 2 * 380 <= dur && !birdAt(from + 380 + 60, hour);
      const swing = [0, 1, 2, 3, 2, 1];
      name = twitch ? 'watchTwitch' : 'watch' + swing[f % swing.length];
      break;
    }
  }
  return pose(name);
}

// The ball is hit as the pounce lands (1.5 s in) and rolls to a stop over 0.65 s, bouncing
// back off the bed or the bowls (act.wall) if it reaches them.
export function toyAt(act, t) {
  if (act.kind !== 'play' || act.toy0 == null) return { x: act.toy, rolling: false };
  const e = t - act.start;
  if (e < 1500) return { x: act.toy0, rolling: false };
  const q = Math.min(1, (e - 1500) / 650), eased = 1 - (1 - q) ** 2;
  if (act.wall == null) return { x: Math.round(lerp(act.toy0, act.toy, eased)), rolling: q < 1 };
  const there = Math.abs(act.wall - act.toy0), back = Math.abs(act.wall - act.toy);
  const d = eased * (there + back);
  const x = d <= there ? lerp(act.toy0, act.wall, d / there) : lerp(act.wall, act.toy, (d - there) / back);
  return { x: Math.round(x), rolling: q < 1 };
}

// The way an act leaves the cat facing: as it says, except a jump into the box, which lands
// facing out of it.
const endDir = (a) => (a.kind === 'jump' && perchAt(a.y1) === 'box' ? SPOTS.box.dir : a.dir);

// How full the bowl is: it empties steadily through a meal. hourAt, the Mac's hour at a time,
// lets it show a refill on the hour: the brain only refills it when it next plans, which can
// be minutes after 7:00 or 18:00 if the cat is napping. Refills are 11 hours or more apart, so
// one counts only if it's over 2 hours after the last (`fedAt`): the page knows only today's
// timezone, so on the night the clocks change it puts yesterday's refill an hour off.
export function foodAt(act, t, hourAt = null) {
  if (act.food == null) return 1;
  if (hourAt && act.kind !== 'eat' && act.fedAt != null && lastRefill(t, hourAt) > act.fedAt + 2 * 3_600_000) return 1;
  if (act.kind !== 'eat' || act.food0 == null) return act.food;
  return lerp(act.food0, act.food, Math.max(0, Math.min(1, (t - act.start) / (act.end - act.start))));
}

// How the cat settles into a sleep, by where it is.
function sleepIntro(act) {
  const place = placeOf(act);
  return place === 'bed' ? 'knead' : place === 'sunbeam' ? 'sprawl' : null;
}

// Now and then the cat says something, shown in a bubble: a "mew" while sitting, a "meow" on
// reaching its food, and "ek ek" chattering at a bird out of the window, or at the summer moth
// as it comes to the lamp (moth: it's arriving now, room.js's mothArriving). Picked by the act's
// seed, so everyone sees the same bubble, and it lasts about a second and a half.
// Where a speech bubble goes (for sprites.js drawBubble), given the pose `at` drawn with its feet at y.
// Usually just above the head on the side the cat faces. Chattering at the moth from the couch, it
// goes on the far side, so it doesn't hide the lamp and the moth. Chattering at a bird from the
// sill, it goes beside the head, below the bird's path across the window (y 22–26), so it doesn't
// hide the bird: on the plain wall to the left, or to the right if the cat sits too far left for it.
export function bubbleAt(words, act, at, y) {
  if (words === 'ek ek' && act.kind === 'watch') return at.x >= 36 ? { x: at.x - 14, y: y - 7, dir: -1 } : { x: at.x + 14, y: y - 7, dir: 1 };
  const side = words === 'ek ek' ? -at.dir : at.dir;
  return { x: at.x + 4 * side, y: y - at.pose.h + 1, dir: side };
}

export function speechAt(act, t, hour, moth = false) {
  const e = t - act.start, s = act.seed >>> 0;
  if (e < 0 || t >= act.end) return null;   // only during the act
  if (act.kind === 'sit' && s % 5 === 0 && e > 800 && e < 2200) return 'mew';
  if (act.kind === 'eat' && s % 3 === 0 && e < 1400) return 'meow';
  if (act.kind === 'beg' && e > 1500 && (e - 1500) % 7000 < 1300) return 'meow';
  if (act.kind === 'watch' && s % 2 === 0 && birdAt(t, hour)) return 'ek ek';
  // Awake on the couch and facing the lamp.
  if (moth && (act.kind === 'sit' || act.kind === 'loaf') && act.dir === 1 && perchAt(act.y0) === 'couch' && s % 2 === 0) return 'ek ek';
  // A content loaf purrs during its slow blink.
  if (act.kind === 'loaf' && s % 6 === 1 && sometimes(act.seed ?? 1, e, 9000, 1400, 3, act.end - act.start)) return 'prr';
  return null;
}

// ---------- words ----------

const PLACES = { couch: 'on the couch', tree: 'on top of the cat tree', sill: 'on the windowsill', bed: 'in the cat bed', sunbeam: 'in a sunbeam', box: 'in the cardboard box' };
const placeOf = (act) => act.spot ?? perchAt(act.y0) ?? (inBed(act.x0, act.y0) ? 'bed' : null);

const HEADING = {
  eat: 'Heading for the food bowl', drink: 'Off for a drink', sleep: 'Looking for a place to nap',
  watch: 'Heading for the window', scratch: 'Off to the scratching post', loaf: 'Finding a comfy spot',
  groom: 'Finding a spot to groom', play: 'Going after the yarn ball', beg: 'Checking the food bowl',
};

// A few ways to say each thing. The act's seed picks one, so it doesn't change mid-act.
const SAY = {
  sit: ['Sitting around', 'Just sitting', 'Sitting and thinking about things'],
  loaf: ['Loafing', 'Tucked into a loaf', 'Loafing, paws tucked in'],
  groom: ['Grooming', 'Washing its face', 'Giving itself a bath'],
  stretch: ['Stretching', 'Having a big stretch'],
  yawn: ['Yawning', 'A big yawn'],
  spin: ['Chasing its tail', 'Spinning in circles'],
  scratch: ['Scratching the post', 'Sharpening its claws'],
  eat: ['Eating', 'Having a snack', 'Crunching some kibble'],
  drink: ['Drinking some water', 'Lapping up some water'],
  watchDay: ['Watching birds out the window', 'Staring out the window', 'Keeping watch at the window'],
  watchNight: ['Watching the night outside', 'Looking at the stars'],
  run: ['Doing zoomies', 'Racing around the room'],
  play: ['Playing with the yarn ball', 'Batting the yarn ball around', 'Pouncing on the yarn ball'],
};
const say = (key, act) => { const l = SAY[key]; return l[(act.seed >>> 0) % l.length]; };

function describe(act, hour, weather, sky = hour) {
  const at = PLACES[placeOf(act)];
  switch (act.kind) {
    case 'sit': return at ? `Sitting ${at}` : say('sit', act);
    case 'beg': return hour < 7 ? 'Waiting for breakfast' : hour >= 12 && hour < 18 ? 'Waiting for dinner' : 'Waiting by the empty food bowl';
    case 'loaf': return at ? `Loafing ${at}` : say('loaf', act);
    case 'sleep': {
      const word = act.end - act.start > 15 * 60_000 ? 'Asleep' : 'Napping';
      return at ? `${word} ${at}` : word;
    }
    case 'groom': return at ? `Grooming ${at}` : say('groom', act);
    case 'run': return hour < 5 ? 'Middle-of-the-night zoomies' : say('run', act);
    case 'stretch': case 'yawn': case 'spin': case 'scratch': case 'eat': case 'drink': case 'play':
      return say(act.kind, act);
    case 'watch':
      if (weather === 'snow') return 'Watching the snow fall';
      if (weather === 'rain') return 'Watching the rain';
      if (sky >= 17.4 && sky < 18.8) return 'Watching the sunset';   // when the sky glows orange
      if (sky >= 5.8 && sky < 7) return 'Watching the sunrise';
      return say(sky >= 7 && sky < 19 ? 'watchDay' : 'watchNight', act);
    default: return 'Wandering';
  }
}

// The caption for the act at time t. While the cat is on its way somewhere,
// say where it's going rather than "walking" for half a second.
// sky: the hour by the sun (world.js skyHour), for sunrise and sunset at the window.
export function captionFor(acts, t, hour, weather = '', sky = hour) {
  const i = acts.findIndex((a) => a.start <= t && t < a.end);
  if (i < 0) return '';
  const act = acts[i];
  const chasing = act.kind === 'run' && acts[i + 1]?.kind === 'play';
  if (act.kind === 'walk' || act.kind === 'jump' || chasing) {
    const goal = acts.slice(i).find((a) => a.kind !== 'walk' && a.kind !== 'jump' && a.kind !== 'run');
    if (goal && HEADING[goal.kind]) return HEADING[goal.kind];
    if (act.kind === 'jump') {
      if (perchAt(act.y1) === 'box') return 'Hopping into the box';
      if (perchAt(act.y0) === 'box') return 'Hopping out of the box';
      return act.y1 < act.y0 ? 'Jumping up' : 'Hopping down';
    }
  }
  const text = describe(act, hour, weather, sky);
  const mins = Math.floor((t - act.start) / 60_000);
  // Non-breaking spaces keep "· 4 min" on a line with the word before it, never left dangling.
  return mins >= 1 ? `${text}\u00a0·\u00a0${mins}\u00a0min` : text;
}

// "Today: 4 meals · 2 h 10 min asleep · 3 bursts of zoomies · 12 pounces", from the server's
// tally of what the cat has done today (Mac time), its nap in progress included; '' if nothing yet.
// Spaces inside each part don't break, so a narrow screen wraps only between parts, after a ·.
export function todayText(today) {
  const n = (k, one, many) => (k === 1 ? `1 ${one}` : `${k} ${many}`);
  const mins = Math.floor(today.sleepMs / 60_000), h = Math.floor(mins / 60);
  const parts = [
    today.meals && n(today.meals, 'meal', 'meals'),
    mins && `${h ? `${h} h ` : ''}${h && !(mins % 60) ? '' : `${mins % 60} min `}asleep`,
    today.zoomies && n(today.zoomies, 'burst of zoomies', 'bursts of zoomies'),
    today.pounces && n(today.pounces, 'pounce', 'pounces'),
  ].filter(Boolean).map((p) => p.trim().replaceAll(' ', '\u00a0'));
  return parts.length ? `Today: ${parts.join('\u00a0· ')}` : '';
}

// The tab's title for a caption: what the cat is doing, without how long it's been at it, so
// the title doesn't change every minute ("Asleep on the couch · meowmeow"); '' gives just "meowmeow".
export function titleFor(caption) {
  const doing = caption.replace(/\s·\s\d+\smin$/, '');   // \s: the duration is joined with no-break spaces
  return doing ? `${doing} · meowmeow` : 'meowmeow';
}

// The act to draw at time t, and the one before it (it shapes how the cat gets up or turns).
// Between plans, hold the last pose until the next one arrives; before the plan starts (the
// Mac's clock stepped back a little), hold where it starts. No plan, or hold false: no act.
export function actAt(acts, t, hold = true) {
  const i = acts.findIndex((a) => a.start <= t && t < a.end);
  if (i >= 0) return { act: acts[i], prev: acts[i - 1] ?? null };
  if (!acts.length || !hold) return { act: null, prev: null };
  const from = t < acts[0].start ? startOf(acts[0]) : acts[acts.length - 1];
  return { act: { ...from, kind: 'sit', x0: from.x1, y0: from.y1, start: t, end: t + 1 }, prev: null };
}
