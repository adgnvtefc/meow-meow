// app.js: the page. Asks the Mac what the cat is doing, then draws the room and the cat
// on the Mac's clock, so everyone watching sees the same thing.

import { ROOM, inBed, behindBox, rainAt, skyHour, dayOfYear } from './world.js';
import { drawPose, drawBubble } from './sprites.js';
import { drawRoom, drawFront, drawLight, drawToy, darkAt, snowAt, lightsUp, mothArriving } from './room.js';
import { poseAt, captionFor, toyAt, foodAt, speechAt, bubbleAt, todayText, titleFor, actAt } from './cat.js';
import { tourActs } from './tour.js';

// On localhost, the local cat (?cat=<port> for another one); anywhere else, the Mac via Funnel.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const CAT_URL = local
  ? `http://127.0.0.1:${new URLSearchParams(location.search).get('cat') || 8795}/v1/cat`
  : 'https://hanmos-mac-studio.tail6c4683.ts.net/meowmeow/v1/cat';

const view = document.getElementById('room');
const caption = document.getElementById('caption');
const todayLine = document.getElementById('today');
const buffer = document.createElement('canvas');
buffer.width = ROOM.w; buffer.height = ROOM.h;
const ctx = buffer.getContext('2d');

// ---------- what the cat is doing ----------

let acts = [];          // from the server, in order
let offset = 0;         // server clock − this clock, in ms
let tz = -new Date().getTimezoneOffset();   // the Mac's timezone, minutes east of UTC
let summer = 0;                              // 1 while the Mac's clock is on summer time
let lastAsked = 0, asking = false, away = false, failures = 0;

// Testing options:
//   ?hour=21      the room's light at that hour (the cat still follows the Mac)
//   ?snow, ?snow=0   snow tonight or not, whatever the date
//   ?rain, ?rain=0   rain or not, whatever the date (?rain=0.4 for a drizzle)
//   ?month=4         the room as on this day and time in that month (1–12): seasons, weather, lights
//   ?moon=0.5     the moon at that phase (0 new, 0.25 first quarter, 0.5 full)
//   ?lights, ?lights=0   the December fairy lights up or not, whatever the date
//   ?tour         a made-up run through everything the cat can do, instead of the real cat
//   ?tour&at=12.5 the tour frozen 12.5 seconds in, for looking at one moment
const params = new URLSearchParams(location.search);
const forcedHour = params.get('hour');
const touring = params.has('tour'), tourAt = params.get('at'), tourStart = Date.now();
const frozen = touring && tourAt != null;

const catNow = () => frozen ? tourStart + Number(tourAt) * 1000 : Date.now() + offset;
const clockHour = (t) => (((t / 60_000 + tz) % 1440) + 1440) % 1440 / 60;   // the Mac's real hour
const macHour = (t) => forcedHour != null ? Number(forcedHour) : clockHour(t);  // the hour the room shows
// Someone who asked their device to reduce motion (or ?calm, to try it) sees the background hold
// still: rain, snow, clouds, dust and twinkling stop at a moment with every cloud in the window.
// The cat, and what passes by (a bird, a leaf, the moth), still move.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const driftAt = (t) => calm.matches || params.has('calm') ? 20_000 : t;

// The weather and the date's touches at time t, as the room shows them (test options included).
function conditions(t, hour) {
  let local = t + tz * 60_000;
  const month = Number(params.get('month'));   // 0 if not given
  if (month) {
    const d = new Date(local);
    local = d.setUTCMonth(month - 1, Math.min(d.getUTCDate(), 28));
  }
  // The hour by the sun, for the sky, the light and the sunbeam (world.js skyHour); a forced
  // ?hour= is taken as the sky's hour. ?month= guesses summer time from the month.
  const shift = month ? Number(month >= 4 && month <= 10) : summer;
  const sky = forcedHour != null ? hour : skyHour(hour, dayOfYear(local), shift);
  const snow = snowAt(local, sky, params.has('snow') ? params.get('snow') !== '0' : null, hour);
  const lights = params.has('lights') ? params.get('lights') !== '0' : lightsUp(local);
  const rain = params.has('rain') ? Number(params.get('rain') || 1) : rainAt(local);
  return { local, sky, snow, lights, rain, weather: snow.falling ? 'snow' : rain > 0.3 ? 'rain' : '' };
}

