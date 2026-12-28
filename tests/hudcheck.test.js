/* Run with: node --test   (Node 22 or newer, nothing to install) */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs'), vm = require('node:vm');
const HC = require('../js/core/color.js');
for (const f of ['core/text-model', 'core/textfinder', 'core/analyze', 'core/measure-box', 'devices', 'tags', 'checks/text-size', 'checks/contrast', 'checks/color-blindness']) require(`../js/${f}.js`);
const readPng = require('./png.js');
const C = HC.color, device = (id) => HC.devices.find((d) => d.id === id);
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} should be within ${by} of ${b}`);

/** A plain picture with colored boxes: [x, y, w, h, [r, g, b]] */
function picture(width, height, back, boxes) {
  const data = new Uint8ClampedArray(width * height * 4);
  const fill = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) data.set([...c, 255], (y * width + x) * 4); };
  fill(0, 0, width, height, back);
  for (const b of boxes) fill(...b);
  return { width, height, data };
}
const run = (id, ctx) => HC.checks.find((c) => c.id === id).run(ctx);
const text = (letter, fg, bg) => ({ box: { x: 10, y: 10, w: letter * 6, h: letter }, letter, fg, bg });

test('contrast matches known WCAG values', () => {
  assert.equal(C.contrast([0, 0, 0], [255, 255, 255]), 21);
  near(C.contrast([119, 119, 119], [255, 255, 255]), 4.48, 0.01);
});

test('color difference matches the published CIEDE2000 test data', () => {
  near(C.deltaE([50, 2.6772, -79.7751], [50, 0, -82.7485]), 2.0425, 0.0001);
  near(C.deltaE([50, 2.5, 0], [73, 25, -18]), 27.1492, 0.0001);
  near(C.deltaE([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514]), 0.9082, 0.0001);
});

test('color-blind simulation leaves greys alone and does nothing for typical vision', () => {
  for (const v of ['protan', 'deutan', 'tritan']) C.simulate([128, 128, 128], v).forEach((c) => near(c, 128, 2));
  C.simulate([200, 40, 90], 'normal').forEach((c, i) => near(c, [200, 40, 90][i], 1));
});

test('every device has a complete rule and a link to where it comes from', () => {
  for (const d of HC.devices) {
    for (const k of ['id', 'name', 'on', 'width', 'height', 'inches', 'distanceCm', 'minText', 'goodText', 'textRule', 'rule']) assert.ok(d[k], `${d.id} needs ${k}`);
    assert.match(d.source, /^https:\/\//);
    assert.ok(d.goodText >= d.minText);
  }
});

test('an upright screenshot uses the full height of a phone for text checks', () => {
  const phone = device('phone');
  const portrait = { width: 1080, height: 2400, data: new Uint8ClampedArray(1080 * 2400 * 4) };
  const size = (letter) => HC.runChecks(portrait, [text(letter, [255, 255, 255], [0, 0, 0])], phone)
    .filter((f) => f.check === 'text-size').map((f) => f.level);
  assert.deepEqual(size(70), []); // A line about 90 pixels tall.
  assert.deepEqual(size(30), ['problem']);
});

test('only a phone turns to fit a tall picture, without changing the device preset', () => {
  const phone = device('phone');
  const portrait = { width: 1080, height: 2400 };
  assert.equal(HC.scaleOn(portrait, phone), 1);
  assert.equal(HC.scaleOn({ width: 720, height: 1280 }, phone), 1.5);
  assert.equal(HC.scaleOn({ width: 2400, height: 1080 }, phone), 1);
  assert.equal(HC.scaleOn({ width: 1080, height: 1080 }, phone), 1);
  assert.equal(HC.scaleOn(portrait, device('desktop')), 1080 / 2400);
  assert.deepEqual([phone.width, phone.height], [2400, 1080]);
});

test('text size follows the Steam Deck limits', () => {
  const at = (h) => run('text-size', { texts: [text(h, [255, 255, 255], [0, 0, 0])], device: device('steam-deck'), scale: 1 }).map((f) => f.level);
  assert.deepEqual([at(8), at(9), at(11), at(12)], [['problem'], ['warning'], ['warning'], []]);
});

test('contrast: faint text is a problem, borderline text a warning, clear text is fine', () => {
  const at = (grey) => run('contrast', { image: { width: 1920, height: 1080 }, texts: [text(14, [grey, grey, grey], [0, 0, 0])] }).map((f) => f.level);
  assert.deepEqual([at(70), at(110), at(200)], [['problem'], ['warning'], []]);
});

test('color blindness: red and green bars are reported, blue and orange are not', () => {
  const bars = (a, b) => run('color-blindness', { image: picture(640, 360, [30, 30, 34], [[50, 50, 90, 12, a], [300, 50, 60, 12, b]]), texts: [] });
  const found = bars([200, 50, 40], [90, 140, 40]);
  assert.equal(found.length, 1);
  assert.equal(found[0].vision, 'deutan');
  assert.equal(bars([240, 140, 30], [50, 110, 230]).length, 0);
});

test('color blindness: shaded bars count, patchy scenery does not', () => {
  const img = picture(640, 360, [30, 30, 34], []);
  const paint = (x0, y0, w, h, color) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.data.set(color(x, y), ((y0 + y) * 640 + x0 + x) * 4); };
  const shaded = (c) => (x, y) => c.map((v) => v * (1.2 - 0.4 * (y / 14)));
  paint(50, 50, 90, 14, shaded([200, 50, 40]));
  paint(300, 50, 60, 14, shaded([90, 140, 40]));
  assert.equal(run('color-blindness', { image: img, texts: [] }).length, 1);
  // Reddish and greenish patches of ground that blend into the ground around them.
  const ground = picture(640, 360, [112, 88, 50], [[50, 150, 90, 24, [140, 70, 50]], [300, 150, 60, 24, [95, 108, 50]]]);
  assert.equal(run('color-blindness', { image: ground, texts: [] }).length, 0);
});

test('measuring by hand gives the height and colors inside the box', () => {
  const img = picture(200, 100, [20, 30, 40], [[80, 40, 6, 17, [240, 240, 230]]]);
  const m = HC.measureBox(img, { x: 70, y: 30, w: 30, h: 40 });
  assert.deepEqual([m.letter, m.fg, m.bg], [17, [240, 240, 230], [20, 30, 40]]);
  assert.equal(HC.measureBox(img, { x: 5, y: 5, w: 30, h: 30 }), null);
});

test('the example game: finds the planted mistakes and nothing else', () => {
  const img = readPng(path.join(__dirname, 'example.png'));
  const it = HC.findText(img);
  let r = it.next();
  while (!r.done) r = it.next();
  const texts = r.value, deck = HC.runChecks(img, texts, device('steam-deck'));
  assert.equal(texts.length, 9);
  assert.deepEqual(deck.map((f) => `${f.check} ${f.level}`).sort(), ['color-blindness warning', 'contrast warning', 'text-size problem', 'text-size problem']);
  near(texts.find((t) => t.box.x < 80 && t.box.y < 100).letter, 20, 1); // "Health"
});

test('an empty picture has no text', () => {
  const it = HC.findText(picture(640, 360, [40, 60, 80], []));
  let r = it.next();
  while (!r.done) r = it.next();
  assert.equal(r.value.length, 0);
});

test('the page loads every script and check in the project', () => {
  const root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const listed = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  assert.deepEqual([...listed].sort(), walk('js').sort());
  for (const f of listed) new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
  // A link only opens when someone clicks it, so <a> is fine. Everything else would load by itself.
  assert.doesNotMatch(html.replace(/<a\s[^>]*>/g, ''), /src="https?:|href="https?:/, 'the page must not load anything from the internet');
});

// Pixel letters, five dots wide and seven tall, like the fonts in many small games.
const DOTS = { L: '1....1....1....1....1....1....11111', E: '111111....1....1111.1....1....11111', F: '111111....1....1111.1....1....1....', I: '11111..1....1....1....1....1..11111', P: '1111.1...11...11111.1....1....1....', U: '1...11...11...11...11...11...1.111.',
  A: '.111.1...11...1111111...11...11...1', 3: '1111.....1....1.111.....1....11111.', l: '.11....1....1....1....1....1...111.', p: '..........1111.1...11...11111.1....1....1....', y: '..........1...11...11...1.1111....1....1.111.' };
function letters(word, x, y, dot, color) {
  const out = [];
  [...word].forEach((ch, n) => { if (DOTS[ch]) [...DOTS[ch]].forEach((d, i) => { if (d === '1') out.push([x + (n * 6 + (i % 5)) * dot, y + ((i / 5) | 0) * dot, dot, dot, color]); }); });
  return out;
}

test('reads the letters and not their solid drop shadow', () => {
  const boxes = [], planks = [[124, 74, 28], [110, 64, 24], [132, 80, 32]];
  for (let y = 0; y < 200; y += 5) boxes.push([0, y, 480, 5, planks[(y / 5) % 3]]);
  // On light wood the dark shadow is easier to find than the gold letters.
  boxes.push(...letters('FULL LIFE', 63, 73, 3, [14, 8, 5]), ...letters('FULL LIFE', 60, 70, 3, [233, 171, 60]));
  const { texts, findings } = HC.analyze(picture(480, 200, planks[0], boxes), device('steam-deck'));
  assert.ok(texts.length > 0);
  for (const t of texts) { assert.ok(t.fg[0] > 180, `found ${t.fg}, which is the shadow`); near(t.letter, 21, 1); }
  assert.equal(findings.filter((f) => f.check === 'text-size').length, 0);
});

test('keeps a whole letter when one of its strokes is brighter than the rest', () => {
  // The brightness of an L from a real pixel font: a bright stem, dimmer columns beside it, a bright foot.
  const L = [...Array(10).fill([89, 133, 98]), [89, 133, 98, 25, 27, 27, 27, 27, 46, 128, 128], [89, 133, 106, 41, 42, 42, 42, 42, 64, 133, 133], [38, 50, 93, 133, 133, 133, 133, 133, 129, 50, 50], [27, 27, 77, 133, 133, 133, 133, 133, 128, 21, 27]];
  const w = 40, h = 30, val = new Uint8Array(w * h).fill(27), rgba = new Uint8ClampedArray(w * h * 4);
  L.forEach((row, y) => row.forEach((v, x) => { val[(y + 8) * w + x + 10] = v; }));
  val.forEach((v, i) => rgba.set([v, v, v, 255], i * 4));
  const parts = [];
  HC.textFinder._patches(val, rgba, w, h, parts, false);
  assert.ok(parts.some((p) => p.h === 14 && p.w >= 9), JSON.stringify(parts.map((p) => [p.w, p.h])));
});

test('finds the whole word, up to its first and last letter', () => {
  // The A sits higher than "pply", the y hangs lower than "FULL", and the 3 stands on its own.
  for (const word of ['Apply', 'FULLy', 'PILL 3']) for (const dot of [2, 3]) {
    const boxes = letters(word, 40, 40, dot, [240, 240, 240]), end = Math.max(...boxes.map((b) => b[0] + b[2]));
    const found = HC.textFinder.find(picture(400, 100, [20, 30, 40], boxes));
    assert.equal(found.length, 1, word);
    near(found[0].box.x, 40, 1);
    near(found[0].box.x + found[0].box.w, end, 1);
  }
});

test('a paragraph is one text, even if its last line has no tall letters', () => {
  const line = (x, y, w, h, letter) => ({ box: { x, y, w, h }, letter, fg: [236, 215, 180], bg: [14, 17, 19] });
  const joined = HC.joinLines([line(20, 20, 300, 14, 11), line(20, 44, 60, 11, 11), line(98, 44, 114, 11, 11), line(20, 68, 380, 14, 11), line(20, 93, 90, 11, 8)]);
  assert.equal(joined.length, 1);
  assert.equal(joined[0].letter, 11);
  assert.equal(joined[0].lines, 4);
  // Small print under a title is really smaller, so it stays on its own.
  assert.equal(HC.joinLines([line(20, 20, 100, 11, 11), line(20, 40, 90, 8, 8)]).length, 2);
});

test('color warnings point at the closest pair', () => {
  const at = (x, y, fg) => ({ box: { x, y, w: 80, h: 10 }, letter: 10, fg, bg: [0, 0, 0] });
  const image = picture(400, 300, [0, 0, 0], []), cream = [245, 224, 169], green = [80, 255, 126];
  const [f] = run('color-blindness', { image, texts: [at(300, 10, cream), at(20, 240, cream), at(20, 260, green)] });
  assert.deepEqual([f.box.y, f.box2.y].sort(), [240, 260]);
});

test('numbers next to the marks never cover each other', () => {
  // Small panels in the corners of a game, with several short lines of text close together.
  const at = (x, y, w, h, tagW) => ({ x, y, w, h, tagW: tagW || 22, tagH: 22 });
  const marks = [at(18, 64, 34, 14), at(18, 79, 62, 32), at(520, 64, 50, 14), at(520, 79, 62, 32), at(18, 433, 45, 14, 56), at(18, 449, 62, 20), at(18, 470, 45, 12, 77), at(790, 480, 30, 12), at(0, 0, 828, 517)];
  const tags = HC.placeTags(marks, 828, 517).map((t, i) => ({ ...t, w: marks[i].tagW, h: marks[i].tagH }));
  tags.forEach((a, i) => {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 828 && a.y + a.h <= 517, `number ${i + 1} is outside the picture`);
    for (const b of tags.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${JSON.stringify(a)} covers ${JSON.stringify(b)}`);
  });
  // With room to spare, the number stays in its usual place: left of the mark, at its top.
  const [one] = HC.placeTags([at(300, 200, 100, 20)], 828, 517);
  assert.ok(one.x + 22 <= 300 && Math.abs(one.y - 200) <= 3);
});
