// Chord-name parsing + song-text parsing. Pure functions, no audio.
const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const QUALITY: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7], M: [0, 4, 7], '5': [0, 7],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], M7: [0, 4, 7, 11], mmaj7: [0, 3, 7, 11],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], '+': [0, 4, 8],
  sus: [0, 5, 7], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], '9': [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14],
};

/** A parsed chord: pitch classes 0–11 and intervals above the root in semitones. */
export interface Chord {
  name: string;
  root: number;
  bass: number;
  intervals: number[];
}

/**
 * One piece of a sheet line: lyric text, a chord (index into the song's `chords`), or — in the
 * copies edit mode works on — a chord by `name`. `meta` marks the "Tone [X]" line.
 */
export interface Segment {
  text?: string;
  chord?: number;
  name?: string;
  meta?: boolean;
}

export interface Song {
  lines: Segment[][];
  chords: string[];
  key: string | null;
}

// Quality chars are restricted so "[Chorus]" / "[Intro]" aren't taken for chords.
/** "No chord": a rest, the band stops (a chip that plays nothing). */
export const REST = 'N.C.';
const REST_RE = /^N\.?C\.?$/i;

export const CHORD_RE = /^([A-G])([#b]?)((?:maj|min|dim|aug|sus|add|m|M|\d|[#b+()-])*)(?:\/([A-G])([#b]?))?$/;

function pitchClass(letter: string, accidental: string, transpose = 0): number {
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return ((LETTER[letter] ?? 0) + shift + transpose + 120) % 12;
}

/** Parses a chord name ("D/F#", "Ebmaj7"), transposed by `transpose` semitones; null if not a chord. */
export function parseChord(name: string, transpose = 0): Chord | null {
  const m = CHORD_RE.exec(name.trim());
  if (!m) return null;
  const [, letter = 'C', acc = '', quality = '', bassLetter, bassAcc = ''] = m;
  const root = pitchClass(letter, acc, transpose);
  const bass = bassLetter ? pitchClass(bassLetter, bassAcc, transpose) : root;
  // ponytail: unknown qualities fall back to minor/major triad (+b7 if "7" appears); extend QUALITY when one sounds wrong
  let intervals = QUALITY[quality];
  if (!intervals) {
    intervals = /^m(?!aj)/.test(quality) ? [0, 3, 7] : quality.startsWith('dim') ? [0, 3, 6] : [0, 4, 7];
    if (quality.includes('7')) intervals = [...intervals, quality.includes('maj7') ? 11 : 10];
  }
  const shown = NAMES[root] + quality + (bassLetter ? '/' + NAMES[bass] : '');
  return { name: shown, root, bass, intervals };
}

/** MIDI notes: bass in octave 2, chord tones kept around F3–E5 to avoid mud. */
export function voicing(c: Chord): { bass: number; tones: number[] } {
  let base = 48 + c.root;
  if (base < 53) base += 12;
  return { bass: 36 + c.bass, tones: c.intervals.map((i) => base + i) };
}

/**
 * The chord's fifth in the bass octave (MIDI 36–47), for a root–fifth alternating bass. Taken from
 * the root, not the slash bass (C/E alternates E and G, not E and B); dim/aug use their own fifth.
 */
export function bassFifth(c: Chord): number {
  const fifth = c.intervals.find((i) => i >= 6 && i <= 8) ?? 7;
  return 36 + ((c.root + fifth) % 12);
}

/** Text with inline [Chord] markers (also [[Chord]]) -> lines of segments + flat chord list. */
export function parseSong(text: string): Song {
  const lines: Segment[][] = [];
  const chords: string[] = [];
  let key: string | null = null;
  for (const raw of text.replace(/ /g, ' ').split(/\r?\n/)) {
    const tone = /^\s*tone\s*:?\s*\[+([^\]]+)\]+\s*$/i.exec(raw);
    if (tone?.[1]) {
      key = tone[1].trim();
      lines.push([{ text: raw, meta: true }]);
      continue;
    }
    const segs: Segment[] = [];
    let last = 0;
    for (const m of raw.matchAll(/\[+([^[\]]+)\]+/g)) {
      const name = (m[1] ?? '').trim();
      if (!CHORD_RE.test(name) && !REST_RE.test(name)) continue;
      if (m.index > last) segs.push({ text: raw.slice(last, m.index) });
      segs.push({ chord: chords.length });
      chords.push(name);
      last = m.index + m[0].length;
    }
    if (last < raw.length || !segs.length) segs.push({ text: raw.slice(last) });
    lines.push(segs);
  }
  return { lines, chords, key };
}

/** Inverse of parseSong. `lines` may use { name } instead of { chord } (edit mode works on names). */
export function songText(lines: Segment[][], chords: string[] = []): string {
  return lines.map((segs) => segs.map((t) =>
    t.name !== undefined ? `[${t.name}]` : t.chord !== undefined ? `[${chords[t.chord]}]` : t.text,
  ).join('')).join('\n');
}

/** Nearest offset in `text` that doesn't cut a word: start/end, or right next to whitespace. */
export function snapToWordGap(text: string, off: number): number {
  const ok = (i: number) =>
    i <= 0 || i >= text.length || /\s/.test(text[i - 1] ?? '') || /\s/.test(text[i] ?? '');
  for (let d = 0; d <= text.length; d++) {
    if (ok(off - d)) return Math.max(off - d, 0);
    if (ok(off + d)) return Math.min(off + d, text.length);
  }
  return off;
}

export type BreakKind = 'rest' | 'loop';

const chordNames = (line: Segment[] = []) => line.flatMap((s) => (s.name ? [s.name] : []));
const isBreak = (line: Segment[] = []) =>
  line.some((s) => s.name) && line.every((s) => s.name || !/\S/.test(s.text ?? ''));

/**
 * Add one bar of break after lyric line `at`: a rest (`N.C.`), or the next chord of that line's
 * progression (or the nearest chorded line above), so repeated clicks loop it. Extends the break
 * line right after `at` when there is one, else starts a new one (chord-only lines last a bar per chord).
 * @param lines edit-mode lines (chords by `name`), changed in place
 */
export function addBreakBar(lines: Segment[][], at: number, kind: BreakKind): void {
  let names: string[] = [];
  for (let l = at; kind === 'loop' && l >= 0 && !names.length; l--) {
    if (isBreak(lines[l])) continue;
    names = chordNames(lines[l]).filter((n, k, all) => n !== REST && n !== all[k - 1]); // repeats once
  }
  const next = lines[at + 1];
  const target = next && isBreak(next) ? next : undefined;
  const name = names.length ? names[chordNames(target).length % names.length] ?? REST : REST;
  if (target) target.push({ text: ' ' }, { name });
  else lines.splice(at + 1, 0, [{ name }]);
}
