// Fill chord names into lyric lines that have none, by reusing the song's own progressions.
// Rules and reasoning: docs/chord-timing.md §9. Pure, no audio.
import { parseSong, songText } from './chords.ts';
import type { Segment } from './chords.ts';
import { countSyllables, isSungText, syllables } from './timing.ts';

interface Mark {
  name: string;
  at: number; // syllable offset the chord sits before
}

interface LineInfo {
  kind: 'chorded' | 'bare' | 'sep';
  marks: Mark[];
  syl: number;
  text: string;
  lyrics: string; // normalized, for spotting repeated lyrics
}

function normLyrics(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

// Classify one sheet line. "chorded" lines keep their chords as syllable offsets.
function lineInfo(segs: Segment[], chords: string[]): LineInfo {
  const marks: Mark[] = [];
  let syl = 0;
  let text = '';
  for (const s of segs) {
    if (s.chord !== undefined) {
      marks.push({ name: chords[s.chord] ?? '', at: syl });
      continue;
    }
    syl += countSyllables(s.text ?? '');
    text += s.text ?? '';
  }
  // the "Tone" line, chord-only lines (intro) and headers split the song into blocks
  let kind: LineInfo['kind'] = 'sep';
  if (!segs[0]?.meta && marks.length && syl) kind = 'chorded';
  else if (!segs[0]?.meta && !marks.length && isSungText(text)) kind = 'bare';
  return { kind, marks, syl, text, lyrics: normLyrics(text) };
}

// Runs of consecutive lyric lines (chorded or bare), as arrays of line indexes.
function blocks(infos: LineInfo[]): number[][] {
  const out: number[][] = [];
  let cur: number[] | null = null;
  infos.forEach((info, l) => {
    if (info.kind === 'sep') {
      cur = null;
      return;
    }
    if (!cur) out.push((cur = []));
    cur.push(l);
  });
  return out;
}

// The chorded block a bare block most likely repeats: same line count first (verse 2 = verse 1),
// then closest syllable counts, then the nearest one before it.
function bestTemplate(block: number[], candidates: number[][], infos: LineInfo[]): number[] {
  const syl = (l: number | undefined) => (l === undefined ? 0 : infos[l]?.syl ?? 0);
  const sylDiff = (t: number[]) =>
    block.reduce((d, l, k) => d + (t[k] === undefined ? 0 : Math.abs(syl(l) - syl(t[k]))), 0);
  const first = (b: number[]) => b[0] ?? 0;
  const cost = (t: number[]) => [Math.abs(t.length - block.length), sylDiff(t),
    first(t) > first(block) ? 1 : 0, Math.abs(first(t) - first(block))];
  const better = (a: number[], b: number[]) => {
    const [x, y] = [cost(a), cost(b)];
    const k = x.findIndex((v, i) => v !== y[i]);
    return k >= 0 && (x[k] ?? 0) < (y[k] ?? 0) ? a : b;
  };
  return candidates.reduce(better);
}

// Put `marks` (from a line of `fromSyl` syllables) into `text`, before the same relative syllable.
function placeChords(text: string, marks: Mark[], fromSyl: number): string {
  const total = countSyllables(text);
  const at = marks.map((m) => ({
    name: m.name,
    pos: fromSyl ? Math.round((m.at * total) / fromSyl) : 0,
  }));
  let out = '';
  let start = 0;
  let next = 0;
  for (const tok of text.split(/(\s+)/)) {
    const n = /\S/.test(tok) ? syllables(tok) : 0;
    if (n) {
      while (next < at.length && (at[next]?.pos ?? 0) < start + n) out += `[${at[next++]?.name}]`;
      start += n;
    }
    out += tok;
  }
  while (next < at.length) out += ` [${at[next++]?.name}]`; // chord after the last word
  return out;
}

// Blocks to copy progressions from: fully chorded ones, else the chorded lines of any block.
function templates(all: number[][], infos: LineInfo[]): number[][] {
  const isChorded = (l: number) => infos[l]?.kind === 'chorded';
  const full = all.filter((b) => b.every(isChorded));
  return full.length ? full : all.map((b) => b.filter(isChorded)).filter((b) => b.length);
}

/**
 * Fill chords into sung lines that have none.
 * @param text song text with [Chord] markers
 * @returns the new text and how many lines got chords
 */
export function fillChords(text: string): { text: string; filled: number } {
  const song = parseSong(text);
  const infos = song.lines.map((segs) => lineInfo(segs, song.chords));
  const all = blocks(infos);
  const candidates = templates(all, infos);
  if (!candidates.length) return { text, filled: 0 }; // nothing to learn the progressions from
  const byLyrics = new Map<string, LineInfo>();
  for (const info of infos) {
    if (info.kind === 'chorded' && !byLyrics.has(info.lyrics)) byLyrics.set(info.lyrics, info);
  }

  const lines: Segment[][] = song.lines.map((segs) => segs.map((t) =>
    t.chord !== undefined ? { name: song.chords[t.chord] } : { ...t }));
  let filled = 0;
  for (const block of all.filter((b) => b.some((l) => infos[l]?.kind === 'bare'))) {
    const tpl = bestTemplate(block, candidates, infos);
    block.forEach((l, k) => {
      const info = infos[l];
      if (info?.kind !== 'bare') return;
      // a repeated lyric (chorus) gets its own chords; otherwise the matching template line,
      // and the block's last line takes the template's last line, so the section ends on its cadence
      const last = k === block.length - 1;
      const tplLine = last ? tpl.at(-1) : tpl[k % tpl.length];
      const from = byLyrics.get(info.lyrics) ?? (tplLine === undefined ? undefined : infos[tplLine]);
      if (!from) return;
      lines[l] = [{ text: placeChords(info.text, from.marks, from.syl) }];
      filled++;
    });
  }
  return { text: filled ? songText(lines) : text, filled };
}
