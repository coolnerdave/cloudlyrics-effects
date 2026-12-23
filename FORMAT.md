# Cue format, version 1

A cue places one effect on one or more words, by time:

```json
{ "at": 4600, "words": 2, "effect": "echo" }
```

| Field | Meaning |
| --- | --- |
| `at` | Start of the first word, in whole milliseconds from the start of the recording |
| `words` | How many words, 1 to 6. They stay within one line. |
| `effect` | `drop`, `flash`, `shake`, `echo`, `fade`, `pulse`, `sway`, `rush`, `float`, `turn`, `shine` or `fireworks`. The last seven need library 0.2.0; earlier versions skip them. |

A song has at most 24 cues, and no two share the same `at`. Readers must ignore fields they do not know and skip cues they cannot read.

**Cues never contain lyric text.** This keeps them free of copyrighted words, and lets one set of cues work with any lyrics source.

## Finding the word

A cue belongs to the word whose start is nearest to `at`, if that is within 250 ms. If no word is that close, the cue is skipped. Two lyrics sources can differ by a little and still show the effect on the same word.

## A song's file

To save or exchange the cues for a recording:

```json
{
  "v": 1,
  "song": { "artist": "example singer", "title": "paper lantern", "seconds": 134 },
  "cues": [
    { "at": 4600, "words": 2, "effect": "echo" }
  ]
}
```

`v` is the format version. A reader must leave a file with a higher version alone. `artist` and `title` are lower case. `seconds` is the length of the recording; treat recordings more than two seconds apart as different, because a remix or an edit moves every word.

The library itself reads only the `cues` list, through `WordEffects.cleanCues(cues, seconds)`. Matching songs is up to the host.
