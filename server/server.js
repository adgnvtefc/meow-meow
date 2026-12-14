// server.js: the cat. Keeps its plan of acts going forever, saves it so a restart
// picks up where it left off, and tells any page what the cat is doing.
//
//   GET /health    ok, or issues: <reason>
//   GET /v1/cat    { now, tz, summer, acts: [current act, next acts...], today }
//
// The page plays the acts on its own clock, so it only needs to ask every so often.

import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { plan, wakeUp } from './brain.js';
import { KINDS, summerShift, startOf } from '../world.js';

const AHEAD_MS = 60_000;   // keep at least this much of the future planned
const SEND = 8;            // acts sent per request at most

// Who's asking, for the rate limit only (never stored). tailscaled, the only proxy in front
// (Funnel), sets X-Forwarded-For to the real visitor, replacing whatever the visitor sent, so
// its last entry can be trusted; requests made on the Mac itself use the socket's address.
// The same rule as catseye's collector.
const visitor = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  return (typeof forwarded === 'string' && forwarded.split(',').at(-1).trim()) || req.socket.remoteAddress || '';
};

// The Mac's local date, e.g. 2026-12-11.
const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const midnightBefore = (t) => new Date(t).setHours(0, 0, 0, 0);
const emptyDay = (day) => ({ day, meals: 0, sleepMs: 0, zoomies: 0, pounces: 0 });

// A saved act the cat can carry on from: a kind it knows, numbers where numbers go, and its needs.
const NEEDS = ['hunger', 'thirst', 'tired', 'bored', 'messy'];
const usable = (a) => a && Object.hasOwn(KINDS, a.kind) && a.end >= a.start
  && [a.start, a.end, a.x0, a.y0, a.x1, a.y1].every(Number.isFinite)
  && a.needs && NEEDS.every((k) => Number.isFinite(a.needs[k]));
// A saved day's tally, keeping only counts that are numbers.
const dayFrom = (saved) => {
  const day = emptyDay(saved.day);
  for (const k of ['meals', 'sleepMs', 'zoomies', 'pounces']) if (Number.isFinite(saved[k])) day[k] = saved[k];
  return day;
};

// The cat's state: its plan (acts in order, the first one is current or just past), its last
// few goals, and a tally of what it's done today (by the Mac's date, counted as acts finish).
// `file` is where it's saved; `now` is a clock (for tests).
export function createCat({ file, now = Date.now, rng = Math.random, log = console.log } = {}) {
  let acts = [], recent = [], today = emptyDay(dayOf(now())), lastDone = null, saveError = null;

  if (file) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      if (typeof saved.today?.day === 'string') today = dayFrom(saved.today);
      // A file that reads but doesn't hold a usable plan (edited by hand, or from an older
      // version) is ignored too (and overwritten by the next save), so a bad act can't stop the
      // cat every time it starts.
      if (!Array.isArray(saved.acts) || !saved.acts.every(usable)) throw new Error('no usable plan in it');
      acts = saved.acts;
      recent = Array.isArray(saved.recent) ? saved.recent.filter((g) => typeof g === 'string') : [];
      lastDone = typeof saved.lastDone === 'string' ? saved.lastDone : null;
    } catch (e) {
      if (e.code !== 'ENOENT') log(`couldn't read ${file}, starting fresh: ${e.message}`);
    }
  }

  function save() {
    if (!file) return;
    try {
      writeFileSync(file + '.tmp', JSON.stringify({ acts, recent, today, lastDone }), { mode: 0o600 });
      renameSync(file + '.tmp', file);
      saveError = null;
    } catch (e) {
      if (!saveError) log(`couldn't save ${file}: ${e.message}`);
      saveError = e.code || 'error';   // /health is public: the log has the details, which name the folder
    }
  }

  // Count a finished act into the tally for the day it finished on. A sleep from before
  // midnight only counts its part after. Runs come in two kinds: zoomies (two runs in a row)
  // and chasing the yarn ball (a run between two pounces), so a burst of zoomies is a run
  // that doesn't follow a run and isn't followed by a pounce.
  function tally(a, next) {
    const day = dayOf(a.end);
    if (day !== today.day) today = emptyDay(day);
    if (a.kind === 'eat') today.meals++;
    if (a.kind === 'sleep') today.sleepMs += a.end - Math.max(a.start, midnightBefore(a.end));
    if (a.kind === 'run' && lastDone !== 'run' && next?.kind !== 'play') today.zoomies++;
    if (a.kind === 'play') today.pounces++;
    lastDone = a.kind;
  }

  // Drop finished acts and plan ahead. Called every second and on every request.
  function advance() {
    const t = now();
    let changed = false;
    // The Mac was off (or this is the first run): start again from where the cat was.
    if (!acts.length || acts[acts.length - 1].end < t) {
      acts.forEach((a, i) => tally(a, acts[i + 1]));   // what it had planned still happened
      acts = [wakeUp(t, acts[acts.length - 1])];
      changed = true;
    }
    // The clock went back (the plan starts more than a minute from now): start again from where
    // the cat would have been, rather than freeze until the clock catches up.
    if (acts[0].start > t + 60_000) {
      acts = [wakeUp(t, { ...startOf(acts[0]), end: t })];
      changed = true;
    }
    while (acts.length > 1 && acts[0].end <= t) { tally(acts.shift(), acts[0]); changed = true; }
    while (acts[acts.length - 1].end < t + AHEAD_MS) {
      const next = plan(acts[acts.length - 1], { rng, recent });
      if (next.goal) recent = [...recent, next.goal].slice(-4);
      acts.push(...next);
      changed = true;
    }
    if (changed) save();
  }

  // The first planning runs before the server's safety net, so a saved plan that can't be
  // planned from (it read fine but something in it doesn't add up) is dropped here.
  try { advance(); }
  catch (e) {
    log(`couldn't carry on from the saved plan, starting fresh: ${e.message}`);
    acts = []; recent = []; lastDone = null;
    advance();
  }
  return {
    advance,
    acts: () => acts,
    // Today's tally (empty if nothing has finished yet today), with the nap in progress
    // counted so far, so the page's "asleep" total doesn't stand still while the cat sleeps.
    today: () => {
      const t = now(), day = dayOf(t);
      const done = today.day === day ? today : emptyDay(day);
      const cur = acts.find((a) => a.start <= t && t < a.end);
      if (cur?.kind !== 'sleep') return done;
      return { ...done, sleepMs: done.sleepMs + t - Math.max(cur.start, midnightBefore(t)) };
    },
    issue: () => saveError && `can't save state: ${saveError}`,
  };
}