async function ask() {
  if (touring) {
    const t = catNow();
    if (!acts.length || acts[acts.length - 1].end < t + 5000) {
      const from = acts.length ? acts[acts.length - 1].end : tourStart;
      const birds = darkAt(conditions(from, macHour(from)).sky) < 0.45;   // as room.js birdAt decides
      acts = acts.filter((a) => a.end > t).concat(tourActs(from, { birds }));
    }
    return;
  }
  if (asking) return;
  asking = true; lastAsked = Date.now();
  try {
    const sent = Date.now();
    // A request that hangs counts as a failure after 8 seconds, so the page keeps asking.
    const res = await fetch(CAT_URL, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (res.status === 429) return;   // busy: keep the plan we have and ask again on the next tick
    if (!res.ok) throw new Error(res.status);
    const body = await res.json();
    // Ease toward each new reading of the Mac's clock rather than jumping, so network jitter
    // doesn't nudge the cat. A big difference (the first answer, or this device's clock
    // changing) is taken at once.
    const fresh = body.now - (sent + Date.now()) / 2;
    offset = !acts.length || Math.abs(fresh - offset) > 1000 ? fresh : offset + (fresh - offset) * 0.25;
    tz = body.tz; summer = body.summer ?? 0;
    // Keep the act just before the new ones, so the page still knows what the cat was doing
    // (it shapes how it gets up or turns) and draws the same act on without a jump.
    const before = acts.find((a) => a.end === body.acts[0]?.start);
    acts = before ? [before, ...body.acts] : body.acts;
    showToday(body.today);
    failures = 0; away = false;
  } catch {
    // One failed request is often just a blip (or a phone waking up): call the cat away
    // only after three in a row, about four seconds.
    failures++;
    away = failures >= 3;
  } finally {
    asking = false;
  }
}

// The line under the caption, from the server's tally of the cat's day (cat.js words it).
// Hidden until there's something to say.
function showToday(today) {
  if (!today) return;
  const text = todayText(today);
  if (todayLine.textContent !== text) { todayLine.textContent = text; todayLine.hidden = !text; }
}

// Ask again shortly before the plan runs out, and at least every 30 seconds. A background tab
// asks at most once a minute, just enough to keep its title right.
setInterval(() => {
  const left = acts.length ? acts[acts.length - 1].end - catNow() : 0;
  const due = left < 20_000 || Date.now() - lastAsked > 30_000;
  if (due && (!document.hidden || Date.now() - lastAsked > 60_000)) ask();
}, 2000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
ask();

// The tab's title says what the cat is doing ("Napping in the cat bed · meowmeow"), so a
// background tab shows it too. Frames stop in a background tab, so a timer keeps it current.
function showTitle(caption) {
  const title = titleFor(acts.length && !away ? caption : '');
  if (document.title !== title) document.title = title;
}
setInterval(() => {
  const t = catNow(), hour = macHour(t);
  const { weather, sky } = conditions(t, hour);
  showTitle(captionFor(acts, t, hour, weather, sky) || lastCaption);
}, 5000);

// ---------- drawing ----------

// The room gets the screen's space less the padding and the words under it.
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const screen = view.parentElement, css = getComputedStyle(screen);
  const words = [...screen.children].filter((el) => el !== view && !el.hidden)
    .reduce((h, el) => h + el.getBoundingClientRect().height + parseFloat(getComputedStyle(el).marginTop), 0);
  const w = screen.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  const h = screen.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - words;
  // Whole device pixels per room pixel, so every pixel stays square and the same size.
  const scale = Math.max(1, Math.floor(Math.min(w * dpr / ROOM.w, h * dpr / ROOM.h)));
  view.style.width = `${ROOM.w * scale / dpr}px`;
  view.style.height = `${ROOM.h * scale / dpr}px`;
  // Setting a canvas's size clears it, even to the same size, and this runs after the frame was
  // drawn and before it's shown: so only resize when the size changes, and redraw straight away.
  if (view.width !== ROOM.w * scale || view.height !== ROOM.h * scale) {
    view.width = ROOM.w * scale; view.height = ROOM.h * scale;
    present();
  }
}

// Copy the room, drawn at its own 160 × 96, onto the screen at whole-pixel scale.
function present() {
  const v = view.getContext('2d');
  v.imageSmoothingEnabled = false;
  v.drawImage(buffer, 0, 0, view.width, view.height);
}
const watchSize = new ResizeObserver(fit);
// Moving to a screen with a different pixel density changes no CSS size, so watch for that too
// (pixels must stay whole device pixels). The query is for the density now, so renew it each time.
(function watchDensity() {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { fit(); watchDensity(); }, { once: true });
})();
watchSize.observe(view.parentElement); watchSize.observe(caption); watchSize.observe(todayLine);

const set = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); };

