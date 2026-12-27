/* Step 1 of training: lists every candidate line in the made-up screenshots and whether it is text.
 * node tools/train/collect.js <folder> <out.json> [from] [to] */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const readPng = require('../../tests/png.js');
const HC = require('../../js/core/color.js');
require('../../js/core/textfinder.js');
const [dir, out, from = 0, to = 1e9] = process.argv.slice(2);
const rows = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort().slice(+from, +to)) {
  const t = JSON.parse(fs.readFileSync(path.join(dir, f)));
  const truth = t.text.map((g) => ({ ...g, x: g.box[0], y: g.box[1], w: g.box[2], h: g.box[3] }));
  for (const c of HC.textFinder.candidates(readPng(path.join(dir, t.image)))) {
    let iou = 0, best = null, covered = 0;
    for (const g of truth) {
      const i = Math.max(0, Math.min(c.box.x + c.box.w, g.x + g.w) - Math.max(c.box.x, g.x)) * Math.max(0, Math.min(c.box.y + c.box.h, g.y + g.h) - Math.max(c.box.y, g.y));
      covered += i / (c.box.w * c.box.h);
      const v = i / (c.box.w * c.box.h + g.w * g.h - i);
      if (v > iou) { iou = v; best = g; }
    }
    // Text = covers the words well and measured the letters right. In between = left out.
    const err = best ? Math.abs(c.letter - best.letter_height) / Math.max(1, best.letter_height * 0.1) : 9;
    const heightOk = best && c.box.h < best.h * 1.35 + 2;
    let y = -1;
    if (iou > 0.45 && err <= 1.2) y = 1;
    else if (covered > 0.75 && heightOk && err <= 1.2) y = c.parts >= 3 ? 1 : -1;
    else if (covered < 0.3 || iou < 0.2) y = 0;
    else if (err > 2.2) y = 0;
    if (best && best.contrast < 1.6 && y === 1) y = -1;
    if (y >= 0) rows.push([f, y, ...c.features.map((v) => +(+v).toFixed(4))]);
  }
}
fs.writeFileSync(out, JSON.stringify(rows));
console.log(out, rows.length, 'lines,', rows.filter((r) => r[1]).length, 'are text');
