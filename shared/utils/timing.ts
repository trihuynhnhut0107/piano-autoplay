// Chord durations (in beats) from where the chords sit in the lyrics. Pure, rule-based, no audio.
// The rules and why they hold are in docs/chord-timing.md; keep the two in step.
import type { Segment, Song } from './chords.ts';
import { chordRoles } from './rounds.ts';
import type { Role } from './rounds.ts';

const HOLD = 2; // extra weight (in syllables) for a line's last chord: the held note + breath at a phrase end
const MAX_AUTO_BARS = 4; // a lyric line longer than 4 bars is rare (8 short 3/4 bars); the Timing menu can override
// Average sung syllables per second over a line (held notes and breaths included). A syllable lasts
// about as long in seconds at any tempo, so this puts 2 syllables per beat (eighth notes) below
// ~85 BPM and 1 per beat (quarter notes) above it. See docs/chord-timing.md §3.
const SYLLABLES_PER_SECOND = 2.1;

const VOWELS = /[aeiouy]+/g;

/**
 * Sung syllables in one word. Vietnamese: one per word (diacritics stripped, so "người" -> "nguoi" -> 1).
 * English: vowel groups minus a silent final e.
 * ponytail: heuristic ("people" -> 1, "fire" -> 1); good enough to weight chords, not to count meter.
 */
export function syllables(word: string): number {
  const w = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const n = (w.match(VOWELS) ?? []).length;
  return n > 1 && /[^aeiouy]e$/.test(w) ? n - 1 : n;
}

export function countSyllables(text: string): number {
  return text.split(/\s+/).reduce((n, w) => n + syllables(w), 0);
}

/** True for a line of sung lyrics, not "Verse 2:", "[Chorus]", "ĐK" or a blank line. */
export function isSungText(text: string): boolean {
  return countSyllables(text) >= 3 && !/:\s*$/.test(text);
}

const nextPow2 = (x: number) => 2 ** Math.ceil(Math.log2(Math.max(1, x)));

/**
 * How a time signature counts. `beatsPerBar` counts the beat BPM measures (in 12/8 the dotted
 * quarter, so 4), `subdivision` is how many eighths fill one beat: 2 (simple) or 3 (compound).
 * `groups` splits the bar's beats where the bass falls (4/4 = 2+2: bass on 1 and 3; 5/4 = 3+2).
 */
export interface MeterInfo {
  beatsPerBar: number;
  subdivision: number;
  groups: number[];
}

// ponytail: the usual simple and compound meters; odd eighth meters (5/8, 7/8) would need an
// eighth-note beat, add them when a song needs one
export const METERS = {
  '2/4': { beatsPerBar: 2, subdivision: 2, groups: [2] },
  '3/4': { beatsPerBar: 3, subdivision: 2, groups: [3] },
  '4/4': { beatsPerBar: 4, subdivision: 2, groups: [2, 2] },
  '5/4': { beatsPerBar: 5, subdivision: 2, groups: [3, 2] },
  '6/4': { beatsPerBar: 6, subdivision: 2, groups: [3, 3] },
  '7/4': { beatsPerBar: 7, subdivision: 2, groups: [2, 2, 3] },
  '6/8': { beatsPerBar: 2, subdivision: 3, groups: [2] },
  '9/8': { beatsPerBar: 3, subdivision: 3, groups: [3] },
  '12/8': { beatsPerBar: 4, subdivision: 3, groups: [2, 2] },
} satisfies Record<string, MeterInfo>;

/** Time signatures the player can arrange for. */
export type Meter = keyof typeof METERS;

/** Even bars split in half on a strong beat; odd ones (3/4, 5/4, 9/8) have no half-bar. */
export const hasHalfBar = (m: Meter) => METERS[m].beatsPerBar % 2 === 0;

/**
 * Time signature from a hopamchuan rhythm tag: a signature written in it ("6/8") wins; valse/boston
 * are 3/4, paso doble/march/polka 2/4, slow rock and blues swing in 12/8 (four beats of three
 * eighths), everything else (ballad, bolero, pop…) is 4/4.
 */
export function meterOf(rhythm = ''): Meter {
  const written = /\d+\/\d+/.exec(rhythm)?.[0];
  if (written && written in METERS) return written as Meter;
  if (/valse|waltz|boston/i.test(rhythm)) return '3/4';
  if (/paso|march|polka/i.test(rhythm)) return '2/4';
  if (/slow\s*rock|blues|shuffle/i.test(rhythm)) return '12/8';
  return '4/4';
}

