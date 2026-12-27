/* Finds lines of text in a game screenshot and measures how tall the letters are.
 *
 * How it works:
 *  1. Letters are small patches of one brightness on a different background. A "component
 *     tree" lists every such patch, once for light text and once for dark text.
 *  2. Patches of similar size and color that sit next to each other are joined into lines.
 *  3. A small scoring model decides which lines look like text and not a fence or a row of icons.
 *  4. Each line is measured again on the original pixels to get letter height and colors.
 *  5. Letters that were left out at either end of a line are added.
 *
 * No dependencies; works in browsers and Node. */
(function (root) {
  'use strict';
  const HC = (root.HUDCheck = root.HUDCheck || {});

  const DELTA = 14; // how many brightness steps a letter shape must stay the same for
  const MIN_H = 4, MAX_H = 170;

  /** All stable bright patches in `val` (one byte per pixel). */
  function patches(val, rgba, w, h, out, dark) {
    const n = w * h;
    // Sort pixels brightest first.
    const start = new Int32Array(257);
    for (let i = 0; i < n; i++) start[255 - val[i] + 1]++;
    for (let i = 0; i < 256; i++) start[i + 1] += start[i];
    const order = new Int32Array(n);
    for (let i = 0; i < n; i++) order[start[255 - val[i]]++] = i;

    // Build the tree with union-find.
    const parent = new Int32Array(n), z = new Int32Array(n).fill(-1);
    for (let k = 0; k < n; k++) {
      const p = order[k], x = p % w;
      parent[p] = p; z[p] = p;
      const L = x > 0, R = x < w - 1, U = p >= w, D = p < n - w;
      for (let d = 0; d < 8; d++) {
        // All 8 neighbours, so thin diagonal strokes (W, A, 7) stay in one piece.
        let q;
        if (d === 0) { if (!L) continue; q = p - 1; }
        else if (d === 1) { if (!R) continue; q = p + 1; }
        else if (d === 2) { if (!U) continue; q = p - w; }
        else if (d === 3) { if (!D) continue; q = p + w; }
        else if (d === 4) { if (!L || !U) continue; q = p - w - 1; }
        else if (d === 5) { if (!R || !U) continue; q = p - w + 1; }
        else if (d === 6) { if (!L || !D) continue; q = p + w - 1; }
        else { if (!R || !D) continue; q = p + w + 1; }
        if (z[q] < 0) continue;
        let r = q;
        while (z[r] !== r) r = z[r];
        while (z[q] !== r) { const t = z[q]; z[q] = r; q = t; }
        if (r !== p) { z[r] = p; parent[r] = p; }
      }
    }
    for (let k = n - 1; k >= 0; k--) {
      const p = order[k], q = parent[p];
      if (val[parent[q]] === val[q]) parent[p] = parent[q];
    }

    // Size, position and color of every patch.
    const area = new Int32Array(n), x0 = new Int16Array(n), x1 = new Int16Array(n), y0 = new Int16Array(n), y1 = new Int16Array(n);
    const sr = new Float32Array(n), sg = new Float32Array(n), sb = new Float32Array(n), peak = new Int32Array(n); // peak = the brightest pixel in the patch
    for (let p = 0; p < n; p++) {
      const x = p % w, y = (p / w) | 0;
      area[p] = 1; x0[p] = x1[p] = x; y0[p] = y1[p] = y; peak[p] = p;
      sr[p] = rgba[p * 4]; sg[p] = rgba[p * 4 + 1]; sb[p] = rgba[p * 4 + 2];
    }
    for (let k = 0; k < n; k++) {
      const p = order[k], q = parent[p];
      if (p === q) continue;
      area[q] += area[p]; sr[q] += sr[p]; sg[q] += sg[p]; sb[q] += sb[p];
      if (x0[p] < x0[q]) x0[q] = x0[p];
      if (x1[p] > x1[q]) x1[q] = x1[p];
      if (y0[p] < y0[q]) y0[q] = y0[p];
      if (y1[p] > y1[q]) y1[q] = y1[p];
      if (val[peak[p]] > val[peak[q]]) peak[q] = peak[p];
    }

    // Keep patches that could be a letter and barely change size as the threshold moves.
    const vari = new Float32Array(n).fill(-1), best = new Float32Array(n).fill(1e9);
    const nodes = [];
    for (let k = 0; k < n; k++) {
      const p = order[k], q = parent[p];
      if (val[q] === val[p] && p !== q) continue; // not the patch's own node
      const ph = y1[p] - y0[p] + 1, pw = x1[p] - x0[p] + 1;
      if (ph < MIN_H || ph > MAX_H || pw > ph * 14 || pw > w * 0.6 || area[p] < 5) continue;
      if (val[peak[p]] - val[p] > 110) continue;
      const lim = val[p] - DELTA;
      let a = p;
      while (parent[a] !== a && val[parent[a]] >= lim) a = parent[a];
      vari[p] = (area[a] - area[p]) / area[p];
      nodes.push(p);
    }
    for (const p of nodes) {
      const q = parent[p];
      if (vari[p] < best[p]) best[p] = vari[p];
      // A bright stem inside an unevenly colored L is only a piece of the letter, so it doesn't rule out the whole.
      const piece = x1[q] - x0[q] > (x1[p] - x0[p]) * 1.5 + 2 || y1[q] - y0[q] > (y1[p] - y0[p]) * 1.5 + 2;
      if (vari[q] >= 0 && !piece && area[q] < area[p] * 2.2 && best[p] < best[q]) best[q] = best[p];
    }
    for (let i = nodes.length - 1; i >= 0; i--) {
      const p = nodes[i], q = parent[p];
      if (vari[p] > 0.9 || vari[p] > best[p]) continue;
      // Skip if an almost identical bigger patch was already kept.
      let a = q, dup = false;
      while (vari[a] >= 0 && area[a] < area[p] * 1.6 && a !== parent[a]) {
        if (vari[a] === -2) { dup = true; break; }
        if (vari[a] <= vari[p]) { dup = true; break; }
        a = parent[a];
      }
      if (dup) continue;
      const c = area[p], t = peak[p] * 4;
      out.push({
        x: x0[p], y: y0[p], w: x1[p] - x0[p] + 1, h: y1[p] - y0[p] + 1, area: c, vari: vari[p],
        r: sr[p] / c, g: sg[p] / c, b: sb[p] / c, peak: val[peak[p]], level: val[p], dark,
        tr: rgba[t], tg: rgba[t + 1], tb: rgba[t + 2],
      });
    }
  }

  const median = (a) => {
    if (!a.length) return 0;
    const s = Float64Array.from(a).sort();
    return s[s.length >> 1];
  };
  const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  const spread = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

  /** Joins neighbouring patches into lines. `strict` only joins patches of nearly the same color,
   *  which keeps text apart from a cluttered background. */
  function lines(cs, w, h, strict) {
    const cell = 32, gw = Math.ceil(w / cell), grid = new Map();
    cs.forEach((c, i) => {
      for (let gy = (c.y / cell) | 0; gy <= ((c.y + c.h - 1) / cell) | 0; gy++) {
        const k = gy * gw + ((c.x / cell) | 0);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
    });
    const up = Int32Array.from(cs, (_, i) => i);
    const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let i = 0; i < cs.length; i++) {
      const a = cs[i], cand = [];
      const reach = Math.max(a.h * 1.3, 6);
      const gx1 = Math.min(gw - 1, ((a.x + a.w + reach) / cell) | 0);
      const seen = new Set();
      for (let gy = (a.y / cell) | 0; gy <= ((a.y + a.h - 1) / cell) | 0; gy++) {
        for (let gx = (a.x / cell) | 0; gx <= gx1; gx++) {
          for (const j of grid.get(gy * gw + gx) || []) {
            if (j === i || seen.has(j)) continue;
            seen.add(j);
            const b = cs[j];
            if (b.x <= a.x) continue;
            const gap = b.x - (a.x + a.w), big = Math.max(a.h, b.h), small = Math.min(a.h, b.h);
            if (gap > big * 0.95 || gap < -Math.min(a.w, b.w) * 0.5) continue;
            if (small < big * 0.42) continue;
            const over = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            if (over < small * 0.65) continue;
            const db = Math.abs(a.y + a.h - b.y - b.h), dt = Math.abs(a.y - b.y);
            if (Math.min(db, dt) > Math.max(1, big * 0.14)) continue;
            const dc = Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
            const dt2 = Math.abs(a.tr - b.tr) + Math.abs(a.tg - b.tg) + Math.abs(a.tb - b.tb);
            if (strict ? dt2 > 36 : dc > 110 || Math.abs(a.peak - b.peak) > 60) continue;
            cand.push([gap + (strict ? dt2 * 0.2 : dc * 0.05) + Math.min(db, dt), j]);
          }
        }
      }
      cand.sort((p, q) => p[0] - q[0]);
      for (let k = 0; k < Math.min(2, cand.length); k++) up[find(i)] = find(cand[k][1]);
    }
    const groups = new Map();
    for (let i = 0; i < cs.length; i++) {
      const r = find(i);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r).push(cs[i]);
    }
    return [...groups.values()].filter((g) => g.length >= 2 || g[0].w > g[0].h * 1.6);
  }

  function boxOf(g) {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (const c of g) {
      x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x + c.w); y1 = Math.max(y1, c.y + c.h);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  /** Grows the marked area of a mask by t pixels in every direction. */
  function widen(mask, w, h, t) {
    const a = new Uint8Array(w * h), b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0, last = -1e9; x < w; x++) {
      if (mask[y * w + x]) { for (let q = Math.max(x - t, last + 1, 0); q <= x; q++) a[y * w + q] = 1; last = x; }
      else if (x - last <= t) a[y * w + x] = 1;
    }
    for (let x = 0; x < w; x++) for (let y = 0, last = -1e9; y < h; y++) {
      if (a[y * w + x]) { for (let q = Math.max(y - t, last + 1, 0); q <= y; q++) b[q * w + x] = 1; last = y; }
      else if (y - last <= t) b[y * w + x] = 1;
    }
    return b;
  }

  /** Text and background color of a line, plus how much of each pixel is covered by text. */
  function separate(img, box, g) {
    const { width: W, height: H, data } = img;
    const pad = Math.max(2, Math.round(box.h * 0.25));
    const bx = Math.max(0, box.x - pad), by = Math.max(0, box.y - pad);
    const bw = Math.min(W, box.x + box.w + pad) - bx, bh = Math.min(H, box.y + box.h + pad) - by;
    // Text color: the strongest pixels of each letter.
    const dark = g[0].dark;
    const level = (o) => { const v = (data[o] * 77 + data[o + 1] * 150 + data[o + 2] * 29) >> 8; return dark ? 255 - v : v; };
    const R = [], G = [], B = [];
    for (const c of g) {
      const hist = new Int32Array(256);
      let total = 0, bestV = -1, o = 0;
      for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) {
        const v = level((y * W + x) * 4);
        if (v >= c.level) { hist[v]++; total++; }
      }
      let want = 255;
      for (let left = total * (c.h < 11 ? 0.04 : 0.15); want > 0 && left >= hist[want]; want--) left -= hist[want];
      for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) {
        const q = (y * W + x) * 4, v = level(q);
        if (v <= want && v > bestV) { bestV = v; o = q; }
      }
      R.push(data[o]); G.push(data[o + 1]); B.push(data[o + 2]);
    }
    // Thin strokes never reach the full color, so trust the stronger letters of the line.
    const power = R.map((_, i) => { const v = (R[i] * 77 + G[i] * 150 + B[i] * 29) >> 8; return dark ? 255 - v : v; });
    const cutoff = Float64Array.from(power).sort()[Math.floor(power.length * 0.4)];
    const strong = (list) => median(list.filter((_, i) => power[i] >= cutoff));
    const fg = [strong(R), strong(G), strong(B)];
    // Background color: what surrounds the letters inside the line.
    const mask = new Uint8Array(bw * bh);
    for (const c of g) for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) {
      if (level((y * W + x) * 4) >= c.level && x >= bx && x < bx + bw && y >= by && y < by + bh) mask[(y - by) * bw + (x - bx)] = 1;
    }
    // Look 1, 2 and 3 pixels away from the letters and use the ring that differs most from them.
    // Right next to a letter pixels are blurred; an outline, if there is one, shows up as a ring.
    let bg = [0, 0, 0], bgSpread = 0, bestD = -1, inner = mask;
    const step = Math.max(1, Math.floor((bw * bh) / 20000));
    for (let t = 1; t <= 3; t++) {
      const outer = widen(mask, bw, bh, t), ring = [[], [], []];
      for (let i = 0, k = 0; i < outer.length; i++) {
        if (!outer[i] || inner[i] || k++ % step) continue;
        const o = (((i / bw) | 0) + by) * W * 4 + ((i % bw) + bx) * 4;
        ring[0].push(data[o]); ring[1].push(data[o + 1]); ring[2].push(data[o + 2]);
      }
      inner = outer;
      if (!ring[0].length) continue;
      const m = ring.map(median), far = HC.color.contrast(fg, m);
      if (far > bestD * 1.04) { bestD = far; bg = m; bgSpread = mean(ring.map(spread)); }
    }
    return { fg, bg, bx, by, bw, bh, mask, bgSpread };
  }

  /** Letter height in pixels, measured where the letters are at least half covered. */
  function measure(img, box, g, s) {
    const { width: W, data } = img;
    const d = [0, 1, 2].map((i) => s.fg[i] - s.bg[i]);
    const len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
    const cover = (o) => ((data[o] - s.bg[0]) * d[0] + (data[o + 1] - s.bg[1]) * d[1] + (data[o + 2] - s.bg[2]) * d[2]) / len;
    const tops = [], bots = [], hs = [];
    for (const c of g) {
      let t = -1, b = -1;
      const yA = Math.max(0, c.y - 1), yB = Math.min(img.height - 1, c.y + c.h);
      for (let y = yA; y <= yB; y++) {
        let on = false;
        for (let x = c.x; x < c.x + c.w; x++) if (cover((y * W + x) * 4) >= 0.5) { on = true; break; }
        if (on) { if (t < 0) t = y; b = y; }
      }
      if (t < 0) { t = c.y; b = c.y + c.h - 1; }
      tops.push(t); bots.push(b + 1); hs.push(b - t + 1);
    }
    // Baseline: where most letters end. Letters like g and y hang below it.
    const h = median(hs), tol = Math.max(1, h * 0.09);
    const base = commonest(bots, tol);
    const onBase = [];
    for (let i = 0; i < g.length; i++) if (Math.abs(bots[i] - base) <= tol && hs[i] >= h * 0.6) onBase.push(base - tops[i]);
    if (!onBase.length) return h;
    onBase.sort((p, q) => q - p);
    // Tallest letters, ignoring one-off outliers such as brackets.
    const top = onBase[0], close = onBase.filter((v) => top - v <= tol);
    if (close.length === 1 && onBase.length >= 4 && onBase[1] < top * 0.58) return onBase[1];
    return median(close);
  }
  function commonest(a, tol) {
    let bestN = -1, bestV = a[0];
    for (const v of a) {
      const near = a.filter((u) => Math.abs(u - v) <= tol);
      if (near.length > bestN) { bestN = near.length; bestV = median(near); }
    }
    return bestV;
  }

  /** Numbers that describe a line, used to tell text from things that only look like it. */
  function describe(g, box, s, letter) {
    const h = median(g.map((c) => c.h));
    const srt = [...g].sort((a, b) => a.x - b.x);
    const gaps = [];
    for (let i = 1; i < srt.length; i++) gaps.push((srt[i].x - srt[i - 1].x - srt[i - 1].w) / h);
    const fills = g.map((c) => c.area / (c.w * c.h)), asp = g.map((c) => c.w / c.h);
    const inkArea = g.reduce((t, c) => t + c.area, 0);
    const base = commonest(g.map((c) => c.y + c.h), Math.max(1, h * 0.1));
    const topv = commonest(g.map((c) => c.y), Math.max(1, h * 0.1));
    let trans = 0, cnt = 0;
    for (let y = Math.max(0, Math.round((box.y - s.by) + box.h * 0.3)); y < Math.min(s.bh, (box.y - s.by) + box.h * 0.7); y++) {
      for (let x = 1; x < s.bw; x++) if (s.mask[y * s.bw + x] !== s.mask[y * s.bw + x - 1]) trans++;
      cnt++;
    }
    const strokes = g.map((c) => {
      let per = 0;
      for (let y = c.y - s.by; y < c.y - s.by + c.h; y++) for (let x = c.x - s.bx; x < c.x - s.bx + c.w; x++) {
        if (x < 1 || y < 1 || x >= s.bw - 1 || y >= s.bh - 1) continue;
        const i = y * s.bw + x;
        if (s.mask[i] && !(s.mask[i - 1] && s.mask[i + 1] && s.mask[i - s.bw] && s.mask[i + s.bw])) per++;
      }
      return (2 * c.area) / (per || 1);
    });
    const colD = Math.hypot(s.fg[0] - s.bg[0], s.fg[1] - s.bg[1], s.fg[2] - s.bg[2]);
    return [
      Math.log2(g.length),
      Math.log2(Math.max(4, letter)),
      Math.min(30, box.w / h) / 10,
      spread(fills), mean(fills),
      spread(asp), Math.min(4, mean(asp)),
      gaps.length ? spread(gaps) : 0, gaps.length ? mean(gaps) : 0,
      g.filter((c) => Math.abs(c.y + c.h - base) <= Math.max(1, h * 0.1)).length / g.length,
      g.filter((c) => Math.abs(c.y - topv) <= Math.max(1, h * 0.1)).length / g.length,
      spread(g.map((c) => c.h)) / h,
      spread(g.map((c) => c.r + c.g + c.b)) / 100,
      (spread(g.map((c) => c.tr)) + spread(g.map((c) => c.tg)) + spread(g.map((c) => c.tb))) / 50,
      colD / 100,
      s.bgSpread / 30,
      colD / (s.bgSpread + 5) / 10,
      mean(g.map((c) => c.vari)),
      cnt ? (trans / cnt) * (h / Math.max(1, box.w)) : 0,
      median(strokes) / h, spread(strokes) / (mean(strokes) || 1),
      inkArea / (box.w * box.h),
      Math.abs(box.h / h - 1.2),
    ];
  }

  /** Lists every candidate line with its description. Pauses between slow parts and yields 0..1. */
  function* candidateSteps(img) {
    const { width: w, height: h, data } = img, n = w * h;
    const val = new Uint8Array(n);
    for (let i = 0; i < n; i++) val[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
    const out = [];
    out.shapes = {}; // every patch, so lines can be completed later
    for (const dark of [false, true]) {
      if (dark) for (let i = 0; i < n; i++) val[i] = 255 - val[i];
      const cs = [];
      patches(val, data, w, h, cs, dark);
      out.shapes[dark] = cs;
      yield dark ? 0.8 : 0.4;
      const seen = new Set();
      for (const g of [...lines(cs, w, h, true), ...lines(cs, w, h, false)]) {
        const box = boxOf(g), key = [box.x, box.y, box.w, box.h, g.length].join();
        if (seen.has(key)) continue;
        seen.add(key);
        if (box.w < box.h * 0.7 || box.h > MAX_H) continue;
        const s = separate(img, box, g);
        const letter = measure(img, box, g, s);
        if (letter < MIN_H) continue;
        const base = commonest(g.map((c) => c.y + c.h), Math.max(1, letter * 0.1));
        out.push({ box, letter, base, fg: s.fg, bg: s.bg, dark, parts: g.length, features: describe(g, box, s, letter) });
      }
      yield dark ? 0.95 : 0.5;
    }
    return out;
  }
  const finish = (it) => { let r = it.next(); while (!r.done) r = it.next(); return r.value; };
  const candidates = (img) => finish(candidateSteps(img));

  /** Score from 0 (not text) to 1 (text), using the trained trees in text-model.js. */
  function score(features) {
    const m = HC.textModel;
    let v = m.base;
    for (const t of m.trees) {
      let i = 0;
      while (t[i] >= 0) i = features[t[i]] <= t[i + 1] ? i + 4 : t[i + 2];
      v += t[i + 1];
    }
    return 1 / (1 + Math.exp(-v));
  }

  const overlap = (a, b) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

  /** Keeps the best guess per place. */
  function pick(all, threshold) {
    for (const c of all) c.score = score(c.features);
    const min = threshold === undefined ? HC.textModel.threshold : threshold;
    // Two or three marks in a row are often grass or gravel, so be stricter with short finds.
    const passes = (c) => c.score >= (c.parts <= 3 ? Math.max(min, 0.8) : min);
    dropShadows(all, passes);
    const good = all.filter((c) => !c.shadow && passes(c)).sort((a, b) => b.score - a.score);
    const kept = [];
    for (const c of good) {
      const size = c.box.w * c.box.h;
      const rival = kept.findIndex((k) => overlap(c.box, k.box) > 0.25 * Math.min(size, k.box.w * k.box.h));
      if (rival >= 0) {
        // Outlined text is found twice: the outline and the letters inside it. Keep the letters.
        const k = kept[rival], inside = c.box.x >= k.box.x && c.box.y >= k.box.y && c.box.x + c.box.w <= k.box.x + k.box.w && c.box.y + c.box.h <= k.box.y + k.box.h;
        if (c.dark !== k.dark && inside && c.box.w > k.box.w * 0.8 && c.parts >= k.parts * 0.6 && c.letter < k.letter && c.letter > k.letter * 0.55) kept[rival] = c;
        continue;
      }
      kept.push(c);
    }
    if (all.shapes) for (const c of kept) complete(c, all.shapes[c.dark], kept);
    return joinWords(kept).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  }

  /** A solid drop shadow looks like text too. If the same letters are there in the opposite
   *  brightness and stand out more, those are the real ones and this is only their shadow. */
  function dropShadows(all, passes) {
    const stands = (c) => HC.color.contrast(c.fg, c.bg);
    for (const s of all) {
      if (!passes(s)) continue;
      for (const c of all) {
        if (c.dark === s.dark || c.score < 0.3 || c.letter < s.letter * 0.7 || c.letter > s.letter * 1.5) continue;
        // A shadow sits a little lower than its letters.
        const drop = s.box.y - c.box.y, below = s.box.y + s.box.h - c.box.y - c.box.h;
        if (drop < 1 || drop > c.letter * 0.35 || below < 1 || below > c.letter * 0.35) continue;
        // The shadow is often found as a whole line while the letters are found word by word.
        if (overlap(c.box, s.box) < 0.6 * Math.min(s.box.w * s.box.h, c.box.w * c.box.h) || stands(c) < 1.3 * stands(s)) continue;
        s.shadow = true;
        c.score = Math.max(c.score, s.score);
      }
    }
  }

  /** Adds letters that belong to a line but were left out at its ends. That happens when neither
   *  their top nor their bottom lines up with the letter beside them, like the A in "Apply" and
   *  the y in "only", or when they stand alone, like the 3 in "Day 3". */
  function complete(line, shapes, kept) {
    const L = line.letter, tol = Math.max(1, L * 0.12), b = (line.box = { ...line.box });
    // In "pply" most letters hang down, so the line seems to sit lower than it does. Allow for that.
    const fits = shapes.filter((s) => s.h > L * 0.55 && s.h < L * 1.5 && s.w < L * 1.4 &&
      s.y > line.base - L * 1.35 - 1 && s.y + s.h > line.base - L * 0.35 && s.y + s.h < line.base + L * 0.45 + 1 &&
      Math.abs(s.tr - line.fg[0]) + Math.abs(s.tg - line.fg[1]) + Math.abs(s.tb - line.fg[2]) < 60 &&
      !kept.some((k) => k !== line && overlap(s, k.box) > 0));
    for (const side of [-1, 1]) for (let n = 0; n < 8; n++) {
      let next = null, best = Infinity;
      for (const s of fits) {
        const gap = side < 0 ? b.x - s.x - s.w : s.x - b.x - b.w;
        const past = side < 0 ? b.x - s.x : s.x + s.w - b.x - b.w;
        // Across a space only a full-height letter or number on the same baseline counts.
        const alone = Math.abs(s.y + s.h - line.base) <= tol && Math.abs(s.h - L) <= tol;
        if (past < 1 || gap < -L * 0.3 || gap > L * (alone ? 1.4 : 0.45)) continue;
        // Of the pieces that start at the same place, take the whole letter.
        const cost = gap - s.h * 0.2 - s.w * 0.1;
        if (cost < best) { best = cost; next = s; }
      }
      if (!next) break;
      const x0 = Math.min(b.x, next.x), y0 = Math.min(b.y, next.y);
      b.w = Math.max(b.x + b.w, next.x + next.w) - x0; b.h = Math.max(b.y + b.h, next.y + next.h) - y0; b.x = x0; b.y = y0;
      line.parts++;
    }
  }

  /** Joins words that belong to the same line, so a sentence is reported once. */
  function joinWords(list) {
    const items = list.map((c) => ({ ...c, box: { ...c.box } })).sort((a, b) => a.box.x - b.box.x);
    for (let again = true; again; ) {
      again = false;
      outer: for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (i === j || b.box.x < a.box.x) continue;
        const h = Math.max(a.letter, b.letter), gap = b.box.x - a.box.x - a.box.w;
        if (gap > h * 1.4 || gap < -h || Math.min(a.letter, b.letter) < h * 0.6) continue;
        const over = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
        if (over < 0.6 * Math.min(a.box.h, b.box.h)) continue;
        if (HC.color.deltaE(HC.color.lab(a.fg), HC.color.lab(b.fg)) > 14) continue;
        const big = a.box.w >= b.box.w ? a : b;
        const x = Math.min(a.box.x, b.box.x), y = Math.min(a.box.y, b.box.y);
        items[i] = {
          ...big, letter: Math.max(a.letter, b.letter), score: Math.max(a.score, b.score), parts: a.parts + b.parts,
          box: { x, y, w: Math.max(a.box.x + a.box.w, b.box.x + b.box.w) - x, h: Math.max(a.box.y + a.box.h, b.box.y + b.box.h) - y },
        };
        items.splice(j, 1);
        again = true;
        break outer;
      }
    }
    return items;
  }

  /** Finds text. Returns [{ box, letter, fg, bg, score }]. */
  function* steps(img, threshold) { return pick(yield* candidateSteps(img), threshold); }
  const find = (img, threshold) => finish(steps(img, threshold));

  HC.textFinder = { find, steps, candidates, score, _patches: patches, _lines: lines };
  if (typeof module !== 'undefined') module.exports = HC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
