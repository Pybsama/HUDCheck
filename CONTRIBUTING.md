# Helping with HUDCheck

There is nothing to install and nothing to build. Open `index.html` in a browser, change a file, reload.

To run the tests you need [Node.js](https://nodejs.org) 22 or newer:

```
node --test
```

## Add a check

A check is one file in `js/checks/`. This one warns when a screen has a lot of separate text on it:

```js
/* Is there too much to read at once? */
(function (root) {
  'use strict';
  const HC = root.HUDCheck;
  HC.addCheck({
    id: 'too-much-text',
    name: 'Amount of text',
    about: 'A screen full of text is hard to take in during play.',
    run({ image, texts, device, scale }) {
      if (texts.length <= 25) return [];
      return [{
        level: 'warning',
        title: 'A lot of text at once',
        detail: `There are ${texts.length} separate pieces of text on this screen.`,
        fix: 'Hide what the player does not need right now.',
        box: texts[0].box,
      }];
    },
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

Then add a `<script>` line for it in `index.html`, next to the other checks, and a test in `tests/hudcheck.test.js`.

What `run` is given:

| Name | What it is |
| --- | --- |
| `image` | The screenshot: `width`, `height` and `data` (red, green, blue, alpha for each pixel) |
| `texts` | Text that was found: `box`, `letter` (height of a capital letter in screenshot pixels), `fg` and `bg` (colors) |
| `device` | The chosen device from `js/devices.js` |
| `scale` | Multiply screenshot pixels by this to get pixels on the device |

What it returns is a list of findings. `level` is `'problem'` when an official rule is broken, and `'warning'` when a person should take a look. Add `text: t` when the finding is about one piece of text, so people can hide it if it isn't text.

Please base new rules on something people can look up, and link it in the pull request.

## Add a device

Add an entry to `js/devices.js` with a link to the rule in `source`.

## Improve the text finder

`js/core/textfinder.js` finds shapes that could be letters and lines them up. A small trained model (`js/core/text-model.js`) then decides which lines really are text.

To measure a change you need screenshots where the right answers are known. [tools/make-screenshots](tools/make-screenshots/README.md) makes them.

```
node tests/evaluate.js shots/test --stage=final
```

To train the model again, use the `train` set, never the `test` set. Otherwise the score no longer means anything.

```
node tools/train/collect.js shots/train rows.json 0 200
node tools/train/train.js rows.json --hold=0.2
node tools/train/train.js rows.json --write --threshold=0.65
```

## Words on the page

HUDCheck is for people who make games, not for accessibility experts. Say what is wrong and what to do about it, in short, plain sentences.
