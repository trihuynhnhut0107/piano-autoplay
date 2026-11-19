// Chord-name parsing + song-text parsing. Pure functions, no audio.
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const QUALITY = {
  '': [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7], M: [0, 4, 7], '5': [0, 7],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], M7: [0, 4, 7, 11], mmaj7: [0, 3, 7, 11],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], '+': [0, 4, 8],
  sus: [0, 5, 7], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], '9': [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14],
};

// Quality chars are restricted so "[Chorus]" / "[Intro]" aren't taken for chords.
export const CHORD_RE = /^([A-G])([#b]?)((?:maj|min|dim|aug|sus|add|m|M|\d|[#b+()-])*)(?:\/([A-G])([#b]?))?$/;

const pc = (letter, acc, t = 0) => (LETTER[letter] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + t + 120) % 12;

export function parseChord(name, transpose = 0) {
  const m = CHORD_RE.exec(name.trim());
  if (!m) return null;
  const [, l, acc, q, bl, bacc] = m;
  const root = pc(l, acc, transpose);
  const bass = bl ? pc(bl, bacc, transpose) : root;
  // ponytail: unknown qualities fall back to minor/major triad (+b7 if "7" appears); extend QUALITY when one sounds wrong
  let intervals = QUALITY[q];
  if (!intervals) {
    intervals = /^m(?!aj)/.test(q) ? [0, 3, 7] : q.startsWith('dim') ? [0, 3, 6] : [0, 4, 7];
    if (q.includes('7')) intervals = [...intervals, q.includes('maj7') ? 11 : 10];
  }
  return { name: NAMES[root] + q + (bl ? '/' + NAMES[bass] : ''), root, bass, intervals };
}

// MIDI notes: bass in octave 2, chord tones kept around F3–E5 to avoid mud.
export function voicing(c) {
  let base = 48 + c.root;
  if (base < 53) base += 12;
  return { bass: 36 + c.bass, tones: c.intervals.map((i) => base + i) };
}

// Text with inline [Chord] markers (also [[Chord]]) -> lines of segments + flat chord list.
export function parseSong(text) {
  const lines = [], chords = [];
  let key = null;
  for (const raw of text.replace(/ /g, ' ').split(/\r?\n/)) {
    const tone = /^\s*tone\s*:?\s*\[+([^\]]+)\]+\s*$/i.exec(raw);
    if (tone) { key = tone[1].trim(); lines.push([{ text: raw, meta: true }]); continue; }
    const segs = [];
    let last = 0;
    for (const m of raw.matchAll(/\[+([^[\]]+)\]+/g)) {
      const name = m[1].trim();
      if (!CHORD_RE.test(name)) continue;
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

// Inverse of parseSong. `lines` may use { name } instead of { chord } (edit mode works on names).
export function songText(lines, chords) {
  return lines.map((segs) => segs.map((t) =>
    t.name !== undefined ? `[${t.name}]` : t.chord !== undefined ? `[${chords[t.chord]}]` : t.text).join('')).join('\n');
}

// Nearest offset in `text` that doesn't cut a word: start/end, or right next to whitespace.
export function snapToWordGap(text, off) {
  const ok = (i) => i <= 0 || i >= text.length || /\s/.test(text[i - 1]) || /\s/.test(text[i]);
  for (let d = 0; d <= text.length; d++) {
    if (ok(off - d)) return Math.max(off - d, 0);
    if (ok(off + d)) return Math.min(off + d, text.length);
  }
  return off;
}
