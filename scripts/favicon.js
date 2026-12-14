// scripts/favicon.js: writes favicon.svg (the tab icon) and apple-touch-icon.png (an iPhone's Home
// Screen icon), the cat's head drawn from the same sprite the page uses.
// Run it again after changing the head or the coat:  node scripts/favicon.js

import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { POSES, COAT, drawPose } from '../sprites.js';

const all = [];
drawPose((x, y, c) => all.push([x, y, c]), POSES.sit, 40, 40, 1, COAT);
// The head only: its 13 rows sit at the top of the sitting pose.
const top = Math.min(...all.map((r) => r[1]));
const rects = all.filter((r) => r[1] < top + 13);
const xs = rects.map((r) => r[0]), ys = rects.map((r) => r[1]);
const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);

const w = maxX - minX + 1, h = maxY - minY + 1, size = Math.max(w, h);
const ox = Math.floor((size - w) / 2) - minX, oy = Math.floor((size - h) / 2) - minY;
const body = rects.map(([x, y, c]) => `<rect x="${x + ox}" y="${y + oy}" width="1" height="1" fill="${c}"/>`).join('');
writeFileSync(new URL('../favicon.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${body}</svg>\n`);
console.log(`favicon.svg: ${rects.length} pixels, ${size}×${size}`);

// The Home Screen icon: 180 × 180, the head at 7 device pixels a pixel, on the page's warm
// background (iOS fills a transparent icon with black). Written as a PNG by hand: rows of RGB.
const S = 180, scale = 7, pad = Math.floor((S - size * scale) / 2);
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const px = Array.from({ length: S * S }, () => rgb('#efe6d8'));
for (const [x, y, c] of rects) for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
  px[(pad + (y + oy) * scale + dy) * S + pad + (x + ox) * scale + dx] = rgb(c);
}
const raw = Buffer.alloc(S * (1 + S * 3));
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) px[y * S + x].forEach((v, i) => { raw[y * (1 + S * 3) + 1 + x * 3 + i] = v; });
const chunk = (type, data) => {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])));
  return Buffer.concat([head, data, crc]);
};
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 2;   // 8-bit RGB
writeFileSync(new URL('../apple-touch-icon.png', import.meta.url), Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]));
console.log(`apple-touch-icon.png: ${S}×${S}`);
