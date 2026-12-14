// sprites.js: the cat, as pixel art written in strings. One character is one pixel:
//   k outline   b fur   d stripes   w white   e eyes   h eye shine   p pink   m mouth   . see-through
//
// A pose is a list of parts (a part is a picture and where it goes in the pose).
// Every pose has an anchor: `ax` is the column under the middle of the cat's head and
// `h` is the pose's height, so the cat's feet are on row h-1. Keeping the head's middle as
// the anchor in every pose means the head stays put when the cat changes pose.
// Poses face right; the page mirrors them to face left.

export const COAT = { k: '#33363d', b: '#9ba1aa', d: '#767c86', w: '#f6f6f4', e: '#1d1f24', h: '#ffffff', p: '#f0a3ad', m: '#5b3440' };

// ---------- heads (22 × 13, front-facing) ----------

const HEAD = [
  '..kk..............kk..',
  '.kbbk............kbbk.',
  '.kbpbk..........kbpbk.',
  '.kbppbkkkkkkkkkkbppbk.',
  '.kbbbbbbbbddbbbbbbbbk.',
  'kbbbbbbbbbddbbbbbbbbbk',
  'kbbbbbbbbbbbbbbbbbbbbk',
  'kbbbheebbbbbbbbbbheebk',
  'kddbeeebbbbbbbbbbeeedk',
  'kbbbbbbbwwppwwbbbbbbbk',
  '.kbbbbbwwwwwwwwbbbbbk.',
  '..kkbbbbwwwwwwbbbbkk..',
  '....kkkkkkkkkkkkkk....',
];
// Swap some rows of HEAD for others: { row: 'new row' }.
const headWith = (rows) => HEAD.map((r, i) => rows[i] ?? r);

const HEAD_BLINK = headWith({
  7: 'kbbbbbbbbbbbbbbbbbbbbk',
  8: 'kddbkkkbbbbbbbbbbkkkdk',
});
const HEAD_DREAM = headWith({     // asleep, one ear flicking flat for a moment
  0: '..kk..................',
  1: '.kbbk.............kk..',
  2: '.kbpbk...........kbbk.',
  3: '.kbppbkkkkkkkkkkkbpbk.',
  7: 'kbbbbbbbbbbbbbbbbbbbbk',
  8: 'kddbkkkbbbbbbbbbbkkkdk',
});
const HEAD_HAPPY = headWith({     // eyes closed in a smile: grooming, eating
  7: 'kbbbbkkbbbbbbbbbbkkbbk',
  8: 'kddbkbbkbbbbbbbbkbbkdk',
});
const HEAD_LICK = headWith({      // happy eyes, tongue out
  7: 'kbbbbkkbbbbbbbbbbkkbbk',
  8: 'kddbkbbkbbbbbbbbkbbkdk',
  10: '.kbbbbbwwwmmwwwbbbbbk.',
  11: '..kkbbbbwwppwwbbbbkk..',
  12: '....kkkkkkppkkkkkk....',
});
const HEAD_YAWN = headWith({
  7: 'kbbbbbbbbbbbbbbbbbbbbk',
  8: 'kddbkkkbbbbbbbbbbkkkdk',
  9: 'kbbbbbbbwmmmmwbbbbbbbk',
  10: '.kbbbbbwmmmmmmwbbbbbk.',
  11: '..kkbbbwmppppmwbbbkk..',
  12: '....kkkkkkkkkkkkkk....',
});
const HEAD_BACK = [
  '..kk..............kk..',
  '.kbbk............kbbk.',
  '.kbbbk..........kbbbk.',
  '.kbbbbkkkkkkkkkkbbbbk.',
  '.kbbbbbbbbddbbbbbbbbk.',
  'kbbbbbbbbbddbbbbbbbbbk',
  'kbbbbbbbbbbbbbbbbbbbbk',
  'kbbbbbbbbbddbbbbbbbbbk',
  'kddbbbbbbbbbbbbbbbbddk',
  'kbbbbbbbbbddbbbbbbbbbk',
  '.kbbbbbbbbbbbbbbbbbbk.',
  '..kkbbbbbbbbbbbbbbkk..',
  '....kkkkkkkkkkkkkk....',
];
const HEAD_BACK_TWITCH = [   // one ear flicks
  '..................kk..',
  '..kk.............kbbk.',
  '.kbbkk..........kbbbk.',
  '.kbbbbkkkkkkkkkkbbbbk.',
].concat(HEAD_BACK.slice(4));

