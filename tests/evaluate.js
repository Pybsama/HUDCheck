/* How good is the text finder? Compares it with screenshots whose text sizes are known.
 * node tests/evaluate.js <folder> --stage=final
 * Extra: --every=5 (only every 5th), --miss=20, --off=20, --fp=20 (list mistakes), --workers=5 */
'use strict';
const fs = require('node:fs'), path = require('node:path');
const readPng = require('./png.js');
const HC = require('../js/core/color.js');
require('../js/core/textfinder.js');
if (fs.existsSync(path.join(__dirname, '../js/core/text-model.js'))) require('../js/core/text-model.js');

const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads');
const dir = process.argv[2];
const opt = Object.fromEntries(process.argv.slice(3).map((a) => a.replace(/^--/, '').split('=')));
const allFiles = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().filter((_, i) => i % +(opt.every || 1) === 0).slice(+(opt.from || 0), +(opt.to || 1e9));
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

if (!isMainThread) {
const rows = [];
let ms = 0, cands = 0;
for (const f of workerData) {
  const t = JSON.parse(fs.readFileSync(path.join(dir, f)));
  const img = readPng(path.join(dir, t.image));
  const t0 = performance.now();
  const found = opt.stage === 'final' ? HC.textFinder.find(img, opt.cut ? +opt.cut : undefined) : HC.textFinder.candidates(img);
  ms += performance.now() - t0;
  cands += found.length;
  const truth = t.text.map((g) => ({ ...g, b: { x: g.box[0], y: g.box[1], w: g.box[2], h: g.box[3] } }));
  for (const d of found) {
    d.best = null; d.ov = 0;
    for (const g of truth) {
      const i = inter(d.box, g.b), iou = i / (d.box.w * d.box.h + g.b.w * g.b.h - i);
      if (iou > d.ov) { d.ov = iou; d.best = g; }
    }
  }
  for (const g of truth) {
    const m = found.filter((d) => d.best === g && inter(d.box, g.b) > 0.4 * g.b.w * g.b.h && d.ov > 0.3);
    m.sort((a, b) => (b.score || b.ov) - (a.score || a.ov));
    rows.push({ g, d: m[0], file: f, kind: t.kind });
  }
  rows.falsePos = (rows.falsePos || []).concat(found.filter((d) => {
    const cov = truth.reduce((s, g) => s + inter(d.box, { x: g.b.x - 4, y: g.b.y - 4, w: g.b.w + 8, h: g.b.h + 8 }), 0) / (d.box.w * d.box.h);
    return cov < 0.3;
  }).map((d) => ({ d, file: f, kind: t.kind })));
}
  parentPort.postMessage({ rows, falsePos: rows.falsePos || [], ms, cands });
} else {
  const N = Math.min(+(opt.workers || 5), allFiles.length);
  Promise.all(Array.from({ length: N }, (_, k) => new Promise((ok, no) => {
    new Worker(__filename, { argv: process.argv.slice(2), workerData: allFiles.filter((_, i) => i % N === k) }).on('message', ok).on('error', no);
  }))).then((parts) => {
    const rows = parts.flatMap((p) => p.rows);
    rows.falsePos = parts.flatMap((p) => p.falsePos);
    report(rows, allFiles, parts.reduce((s, p) => s + p.ms, 0), parts.reduce((s, p) => s + p.cands, 0));
  });
}