export type CompPart = 'root' | 'fifth' | 'chord';

/**
 * The comping pattern, by eighth `e` within bar number `bar`: bass (root, then the fifth) on each
 * beat group's first beat, chord between. Groups of 2 beats play the 4/4 ballad (chord on the weak
 * beat, echoed on its "and"), longer groups the waltz "oom-pah-pah", compound beats triplets.
 * A bar of one group alternates root and fifth by bar instead.
 * @returns what to play, or null for a rest
 */
export function compHit(info: MeterInfo, e: number, bar: number):
  { part: CompPart; velocity: number } | null {
  const { subdivision, groups } = info;
  const beat = Math.floor(e / subdivision);
  const off = e % subdivision;
  let g = 0;
  let start = 0;
  while (beat >= start + groups[g]!) start += groups[g++]!;
  const k = beat - start; // beat within the group
  if (k === 0 && off === 0) {
    const fifth = g > 0 || (groups.length === 1 && bar % 2 === 1);
    return { part: fifth ? 'fifth' : 'root', velocity: 0.75 };
  }
  if (subdivision === 3) return { part: 'chord', velocity: off ? 0.35 : 0.5 };
  if (groups[g] === 2) return k ? { part: 'chord', velocity: off ? 0.35 : 0.5 } : null;
  return off ? null : { part: 'chord', velocity: k === 1 ? 0.5 : 0.4 };
}

const MAX_ARPEGGIO = 9; // eighths: up and down over 5 notes (bass + 4) peaks at the 5th eighth

/**
 * Arpeggio cycle, as indexes into [bass, up0, up1, up2, up3]: up and down over one bar (8 eighths
 * in 4/4, 6 in 3/4), or over the first beat group when the bar is longer (two 12/8 beats).
 */
export function arpeggioCycle({ beatsPerBar, subdivision, groups }: MeterInfo): number[] {
  const bar = beatsPerBar * subdivision;
  const len = bar <= MAX_ARPEGGIO ? bar : groups[0]! * subdivision;
  return Array.from({ length: len }, (_, i) => Math.min(i, len - i));
}

interface PhraseChord {
  i: number; // index into the song's chords
  syl: number; // syllables sung over it
}

interface Phrase {
  chords: PhraseChord[];
  lyric: boolean; // a chordless line of real lyrics
}

// One entry per sheet line: its chords with the syllables sung over each (the pickup before the
// first chord is sung over the previous chord), and whether a chordless line is real lyrics.
function phrases(lines: Segment[][]): Phrase[] {
  return lines.filter((l) => !l[0]?.meta).map((segs) => {
    const chords: PhraseChord[] = [];
    let text = '';
    for (const s of segs) {
      if (s.chord !== undefined) {
        chords.push({ i: s.chord, syl: 0 });
        continue;
      }
      text += s.text ?? '';
      const current = chords.at(-1);
      if (current) current.syl += countSyllables(s.text ?? '');
    }
    return { chords, lyric: !chords.length && isSungText(text) };
  });
}

/**
 * Sung syllables per beat at a tempo: a power of 2, so doubling the BPM halves it and the chords
 * last the same number of seconds whichever octave the tempo was counted in.
 * @param bpm beats per minute; 0 = unknown, assume one syllable per beat
 */
export function syllablesPerBeat(bpm: number): number {
  return bpm > 0 ? 2 ** Math.round(Math.log2((SYLLABLES_PER_SECOND * 60) / bpm)) : 1;
}

// Song-wide bars per line: phrases are 1, 2 or 4 bars, so the typical (median) line length, in
// beats at the tempo's syllable rate, picks the size.
function autoBars(ps: Phrase[], beatsPerBar: number, perBeat: number): number {
  const lens = ps.map((p) => p.chords.reduce((n, c) => n + c.syl, 0)).filter(Boolean)
    .sort((a, b) => a - b);
  const median = lens[lens.length >> 1];
  if (median === undefined) return 2;
  const cap = MAX_AUTO_BARS * (beatsPerBar % 2 ? 2 : 1); // 3/4 bars are short and come in pairs
  return Math.min(nextPow2(Math.ceil(median / perBeat / beatsPerBar)), cap);
}

