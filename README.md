# CloudLyrics Effects

Small timed effects on single words of synced lyrics: drop, flash, shake, echo, fade, pulse, sway, rush, float, turn, shine and fireworks.

It is one script and one stylesheet, with no dependencies, no network access and no storage. You give it your words, the elements that show them and the playback time. It works with any lyrics display that has word timing.

It was made for [CloudLyrics](https://www.cloudlyrics.org/), which shows synced lyrics on SoundCloud, and is shared so other lyrics extensions can use it too.

[Try the interactive playground](https://www.cloudlyrics.org/effects/) or [suggest an effect](https://github.com/coolnerdave/cloudlyrics-effects/issues/new).

To try it offline, download the repository and open `demo/index.html` in a browser.

## Use it

Load `word-effects.css` and `word-effects.js`. In an extension, list them before your own content script. The script defines `WordEffects`; it also works with `require`.

```js
const words = WordEffects.wordsFrom(lines);   // or build the list yourself
const player = WordEffects.create({
  element: word => document.querySelectorAll(`[data-line="${word.line}"] .word`)[word.k]
});
player.setWords(words);
player.setCues(WordEffects.cleanCues(cues, songSeconds));

function frame() {
  player.tick(positionMs, { paused, lines: [currentLine] });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

A word is `{ line, k, start, end }`: its line number, its place in that line, and its times in milliseconds. `wordsFrom` makes them from lines shaped like `{ words: [{ text, ms, endMs }] }`, where each piece is a word or a syllable.

| Call | What it does |
| --- | --- |
| `setWords(words)` | Sets the song's words. Pass `[]` when the song changes. |
| `setCues(cues)` | Sets the effects. See [FORMAT.md](FORMAT.md). |
| `tick(ms, { paused, lines })` | Call once a frame. `lines` holds the numbers of the lines being sung, so a faded word knows when its line has ended. |
| `refresh()` | Call when the same words move to other elements. |
| `preview(from, to, effect)` | Shows an effect on a range of words without playback. |
| `stop()` | Ends everything that is running. |
| `busy` | Whether anything is running. |

`WordEffects.setRange(cues, words, from, to, effect)` returns new cues with an effect placed on a range of words, or removed when `effect` is `null`. An editor needs little else.

## What your page needs

- **Word timing.** Lines with only a start time cannot show effects.
- **One element for each word**, `display: inline-block`, with its `::after` free. The word itself moves only through `translate`, `rotate`, `scale` and `opacity`, so your own `transform` is left alone. Sway also sets `transform-origin` to the top edge while it runs. Fireworks puts a `canvas` inside the word and removes it afterwards, so read a word's text with `textContent`, not from its child nodes.
- **Matching word groups.** If you draw words yourself, use `WordEffects.wordStarts(pieces)` to decide where each one begins, so your elements and the effects count the same words.

Set `--wfx-flash` and `--wfx-glow` to change the colour of the light. Both are white, which suits a dark background. On a light one, set `--wfx-trail` to a darker colour so the blur, rings and reflection can be seen. `--wfx-spark-1`, `-2` and `-3` colour the fireworks.

## Built in

- Nothing runs when the reader has asked for reduced motion.
- There is never more than one flash a second.
- Seeking does not play the effects it skipped, and pausing holds the one in progress.
- Screen readers do not hear the copied text that draws the light, in browsers that support alternative text for generated content.

## Languages

Words are separated at spaces. Chinese, Japanese, Thai, Lao, Khmer and Burmese are split with the browser's `Intl.Segmenter`. A timed piece is never cut, so if a source times a whole phrase as one piece, the effect covers the phrase. Splits can differ slightly between browsers. A browser without `Intl.Segmenter` treats an unspaced run as one word.

## Tests

`node --test`

## Licence

MIT, the licence Better Lyrics uses for its own reusable lyrics renderer. See [LICENSE](LICENSE).