function report(rows, files, ms, cands) {
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(0) + '%' : '-');
const seen = rows.filter((r) => r.g.contrast >= 1.6);
console.log(`${files.length} screenshots, ${(ms / files.length).toFixed(0)} ms each, ${(cands / files.length).toFixed(1)} lines reported each`);
console.log('height px   texts  found  size within 1px or 10%');
for (const [a, b] of [[0, 6], [6, 8], [8, 10], [10, 14], [14, 20], [20, 40], [40, 99]]) {
  const r = seen.filter((x) => x.g.letter_height >= a && x.g.letter_height < b), ok = r.filter((x) => x.d);
  const good = ok.filter((x) => Math.abs(x.d.letter - x.g.letter_height) <= Math.max(1, x.g.letter_height * 0.1));
  console.log(`${String(a).padStart(3)}-${String(b).padEnd(5)} ${String(r.length).padStart(6)}  ${pct(ok.length, r.length).padStart(5)}  ${pct(good.length, ok.length)}`);
}
const ok = seen.filter((r) => r.d);
console.log(`all readable: found ${pct(ok.length, seen.length)} of ${seen.length}; false alarms per screenshot: ${(rows.falsePos.length / files.length).toFixed(2)}`);
const sized = ok.filter((x) => Math.abs(x.d.letter - x.g.letter_height) <= Math.max(1, x.g.letter_height * 0.1)).length;
console.log(`letter height within 1 px or 10%: ${pct(sized, ok.length)}`);
const by = {};
for (const r of seen) { const k = r.kind + (r.g.on_panel ? '/panel' : r.g.outline ? '/outline' : '/bare'); (by[k] = by[k] || [0, 0])[1]++; if (r.d) by[k][0]++; }
console.log(Object.entries(by).sort().map(([k, v]) => `${k} ${pct(v[0], v[1])}`).join('  '));
if (opt.stage === 'final') {
  const kindOf = (r) => (r.g.on_panel ? 'panel' : r.g.outline ? 'outline' : 'bare') + (r.g.letter_height < 10 ? ' small' : '');
  const cc = {};
  for (const r of ok) { const v = HC.color.contrast(r.d.fg, r.d.bg) / r.g.contrast, k = kindOf(r); (cc[k] = cc[k] || [0, 0])[1]++; if (v > 0.75 && v < 1.33) cc[k][0]++; }
  console.log('contrast right: ' + Object.entries(cc).sort().map(([k, v]) => `${k} ${pct(v[0], v[1])}`).join('  '));
  const verdict = ok.filter((r) => (HC.color.contrast(r.d.fg, r.d.bg) < 3) === (r.g.contrast < 3)).length;
  console.log(`agrees with truth on "below 3 to 1": ${pct(verdict, ok.length)}`);
  const low = (v, h) => v < (h / 1080 >= 36 / 1.28 / 1080 ? 3 : 4.5);
  const same = (list) => pct(list.filter((r) => low(HC.color.contrast(r.d.fg, r.d.bg), r.d.letter) === low(r.g.contrast, r.g.letter_height)).length, list.length);
  console.log(`agrees with truth on "contrast too low": ${same(ok)} (outlined text ${same(ok.filter((r) => r.g.outline && !r.g.on_panel))})`);
  const c = ok.map((r) => HC.color.contrast(r.d.fg, r.d.bg) / r.g.contrast);
  console.log(`contrast within 25% of truth: ${pct(c.filter((v) => v > 0.75 && v < 1.33).length, c.length)}`);
}
if (opt.miss) for (const r of seen.filter((x) => !x.d).slice(0, +opt.miss)) console.log('MISS', r.file, r.kind, JSON.stringify(r.g.text), 'h', r.g.letter_height, 'c', r.g.contrast, r.g.font, 'out', r.g.outline, r.g.on_panel ? 'panel' : '', r.g.box.join(','));
if (opt.off) for (const r of ok.filter((x) => Math.abs(x.d.letter - x.g.letter_height) > Math.max(1, x.g.letter_height * 0.1)).slice(0, +opt.off)) console.log('SIZE', r.file, JSON.stringify(r.g.text), r.g.font, 'true', r.g.letter_height, 'got', r.d.letter, 'box', JSON.stringify(r.d.box), r.g.box.join(','), 'out', r.g.outline);
if (opt.fp) for (const r of rows.falsePos.slice(0, +opt.fp)) console.log('FALSE', r.file, r.kind, JSON.stringify(r.d.box), 'h', r.d.letter, 'parts', r.d.parts, 'score', (r.d.score || 0).toFixed(2));
}
