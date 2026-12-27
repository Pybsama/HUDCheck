/* Colour maths shared by the checks: contrast, colour difference and
 * colour-blindness simulation. No dependencies; works in browsers and Node. */
(function (root) {
  'use strict';
  const HC = (root.HUDCheck = root.HUDCheck || {});

  // sRGB byte -> linear light, as a lookup table.
  const LIN = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    LIN[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  function toByte(v) {
    v = v < 0 ? 0 : v > 1 ? 1 : v;
    return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  }
  const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

  /** Relative luminance as defined by WCAG 2.x. Input is [r, g, b] in 0-255. */
  function luminance(c) {
    return 0.2126 * LIN[clampByte(c[0])] + 0.7152 * LIN[clampByte(c[1])] + 0.0722 * LIN[clampByte(c[2])];
  }

  /** WCAG 2.x contrast ratio between two colours, 1 (same) to 21 (black on white). */
  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /** CIELAB (D65) from [r, g, b] in 0-255. */
  function lab(c) {
    const r = LIN[clampByte(c[0])], g = LIN[clampByte(c[1])], b = LIN[clampByte(c[2])];
    const f = (t) => (t > 0.008856451679 ? Math.cbrt(t) : 7.787037037 * t + 16 / 116);
    const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
    const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  /** CIEDE2000 colour difference between two CIELAB colours. About 1 is just noticeable. */
  function deltaE(p, q) {
    const rad = Math.PI / 180;
    const c1 = Math.hypot(p[1], p[2]), c2 = Math.hypot(q[1], q[2]);
    const cm7 = Math.pow((c1 + c2) / 2, 7);
    const g = 0.5 * (1 - Math.sqrt(cm7 / (cm7 + 6103515625)));
    const a1 = p[1] * (1 + g), a2 = q[1] * (1 + g);
    const C1 = Math.hypot(a1, p[2]), C2 = Math.hypot(a2, q[2]);
    const hue = (a, b) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
    const h1 = hue(a1, p[2]), h2 = hue(a2, q[2]);
    const dL = q[0] - p[0], dC = C2 - C1;
    let dh = 0, hm = h1 + h2;
    if (C1 * C2 !== 0) {
      dh = h2 - h1;
      if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
      hm = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
    }
    const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad);
    const Lm = (p[0] + q[0]) / 2, Cm = (C1 + C2) / 2;
    const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) +
      0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
    const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
    const SC = 1 + 0.045 * Cm, SH = 1 + 0.015 * Cm * T;
    const Cm7 = Math.pow(Cm, 7);
    const RT = -2 * Math.sqrt(Cm7 / (Cm7 + 6103515625)) * Math.sin(60 * rad * Math.exp(-(((hm - 275) / 25) ** 2)));
    return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
  }

  /* Colour-blindness simulation for full dichromacy, applied to linear RGB.
   * Matrices: Machado, Oliveira and Fernandes, "A Physiologically-based Model for
   * Simulation of Color Vision Deficiency", IEEE TVCG 2009, severity 1.0. */
  const VISION = {
    normal: { name: 'Typical color vision', matrix: null },
    protan: {
      name: 'Red-blind (protanopia)',
      matrix: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    },
    deutan: {
      name: 'Green-blind (deuteranopia)',
      matrix: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    },
    tritan: {
      name: 'Blue-blind (tritanopia)',
      matrix: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
    },
  };

  /** How one [r, g, b] colour looks with the given kind of color vision. */
  function simulate(c, vision) {
    const m = VISION[vision].matrix;
    if (!m) return [c[0], c[1], c[2]];
    const r = LIN[clampByte(c[0])], g = LIN[clampByte(c[1])], b = LIN[clampByte(c[2])];
    return [
      toByte(m[0] * r + m[1] * g + m[2] * b),
      toByte(m[3] * r + m[4] * g + m[5] * b),
      toByte(m[6] * r + m[7] * g + m[8] * b),
    ];
  }

  // Linear light (0-1, in 4096 steps) -> sRGB byte, so whole images convert quickly.
  const UNLIN = new Uint8ClampedArray(4097);
  for (let i = 0; i <= 4096; i++) UNLIN[i] = toByte(i / 4096);

  /** Applies the simulation to RGBA pixels in place. */
  function simulateImage(data, vision) {
    const m = VISION[vision].matrix;
    if (!m) return data;
    const q = (v) => UNLIN[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
    for (let i = 0; i < data.length; i += 4) {
      const r = LIN[data[i]], g = LIN[data[i + 1]], b = LIN[data[i + 2]];
      data[i] = q(m[0] * r + m[1] * g + m[2] * b);
      data[i + 1] = q(m[3] * r + m[4] * g + m[5] * b);
      data[i + 2] = q(m[6] * r + m[7] * g + m[8] * b);
    }
    return data;
  }

  const hex = (c) => '#' + [0, 1, 2].map((i) => clampByte(c[i]).toString(16).padStart(2, '0')).join('');

  HC.color = { luminance, contrast, lab, deltaE, simulate, simulateImage, VISION, hex };
  if (typeof module !== 'undefined') module.exports = HC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