// Little z's float up from a sleeping cat, growing as they rise.
const Z_SMALL = ['xxx', '.x.', 'xxx'];
const Z_BIG = ['xxxx', '..x.', '.x..', 'xxxx'];
function drawZzz(x, y, t, fade = 1) {   // fade: 0–1, while the cat fades in
  ctx.fillStyle = '#7d8bb8';
  for (let i = 0; i < 3; i++) {
    const life = ((t / 2400 + i / 3) % 1);
    const zx = x + 6 + Math.round(life * 6 + Math.sin(life * 6) * 1.5), zy = y - 18 - Math.round(life * 14);
    ctx.globalAlpha = fade * (life < 0.15 ? life / 0.15 : life > 0.75 ? (1 - life) / 0.25 : 1);
    (life < 0.4 ? Z_SMALL : Z_BIG).forEach((row, j) => [...row].forEach((c, k) => { if (c === 'x') ctx.fillRect(zx + k, zy + j, 1, 1); }));
  }
  ctx.globalAlpha = 1;
}

// If the cat would appear somewhere new all at once (the tab was hidden, or the Mac was away),
// fade it in there over a moment instead.
let shown = null, fadeFrom = 0;
const FADE_MS = 450;

// Drawn about 30 times a second, which is plenty for a cat sitting or asleep and saves a
// phone's battery; every frame the screen offers while it runs, jumps or pounces, or fades in.
const FAST = new Set(['run', 'jump', 'play']);
let lastCaption = '', lastDrawn = -Infinity;
function frame(stamp) {
  requestAnimationFrame(frame);
  const t = catNow(), hour = macHour(t);
  const { act, prev } = actAt(acts, t, !away);   // no held pose while the Mac is away
  const busy = (act && FAST.has(act.kind)) || performance.now() - fadeFrom < FADE_MS;
  if (!busy && stamp - lastDrawn < 25) return;   // every other frame at 60 Hz
  lastDrawn = stamp;

  const { local, sky, snow, lights, rain, weather } = conditions(t, hour);
  drawRoom(ctx, sky, t, {
    clock: hour,
    local, drift: driftAt(t),
    food: act ? foodAt(act, t, clockHour) : 1,
    snow, rain, lights,
    moon: params.get('moon') && Number(params.get('moon')),
  });
  if (act) {
    if (act.toy != null) { const toy = toyAt(act, t); drawToy(ctx, toy.x, toy.rolling, t); }
    const at = poseAt(act, t, prev, sky);
    const bed = inBed(at.x, at.y) && act.kind !== 'walk' && act.kind !== 'run' && act.kind !== 'jump';
    const y = bed ? at.y - 3 : at.y;
    // A big move between frames is a jump in time only if the drawing was interrupted (a gap
    // in frames) or the act doesn't follow on from the last one drawn; otherwise it's just fast.
    const now = performance.now();
    const moved = !shown || Math.abs(at.x - shown.x) > 8 || Math.abs(at.y - shown.y) > 12;
    const broken = !shown || now - shown.when > 250 || (act.start !== shown.act.start && act.start !== shown.act.end);
    if (moved && broken && !frozen) fadeFrom = now;   // (a frozen tour is for looking at one moment: no fade)
    shown = { x: at.x, y: at.y, act, when: now };
    const fade = Math.min(1, (now - fadeFrom) / FADE_MS);
    ctx.globalAlpha = fade;
    drawPose(set, at.pose, at.x, y, at.dir);
    ctx.globalAlpha = 1;
    if (bed) drawFront(ctx, 'bed');
    if (behindBox(act, at.x, y)) drawFront(ctx, 'box');
    if (act.kind === 'eat') drawFront(ctx, 'food');
    if (act.kind === 'drink') drawFront(ctx, 'water');
    drawLight(ctx, sky, { lights, t, drift: driftAt(t), rain, month: new Date(local).getUTCMonth() });
    if (at.zzz) drawZzz(at.x, y, t, fade);
    const words = speechAt(act, t, sky, mothArriving(t, sky, new Date(local).getUTCMonth(), rain));
    if (words) {   // fading in with the cat, like the Zs, so it never shows up before it
      ctx.globalAlpha = fade;
      const b = bubbleAt(words, act, at, y);
      drawBubble(set, words, b.x, b.y, b.dir);
      ctx.globalAlpha = 1;
    }
  } else {
    shown = null;
    drawLight(ctx, sky, { lights, t, drift: driftAt(t), rain, month: new Date(local).getUTCMonth() });
  }

  present();

  const text = away && !act ? "The cat's Mac is offline, so the cat is away. Check back soon."
    : !acts.length ? 'Looking for the cat…'
    : captionFor(acts, t, hour, weather, sky) || lastCaption;   // between plans, it holds its pose and its caption
  if (text !== lastCaption) { caption.textContent = text; lastCaption = text; showTitle(text); }
  const night = darkAt(sky) > 0.3;
  if (night !== document.body.classList.contains('night')) {
    document.body.classList.toggle('night', night);
    // The phone's browser bar follows the page into night and back.
    document.querySelector('meta[name="theme-color"]').content = night ? '#1d1b2a' : '#efe6d8';
  }
}
fit();
requestAnimationFrame(frame);