// ---------- sitting, front-facing (22 wide), tail to the left once mirrored ----------

const SIT_BODY = [
  '.....kbbbbwwbbbbk.....',
  '....kbbbbbwwbbbbbk....',
  '....kbbbbbwwbbbbbk....',
  '...kbbbbbbwwbbbbbbk...',
  '...kbbbbbbbbbbbbbbk...',
  '...kbbbkbbbbbbkbbbk...',
  '...kbbbkbbbbbbkbbbk...',
  '...kbwwkbwwwwbkwwbk...',
  '....kkkkkkkkkkkkkk....',
];
// Tails for sitting, drawn beside the body's right edge (before mirroring).
const SIT_TAILS = [
  ['...kk', '..kbk', '..kbk', '.kbbk', 'kbbk.', 'kkk..', '.....', '.....'],
  ['.....', '...kk', '..kbk', '..kbk', '.kbk.', 'kbbk.', 'kkk..', '.....'],
  ['.....', '.....', '.....', '.....', '...kk', 'kkkbk', 'kbbk.', '.....'],
];
const SIT_BACK_BODY = [
  '.....kbbbbbbbbbbk.....',
  '....kbbbbbbbbbbbbk....',
  '....kddbbbbbbbbddk....',
  '...kbbbbbbbbbbbbbbk...',
  '...kddbbbbbbbbbbddk...',
  '...kbbbbbbbbbbbbbbk...',
  '...kbbbbbbbbbbbbbbk...',
  '...kbbbbbbbbbbbbbbk...',
  '....kkkkkkkkkkkkkk....',
];
// From behind, on the sill: the tail hangs over the edge and swings.
const TAIL_HANG = [
  ['kbk', 'kbk', 'kbk', 'kbk', 'kbk', 'kbk.', '.kbk', '..k.'],
  ['kbk', 'kbk', 'kbk', 'kbk', 'kbk', '.kbk', '.kbk', '.kk.'],
  ['kbk', 'kbk', 'kbk', 'kbk', 'kbk', 'kbk', 'kbk', '.k.'],
  ['.kbk', '.kbk', '.kbk', '.kbk', '.kbk', 'kbk.', 'kbk.', '.k..'],
];
// A paw (4 × 4), for grooming.
const PAW = ['.kk.', 'kwwk', 'kwwk', '.kk.'];

// ---------- standing, side view (20 wide), facing right ----------

const STAND_BODY = [
  '.kk.................',
  'kbbk................',
  'kbbk................',
  '.kbbk.kkkkkkkkkkkk..',
  '.kbbkkbbbdbbbdbbbbk.',
  '..kbbbbbbdbbbdbbbbk.',
  '...kbbbbbbbbbbbbbbk.',
  '...kbbbbwwwwwwwbbbk.',
];
const LEGS = {
  stand: ['...kbbkddkkkkddkbbk.', '...kbbkddk..kddkbbk.', '...kwwkddk..kddkwwk.', '...kkkkkkk..kkkkkkk.'],
  out:   ['...kbbkddkkkkddkbbk.', '..kbbk.kddkkddk.kbbk', '..kwwk.kddkkddk.kwwk', '..kkkk.kkkkkkkk.kkkk'],
  in:    ['...kbbkddkkkkddkbbk.', '....kbbkdk..kdkbbk..', '....kwwkdk..kdkwwk..', '....kkkkkk..kkkkkk..'],
  crouch: ['...kwwkddkkkkddkwwk.', '...kkkkkkk..kkkkkkk.'],
  leap:  ['..kbbkddkkkkddkbbk..', '.kbbk..........kbbk.', 'kwwk............kwwk', 'kkk..............kkk'],
  // Kneading: the front paws take turns pressing down.
  kneadA: ['...kbbkddkkkkddkbbk.', '...kbbkddk..kddkwwk.', '...kwwkddk..kddkkkk.', '...kkkkkkk..kkkk....'],
  kneadB: ['...kbbkddkkkkddkbbk.', '...kbbkddk..kddkbbk.', '...kwwkddk..kkkkwwk.', '...kkkkkkk....kkkkk.'],
};
const stand = (legs) => STAND_BODY.concat(LEGS[legs]);

