// Which chords of a line carry the harmony (the song's chord round, "vòng hợp âm") and which only
// decorate it. Pure, rule-based. Rules and sources: docs/chord-timing.md §7.
import { parseChord } from './chords.ts';
import type { Song } from './chords.ts';

/**
 * main: part of a round, gets a regular slot. deco: passing chord, takes a slice of the chord
 * before it.
 */
export type Role = 'main' | 'deco';

const MIN_RUN = 3; // chords in a row that must follow a round to call it a match

// Common rounds as semitones above the major tonic, matched cyclically (any rotation counts).
// Sources: Open Music Theory pop schemas, Berklee, JustinGuitar, Wikipedia's list of chord
// progressions.
const ROUNDS: number[][] = [
  [0, 7, 9, 5], // 1-5-6-4 axis, "four chords" (C G Am F)
  [0, 9, 5, 7], // 1-6-4-5 doo-wop (C Am F G)
  [0, 4, 5, 7], // 1-3-4-5 ballad (C Em F G)
  [0, 4, 2, 7], // 1-3-2-5 (C Em Dm G)
  [5, 7, 4, 9], // 4-5-3-6 royal road (F G Em Am)
  [9, 2, 7, 0], // 6-2-5-1 circle (Am Dm G C)
  [2, 7, 0], // 2-5-1 (Dm G C)
  [0, 5, 7], // 1-4-5 three-chord (C F G)
  [0, 7, 9, 4, 5, 0, 5, 7], // Canon (C G Am Em F C F G)
  [9, 7, 5, 4], // lament, minor i-VII-VI-V (Am G F E)
  [5, 4, 9], // "Just the two of us" IV-III7-vi (F E7 Am)
];

const isMinor = (name: string) => /^[A-G][#b]?m(?!aj)/.test(name);

/**
 * The song's major tonic as a pitch class: from its `Tone:` line, else its most common chord.
 * A minor key reads as its relative major (Am → C), so minor rounds are rotations of major ones.
 */
export function songTonic(song: Song): number {
  let name = song.key ?? '';
  if (!parseChord(name)) {
    const counts = new Map<string, number>();
    for (const line of song.lines) {
      for (const s of line) {
        const n = s.chord === undefined ? '' : song.chords[s.chord] ?? '';
        if (parseChord(n)) counts.set(n, (counts.get(n) ?? 0) + 1);
      }
    }
    name = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'C';
  }
  const root = parseChord(name)?.root ?? 0;
  return isMinor(name) ? (root + 3) % 12 : root;
}

// Longest run of `degrees` (from index `from` on) that follows `round` step by step, cyclically.
function runLength(degrees: (number | null)[], from: number, round: number[]): number {
  let best = 0;
  round.forEach((start, p) => {
    if (start !== degrees[from]) return;
    let n = 0;
    while (from + n < degrees.length && degrees[from + n] === round[(p + n) % round.length]) n++;
    best = Math.max(best, n);
  });
  return best;
}

// The longest run (≥ MIN_RUN) in `degrees` over `rounds`, earliest on ties; null if none.
interface Run {
  at: number;
  len: number;
}

function bestRun(degrees: (number | null)[], rounds: number[][]): Run | null {
  let best: Run | null = null;
  for (let at = 0; at < degrees.length; at++) {
    for (const r of rounds) {
      const len = runLength(degrees, at, r);
      if (len >= MIN_RUN && len > (best?.len ?? 0)) best = { at, len };
    }
  }
  return best;
}

interface LineChords {
  idx: number[]; // song chord indexes, in order
  sung: boolean;
}

function lineChords(song: Song): LineChords[] {
  return song.lines.filter((l) => !l[0]?.meta).map((segs) => ({
    idx: segs.flatMap((s) => (s.chord === undefined ? [] : [s.chord])),
    sung: segs.some((s) => s.chord === undefined && /\p{L}/u.test(s.text ?? '')),
  }));
}

/**
 * Each chord's role, from the song's key, the built-in rounds and the song's own repeated lines.
 * @returns roles indexed like `song.chords`; chords of chord-only lines (intro) are 'main'
 */
export function chordRoles(song: Song): Role[] {
  const tonic = songTonic(song);
  const name = (i: number) => song.chords[i] ?? '';
  const degreeOf = (i: number) => {
    const c = parseChord(name(i));
    return c ? (c.root - tonic + 12) % 12 : null;
  };
  const lines = lineChords(song);
  const roles: Role[] = song.chords.map(() => 'main');

  // merged degree sequences (a repeated chord counts once), and the song's own loops
  const merged = lines.map(({ idx }) => {
    const groups: number[][] = [];
    idx.forEach((i, k) => {
      if (k && degreeOf(i) === degreeOf(idx[k - 1]!)) groups.at(-1)!.push(i);
      else groups.push([i]);
    });
    return { groups, degrees: groups.map((g) => degreeOf(g[0]!)) };
  });
  const seen = new Map<string, number>();
  for (const m of merged) {
    if (m.degrees.length >= MIN_RUN && !m.degrees.includes(null)) {
      seen.set(m.degrees.join(), (seen.get(m.degrees.join()) ?? 0) + 1);
    }
  }
  const songLoops = [...seen].filter(([, n]) => n >= 2).map(([k]) => k.split(',').map(Number));

  merged.forEach((m, k) => {
    if (!lines[k]?.sung) return;
    const run = bestRun(m.degrees, ROUNDS) ?? bestRun(m.degrees, songLoops);
    if (!run) return; // no round on this line: every chord is main
    // chords after the round lead on to the next line (passing chords); a line's opening chords
    // before it stay main: a long first chord isn't a passing one
    for (const g of m.groups.slice(run.at + run.len)) for (const i of g) roles[i] = 'deco';
  });
  return roles;
}
