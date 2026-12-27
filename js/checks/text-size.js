/* Is the text tall enough to read on this device? */
(function (root) {
  'use strict';
  const HC = root.HUDCheck;
  // From the top of tall letters to the bottom of g, p and y, compared with a capital letter.
  const LINE = 1.28;

  HC.addCheck({
    id: 'text-size',
    name: 'Text size',
    about: 'Text that is easy to read on your monitor can be tiny on a small or faraway screen.',
    run({ texts, device, scale }) {
      const out = [];
      for (const t of texts) {
        const tall = t.letter * scale * (device.textRule === 'line' ? LINE : 1);
        if (tall >= device.goodText - 0.5) continue;
        const bad = tall < device.minText - 0.5;
        const px = Math.max(1, Math.round(tall));
        const line = device.textRule === 'line';
        const what = line ? 'This text' : 'These letters', need = line ? 'It needs' : 'They need';
        out.push({
          level: bad ? 'problem' : 'warning',
          title: bad ? 'Text is too small' : 'Text is on the small side',
          detail: `${what} would be about ${px} pixels tall on ${device.on}. ` +
            (bad ? `${need} at least ${device.minText}.` : `${line ? 'It passes' : 'They pass'} the minimum of ${device.minText}, but ${device.goodText} is recommended.`),
          fix: `Make it about ${Math.max(1.1, Math.ceil((device.goodText / tall) * 10) / 10)} times bigger.`,
          box: t.box, text: t, weight: device.goodText / tall,
        });
      }
      return out.sort((a, b) => b.weight - a.weight);
    },
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
