/* Finds a free spot for the number next to every mark, so numbers don't cover each other. */
(function (root) {
  'use strict';
  const HC = (root.HUDCheck = root.HUDCheck || {});
  const GAP = 3;

  /** How much of `a` is covered by `b`, from 0 to 1. */
  const covered = (a, b) =>
    (Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
     Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) / (a.w * a.h);

  /** Every place a tag could go, with a cost for being far from the usual one (left of the mark, at its top). */
  function* spots(m, w, h) {
    const step = Math.max(1, Math.round(h / 8));
    for (let y = m.y - h; y <= m.y + m.h; y += step) {
      const off = Math.abs(y - m.y) / h;
      yield { x: m.x - w - GAP, y, cost: off * 0.5 };
      yield { x: m.x + m.w + GAP, y, cost: 0.2 + off * 0.5 };
    }
    for (const x of [m.x, m.x + m.w - w]) {
      yield { x, y: m.y - h - GAP, cost: 0.8 };
      yield { x, y: m.y + m.h + GAP, cost: 0.8 };
    }
    yield { x: m.x + GAP, y: m.y + GAP, cost: 2 }; // inside, for a mark that fills the picture
  }

  /** marks: [{ x, y, w, h, tagW, tagH }]. Returns the top left corner of each tag, inside width x height. */
  HC.placeTags = function (marks, width, height) {
    const tags = marks.map(() => null);
    // The first round places every tag. In the next rounds each one may move again, now that all are known.
    for (let round = 0; round < 4; round++) marks.forEach((m, i) => {
      const w = m.tagW, h = m.tagH;
      let best = null;
      for (const s of spots(m, w, h)) {
        const t = { x: Math.min(Math.max(0, s.x), Math.max(0, width - w)), y: Math.min(Math.max(0, s.y), Math.max(0, height - h)), w, h };
        let cost = s.cost + (Math.abs(t.x - s.x) + Math.abs(t.y - s.y)) / h;
        for (let k = 0; k < marks.length; k++) {
          if (k !== i && tags[k]) cost += 30 * covered(t, tags[k]);
          cost += (k === i ? 6 : 3) * covered(t, marks[k]);
        }
        if (!best || cost < best.cost - 1e-9) best = { ...t, cost };
      }
      tags[i] = best;
    });
    return tags.map(({ x, y }) => ({ x, y }));
  };
  if (typeof module !== 'undefined') module.exports = HC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
