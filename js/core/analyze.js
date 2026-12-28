/* Runs the text finder and every check, and collects what they found. */
(function (root) {
  'use strict';
  const HC = (root.HUDCheck = root.HUDCheck || {});
  const MAX_PIXELS = 1920 * 1200; // bigger screenshots are shrunk before looking for text

  HC.checks = HC.checks || [];

  /** Adds a check. See CONTRIBUTING.md for a five-minute example. */
  HC.addCheck = function (check) {
    for (const k of ['id', 'name', 'about', 'run']) if (!check[k]) throw new Error(`A check needs "${k}"`);
    HC.checks.push(check);
  };

  /** Shrinks RGBA pixels by averaging, so thin letters fade instead of vanishing. */
  function shrink(img, w, h) {
    const { width: W, height: H, data } = img;
    if (w >= W && h >= H) return img;
    const out = new Uint8ClampedArray(w * h * 4), tmp = new Float32Array(w * H * 3);
    const axis = (from, to) => {
      const r = from / to, list = [];
      for (let i = 0; i < to; i++) {
        const a = i * r, b = Math.min(from, a + r), parts = [];
        for (let p = Math.floor(a); p < b; p++) {
          const c = Math.min(b, p + 1) - Math.max(a, p);
          if (c > 1e-6) parts.push(p, c / (b - a));
        }
        list.push(parts);
      }
      return list;
    };
    const ax = axis(W, w), ay = axis(H, h);
    for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      const p = ax[x];
      for (let i = 0; i < p.length; i += 2) { const o = (y * W + p[i]) * 4, c = p[i + 1]; r += data[o] * c; g += data[o + 1] * c; b += data[o + 2] * c; }
      const o = (y * w + x) * 3;
      tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      const p = ay[y];
      for (let i = 0; i < p.length; i += 2) { const o = (p[i] * w + x) * 3, c = p[i + 1]; r += tmp[o] * c; g += tmp[o + 1] * c; b += tmp[o + 2] * c; }
      const o = (y * w + x) * 4;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
    }
    return { width: w, height: h, data: out };
  }

  /** Fit a rotating device to this picture without changing the shared preset. */
  HC.screenFor = function (img, device) {
    if (device.rotates && img && img.height > img.width && device.width > device.height) {
      return { ...device, width: device.height, height: device.width };
    }
    return device;
  };

  /** How big one screenshot pixel becomes on a device, if the whole picture is fitted to its screen. */
  HC.scaleOn = function (img, device) {
    const screen = HC.screenFor(img, device);
    return Math.min(screen.width / img.width, screen.height / img.height);
  };

  /** Finds text, in steps, so a web page can show progress. Yields 0..1, returns the list. */
  function* findText(img) {
    const f = Math.min(1, Math.sqrt(MAX_PIXELS / (img.width * img.height)));
    const small = f < 1 ? shrink(img, Math.round(img.width * f), Math.round(img.height * f)) : img;
    yield 0.05;
    const found = yield* HC.textFinder.steps(small);
    const k = img.width / small.width;
    return paragraphs(found.map((t) => ({
      ...t, letter: t.letter * k,
      box: { x: t.box.x * k, y: t.box.y * k, w: t.box.w * k, h: t.box.h * k },
    })));
  }

  /** Joins stacked lines of the same size and color, so a paragraph is reported once. */
  function paragraphs(list) {
    const rows = list.map((t) => ({ ...t, lines: 1, last: t.box })).sort((a, b) => a.box.y - b.box.y), out = [];
    for (const t of rows) {
      // A last line like "a scene." has no tall letters, only ones that hang down, so it measures too small.
      const shortLine = (p) => t.letter > p.letter * 0.6 && t.box.h > t.letter * 1.2 && Math.abs(t.box.x - p.box.x) < p.letter * 0.5;
      const sameRow = (p) => t.box.y < p.last.y + p.last.h * 0.5;
      const into = out.find((p) => {
        const gap = t.box.y - (p.last.y + p.last.h), h = Math.max(t.letter, p.letter);
        const over = Math.min(t.box.x + t.box.w, p.box.x + p.box.w) - Math.max(t.box.x, p.box.x);
        return (sameRow(p) ? p.lines > 1 && t.box.y > p.last.y - h * 0.5 : gap > -h * 0.3 && gap < h * 1.8) &&
          (Math.min(t.letter, p.letter) > h * 0.8 || shortLine(p)) &&
          over > 0.5 * Math.min(t.box.w, p.box.w) && HC.color.deltaE(HC.color.lab(t.fg), HC.color.lab(p.fg)) < 12;
      });
      if (!into) { out.push(t); continue; }
      if (shortLine(into)) t.letter = Math.max(t.letter, into.letter);
      const a = into.box, b = t.box, beside = sameRow(into), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
      if (HC.color.contrast(t.fg, t.bg) < HC.color.contrast(into.fg, into.bg)) Object.assign(into, { fg: t.fg, bg: t.bg });
      into.box = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
      into.first = into.first || a;
      into.letter = Math.min(into.letter, t.letter);
      into.last = b;
      if (!beside) into.lines++;
    }
    return out;
  }

  /** Runs every check for one device. Returns [{ check, level, title, detail, fix, box }]. */
  HC.runChecks = function (image, texts, device) {
    const screen = HC.screenFor(image, device);
    const ctx = { image, texts, device: screen, scale: HC.scaleOn(image, screen) };
    const order = { problem: 0, warning: 1 };
    return HC.checks.flatMap((c) => c.run(ctx).map((f) => ({ check: c.id, ...f })))
      .sort((a, b) => order[a.level] - order[b.level]);
  };

  /** Everything at once, without progress. Handy for tests and scripts. */
  HC.analyze = function (image, device) {
    const it = findText(image);
    let r = it.next();
    while (!r.done) r = it.next();
    return { texts: r.value, findings: HC.runChecks(image, r.value, device) };
  };

  HC.findText = findText;
  HC.joinLines = paragraphs;
  HC.shrink = shrink;
  if (typeof module !== 'undefined') module.exports = HC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
