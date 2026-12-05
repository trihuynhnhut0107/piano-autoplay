// Chord durations (in beats) from where the chords sit in the lyrics. Pure, rule-based, no audio.
// The rules and why they hold are in docs/chord-timing.md; keep the two in step.

const HOLD = 2; // extra weight (in syllables) for a line's last chord: the held note + breath at a phrase end
const MAX_AUTO_BARS = 4; // a lyric line longer than 4 bars is rare; the Timing menu can override

const VOWELS = /[aeiouy]+/g;

/**
 * Sung syllables in one word. Vietnamese: one per word (diacritics stripped, so "người" -> "nguoi" -> 1).
 * English: vowel groups minus a silent final e.
 * ponytail: heuristic ("people" -> 1, "fire" -> 1); good enough to weight chords, not to count meter.
 */
export function syllables(word) {
  const w = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const n = (w.match(VOWELS) || []).length;
  return n > 1 && /[^aeiouy]e$/.test(w) ? n - 1 : n;
}

export const countSyllables = (text) => text.split(/\s+/).reduce((n, w) => n + syllables(w), 0);
/** True for a line of sung lyrics, not "Verse 2:", "[Chorus]", "ĐK" or a blank line. */
export const isSungText = (text) => countSyllables(text) >= 3 && !/:\s*$/.test(text);
const nextPow2 = (x) => 2 ** Math.ceil(Math.log2(Math.max(1, x)));

/** Beats per bar from a hopamchuan rhythm tag: 3 for waltz-type rhythms, else 4. */
export const meterOf = (rhythm = '') => (/valse|waltz|boston/i.test(rhythm) ? 3 : 4);

// One entry per sheet line: its chords with the syllables sung over each, the pickup before the
// first chord (sung over the previous chord), and whether a chordless line is real lyrics.
function phrases(lines) {
  return lines.filter((l) => !l[0]?.meta).map((segs) => {
    const chords = [];
    let pickup = 0, text = '';
    for (const s of segs) {
      if (s.chord !== undefined) { chords.push({ i: s.chord, syl: 0 }); continue; }
      text += s.text;
      if (chords.length) chords.at(-1).syl += countSyllables(s.text);
      else pickup += countSyllables(s.text);
    }
    const lyric = !chords.length && isSungText(text);
    return { chords, lyric };
  });
}

// Song-wide bars per line: phrases are 1, 2 or 4 bars, and in sung pop about one syllable
// lands per beat, so the typical (median) line length picks the size.
function autoBars(ps, beatsPerBar) {
  const lens = ps.map((p) => p.chords.reduce((n, c) => n + c.syl, 0)).filter(Boolean)
    .sort((a, b) => a - b);
  if (!lens.length) return 2;
  const median = lens[lens.length >> 1];
  return Math.min(nextPow2(Math.ceil(median / beatsPerBar)), MAX_AUTO_BARS);
}

// Split one line of `bars` bars among its chords, in proportion to the syllables over each chord,
// snapped to strong beats: bar lines first, half-bars only when there are more chords than bars.
function fitLine(chords, bars, beatsPerBar) {
  const n = chords.length;
  const half = beatsPerBar % 2 ? beatsPerBar : beatsPerBar / 2; // 3/4 has no strong mid-bar beat
  while (n > (bars * beatsPerBar) / half) bars *= 2; // >2 changes per bar is rare when singing
  const grid = n <= bars ? beatsPerBar : half;
  const slots = (bars * beatsPerBar) / grid;
  const weights = chords.map((c, k) => c.syl + (k === n - 1 ? HOLD : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  const starts = [];
  let before = 0;
  weights.forEach((w, k) => {
    const ideal = Math.round((slots * before) / total);
    // each chord gets at least one slot and leaves one for every chord after it
    starts.push(k === 0 ? 0 : Math.min(Math.max(ideal, starts[k - 1] + 1), slots - (n - k)));
    before += w;
  });
  return starts.map((s, k) => ((starts[k + 1] ?? slots) - s) * grid);
}

/**
 * Beats each chord lasts, from the chord placement in the lyrics.
 * @param {Array} lines `parseSong(text).lines`
 * @param {{beatsPerBar?: number, barsPerLine?: number}} opts barsPerLine 0 = pick from the song
 * @returns {number[]} beats per chord, indexed like `parseSong(text).chords`
 */
export function chordBeats(lines, { beatsPerBar = 4, barsPerLine = 0 } = {}) {
  const ps = phrases(lines);
  const bars = barsPerLine || autoBars(ps, beatsPerBar);
  const beats = [];
  let last = -1;
  for (const p of ps) {
    if (!p.chords.length) {
      if (p.lyric && last >= 0) beats[last] += bars * beatsPerBar; // chordless line: chord rings on
      continue;
    }
    const sung = p.chords.some((c) => c.syl);
    // chord-only lines (intro, interlude): one bar per chord
    const fit = sung ? fitLine(p.chords, bars, beatsPerBar) : p.chords.map(() => beatsPerBar);
    p.chords.forEach((c, k) => (beats[c.i] = fit[k]));
    last = p.chords.at(-1).i;
  }
  return beats;
}