// A chord's slot is regular: ½, 1, 2 or 4 bars (a power of 2 in slots), starting on a matching
// boundary, so a 2-bar chord starts on bar 1 or 3, never bar 2. Real songs keep their chord changes
// this regular even where the words are crowded; the syllables only choose between regular splits.
function regular(from: number, to: number): boolean {
  const len = to - from;
  return len > 0 && (len & (len - 1)) === 0 && from % len === 0;
}

// The regular start slots closest to `ideal` (sum of distances): a small DP, lines have a few
// chords. Ties go to the later change (harmonic rhythm speeds up at cadences).
function bestStarts(ideal: number[], slots: number): number[] {
  const cost = ideal.map(() => new Array<number>(slots).fill(Infinity));
  const from = ideal.map(() => new Array<number>(slots).fill(-1));
  cost[0]![0] = 0;
  for (let k = 0; k + 1 < ideal.length; k++) {
    for (let a = 0; a < slots; a++) {
      const here = cost[k]![a]!;
      if (here === Infinity) continue;
      for (let b = a + 1; b < slots; b++) {
        if (!regular(a, b)) continue;
        const c = here + Math.abs(b - ideal[k + 1]!);
        if (c <= cost[k + 1]![b]!) [cost[k + 1]![b], from[k + 1]![b]] = [c, a];
      }
    }
  }
  const lastK = ideal.length - 1;
  let end = -1;
  for (let a = 0; a < slots; a++) {
    if (regular(a, slots) && cost[lastK]![a]! <= (cost[lastK]![end] ?? Infinity)) end = a;
  }
  const starts = [end];
  for (let k = lastK; k > 0; k--) starts.unshift(from[k]![starts[0]!]!);
  return starts;
}

