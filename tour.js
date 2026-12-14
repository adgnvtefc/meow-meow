// tour.js: a made-up run through everything the cat can do, for reviewing the art and
// animation without waiting for the real cat. Open the page with ?tour to see it.
// It builds acts in the same shape the server sends, and loops.

import { FLOOR, WALK, SPOTS, TOY, PLAY_MS, jumpMs, stretchDir } from './world.js';
import { BIRD } from './room.js';

export function tourActs(start, { birds = true } = {}) {   // birds: whether birds fly (by day)
  const acts = [];
  // It ends as it starts (on the rug facing right, the ball at home, the bowl at 0.79), so it loops
  // without a jump.
  let t = start, x = SPOTS.rug.x, y = FLOOR, dir = 1, toy = TOY.home, food = 0.79;
  const add = (kind, ms, to = { x, y }, extra = {}) => {
    const d = to.x === x ? dir : to.x > x ? 1 : -1;
    acts.push({ kind, start: t, end: t + ms, x0: x, y0: y, x1: to.x, y1: to.y, dir: extra.dir ?? d, seed: extra.seed ?? acts.length * 7919, spot: extra.spot ?? null, toy: extra.toy ?? toy, toy0: extra.toy0, food: extra.food ?? food, food0: extra.food0 });
    t += ms; x = to.x; y = to.y; dir = extra.dir ?? d; toy = extra.toy ?? toy; food = extra.food ?? food;
  };
  const play = (rollTo, d = 1) => add('play', PLAY_MS, { x: toy - 4 * d, y: FLOOR }, { dir: d, toy0: toy, toy: rollTo });
  const walkTo = (tx, kind = 'walk') => { if (tx !== x) add(kind, Math.abs(tx - x) / (kind === 'run' ? WALK.runSpeed : WALK.speed) * 1000, { x: tx, y: FLOOR }); };
  const jumpUp = (name, at = SPOTS[name].x) => {
    const s = SPOTS[name], from = at - 14;
    walkTo(from);
    add('jump', jumpMs(s.y - FLOOR), { x: at, y: s.y }, { spot: name });
  };
  const jumpDown = () => add('jump', jumpMs(FLOOR - y), { x: x + 14, y: FLOOR });

  add('sit', 1500);
  // The ball: batted against the bowls, hooked back out past the cat, chased and batted on.
  play(TOY.maxX); walkTo(TOY.maxX - 14); play(74); walkTo(88); play(50, -1); walkTo(SPOTS.rug.x); add('sit', 1500);
  walkTo(SPOTS.food.x); add('eat', 4000, undefined, { dir: 1, spot: 'food', seed: 3, food0: food, food: 0.05 });   // seed 3: it meows
  walkTo(SPOTS.water.x); add('drink', 3000, undefined, { dir: 1, spot: 'water' });
  // Into the cardboard box, a loaf and a nap facing out, and back out the way it came.
  jumpUp('box'); add('loaf', 4000, undefined, { spot: 'box', dir: -1 }); add('sleep', 4000, undefined, { spot: 'box', dir: -1 });
  add('jump', jumpMs(FLOOR - y), { x: x - 14, y: FLOOR }, { dir: -1 });
  add('groom', 5000);
  walkTo(SPOTS.post.x); add('scratch', 3000, undefined, { dir: 1, spot: 'post' });
  jumpUp('tree'); add('loaf', 6000, undefined, { spot: 'tree', seed: 1 }); jumpDown();   // seed 1: a slow blink, and it purrs
  // On the sill it watches until the next bird has crossed, chattering at it: 7 s if one is due,
  // longer if not (and just 7 s when no birds fly, at night). Seed 2: an even seed is one that chatters.
  jumpUp('sill');
  const sinceBird = t % BIRD.every, nextBird = t - sinceBird + (sinceBird <= 1000 ? 0 : BIRD.every);
  add('watch', birds ? Math.max(7000, nextBird + BIRD.crossing + 500 - t) : 7000, undefined, { spot: 'sill', seed: 2 }); jumpDown();
  walkTo(WALK.maxX, 'run'); walkTo(60, 'run');
  add('spin', 3000);
  add('stretch', 2600); add('yawn', 2400);
  walkTo(SPOTS.bed.x); add('sleep', 6000, undefined, { spot: 'bed', dir: 1, seed: 4 });   // seed 4: an ear twitches
  add('stretch', 2600, undefined, { dir: stretchDir(x, dir) });   // by the wall, facing away from it
  walkTo(SPOTS.sunbeam.x); add('sleep', 5000, undefined, { spot: 'sunbeam', seed: 4 });   // seed 4: an ear twitches
  // On the couch at x 122, where a stretch facing right fits on the seat.
  jumpUp('couch', 122); add('loaf', 4000, undefined, { spot: 'couch' }); add('sleep', 5000, undefined, { spot: 'couch' });
  add('stretch', 2600, undefined, { spot: 'couch' }); jumpDown();
  // The bowl ran out at its first meal: it waits, meowing, until it's filled, then eats.
  walkTo(SPOTS.bowlside.x); add('beg', 9000, undefined, { dir: 1, spot: 'bowlside' });
  food = 1;
  walkTo(SPOTS.food.x); add('eat', 4000, undefined, { dir: 1, spot: 'food', food0: 1, food: 0.79 });
  // Back round the ball and bat it home, then to the rug where it started.
  walkTo(toy - 14); play(TOY.home); walkTo(SPOTS.rug.x);
  return acts;
}
