// Fill chord names into lyric lines that have none, by reusing the song's own progressions.
// Rules and reasoning: docs/chord-timing.md §9. Pure, no audio.
import { parseSong, songText } from './chords.js';
import { countSyllables, isSungText, syllables } from './timing.js';

const normLyrics = (text) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

// Classify one sheet line. "chorded" lines keep their chords as syllable offsets.
function lineInfo(segs, chords) {
  if (segs[0]?.meta) return { kind: 'sep' };
  const marks = [];
  let syl = 0, text = '';
  for (const s of segs) {
    if (s.chord !== undefined) { marks.push({ name: chords[s.chord], at: syl }); continue; }
    syl += countSyllables(s.text);
    text += s.text;
  }
  // chord-only lines (intro) and headers split the song into blocks
  const kind = marks.length ? (syl ? 'chorded' : 'sep') : isSungText(text) ? 'bare' : 'sep';
  return { kind, marks, syl, text, lyrics: normLyrics(text) };
}

// Runs of consecutive lyric lines (chorded or bare), as arrays of line indexes.
function blocks(infos) {
  const out = [];
  let cur = null;
  infos.forEach((info, l) => {
    if (info.kind === 'sep') return (cur = null);
    if (!cur) out.push((cur = []));
    cur.push(l);
  });
  return out;
}

// The chorded block a bare block most likely repeats: same line count first (verse 2 = verse 1),
// then closest syllable counts, then the nearest one before it.
function bestTemplate(block, candidates, infos) {
  const sylDiff = (t) => block.reduce((d, l, k) =>
    d + (t[k] === undefined ? 0 : Math.abs(infos[l].syl - infos[t[k]].syl)), 0);
  const cost = (t) => [Math.abs(t.length - block.length), sylDiff(t), t[0] > block[0] ? 1 : 0,
    Math.abs(t[0] - block[0])];
  const better = (a, b) => {
    const [x, y] = [cost(a), cost(b)];
    const k = x.findIndex((v, i) => v !== y[i]);
    return k >= 0 && x[k] < y[k] ? a : b;
  };
  return candidates.reduce(better);
}

// Put `marks` (from a line of `fromSyl` syllables) into `text`, before the same relative syllable.
function placeChords(text, marks, fromSyl) {
  const total = countSyllables(text);
  const at = marks.map((m) => ({
    name: m.name,
    pos: fromSyl ? Math.round((m.at * total) / fromSyl) : 0,
  }));
  let out = '', start = 0, next = 0;
  for (const tok of text.split(/(\s+)/)) {
    const n = /\S/.test(tok) ? syllables(tok) : 0;
    if (n) {
      while (next < at.length && at[next].pos < start + n) out += `[${at[next++].name}]`;
      start += n;
    }
    out += tok;
  }
  while (next < at.length) out += ` [${at[next++].name}]`; // chord after the last word
  return out;
}

/**
 * Fill chords into sung lines that have none.
 * @param {string} text song text with [Chord] markers
 * @returns {{text: string, filled: number}} new text and how many lines got chords
 */
export function fillChords(text) {
  const song = parseSong(text);
  const infos = song.lines.map((segs) => lineInfo(segs, song.chords));
  const all = blocks(infos);
  const chorded = all.filter((b) => b.every((l) => infos[l].kind === 'chorded'));
  const candidates = chorded.length ? chorded
    : all.map((b) => b.filter((l) => infos[l].kind === 'chorded')).filter((b) => b.length);
  if (!candidates.length) return { text, filled: 0 }; // nothing to learn the progressions from
  const byLyrics = new Map();
  infos.forEach((info) => info.kind === 'chorded' && !byLyrics.has(info.lyrics) &&
    byLyrics.set(info.lyrics, info));

  const lines = song.lines.map((segs) => segs.map((t) =>
    t.chord !== undefined ? { name: song.chords[t.chord] } : { ...t }));
  let filled = 0;
  for (const block of all.filter((b) => b.some((l) => infos[l].kind === 'bare'))) {
    const tpl = bestTemplate(block, candidates, infos);
    block.forEach((l, k) => {
      if (infos[l].kind !== 'bare') return;
      // a repeated lyric (chorus) gets its own chords; otherwise the matching template line,
      // and the block's last line takes the template's last line, so the section ends on its cadence
      const last = k === block.length - 1;
      const from = byLyrics.get(infos[l].lyrics) ??
        infos[last ? tpl.at(-1) : tpl[k % tpl.length]];
      lines[l] = [{ text: placeChords(infos[l].text, from.marks, from.syl) }];
      filled++;
    });
  }
  return { text: filled ? songText(lines) : text, filled };
}