// Split one line of `bars` bars among its chords, in proportion to the syllables over each chord,
// snapped to strong beats: bar lines first, half-bars only when there are more chords than bars.
function fitLine(chords: PhraseChord[], bars: number, beatsPerBar: number): number[] {
  const n = chords.length;
  if (beatsPerBar % 2 && n > 1) {
    // 3/4 has no strong mid-bar beat, but its bars pair up (strong, weak): fit the pairs like one
    // 6/4 bar, whose half is the second bar (hypermeter). A chord on the weak bar lasts 1 bar.
    return fitLine(chords, Math.max(1, bars / 2), beatsPerBar * 2);
  }
  while (n > bars * 2) bars *= 2; // >2 changes per bar is rare when singing
  const perBar = n > bars ? 2 : 1;
  const slots = bars * perBar;
  const weights = chords.map((c, k) => c.syl + (k === n - 1 ? HOLD : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  let before = 0;
  const ideal = weights.map((w) => {
    const at = (slots * before) / total;
    before += w;
    return at;
  });
  const starts = bestStarts(ideal, slots);
  const grid = beatsPerBar / perBar;
  return starts.map((s, k) => ((starts[k + 1] ?? slots) - s) * grid);
}

/**
 * Split `total` beats between a host chord and `count` short chords after it: they take half of it,
 * evenly, a whole beat each where that fits; the line's total never changes.
 * @returns `[host, ...pieces]`
 */
export function splitHost(total: number, count: number): number[] {
  let each = Math.max(1, Math.floor(total / 2 / count));
  // ponytail: too tight for whole beats (2 beats, 2 passing chords): half beats, exact in 4/4 and
  // 3/4 (an eighth); 12/8 rounds them to its eighths
  if (total - each * count < 1) each = total / 2 / count;
  return [total - each * count, ...new Array<number>(count).fill(each)];
}

// Beats for one sung line: main chords take regular slots (syllables of the decorations count for
// the main chord before them), decorations then take a slice of that main chord.
function fitRoles(p: Phrase, roles: Role[], bars: number, beatsPerBar: number) {
  const groups: { main: PhraseChord; decos: number[] }[] = [];
  for (const c of p.chords) {
    const role = roles[c.i] ?? 'main';
    const host = groups.at(-1);
    if (role === 'main' || !host) groups.push({ main: { ...c }, decos: [] });
    else {
      host.decos.push(c.i);
      host.main.syl += c.syl;
    }
  }
  const out = new Map<number, number>();
  const fit = fitLine(groups.map((g) => g.main), bars, beatsPerBar);
  groups.forEach((g, k) => {
    const [host = 0, ...pieces] = splitHost(fit[k] ?? beatsPerBar, g.decos.length);
    out.set(g.main.i, g.decos.length ? host : fit[k] ?? beatsPerBar);
    g.decos.forEach((i, d) => out.set(i, pieces[d] ?? 1));
  });
  return out;
}

export interface TimingOptions {
  beatsPerBar?: number;
  barsPerLine?: number; // 0 = pick from the song
  bpm?: number; // tempo, for how many syllables fit a beat; 0 = one per beat
}

/**
 * Beats each chord lasts: each line gets a fixed number of bars, its main (chord-round) chords take
 * regular slots of it, decorations take slices of those.
 * @param song `parseSong(text)`
 * @returns beats per chord, indexed like `song.chords`
 */
export function chordBeats(
  song: Song, { beatsPerBar = 4, barsPerLine = 0, bpm = 0 }: TimingOptions = {},
): number[] {
  const ps = phrases(song.lines);
  const roles = chordRoles(song);
  const bars = barsPerLine || autoBars(ps, beatsPerBar, syllablesPerBeat(bpm));
  const beats: number[] = [];
  let last = -1;
  for (const p of ps) {
    const lastChord = p.chords.at(-1);
    if (!lastChord) {
      // chordless lyric line: the previous chord rings on
      if (p.lyric && last >= 0) beats[last] = (beats[last] ?? 0) + bars * beatsPerBar;
      continue;
    }
    if (!p.chords.some((c) => c.syl)) {
      p.chords.forEach((c) => (beats[c.i] = beatsPerBar)); // chord-only line (intro): a bar each
    } else {
      for (const [i, b] of fitRoles(p, roles, bars, beatsPerBar)) beats[i] = b;
    }
    last = lastChord.i;
  }
  return Array.from(song.chords, (_, i) => beats[i] || beatsPerBar); // unplaced chords: a bar
}

const MAX_BARS_PER_CHORD = 4;

/** Chords on chord-only lines (intro, breaks, rests): they last a bar each, as written. */
export function chordOnlyChords(song: Song): Set<number> {
  return new Set(phrases(song.lines).filter((p) => !p.chords.some((c) => c.syl))
    .flatMap((p) => p.chords.map((c) => c.i)));
}

export interface LengthOptions {
  beatsPerBar: number;
  bpm: number;
  seconds: number; // the recording's length
}

/**
 * Bars each chord lasts when the recording's bars are shared evenly by the sheet's chord changes,
 * rounded to ½, 1, 2 or 4 bars (1 at least in odd meters, which have no half-bar). The rounding keeps every
 * change on a bar or half-bar line and absorbs what the sheet leaves out (intro, outro, repeats).
 * @param changes chord chips on the sheet
 * @returns bars per chord; 0 when the length, tempo or chords are missing
 */
export function barsPerChord(changes: number, { beatsPerBar, bpm, seconds }: LengthOptions): number {
  const totalBars = (seconds * bpm) / 60 / beatsPerBar;
  if (!(changes > 0 && totalBars > 0)) return 0;
  const bars = 2 ** Math.round(Math.log2(totalBars / changes));
  return Math.min(MAX_BARS_PER_CHORD, Math.max(beatsPerBar % 2 ? 1 : 0.5, bars));
}

/**
 * Equal chord lengths from the recording (the lyrics are only for singing along): every chord
 * chip gets the same length, a repeated chord too. Chord-only lines (intro, breaks, rests) keep a
 * bar per chord, as written; the rest of the recording is shared by the sung chords.
 * @returns beats per chord (indexed like `song.chords`) and the bars per chord used; empty if unknown
 */
export function lengthBeats(song: Song, opts: LengthOptions): { beats: number[]; bars: number } {
  const barChords = chordOnlyChords(song);
  const { beatsPerBar } = opts;
  const sungSeconds = opts.seconds - (barChords.size * beatsPerBar * 60) / opts.bpm;
  const bars = barsPerChord(song.chords.length - barChords.size, { ...opts, seconds: sungSeconds });
  if (!bars) return { beats: [], bars: 0 };
  return { beats: song.chords.map((_, i) => (barChords.has(i) ? 1 : bars) * beatsPerBar), bars };
}

/** Seconds as `m:ss` ("" for 0). */
export function formatSeconds(seconds: number): string {
  if (!seconds) return '';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** `m:ss` (or plain seconds) to seconds; 0 when it isn't a length. */
export function parseSeconds(text: string): number {
  const m = /^\s*(?:(\d+):)?(\d+)\s*$/.exec(text);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 60 + Number(m[2]);
}
