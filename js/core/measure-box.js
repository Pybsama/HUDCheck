/* Measures one letter or word inside a box that a person drew by hand. */
(function (root) {
  'use strict';
  const HC = (root.HUDCheck = root.HUDCheck || {});

  /** Returns { box, letter, fg, bg } or null if there is nothing to measure. */
  HC.measureBox = function (img, r) {
    const { width: W, height: H, data } = img;
    const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(W, Math.ceil(r.x + r.w)), y1 = Math.min(H, Math.ceil(r.y + r.h));
    if (x1 - x0 < 3 || y1 - y0 < 3) return null;
    const at = (x, y) => { const o = (y * W + x) * 4; return [data[o], data[o + 1], data[o + 2]]; };
    const mid = (l) => l.sort((a, b) => a - b)[l.length >> 1];
    const med = (cs) => [0, 1, 2].map((i) => mid(cs.map((c) => c[i])));
    // The edge of the box is background.
    const edge = [];
    for (let x = x0; x < x1; x++) edge.push(at(x, y0), at(x, y1 - 1));
    for (let y = y0; y < y1; y++) edge.push(at(x0, y), at(x1 - 1, y));
    const bg = med(edge), far = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const c = at(x, y);
      far.push([Math.hypot(c[0] - bg[0], c[1] - bg[1], c[2] - bg[2]), c]);
    }
    far.sort((a, b) => b[0] - a[0]);
    if (far[0][0] < 25) return null;
    const fg = med(far.slice(0, Math.max(1, Math.round(far.length * 0.03))).map((f) => f[1]));
    const d = fg.map((v, i) => v - bg[i]), len = d.reduce((s, v) => s + v * v, 0) || 1;
    let top = -1, bottom = -1, left = 1e9, right = -1;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const c = at(x, y);
      if (((c[0] - bg[0]) * d[0] + (c[1] - bg[1]) * d[1] + (c[2] - bg[2]) * d[2]) / len < 0.5) continue;
      if (top < 0) top = y;
      bottom = y; left = Math.min(left, x); right = Math.max(right, x);
    }
    if (top < 0) return null;
    const box = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
    return { box, letter: box.h, fg, bg, score: 1, byHand: true };
  };
  if (typeof module !== 'undefined') module.exports = HC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
