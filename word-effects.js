// ============================================================
// CloudLyrics Effects 0.1.0
// https://github.com/coolnerdave/cloudlyrics-effects
// Small timed effects on single words of synced lyrics. No dependencies, no network,
// no storage. The host supplies the words, their elements and the playback time.
// Use with word-effects.css. See README.md and FORMAT.md.
// SPDX-License-Identifier: MIT
// ============================================================

var WordEffects = (() => {
  const VERSION = 1;        // of the cue format
  const EFFECTS = Object.freeze(["drop","flash","shake","echo","fade"]);
  const MAX_CUES = 24, MAX_WORDS = 6;
  const NEAR = 250;         // how far a cue may sit from its word, in ms
  const LATE = 250;         // how late an effect may still start, in ms
  const JUMP = 600;         // a longer step than this is a seek
  const FLASH_GAP = 1000;   // never more than one flash a second
  const LEAD = { drop: 240 }; // the word lifts first, then falls on its own start

  // ── Cues ────────────────────────────────────────────────────
  // [{ at, words, effect }]: start of the first word in ms, how many words, which effect.
  // Never lyric text. Unknown fields and malformed cues are dropped.

  const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

  function cleanCues(list, seconds) {
    if (!Array.isArray(list)) return [];
    const seen = new Set(), out = [];
    for (const cue of list.slice(0,500)) {
      if (!cue || typeof cue !== "object" || !whole(cue.at,0,seconds*1000) || !whole(cue.words,1,MAX_WORDS) ||
          !EFFECTS.includes(cue.effect) || seen.has(cue.at)) continue;
      seen.add(cue.at);
      out.push({ at: cue.at, words: cue.words, effect: cue.effect });
    }
    return out.sort((a,b) => a.at-b.at).slice(0,MAX_CUES);
  }

  // ── Words ───────────────────────────────────────────────────

  // Scripts written without spaces between words.
  const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u30fc]/u;
  let segmenter;

  // Which timed pieces begin a new word. Pieces are syllables or words: spaces separate
  // them, and scripts without spaces are split where the browser finds a word boundary.
  // A piece is never cut, so every word keeps its own timing.
  function wordStarts(pieces) {
    const texts = pieces.map(piece => piece.text || ""), starts = texts.map((text,i) =>
      !i || /^\s/.test(text) || /\s$/.test(texts[i-1]));
    const edge = i => UNSPACED.test([...texts[i-1]].at(-1) || "") && UNSPACED.test([...texts[i]][0] || "");
    if (!texts.some((_,i) => i && !starts[i] && edge(i))) return starts;
    segmenter ??= typeof Intl === "object" && Intl.Segmenter ? new Intl.Segmenter(undefined,{ granularity:"word" }) : null;
    if (!segmenter) return starts;
    const bounds = new Set(Array.from(segmenter.segment(texts.join("")),part => part.index));
    let offset = 0;
    return texts.map((text,i) => {
      const start = starts[i] || (edge(i) && bounds.has(offset));
      offset += text.length;
      return start;
    });
  }

  // Lines of timed pieces, [{ words: [{ text, ms, endMs }] }], to whole words. k counts words within a line.
  function wordsFrom(lines) {
    const out = [];
    (lines || []).forEach((line,i) => {
      if (line.instrumental || !line.words?.length) return;
      const starts = wordStarts(line.words);
      let k = 0, open;
      line.words.forEach((piece,j) => {
        if (starts[j]) out.push(open = { line:i, k:k++, start:piece.ms, end:piece.ms });
        if (piece.endMs > open.end) open.end = piece.endMs;
      });
    });
    return out;
  }

  // Each cue takes the word that starts nearest to it, and stays inside that line.
  function resolve(cues, words) {
    const taken = new Set(), out = [];
    for (const cue of cues) {
      let from = -1, best = NEAR + 1;
      words.forEach((word,i) => {
        const gap = Math.abs(word.start-cue.at);
        if (gap < best) { best = gap; from = i; }
      });
      if (from < 0 || taken.has(from)) continue;
      let to = from;
      while (to+1 < words.length && to-from+1 < cue.words && words[to+1].line === words[from].line && !taken.has(to+1)) to++;
      for (let i=from; i<=to; i++) taken.add(i);
      out.push({ cue, from, to });
    }
    return out;
  }

  // A flash blooms once across all its words. The others follow word by word.
  function timeline(resolved, words) {
    const out = [];
    for (const { cue, from, to } of resolved) {
      const step = cue.effect === "flash" ? to-from+1 : 1;
      for (let i=from; i<=to; i+=step) {
        const word = words[i];
        out.push({ effect:cue.effect, from:i, to:i+step-1, start:word.start,
          at:word.start-(LEAD[cue.effect] || 0), span:word.end-word.start });
      }
    }
    return out.sort((a,b) => a.at-b.at);
  }

  // Take a range of words out of the cues, keeping what lies on either side of it.
  function cutRange(cues, words, from, to) {
    const resolved = resolve(cues,words), out = [];
    for (const cue of cues) {
      const hit = resolved.find(r => r.cue === cue);
      if (!hit || hit.to < from || hit.from > to) { out.push(cue); continue; }
      if (hit.from < from) out.push({ ...cue, words:from-hit.from });
      if (hit.to > to) out.push({ ...cue, at:Math.round(words[to+1].start), words:hit.to-to });
    }
    return out;
  }

  function setRange(cues, words, from, to, effect) {
    const rest = cutRange(cues,words,from,to);
    if (!effect) return rest;
    const at = Math.round(words[from].start);
    return [...rest.filter(cue => cue.at !== at),{ at, words:Math.min(MAX_WORDS,to-from+1), effect }].sort((a,b) => a.at-b.at);
  }

  // ── Timing ──────────────────────────────────────────────────

  // Follows the word clock. A seek drops whatever was running and never plays what it skipped.
  function createSchedule({ play, stop, pause }) {
    let events = [], next = 0, last = null, held = false;
    return {
      set(list) { events = list; last = null; stop(); },
      tick(ms, paused) {
        if (last === null || ms < last-LATE || ms-last > JUMP) {
          if (last !== null) stop();
          next = 0;
          while (next < events.length && events[next].start+LATE <= ms) next++;
        }
        last = ms;
        if (paused !== held) pause(held = paused);
        if (paused) return;
        while (next < events.length && events[next].at <= ms) {
          const event = events[next++];
          if (ms < event.start+LATE) play(event,ms-event.at);
        }
      }
    };
  }

  function createFlashLimit() {
    let last = -Infinity;
    return now => now-last < FLASH_GAP ? false : (last = now, true);
  }

  // ── Motion ──────────────────────────────────────────────────
  // The word itself only moves through translate and opacity, which leave the lift's
  // transform and the letters' measured widths alone. Light and ghosts are a copy of
  // the word drawn by ::after, so the sung letters are never touched.

  const at = (offset, frame, easing) => ({ offset, ...frame, ...(easing ? { easing } : {}) });
  const y = em => ({ translate:"0 " + em + "em" });
  const MOTION = {
    drop: () => ({ ms:640, word:[at(0,y(0),"cubic-bezier(.2,.7,.3,1)"), at(.375,y(-.42),"cubic-bezier(.55,0,.9,.5)"),
      at(.67,y(0),"ease-out"), at(.8,y(-.05),"ease-in"), at(1,y(0))] }),
    flash: () => ({ ms:700, copy:[at(0,{opacity:0},"ease-out"), at(.08,{opacity:1},"ease-out"), at(.3,{opacity:.5},"ease-out"), at(1,{opacity:0})] }),
    shake: () => ({ ms:420, word:[[0,0],[-.05,.012],[.045,-.016],[-.038,.012],[.03,-.008],[-.02,.005],[.01,0],[0,0]]
      .map(([x,dy]) => ({ translate:x + "em " + dy + "em" })) }),
    echo: () => ({ ms:1100, copy:[at(0,{opacity:0,translate:"0 0"},"ease-out"), at(.18,{opacity:1,translate:".05em .02em"},"cubic-bezier(.2,.5,.5,1)"),
      at(1,{opacity:0,translate:".3em .12em"})] }),
    fade: (span, preview) => {
      const ms = Math.max(500,Math.min(1100,span+150));
      return { ms:preview ? ms+700 : ms, keep:!preview,
        word:preview ? [at(0,{opacity:1},"ease-in-out"), at(ms/(ms+700),{opacity:.3}), at((ms+350)/(ms+700),{opacity:.3},"ease-in"), at(1,{opacity:1})]
          : [at(0,{opacity:1},"ease-in-out"), at(1,{opacity:.3})],
        copy:[at(0,{opacity:0,translate:"0 0"},"ease-out"), at(.3,{opacity:.8,translate:"0 -.06em"},"ease-out"), at(preview ? .6 : 1,{opacity:0,translate:"0 -.24em"})].concat(preview ? at(1,{opacity:0,translate:"0 -.24em"}) : []) };
    }
  };

  // One flash limit for the whole page, however many players share it.
  const mayFlash = createFlashLimit();
  const quiet = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches:false };

  // element(word, index) returns the element showing that word now, or null.
  function create({ element }) {
    let words = [], cues = [];
    const running = new Set();

    function finish(item) {
      running.delete(item);
      for (const motion of item.motions) motion.cancel();
      item.node.removeAttribute("data-wfx");
      item.node.removeAttribute("data-wfx-text");
      item.node.classList.remove("wfx-wraps");
    }
    // Previews carry on unless asked for too.
    function stop(previews = true) {
      for (const item of [...running]) if (previews || !item.preview) finish(item);
    }

    function animate(index, effect, { span = 400, elapsed = 0, preview = false }) {
      const node = element(words[index],index);
      if (!node?.animate) return;
      for (const item of [...running]) if (item.node === node) finish(item);
      const plan = MOTION[effect](span,preview);
      const item = { node, preview, keep:plan.keep, motions:[], line:words[index].line };
      if (plan.copy) {
        const style = getComputedStyle(node);
        node.classList.toggle("wfx-wraps",node.offsetHeight > 1.6*parseFloat(style.lineHeight));
        node.setAttribute("data-wfx-text",node.textContent);
      }
      node.setAttribute("data-wfx",effect);
      for (const [frames,pseudoElement] of [[plan.word],[plan.copy,"::after"]]) {
        if (!frames) continue;
        const motion = node.animate(frames,{ duration:plan.ms, fill:plan.keep ? "forwards" : "none", ...(pseudoElement ? { pseudoElement } : {}) });
        motion.currentTime = Math.min(elapsed,plan.ms-1);
        item.motions.push(motion);
      }
      running.add(item);
      item.motions[0].onfinish = () => { if (plan.keep) item.kept = true; else finish(item); };
    }

    // A faded word stays at the brightness of a finished line until its line is one.
    function releaseFaded(lines) {
      for (const item of running) {
        if (item.preview || item.releasing || !item.keep || lines.includes(item.line)) continue;
        item.releasing = true;
        const motion = item.node.animate([{ opacity:.3 },{ opacity:1 }],{ duration:260, easing:"ease-in" });
        for (const old of item.motions) old.cancel();
        item.motions = [motion];
        motion.onfinish = () => finish(item);
      }
    }

    function perform(from, to, effect, options) {
      if (quiet.matches || !words[from]) return;
      if (effect === "flash" && !mayFlash(performance.now())) return;
      for (let i=from; i<=to; i++) animate(i,effect,options);
    }

    const schedule = createSchedule({
      play: (event, elapsed) => perform(event.from,event.to,event.effect,{ span:event.span, elapsed }),
      stop: () => stop(false),
      pause: on => { for (const item of running) if (!item.preview && !item.kept) for (const m of item.motions) on ? m.pause() : m.play(); }
    });
    // Also call this when the same words move to other elements.
    const refresh = () => schedule.set(timeline(resolve(cues,words),words));

    return {
      get busy() { return running.size > 0; },
      setWords(list) { words = list || []; refresh(); },
      setCues(list) { cues = list || []; refresh(); },
      refresh, stop,
      // Once a frame. lines holds the numbers of the lines being sung.
      tick(ms, { paused = false, lines = [] } = {}) {
        if (quiet.matches) { if (running.size) stop(); return; }
        if (running.size) releaseFaded(lines);
        schedule.tick(ms,paused);
      },
      // Show an effect on a range of words without playback.
      preview(from, to, effect) {
        if (!EFFECTS.includes(effect) || !words[from]) return;
        if (effect === "flash") return perform(from,to,effect,{ preview:true });
        for (let i=from; i<=to; i++) perform(i,i,effect,{ preview:true, span:words[i].end-words[i].start,
          elapsed:words[from].start-words[i].start });
      }
    };
  }

  return { VERSION, EFFECTS, MAX_CUES, MAX_WORDS, create, cleanCues, wordStarts, wordsFrom, resolve, setRange,
    timeline, createSchedule, createFlashLimit };
})();
if (typeof module === "object" && module.exports) module.exports = WordEffects;
