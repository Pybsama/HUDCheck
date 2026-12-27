/* Are there things on screen that only differ by a color some players can't tell apart?
 *
 * It looks for flat colored shapes (bars, dots, icons) and colored text, pairs up the ones that
 * are about the same size, and compares their colors with typical and color-blind vision.
 * It can't know what the colors mean, so it only ever warns. */
(function (root) {
  'use strict';
  const HC = root.HUDCheck, C = HC.color;
  const DIFFERENT = 22; // color difference (CIEDE2000) that is obvious at a glance
  const ALIKE = 12;     // below this, two colors are easily mixed up
  const UNEVEN = 9;     // average difference within a row or column of the shape, all channels added up
  const CRISP = 0.85;   // share of the edge where the color clearly changes
  const KINDS = ['protan', 'deutan', 'tritan'];
  const WHO = { protan: 'red-blind', deutan: 'green-blind', tritan: 'blue-blind' };

  /** Flat, solid, colorful shapes. */
  function shapes(img) {
    const { width: w, height: h, data } = img, n = w * h;
    const up = new Int32Array(n);
    for (let i = 0; i < n; i++) up[i] = i;
    const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    const same = (p, q) => Math.abs(data[p * 4] - data[q * 4]) + Math.abs(data[p * 4 + 1] - data[q * 4 + 1]) + Math.abs(data[p * 4 + 2] - data[q * 4 + 2]) <= 14;
    for (let p = 0; p < n; p++) {
      const x = p % w;
      if (x && same(p, p - 1)) up[find(p)] = find(p - 1);
      if (p >= w && same(p, p - w)) up[find(p)] = find(p - w);
    }
    const map = new Map();
    for (let p = 0; p < n; p++) {
      const r = find(p), x = p % w, y = (p / w) | 0;
      let s = map.get(r);
      if (!s) map.set(r, (s = { n: 0, r: 0, g: 0, b: 0, x0: x, x1: x, y0: y, y1: y }));
      s.n++; s.r += data[p * 4]; s.g += data[p * 4 + 1]; s.b += data[p * 4 + 2];
      if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; s.y1 = y;
    }
    const picks = new Map(), out = [], minSide = Math.max(4, h / 200);
    // Big areas are scenery (sky, floor). Small pieces of the same color are the same scenery peeking through.
    const scenery = [...map.values()].filter((s) => s.n > n * 0.01).map((s) => C.lab([s.r / s.n, s.g / s.n, s.b / s.n]));
    for (const [id, s] of map) {
      const sw = s.x1 - s.x0 + 1, sh = s.y1 - s.y0 + 1;
      if (sw < minSide || sh < minSide || s.n > n * 0.03 || s.n < sw * sh * 0.45 || s.n < (h / 100) ** 2) continue;
      const color = [s.r / s.n, s.g / s.n, s.b / s.n], lab = C.lab(color);
      if (Math.hypot(lab[1], lab[2]) < 22) continue; // grey-ish
      if (scenery.some((big) => C.deltaE(big, lab) < 6)) continue;
      const item = { box: { x: s.x0, y: s.y0, w: sw, h: sh }, color, lab, kind: 'shape', n: s.n };
      picks.set(id, item);
      out.push(item);
    }
    // Bars and icons have a crisp edge all around, and one color or smooth shading in one direction.
    // Grass, rock and sky don't.
    for (const [id, it] of picks) {
      const { x: x0, y: y0, w: bw, h: bh } = it.box;
      const rows = new Float64Array(bh * 4), cols = new Float64Array(bw * 4), inside = [];
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const p = (y + y0) * w + x + x0;
        if (find(p) !== id) continue;
        inside.push(p);
        for (let c = 0; c < 3; c++) { rows[y * 4 + c] += data[p * 4 + c]; cols[x * 4 + c] += data[p * 4 + c]; }
        rows[y * 4 + 3]++; cols[x * 4 + 3]++;
      }
      let byRow = 0, byCol = 0, edge = 0, crisp = 0;
      for (const p of inside) {
        const x = p % w, y = (p / w) | 0, r = (y - y0) * 4, k = (x - x0) * 4;
        for (let c = 0; c < 3; c++) {
          byRow += Math.abs(data[p * 4 + c] - rows[r + c] / rows[r + 3]);
          byCol += Math.abs(data[p * 4 + c] - cols[k + c] / cols[k + 3]);
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const bx = x + dx * 3, by = y + dy * 3;
          if (bx < 0 || by < 0 || bx >= w || by >= h || find((y + dy) * w + x + dx) === id) continue;
          const q = by * w + bx;
          edge++;
          if (Math.abs(data[p * 4] - data[q * 4]) + Math.abs(data[p * 4 + 1] - data[q * 4 + 1]) + Math.abs(data[p * 4 + 2] - data[q * 4 + 2]) > 60) crisp++;
        }
      }
      Object.assign(it, { uneven: Math.min(byRow, byCol) / it.n, crisp: edge ? crisp / edge : 0 });
    }
    return out.filter((it) => it.uneven < UNEVEN && it.crisp >= CRISP);
  }

  /** Same colors and sizes count once; the biggest one stands for the rest. */
  function unique(items) {
    const kept = [];
    for (const it of items.sort((a, b) => b.n - a.n)) {
      const twin = kept.find((k) => k.kind === it.kind && C.deltaE(k.lab, it.lab) < 7 && alikeSize(k, it));
      if (twin) twin.all.push(it); else kept.push({ ...it, all: [it] });
    }
    return kept.slice(0, 60);
  }
  // Bars are compared by thickness, because a health bar gets shorter as it empties.
  const thin = (b) => Math.min(b.w, b.h);
  const lying = (b) => (b.w > b.h * 2 ? 1 : b.h > b.w * 2 ? -1 : 0);
  function alikeSize(a, b) {
    if (lying(a.box) * lying(b.box) < 0) return false; // one lies down, the other stands up
    const t = thin(a.box) / thin(b.box), l = Math.max(a.box.w, a.box.h) / Math.max(b.box.w, b.box.h);
    return t > 0.7 && t < 1.43 && l > 0.2 && l < 5;
  }

  /** The two that sit closest together, one of each color, so the example is easy to see. */
  function closest(a, b) {
    const mid = (s) => [s.box.x + s.box.w / 2, s.box.y + s.box.h / 2];
    let best = null, far = Infinity;
    for (const p of a.all) for (const q of b.all) {
      const [x, y] = mid(p), [u, v] = mid(q), d = Math.hypot(x - u, y - v);
      if (d < far && alikeSize(p, q)) { far = d; best = [p, q]; }
    }
    return best;
  }

  HC.addCheck({
    id: 'color-blindness',
    name: 'Color blindness',
    about: 'About 1 in 12 men and 1 in 200 women see some colors as the same.',
    run({ image, texts }) {
      const out = [];
      const words = texts.map((t) => ({ box: t.box, color: t.fg, lab: C.lab(t.fg), kind: 'text', n: t.box.w * t.box.h, text: t }))
        .filter((t) => Math.hypot(t.lab[1], t.lab[2]) >= 22);
      const items = unique([...shapes(image), ...words]);
      const seen = new Map();
      const simLab = items.map((it) => Object.fromEntries(KINDS.map((k) => [k, C.lab(C.simulate(it.color, k))])));
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.kind !== b.kind) continue;
        const usual = C.deltaE(a.lab, b.lab);
        if (usual < DIFFERENT) continue;
        const who = KINDS.filter((k) => C.deltaE(simLab[i][k], simLab[j][k]) < ALIKE);
        if (!who.length) continue;
        // One report per pair of colors, not one per pair of shapes.
        const key = [a, b].map((s) => s.lab.map((v) => Math.round(v / 14)).join()).sort().join('|');
        const pair = seen.has(key) ? null : closest(a, b);
        if (!pair) continue;
        seen.set(key, true);
        out.push({
          level: 'warning',
          title: a.kind === 'text' ? 'Text colors that look the same' : 'Colors that look the same',
          detail: `Most people see two different colors here, but they look nearly the same to ${who.map((k) => WHO[k]).join(' and ')} players.`,
          fix: 'If the color means something, add a second clue such as an icon, a shape or a word.',
          box: pair[0].box, box2: pair[1].box, colors: [pair[0].color, pair[1].color], vision: who[0], weight: usual,
        });
      }
      return out.sort((a, b) => b.weight - a.weight).slice(0, 4);
    },
  });
  HC.colorShapes = shapes;
})(typeof globalThis !== 'undefined' ? globalThis : this);
