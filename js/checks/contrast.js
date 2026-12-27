/* Does the text stand out from what is behind it?
 * Ratios: WCAG 2.1 (1.4.3) and Xbox Accessibility Guideline 102 both use 4.5, or 3 for large text. */
(function (root) {
  'use strict';
  const HC = root.HUDCheck, C = HC.color;
  const LARGE = 36 / 1.28 / 1080; // "large text" on a PC is 36 px tall at 1080p, as a share of screen height

  HC.addCheck({
    id: 'contrast',
    name: 'Contrast',
    about: 'Text needs to be clearly lighter or darker than what is behind it.',
    run({ texts, image }) {
      const out = [];
      for (const t of texts) {
        const ratio = C.contrast(t.fg, t.bg), large = t.letter / image.height >= LARGE;
        const need = large ? 3 : 4.5;
        const shown = Math.floor(ratio * 10) / 10;
        if (ratio < need) {
          out.push({
            level: ratio < 3 ? 'problem' : 'warning',
            title: ratio < 3 ? 'Text is hard to see' : 'Text could stand out more',
            detail: `The contrast between this text and its background is ${shown} to 1. ${large ? 'Large text' : 'Text'} this size needs at least ${need} to 1.`,
            fix: 'Make the text lighter or darker, or put an outline or a dark box behind it.',
            box: t.box, text: t, colors: [t.fg, t.bg], weight: need / ratio,
          });
        }
      }
      return out.sort((a, b) => b.weight - a.weight);
    },
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