// ---------- lying down ----------

const LOAF_BODY = [
  '......kkkkkk..................',
  '....kkbbdbbbkk................',
  '...kbbbbdbbbbbk...............',
  '..kbbbbbbbbbbbbk..............',
  '.kbbbbbbbbbbbbbbbbbbbbbbbbbk..',
  '.kbbbbbbbbbbbbbbbbbbbbbbbbbbk.',
  'kkbbbbbbbbbbbbbbwwwbbwwwbbbbk.',
  'kbkkkkkkkkkkkkkkkkkkkkkkkkkkk.',
  '.kkkkk........................',
];

// Stretched out flat on its side, belly to the sun.
const SPRAWL_BODY = [
  '.....kkkkkkkkkkkkkkkk...........',
  '...kkbbbdbbbdbbbdbbbbkk.........',
  '..kbbbbbdbbbdbbbdbbbbbbk........',
  '.kbbbbbbbbbbbbbbbbbbbbbbk.......',
  'kbbbbbwwwwwwwwwwwwwbbbbbk.......',
  'kbbbbwwwwwwwwwwwwwwwbbbk........',
  '.kkkkkkkkkkkkkkkkkkkkkkk........',
];
const SPRAWL_TAIL = ['.kkkkkk', 'kbbbbbb', '.kkkkkk'];
const SPRAWL_ARMS = ['kkkkkkkkkkkkkk', 'kbbbbbbbbbbwwk', 'kkkkkkkkkkkkk.'];

// ---------- stretching (downward dog) ----------

const STRETCH_BODY = [
  '.kk.....................',
  'kbbk....................',
  'kbbk..kkkkkk............',
  '.kbbkkbbbbbbkkk.........',
  '..kbbbbbdbbbbbbkk.......',
  '..kbbbbbdbbbdbbbbkk.....',
  '..kbbbbbbbbbdbbbbbbkk...',
  '..kbbbbbbbbbbbbbdbbbbkk.',
  '..kbbbbbbbbbbbbbdbbbbbbk',
  '...kbbbkkbbbbbbbbbbbbbbk',
  '...kbbbk.kkkkbbbbbbbbbbk',
  '...kbbbk.....kkkkbbbbbbk',
  '...kbbbk.........kkkkkk.',
  '...kbbbk................',
  '...kbbbk................',
  '...kwwwk................',
  '...kkkkk................',
];
const STRETCH_ARMS = [
  'kkkkkkkkkkkkkkkkk..',
  'kbbbbbbbbbbbbbbwwk.',
  'kbbbbbbbbbbbbbbwwk.',
  'kkkkkkkkkkkkkkkkk..',
];

// ---------- standing up to scratch the post ----------

const UPRIGHT_BODY = [
  '....kbbbbbbbbbbk......',
  '...kbbbbwwwwbbbbk.....',
  '...kbbbbwwwwbbbbk.....',
  '...kbbbbbwwbbbbbk.....',
  '...kbbbbbbbbbbbbk.....',
  '...kbbbbbbbbbbbbk.....',
  '...kbbbbbbbbbbbbk.....',
  '..kbbbbbbbbbbbbbk.....',
  '..kbbbbbbbbbbbbbk.....',
  '.kkbbbbkbbbbkbbbk.....',
  'kbbkwwkkkwwkkkkk......',
  '.kkkkkkkkkkkkkk.......',
];
const ARM = ['kkkkkk.', 'kbbbbwk', 'kkkkkk.'];

