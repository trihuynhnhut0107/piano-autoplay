// Run: pnpm check (plain node, TypeScript types are stripped)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { endFetch, fetchAllowed, isAllowed, readCache, startFetch, writeCache } from './server/utils/proxy.ts';
import { detectBpm } from './shared/utils/bpm.ts';
import { addBreakBar, bassFifth, parseChord, parseSong, snapToWordGap, songText, voicing } from './shared/utils/chords.ts';
import type { Segment } from './shared/utils/chords.ts';
import { fillChords } from './shared/utils/fill.ts';
import { chordRoles, songTonic } from './shared/utils/rounds.ts';
import { METERS, arpeggioCycle, barsPerChord, chordBeats, compHit, formatSeconds, lengthBeats, meterOf, parseSeconds, splitHost, syllables, syllablesPerBeat } from './shared/utils/timing.ts';
import type { TimingOptions } from './shared/utils/timing.ts';

// parseChord that must succeed, so the asserts below can read its fields
function chord(name: string, transpose = 0) {
  const c = parseChord(name, transpose);
  assert.ok(c, name);
  return c;
}

assert.deepEqual(chord('G').intervals, [0, 4, 7]);
assert.equal(chord('D/F#').bass, 6);
assert.equal(chord('Ebmaj7').root, 3);
assert.deepEqual(chord('Ebmaj7').intervals, [0, 4, 7, 11]);
assert.deepEqual(chord('Cm6').intervals, [0, 3, 7, 9]);
assert.equal(parseChord('Chorus'), null);
assert.equal(chord('G', 2).name, 'A');
assert.equal(chord('D/F#', -2).name, 'C/E');
assert.deepEqual(chord('Bbm7b9').intervals, [0, 3, 7, 10]); // fallback path
assert.deepEqual(voicing(chord('C')), { bass: 36, tones: [60, 64, 67] });
assert.equal(bassFifth(chord('C')), 43); // G2
assert.equal(bassFifth(chord('C/E')), 43); // still G, the root's fifth (bass + 7 would be B)
assert.equal(bassFifth(chord('Bdim')), 41); // F2: the diminished fifth
assert.equal(bassFifth(chord('G')), 38); // D2, a fourth below the root: classic alternating bass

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
  const beats = (text: string, opts?: TimingOptions) => chordBeats(parseSong(text), opts);
  assert.equal(syllables('người'), 1);
  assert.equal(syllables('beautiful'), 3);
  assert.equal(syllables('time'), 1);
  assert.equal(meterOf('Valse'), '3/4');
  assert.equal(meterOf('Slow Rock'), '12/8');
  assert.equal(meterOf('Slow'), '4/4'); // slow = slow ballad, not slow rock
  assert.equal(meterOf(''), '4/4');
  assert.equal(meterOf('Paso Doble'), '2/4');
  assert.equal(meterOf('Ballad 6/8'), '6/8'); // a written signature wins
  assert.equal(meterOf('Valse 5/8'), '3/4'); // unknown signature: falls back to the tag
  // 4 chords over 8 syllables -> auto 2 bars, one chord per half-bar
  assert.deepEqual(beats('[C]Một hai [G]ba bốn [Am]năm sáu [F]bảy tám'), [2, 2, 2, 2]);
  // 3 chords, 2 bars: weights 4,2,2+hold -> starts at half-bars 0,2,3
  assert.deepEqual(beats('[C]a a a a [G]a a [D]a a', { barsPerLine: 2 }), [4, 2, 2]);
  // regular slots only: 1 bar + 3 bars isn't one, so weights 2, 2+hold over 4 bars -> 2 + 2 bars
  assert.deepEqual(beats('[C]a a [G]a a', { barsPerLine: 4 }), [8, 8]);
  // waltz: no half-bar, so 3 chords stretch 2 bars to 4
  assert.deepEqual(beats('[C]a a a a [G]a a [D]a a', { beatsPerBar: 3, barsPerLine: 2 }), [6, 3, 3]);
  // weights 2,6,4,2,0+hold over 8 half-bars: ideal 0, 1, 4, 6, 7; G can't start on beat 3 and ring
  // 1½ bars (2 6 …), so it starts on bar 2: C ½ | G | Am | F ½ G ½
  assert.deepEqual(beats('[C]a a [G]a a a a a a [Am]a a a a [F]a a [G]', { barsPerLine: 4 }), [4, 4, 4, 2, 2]);
  // the words putting G on beat 3 (ideal half-bars 0, 3, 4, 6, 7) no longer buy a 1½-bar F: regular
  // starts 0, 2, 4, 6, 7 are off by 1 in total (8 2 2 2 2 would be off by 2). F's 6 syllables also
  // keep it main though G C Dm G is a 2-5-1 run: chords before a round aren't passing chords
  assert.deepEqual(beats('[F]a a a a a a [G]a a [C]a a a a [Dm]a a [G]', { barsPerLine: 4 }), [4, 4, 4, 2, 2]);
  // Chord rounds (vòng hợp âm). Verse of "Bí kíp sinh tồn": I-iii-IV-V-I, every line the same
  // regular split whatever the words (line 2 used to come out 2 2 8 2 2). A line ending on the chord
  // the next starts with gets no special handling: each chip keeps its normal slot.
  const v1 = '[Cmaj7]Bước đầu [Em7]tiên, đừng [Fmaj7]khóc khi chợt nhìn [G7]thấy người ta [Cmaj7]vui';
  const v2 = '[Cmaj7]Bước thứ [Em7]hai, dòng [Fmaj7]tin nhắn cũ, giữa đêm đừng [G7]cố xem [Cmaj7]lại';
  const v3 = '[Cmaj7]Bước thứ [Em7]ba là [Fmaj7]sau tất cả, tập [G7]cách để thứ [Cmaj7]tha';
  const verse = `Tone [C]\n${v1}\n${v2}\n${v3}`;
  const roles = (text: string) => chordRoles(parseSong(text)).join(' ');
  assert.equal(roles(verse), 'main '.repeat(14) + 'main');
  assert.deepEqual(beats(verse, { barsPerLine: 4 }), [2, 2, 4, 4, 4].concat([2, 2, 4, 4, 4], [2, 2, 4, 4, 4]));
  // same in 3/4: bar pairs, so 1 + 1 + 2 + 2 + 2 bars
  assert.deepEqual(beats(verse, { beatsPerBar: 3, barsPerLine: 4 }).slice(0, 5), [3, 3, 6, 6, 6]);
  // IV V I matches a round; Dm7 E7 after it are decoration and take half of C's bar, a beat each
  const pre = 'Đã để [Fmaj7]dành cho nhau những [G]thứ chân thành [C]nhất [Dm7]-[E7]-';
  assert.equal(roles(pre), 'main main main deco deco');
  assert.deepEqual(beats(pre, { barsPerLine: 4 }), [8, 4, 2, 1, 1]);
  assert.equal(roles('[Am7]Cảm ơn, cảm [D7]ơn, cảm ơn'), 'main main'); // no round: all main
  assert.equal(roles('[F]a a a a a a [G]a a [C]a a a a [Dm]a a [G]'), 'main '.repeat(4) + 'main'); // F before the run
  // minor key reads as its relative major: Am F C G is the axis round, Bb decorates G
  assert.equal(roles('Tone [Am]\n[Am]a a [F]a a [C]a a [G]a a [Bb]a a'), 'main main main main deco');
  assert.equal(songTonic(parseSong('[Am]a [Am]a [F]a [G]a')), 0); // no Tone: most common chord, Am -> C
  // the song's own loop: C Ab Bb is no built-in round but repeats on 2 lines, so E decorates it
  const loop = '[C]a a [Ab]a a [Bb]a a\n'.repeat(2) + '[C]a a [Ab]a a [Bb]a a [E]a a';
  assert.equal(roles(loop).split(' ').at(-1), 'deco');
  // from the recording: 4:00 at 72 BPM in 4/4 = 72 bars; 90 changes -> 0.8 -> 1 bar per chord
  assert.equal(barsPerChord(90, { beatsPerBar: 4, bpm: 72, seconds: 240 }), 1);
  assert.equal(barsPerChord(200, { beatsPerBar: 4, bpm: 72, seconds: 240 }), 0.5); // 0.36 -> ½
  assert.equal(barsPerChord(200, { beatsPerBar: 3, bpm: 72, seconds: 240 }), 1); // 3/4: no half-bar
  assert.equal(barsPerChord(10, { beatsPerBar: 4, bpm: 72, seconds: 240 }), 4); // 7.2 -> capped at 4
  assert.equal(barsPerChord(90, { beatsPerBar: 4, bpm: 72, seconds: 0 }), 0); // no length: unknown
  // equal lengths, lyrics ignored, the repeated Cmaj7 too: 40 s at 72 BPM = 48 beats = 12 bars over
  // 10 chords -> 1.2 -> 1 bar each
  const even = lengthBeats(parseSong(`${v1}\n${v2}`), { beatsPerBar: 4, bpm: 72, seconds: 40 });
  assert.equal(even.bars, 1);
  assert.deepEqual(even.beats, new Array(10).fill(4));
  assert.equal(formatSeconds(252), '4:12');
  assert.equal(parseSeconds('4:12'), 252);
  assert.equal(parseSeconds('95'), 95);
  assert.equal(parseSeconds('abc'), 0);
  // a chord-only break line keeps a bar per chord: 80 s at 72 BPM = 24 bars, the break takes 4, the
  // 10 sung chords share 20 -> 2 bars each (sharing 24 among all 14 would make the break 2 bars a chord)
  const withBreak = lengthBeats(parseSong(`${v1}\n[C] [G] [N.C.] [N.C.]\n${v2}`),
    { beatsPerBar: 4, bpm: 72, seconds: 80 });
  assert.equal(withBreak.bars, 2);
  assert.deepEqual(withBreak.beats.slice(4, 10), [8, 4, 4, 4, 4, 8]);
  // breaks: rests, or the line's chords cycled (a repeated chord counts once)
  // a bar of break per click: the first click starts a break line, the next ones extend it
  const names = (lines: { name?: string }[][]) =>
    lines.map((segs) => segs.flatMap((x) => (x.name ? [x.name] : [])).join(' '));
  const ed = (): Segment[][] =>
    [[{ name: 'C' }, { text: 'a ' }, { name: 'G' }, { text: 'b ' }, { name: 'G' }], [{ text: 'la la' }]];
  const looped = ed();
  for (let k = 0; k < 3; k++) addBreakBar(looped, 0, 'loop');
  assert.deepEqual(names(looped), ['C G G', 'C G C', '']); // G G counts once; cycles C G C
  const rested = ed();
  addBreakBar(rested, 0, 'rest');
  addBreakBar(rested, 0, 'rest');
  assert.deepEqual(names(rested), ['C G G', 'N.C. N.C.', '']);
  const below = ed();
  addBreakBar(below, 1, 'loop'); // chordless line: loops the chorded line above
  assert.deepEqual(names(below), ['C G G', '', 'C']);
  assert.deepEqual(parseSong('[N.C.] [N.C.]').chords, ['N.C.', 'N.C.']); // a rest is a chip
  assert.equal(parseChord('N.C.'), null); // …that plays nothing
  assert.deepEqual(beats('[C]a a a a\n[N.C.] [N.C.] [N.C.] [N.C.]', { barsPerLine: 1 }), [4, 4, 4, 4, 4]);
  // splitHost: decorations take half the host, a beat at least; the host keeps a beat
  assert.deepEqual(splitHost(4, 2), [2, 1, 1]);
  assert.deepEqual(splitHost(4, 1), [2, 2]);
  assert.deepEqual(splitHost(2, 2), [1, 0.5, 0.5]); // too tight for whole beats: the line keeps its length
  assert.deepEqual(splitHost(3, 1), [2, 1]); // 3/4 bar: whole beats
  // 3/4 lines may run 8 bars: 16 syllables / 3 -> 6 -> 8 bars = 24 beats (not capped at 4 bars = 12)
  assert.deepEqual(beats('[C]một hai ba bốn năm sáu bảy tám chín mười một hai ba bốn năm sáu', { beatsPerBar: 3 }), [24]);
  // chordless lyric line: previous chord rings on; headers don't count
  assert.deepEqual(beats('[C]a a a a\nla la la la\nVerse 2:', { barsPerLine: 2 }), [16]);
  // chord-only line (intro): a bar each
  assert.deepEqual(beats('Tone [G]\n[F]-[Em7]'), [4, 4]);
  // tempo: 2.1 syl/s * 60 = 126 syl/min -> 2 per beat at 60 BPM, 1 at 120, 1/2 at 240
  assert.deepEqual([60, 72, 120, 240].map(syllablesPerBeat), [2, 2, 1, 0.5]);
  // 8 syllables: 1 bar at 60 BPM (2 syl/beat), 2 bars at 120 -> both chords last 2s either way
  const line = '[C]một hai ba bốn [G]năm sáu bảy tám';
  assert.deepEqual(beats(line, { bpm: 60 }), [2, 2]);
  assert.deepEqual(beats(line, { bpm: 120 }), [4, 4]);
}
// Fill missing chords (expected values worked by hand; rules in docs/chord-timing.md §9)
{
  const fill = (text: string) => fillChords(text).text.split('\n');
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
// proxy: only song pages, the two searches and their previews
{
  const song = 'https://hopamchuan.com/song/282/xe-dap';
  for (const url of [song, 'https://www.hopamchuan.com/song/282/xe-dap', 'https://itunes.apple.com/search?term=a',
    'https://api.deezer.com/search?q=a', 'https://audio-ssl.itunes.apple.com/a.m4a', 'https://cdnt-preview.dzcdn.net/a.mp3']) {
    assert.ok(isAllowed(url), url);
  }
  for (const url of ['nope', 'https://hopamchuan.com/', 'https://hopamchuan.com/song/../login', 'https://hopamchuan.com:22/song/1',
    'https://evilhopamchuan.com/song/1', 'https://hopamchuan.com.evil.com/song/1', 'https://hopamchuan.com@evil.com/song/1',
    'file:///song/1', 'https://itunes.apple.com/lookup?id=1']) {
    assert.ok(!isAllowed(url), url);
  }

  const { signal } = new AbortController();
  const realFetch = globalThis.fetch;
  const fetched: string[] = [];
  const answers: Record<string, () => Response> = {
    'https://www.hopamchuan.com/song/1': () => new Response(null, { status: 301, headers: { Location: song } }),
    [song]: () => new Response('lyrics', { headers: { 'Content-Type': 'text/html' } }),
    'https://hopamchuan.com/song/away': () => new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/' } }),
    'https://hopamchuan.com/song/loop': () => new Response(null, { status: 302, headers: { Location: '/song/loop' } }),
    'https://hopamchuan.com/song/huge': () => new Response(new Uint8Array(2_000_001)),
    'https://hopamchuan.com/song/gone': () => new Response('', { status: 404 }),
  };
  const signals: (AbortSignal | null | undefined)[] = [];
  globalThis.fetch = async (input, init) => {
    fetched.push(String(input));
    signals.push(init?.signal);
    return answers[String(input)]?.() ?? new Response('unexpected');
  };
  try {
    const { body } = await fetchAllowed('https://www.hopamchuan.com/song/1', signal);
    assert.equal(new TextDecoder().decode(body), 'lyrics');
    await assert.rejects(fetchAllowed('https://hopamchuan.com/song/away', signal), /not allowed/);
    assert.ok(!fetched.includes('http://127.0.0.1/'), 'must not request a redirect target off the allowlist');
    await assert.rejects(fetchAllowed('https://hopamchuan.com/song/loop', signal), /too many redirects/);
    await assert.rejects(fetchAllowed('https://hopamchuan.com/song/huge', signal), /too large/);
    await assert.rejects(fetchAllowed('https://hopamchuan.com/song/gone', signal), /HTTP 404/);
    await fetchAllowed(song, AbortSignal.abort());
    assert.ok(signals.at(-1)?.aborted, 'the upstream fetch must stop with the client');
  } finally {
    globalThis.fetch = realFetch;
  }

  const page = { body: new Uint8Array([1]), contentType: 'text/html' };
  for (let i = 0; i <= 50; i++) writeCache(`page${i}`, page);
  assert.equal(readCache('page0'), undefined); // the 51st page pushed out the oldest
  assert.deepEqual(readCache('page50')?.body, page.body);
  writeCache('preview', { ...page, contentType: 'audio/mpeg' });
  assert.equal(readCache('preview'), undefined);

  // one fetch at a time: 60 a minute, of which 15 previews
  const preview = 'https://cdnt-preview.dzcdn.net/a.mp3';
  const fetchOnce = (client: string, url: string) => {
    const ok = startFetch(client, url);
    if (ok) endFetch(client);
    return ok;
  };
  for (let i = 0; i < 60; i++) assert.ok(fetchOnce('pages', song));
  assert.ok(!fetchOnce('pages', song));
  for (let i = 0; i < 15; i++) assert.ok(fetchOnce('audio', preview));
  assert.ok(!fetchOnce('audio', preview));
  assert.ok(fetchOnce('audio', song), 'the preview limit must not block songs');

  // at once: 6 per client, 12 in all, and a finished one frees its place
  for (const client of ['a', 'b']) {
    for (let i = 0; i < 6; i++) assert.ok(startFetch(client, song));
  }
  assert.ok(!startFetch('c', song));
  endFetch('a');
  assert.ok(!startFetch('b', song));
  assert.ok(startFetch('c', song));
}
// i18n: en and vi have the same keys, and every literal key the app uses exists
{
  type Tree = { [key: string]: string | Tree };
  const flat = (tree: Tree, prefix = ''): string[] => Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : flat(v, `${prefix}${k}.`));
  const keysOf = (code: string) =>
    new Set(flat(JSON.parse(readFileSync(`i18n/locales/${code}.json`, 'utf8')) as Tree));
  const en = keysOf('en');
  const vi = keysOf('vi');
  assert.deepEqual([...en].filter((k) => !vi.has(k)), [], 'keys missing in vi.json');
  assert.deepEqual([...vi].filter((k) => !en.has(k)), [], 'keys missing in en.json');
  const sources = readdirSync('app', { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(vue|ts)$/.test(f)).map((f) => readFileSync(`app/${f}`, 'utf8')).join('\n');
  const used = [...sources.matchAll(/(?:\bt\(|key: |keypath=)['"]([a-z]+\.[a-zA-Z.]+)['"]/g)].map((m) => m[1] ?? '');
  assert.ok(used.length > 50, 'key scan found too few keys: the regex broke');
  assert.deepEqual(used.filter((k) => !en.has(k)), [], 'keys used in app/ but missing in the locales');
}
console.log('ok');

{
  // comping, one bar of eighths: R/F = root/fifth bass, number = chord velocity, . = rest
  const bar = (m: keyof typeof METERS, n = 0) => {
    const { beatsPerBar, subdivision } = METERS[m];
    return Array.from({ length: beatsPerBar * subdivision }, (_, e) => {
      const h = compHit(METERS[m], e, n);
      return !h ? '.' : h.part === 'chord' ? h.velocity : h.part[0]!.toUpperCase();
    }).join(' ');
  };
  assert.equal(bar('4/4'), 'R . 0.5 0.35 F . 0.5 0.35'); // ballad: bass on 1 & 3
  assert.equal(bar('3/4'), 'R . 0.5 . 0.4 .'); // oom-pah-pah
  assert.equal(bar('3/4', 1), 'F . 0.5 . 0.4 .'); // fifth on every other bar
  assert.equal(bar('12/8'), 'R 0.35 0.35 0.5 0.35 0.35 F 0.35 0.35 0.5 0.35 0.35');
  assert.equal(bar('5/4'), 'R . 0.5 . 0.4 . F . 0.5 0.35'); // 3+2
  assert.equal(bar('6/8', 1), 'F 0.35 0.35 0.5 0.35 0.35');
  for (const [m, info] of Object.entries(METERS)) {
    assert.equal(info.groups.reduce((a, b) => a + b), info.beatsPerBar, m);
    assert.ok(arpeggioCycle(info).every((k) => k >= 0 && k <= 4), m); // 5 notes to climb
  }
  assert.deepEqual(arpeggioCycle(METERS['4/4']), [0, 1, 2, 3, 4, 3, 2, 1]);
  assert.deepEqual(arpeggioCycle(METERS['12/8']), [0, 1, 2, 3, 2, 1]);
}
