// Run: node check.mjs
import assert from 'node:assert/strict';
import { parseChord, parseSong, snapToWordGap, songText, voicing } from './chords.js';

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
console.log('ok');