// ---------- poses ----------
// part(rows, x, y): a picture at (x, y) in the pose. flip: mirror the picture itself.
const part = (rows, x, y, flip = false) => ({ rows, x, y, flip });

const sit = (head, tail = 0, extra = []) => ({
  ax: 19, h: 22,
  parts: [part(SIT_TAILS[tail], 7, 15, true), part(SIT_BODY, 8, 13), part(head, 8, 0), ...extra],
});
const walk = (legs, headY = 0, head = HEAD, bodyY = 10) => ({
  ax: 19, h: 22, parts: [part(stand(legs), 0, bodyY), part(head, 8, headY)],
});
const loaf = (head, headY = 0) => ({
  ax: 19, h: 17, parts: [part(LOAF_BODY, 0, 8), part(head, 8, headY)],
});
const back = (head, tail) => ({
  ax: 19, h: 22,
  parts: [part(SIT_BACK_BODY, 8, 13), part(head, 8, 0), ...(tail == null ? [] : [part(TAIL_HANG[tail], 18, 22)])],
});
const upright = (a, b) => ({
  ax: 11, h: 23,
  parts: [part(UPRIGHT_BODY, 2, 11), part(ARM, 16, a), part(HEAD, 0, 0), part(ARM, 16, b)],
});
const eat = (head, headY) => ({
  ax: 19, h: 22, parts: [part(stand('stand'), 0, 10), part(head, 10, headY)],
});

export const POSES = {
  sit: sit(HEAD), sitBlink: sit(HEAD_BLINK), sitTail1: sit(HEAD, 1), sitTail2: sit(HEAD, 2),
  yawn: sit(HEAD_YAWN, 2),
  groomLick: sit(HEAD_LICK, 2, [part(PAW, 20, 10)]),
  groomPaw: sit(HEAD_HAPPY, 2, [part(PAW, 20, 8)]),
  groomWash1: sit(HEAD_HAPPY, 2, [part(PAW, 10, 5)]),
  groomWash2: sit(HEAD_HAPPY, 2, [part(PAW, 11, 3)]),
  walk0: walk('stand'), walk1: walk('out', 1), walk2: walk('stand'), walk3: walk('in', 1),
  walkBlink: walk('stand', 0, HEAD_BLINK),
  run0: walk('out', 0, HEAD, 9), run1: walk('in', 1, HEAD, 10),
  crouch: { ax: 19, h: 22, parts: [part(STAND_BODY.concat(LEGS.crouch), 0, 12), part(HEAD, 8, 3)] },
  leap: walk('leap', 0),
  loaf: loaf(HEAD, 0), loafBlink: loaf(HEAD_BLINK, 0), loafHappy: loaf(HEAD_HAPPY, 0),
  sleep0: loaf(HEAD_BLINK, 3), sleep1: loaf(HEAD_BLINK, 4),
  sleepTwitch0: loaf(HEAD_DREAM, 3), sleepTwitch1: loaf(HEAD_DREAM, 4),
  knead0: walk('kneadA', 1, HEAD_HAPPY), knead1: walk('kneadB', 0, HEAD_HAPPY),
  sprawl0: { ax: 34, h: 17, parts: [part(SPRAWL_TAIL, 0, 13), part(SPRAWL_BODY, 5, 10), part(SPRAWL_ARMS, 34, 14), part(HEAD_BLINK, 23, 4)] },
  sprawl1: { ax: 34, h: 17, parts: [part(SPRAWL_TAIL, 0, 13), part(SPRAWL_BODY, 5, 10), part(SPRAWL_ARMS, 34, 14), part(HEAD_BLINK, 23, 3)] },
  sprawlTwitch0: { ax: 34, h: 17, parts: [part(SPRAWL_TAIL, 0, 13), part(SPRAWL_BODY, 5, 10), part(SPRAWL_ARMS, 34, 14), part(HEAD_DREAM, 23, 4)] },
  sprawlTwitch1: { ax: 34, h: 17, parts: [part(SPRAWL_TAIL, 0, 13), part(SPRAWL_BODY, 5, 10), part(SPRAWL_ARMS, 34, 14), part(HEAD_DREAM, 23, 3)] },
  stretch: { ax: 27, h: 17, parts: [part(STRETCH_BODY, 0, 0), part(STRETCH_ARMS, 22, 13), part(HEAD_BLINK, 16, 4)] },
  scratch0: upright(10, 15), scratch1: upright(13, 11),
  eat0: eat(HEAD_HAPPY, 7), eat1: eat(HEAD_HAPPY, 8),
  drink0: eat(HEAD_LICK, 7), drink1: eat(HEAD_HAPPY, 8),
  back: back(HEAD_BACK), backTwitch: back(HEAD_BACK_TWITCH),
  watch0: back(HEAD_BACK, 0), watch1: back(HEAD_BACK, 1), watch2: back(HEAD_BACK, 2), watch3: back(HEAD_BACK, 3),
  watchTwitch: back(HEAD_BACK_TWITCH, 1),
};

