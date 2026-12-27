/* Draws a made-up game scene with a few classic mistakes, so people can try HUDCheck
 * without a screenshot. Drawn in code: no image files and nobody else's artwork. */
(function (root) {
  'use strict';
  const HC = root.HUDCheck;
  HC.drawExample = function () {
    const W = 1920, H = 1080, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    let seed = 7;
    const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + ((seed - 1) / 2147483646) * (b - a); };
    const grad = (y0, y1, ...s) => { const q = g.createLinearGradient(0, y0, 0, y1); s.forEach((k, i) => q.addColorStop(i / (s.length - 1), k)); return q; };

    // Evening sky, sun and hills
    g.fillStyle = grad(0, 760, '#28425f', '#6d7f95', '#d9a679', '#f0c48c');
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fbe3b0';
    g.beginPath(); g.arc(1270, 560, 78, 0, 7); g.fill();
    const hill = (base, amp, step, color, off) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 6) g.lineTo(x, base - amp * (Math.sin(x / step + off) + 0.5 * Math.sin(x / (step * 0.43) + off * 2)));
      g.lineTo(W, H); g.fill();
    };
    hill(640, 60, 260, '#8b7f86', 1); hill(715, 52, 190, '#5f6b74', 3); hill(800, 40, 230, '#3f5551', 5);
    // Pines
    for (let i = 0; i < 46; i++) {
      const x = rnd(-20, W), y = 800 + rnd(-10, 70), s = rnd(60, 150);
      g.fillStyle = ['#24403c', '#2b4a41', '#1e3734'][i % 3];
      for (let k = 0; k < 4; k++) { const w = s * (0.2 + k * 0.09), t = y - s + k * s * 0.2; g.beginPath(); g.moveTo(x, t); g.lineTo(x + w, t + s * 0.36); g.lineTo(x - w, t + s * 0.36); g.fill(); }
    }
    // Ground and path
    g.fillStyle = grad(850, H, '#4c6245', '#2c3f2f'); g.fillRect(0, 862, W, H - 862);
    g.fillStyle = '#b79a6c'; g.beginPath(); g.moveTo(860, 862); g.lineTo(950, 862); g.lineTo(1290, H); g.lineTo(560, H); g.fill();
    for (let i = 0; i < 900; i++) { const x = rnd(0, W), y = rnd(870, H); g.strokeStyle = ['#5e7850', '#3b5239', '#728a58'][i % 3]; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-5, 5), y - rnd(5, 15)); g.stroke(); }
    // Cabin
    g.fillStyle = '#54382c'; g.fillRect(330, 716, 250, 160);
    g.fillStyle = '#3a2720'; g.beginPath(); g.moveTo(300, 726); g.lineTo(455, 616); g.lineTo(610, 726); g.fill();
    g.fillStyle = '#ffd98a'; g.fillRect(370, 762, 52, 46); g.fillRect(492, 762, 52, 46);
    g.fillStyle = '#2a1c17'; g.fillRect(434, 786, 44, 90);
    // Player and two others, a friend and an enemy
    const hero = (x, y, s, coat) => {
      g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(x, y, s * 0.32, s * 0.07, 0, 0, 7); g.fill();
      g.fillStyle = '#26231f'; g.fillRect(x - s * 0.14, y - s * 0.4, s * 0.11, s * 0.4); g.fillRect(x + s * 0.03, y - s * 0.4, s * 0.11, s * 0.4);
      g.fillStyle = coat; g.beginPath(); g.moveTo(x - s * 0.17, y - s * 0.76); g.lineTo(x + s * 0.17, y - s * 0.76); g.lineTo(x + s * 0.23, y - s * 0.3); g.lineTo(x - s * 0.23, y - s * 0.3); g.fill();
      g.fillStyle = '#d9a47c'; g.beginPath(); g.arc(x, y - s * 0.88, s * 0.12, 0, 7); g.fill();
      g.fillStyle = '#3b2a20'; g.beginPath(); g.arc(x, y - s * 0.92, s * 0.125, Math.PI, 0); g.fill();
    };
    hero(935, 1010, 260, '#2f5d7c'); hero(690, 905, 120, '#7a7362'); hero(1180, 915, 126, '#6b5a4b');

    const text = (s, x, y, size, color, font, weight, align) => {
      g.font = `${weight || 600} ${size}px ${font || '"Segoe UI", Roboto, Arial, sans-serif'}`;
      g.textAlign = align || 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = color; g.fillText(s, x, y);
    };
    const bar = (x, y, w, h, part, color) => { g.fillStyle = 'rgba(10,16,18,.78)'; g.fillRect(x, y, w, h); g.fillStyle = color; g.fillRect(x + 3, y + 3, (w - 6) * part, h - 6); };
    // Mistake: friend and enemy only differ by red and green.
    bar(640, 752, 100, 16, 0.85, '#6f9e2f'); bar(1130, 757, 100, 16, 0.75, '#d1552b');
    // Health and stamina (good: big, labelled, on a dark box)
    g.fillStyle = 'rgba(12,20,24,.82)'; g.fillRect(48, 48, 430, 118);
    text('Health', 68, 92, 28, '#ffffff'); text('86', 454, 92, 28, '#ffffff', null, 700, 'right');
    bar(68, 108, 390, 38, 0.86, '#d8dfe2');
    // Mistake: quest details are tiny.
    g.fillStyle = 'rgba(12,20,24,.72)'; g.fillRect(1480, 48, 392, 150);
    text('Before the Storm', 1502, 90, 28, '#ffffff');
    text('Find the ranger at the old cabin', 1502, 122, 14, '#e8eef0', null, 400);
    text('Collect 5 pieces of dry wood (2 / 5)', 1502, 146, 14, '#e8eef0', null, 400);
    text('Return before nightfall', 1502, 170, 14, '#e8eef0', null, 400);
    // Mistake: pale text on a pale sky.
    text('The wind is picking up. We should hurry.', 960, 690, 34, '#efd9b4', null, 600, 'center');
    // Ammo and prompts
    g.fillStyle = 'rgba(12,20,24,.82)'; g.fillRect(1600, 936, 272, 96);
    text('30', 1700, 1004, 56, '#ffffff', null, 700, 'right'); text('/ 120', 1722, 1004, 32, '#c9d3d7');
    g.fillStyle = 'rgba(12,20,24,.82)'; g.fillRect(48, 968, 300, 64);
    text('Hold E to talk', 72, 1010, 28, '#ffffff');
    text('Autosaved 12:47   v0.8.2', 1870, 1068, 12, '#dfe6df', null, 400, 'right');
    return c;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