export function createCatServer({ cat, now = Date.now, log = console.log }) {
  // Planning runs every second and on every request. If it ever throws, the server keeps
  // going (a crash would only restart into the same state and crash again): the page keeps
  // the plan it has, and /health says the cat has stopped planning.
  let lastTick = now(), tickError = null;
  const tick = () => {
    try { cat.advance(); lastTick = now(); tickError = null; }
    catch (e) { if (!tickError) log(`the cat couldn't plan: ${e.stack || e.message}`); tickError = e.message; }
  };
  const timer = setInterval(tick, 1000);
  timer.unref?.();

  // Anyone may read the cat (it's public, read-only and holds nothing private), but not too
  // fast: about 5 requests a second from one visitor, so one can't crowd out the rest (a page
  // asks every 30 seconds or so), and 40 in all. Counts are kept for the current second only.
  let windowStart = 0, inWindow = 0, byVisitor = new Map();
  const limited = (req) => {
    const t = now();
    if (t - windowStart > 1000) { windowStart = t; inWindow = 0; byVisitor = new Map(); }
    const who = visitor(req), n = (byVisitor.get(who) || 0) + 1;
    byVisitor.set(who, n);
    if (n > 5) return true;      // refused before counting toward the shared 40, so a greedy
    return ++inWindow > 40;      // visitor's extra requests can't lock everyone else out
  };

  const server = createServer((req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      res.end(body);
    };
    // A request line that isn't a URL (e.g. "GET http://[") gets a 400, not an uncaught error.
    const path = URL.parse(req.url, 'http://x')?.pathname;
    if (path == null) return send(400, 'text/plain', 'bad request');
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'GET only');
    if (path === '/health') {
      if (now() - lastTick > 5000) return send(200, 'text/plain', `issues: the cat has stopped planning${tickError ? ` (${tickError})` : ''}`);
      const issue = cat.issue();
      return send(200, 'text/plain', issue ? `issues: ${issue}` : 'ok');
    }
    if (path === '/v1/cat') {
      if (limited(req)) return send(429, 'text/plain', 'too many requests');
      tick();
      const t = now();
      const acts = cat.acts().filter((a) => a.end > t).slice(0, SEND)
        .map(({ needs, ...a }, i) => (i === 0 ? { ...a, needs } : a));
      return send(200, 'application/json', JSON.stringify({ now: t, tz: -new Date(t).getTimezoneOffset(), summer: summerShift(t), acts, today: cat.today() }));
    }
    send(404, 'text/plain', 'not found');
  });
  server.on('close', () => clearInterval(timer));
  return server;
}

if (import.meta.main) {
  const home = process.env.MEOWMEOW_HOME || join(homedir(), '.meowmeow');
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const port = Number(process.env.PORT || 8795);
  const cat = createCat({ file: join(home, 'state.json') });
  createCatServer({ cat }).listen(port, '127.0.0.1', () => console.log(`meowmeow on http://127.0.0.1:${port}, state in ${home}`));
}