// ---------- speech bubbles ----------

// A tiny pixel font, just the letters the cat says.
const FONT = {
  m: ['xxxx.', 'x.x.x', 'x.x.x', 'x.x.x', 'x.x.x'],
  e: ['xxx', 'x.x', 'xxx', 'x..', 'xxx'],
  o: ['xxx', 'x.x', 'x.x', 'x.x', 'xxx'],
  w: ['x...x', 'x...x', 'x.x.x', 'x.x.x', '.x.x.'],
  k: ['x..', 'x.x', 'xx.', 'x.x', 'x.x'],
  p: ['xxx', 'x.x', 'xxx', 'x..', 'x..'],
  r: ['xx.', 'x.x', 'xx.', 'x.x', 'x.x'],
  ' ': ['..', '..', '..', '..', '..'],
};

// A speech bubble with its tail's tip at (x, y), opening up and toward dir (1 right, -1 left),
// kept inside a room `roomW` wide.
export function drawBubble(set, text, x, y, dir = 1, roomW = 160) {
  const glyphs = [...text].map((c) => FONT[c]);
  const textW = glyphs.reduce((w, g) => w + g[0].length + 1, -1);
  const w = textW + 6, h = 11;
  let left = dir > 0 ? x - 2 : x - w + 3;
  left = Math.max(1, Math.min(roomW - w - 1, left));
  const top = Math.max(1, y - h - 2);
  const ink = '#33363d', paper = '#ffffff';
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const corner = (i === 0 || i === w - 1) && (j === 0 || j === h - 1);
    if (corner) continue;
    const edge = i === 0 || i === w - 1 || j === 0 || j === h - 1;
    set(left + i, top + j, edge ? ink : paper);
  }
  // The tail: a small V pointing down at the cat.
  const tx = Math.max(left + 2, Math.min(left + w - 3, x));
  set(tx, top + h - 1, paper);
  set(tx - 1, top + h, ink); set(tx, top + h, paper); set(tx + 1, top + h, ink);
  set(tx, top + h + 1, ink);
  let cx = left + 3;
  for (const g of glyphs) {
    g.forEach((row, j) => [...row].forEach((c, i) => { if (c === 'x') set(cx + i, top + 3 + j, ink); }));
    cx += g[0].length + 1;
  }
}

// Draw a pose with its anchor at room pixel (x, y) (y = the row below its feet).
// set(x, y, colour) paints one pixel. dir 1 faces right, -1 left.
export function drawPose(set, pose, x, y, dir = 1, coat = COAT) {
  const top = y - pose.h;
  for (const p of pose.parts) {
    p.rows.forEach((row, j) => {
      const w = row.length;
      for (let i = 0; i < w; i++) {
        const ch = row[i];
        if (ch === '.') continue;
        const lx = p.x + (p.flip ? w - 1 - i : i);
        const rx = dir > 0 ? x + lx - pose.ax : x + pose.ax - lx - 1;
        set(rx, top + p.y + j, coat[ch]);
      }
    });
  }
}
