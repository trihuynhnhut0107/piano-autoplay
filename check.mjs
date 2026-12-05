// Run: node check.mjs
import assert from 'node:assert/strict';
import { detectBpm } from './bpm.js';
import { parseChord, parseSong, snapToWordGap, songText, voicing } from './chords.js';
import { fillChords } from './fill.js';
import { chordBeats, meterOf, syllables } from './timing.js';

assert.deepEqual(parseChord('G').intervals, [0, 4, 7]);
assert.equal(parseChord('D/F#').bass, 6);
assert.equal(parseChord('Ebmaj7').root, 3);
assert.deepEqual(parseChord('Ebmaj7').intervals, [0, 4, 7, 11]);
assert.deepEqual(parseChord('Cm6').intervals, [0, 3, 7, 9]);
assert.equal(parseChord('Chorus'), null);
assert.equal(parseChord('G', 2).name, 'A');
assert.equal(parseChord('D/F#', -2).name, 'C/E');
assert.deepEqual(parseChord('Bbm7b9').intervals, [0, 3, 7, 10]); // fallback path
assert.deepEqual(voicing(parseChord('C')), { bass: 36, tones: [60, 64, 67] });

const s = parseSong('Tone [G]\nVer 1:\n[G] Ngày thay [C/G] đêm\n[Chorus]\n[F]-[Em7]');
assert.equal(s.key, 'G');
assert.deepEqual(s.chords, ['G', 'C/G', 'F', 'Em7']);
assert.equal(s.lines.length, 5);
assert.deepEqual(s.lines[3], [{ text: '[Chorus]' }]);
const src = 'Tone [G]\nVer 1:\n[G] Ngày thay [C/G] đêm\n[Chorus]\n[F]-[Em7]';
assert.equal(songText(parseSong(src).lines, parseSong(src).chords), src); // round-trip
assert.deepEqual(parseSong('[[Am]] x').chords, ['Am']);
assert.equal(snapToWordGap('trái tim', 2), 0);  // 'tr|ái' -> before 'trái'
assert.equal(snapToWordGap('trái tim', 3), 4);  // 'trá|i' -> after 'trái'
assert.equal(snapToWordGap('trái tim', 5), 5);  // already at a word start
assert.equal(snapToWordGap('trái tim', 7), 8);  // 'ti|m' -> end
// Timing (expected values worked by hand; rules in docs/chord-timing.md)
{
  const beats = (text, opts) => chordBeats(parseSong(text).lines, opts);
  assert.equal(syllables('người'), 1);
  assert.equal(syllables('beautiful'), 3);
  assert.equal(syllables('time'), 1);
  assert.equal(meterOf('Valse'), 3);
  // 4 chords over 8 syllables -> auto 2 bars, one chord per half-bar
  assert.deepEqual(beats('[C]Một hai [G]ba bốn [Am]năm sáu [F]bảy tám'), [2, 2, 2, 2]);
  // 3 chords, 2 bars: weights 4,2,2+hold -> starts at half-bars 0,2,3
  assert.deepEqual(beats('[C]a a a a [G]a a [D]a a', { barsPerLine: 2 }), [4, 2, 2]);
  // held phrase end pulls the change earlier: weights 2, 2+hold over 4 bars -> bar 2
  assert.deepEqual(beats('[C]a a [G]a a', { barsPerLine: 4 }), [4, 12]);
  // waltz: no half-bar, so 3 chords stretch 2 bars to 4
  assert.deepEqual(beats('[C]a a a a [G]a a [D]a a', { beatsPerBar: 3, barsPerLine: 2 }), [6, 3, 3]);
  // chordless lyric line: previous chord rings on; headers don't count
  assert.deepEqual(beats('[C]a a a a\nla la la la\nVerse 2:', { barsPerLine: 2 }), [16]);
  // chord-only line (intro): a bar each
  assert.deepEqual(beats('Tone [G]\n[F]-[Em7]'), [4, 4]);
}
// Fill missing chords (expected values worked by hand; rules in docs/chord-timing.md §9)
{
  const fill = (text) => fillChords(text).text.split('\n');
  // verse 2 repeats verse 1's progression at the same syllable positions (G before syllable 3 of 6)
  const v = fill('Ver 1:\n[C]một hai ba [G]bốn năm sáu\n[Am]bảy tám chín [F]mười một hai\n\n' +
    'Ver 2:\nba bốn năm sáu bảy tám\nchín mười một hai ba bốn năm tám');
  assert.equal(v[5], '[C]ba bốn năm [G]sáu bảy tám');
  // 8 syllables vs 6: F moves from syllable 3 to round(3*8/6) = 4
  assert.equal(v[6], '[Am]chín mười một hai [F]ba bốn năm tám');
  // a repeated lyric takes its own chords, even when the block position points elsewhere
  const c = fill('[C]la la la [G]la\n[Am]mưa rơi [F]nhẹ nhàng trên phố\n\n' +
    'mưa rơi nhẹ nhàng trên phố\nla la la la');
  assert.deepEqual(c.slice(3), ['[Am]mưa rơi [F]nhẹ nhàng trên phố', '[C]la la la [G]la']);
  // shorter block: its last line takes the template's last (cadence) line
  const k = fill('[C]a a a [G]a\n[Dm]o o o [Em]o\n[F]u u [G7]u [C]u\n\nđi đi đi đi\nvề về về về');
  assert.deepEqual(k.slice(4), ['[C]đi đi đi [G]đi', '[F]về về [G7]về [C]về']);
  assert.equal(fillChords('no chords here at all').filled, 0);
  assert.equal(fillChords('[C]a a a [G]a\nVer 2:').filled, 0); // headers aren't filled
}
// BPM: a noisy kick-like click track at 90 BPM, 20s
{
  const sr = 22050, x = new Float32Array(sr * 20);
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let i = 0; i < x.length; i++) x[i] = 0.05 * rnd();
  for (let t = 0; t < 20; t += 60 / 90) for (let k = 0; k < 800; k++) x[Math.floor(t * sr) + k] += Math.sin(k / 6) * Math.exp(-k / 150);
  assert.equal(detectBpm(x, sr).bpm, 90);
  assert.equal(detectBpm(x, sr, { min: 120, max: 240 }).bpm, 180); // range picks double-time
}
console.log('ok');
