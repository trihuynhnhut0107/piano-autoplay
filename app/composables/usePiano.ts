// Piano sound + playback: auto-play on the transport, and manual press/hold of single chords.
import * as Tone from 'tone';
import type { Chord } from '#shared/utils/chords';
import type { Meter } from '#shared/utils/timing';

const SAMPLE_BASE = 'https://tonejs.github.io/audio/salamander/';
const ROLL = 0.006; // seconds between notes of a pressed chord: tiny strum; 0 = all at once
const TAP_SECONDS = 0.25; // a press shorter than this rings for one beat instead of stopping
// Transport ticks per beat: a sixth of a beat ('16t') serves both 2 eighths (4/4, 3/4) and 3 (12/8).
const TICKS_PER_BEAT = 6;

const playing = ref(false);
const downIdx = ref<number | null>(null); // chord currently held down by hand
const metronome = ref(false); // click on every beat while auto-playing

// Built on first use: Tone objects need the browser and must stay out of Vue reactivity.
let piano: Tone.Sampler | null = null;
function getPiano(): Tone.Sampler {
  if (piano) return piano;
  const urls: Record<string, string> = {};
  for (let o = 1; o <= 7; o++) {
    for (const [n, f] of [['C', 'C'], ['D#', 'Ds'], ['F#', 'Fs'], ['A', 'A']]) urls[`${n}${o}`] = `${f}${o}.mp3`;
  }
  const reverb = new Tone.Reverb({ decay: 2.5, wet: 0.2 }).toDestination();
  piano = new Tone.Sampler({ urls, release: 1.2, baseUrl: SAMPLE_BASE }).connect(reverb);
  return piano;
}

// Metronome click: a short blip, higher and louder on beat 1 so the bar can be heard.
const CLICK_HZ = { accent: 1800, beat: 1200, stick: 2600 }; // stick: the count-in, like drumsticks
let clicker: Tone.Synth | null = null;
function click(kind: keyof typeof CLICK_HZ, time: number) {
  clicker ??= new Tone.Synth({
    oscillator: { type: 'square' },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 },
    volume: -14,
  }).toDestination();
  clicker.triggerAttackRelease(CLICK_HZ[kind], 0.03, time, kind === 'beat' ? 0.6 : 1);
}

const note = (midi: number) => Tone.Frequency(midi, 'midi').toNote();

function hit(midis: number[], dur: Tone.Unit.Time, time: number, velocity = 0.7) {
  getPiano().triggerAttackRelease(midis.map(note), dur, time, velocity);
}

// Arpeggio cycles: indexes into [bass, up0, up1, up2, up3]. 4/4 climbs over a whole bar; 3/4 fits
// one bar of six eighths; 12/8 rolls over every two beats (three eighths each), the slow-rock feel.
const ARPEGGIO: Record<Meter, number[]> = {
  '4/4': [0, 1, 2, 3, 4, 3, 2, 1],
  '3/4': [0, 1, 2, 3, 2, 1],
  '12/8': [0, 1, 2, 3, 2, 1],
};

// Ballad/comping pattern, by eighth `e` within the bar: bass on the strong beats, chord between.
function comp(meter: Meter, c: Chord, e: number, bar: number, time: number) {
  const { bass, tones } = voicing(c);
  const fifth = bassFifth(c);
  if (meter === '3/4') {
    // waltz "oom-pah-pah": bass on 1 (root, fifth on every other bar), chord on 2 and 3
    if (e === 0) hit([bar % 2 ? fifth : bass], '4n', time, 0.75);
    else if (e === 2 || e === 4) hit(tones, '8n', time, e === 2 ? 0.5 : 0.4);
  } else if (meter === '12/8') {
    // slow rock: bass on beats 1 and 3, chord triplets on every other eighth
    if (e === 0 || e === 6) hit([e ? fifth : bass], '4n', time, 0.75);
    else hit(tones, '8n', time, e % 3 ? 0.35 : 0.5);
  } else if (e % 4 === 0) {
    hit([e ? fifth : bass], '4n', time, 0.75); // 4/4: bass on 1 & 3 (root, then fifth)
  } else if (e % 4 >= 2) {
    hit(tones, '8n', time, e % 4 === 2 ? 0.5 : 0.35); // chord on 2 and 4, echoed on their "and"s
  }
}

/**
 * One call per eighth note. `s` = eighth index within the chord, `len` = the chord's eighths,
 * `at` = eighths since the song's first downbeat (where the beat falls in the bar).
 */
function playStep(c: Chord, s: number, time: number, len: number, at: number) {
  const { style, meter } = useSong();
  const { beatsPerBar, subdivision } = METERS[meter.value];
  const barLen = beatsPerBar * subdivision;
  const { bass, tones } = voicing(c);
  if (style.value === 'block') {
    // one strike, held for the whole chord (the transport's quarter note is one counted beat)
    if (s === 0) hit([bass, ...tones], (len / subdivision) * Tone.Time('4n').toSeconds(), time, 0.7);
  } else if (style.value === 'arpeggio') {
    const up = tones.length > 3 ? tones.slice(0, 4) : [...tones, (tones[0] ?? 0) + 12];
    const cycle = ARPEGGIO[meter.value];
    const k = s % cycle.length;
    hit([[bass, ...up][cycle[k] ?? 0] ?? bass], k ? '4n' : '2n', time, k ? 0.5 : 0.75);
  } else {
    comp(meter.value, c, at % barLen, Math.floor(at / barLen), time);
  }
}

// --- transport: ticks every sixth of a beat, plays on each eighth of the meter. The scheduler runs
// ~100ms ahead of the sound, so it keeps
// its own cursor and moves the visible `idx` at sound time (Draw). A user jump resets the cursor.
let cursor = 0;
let step = 0;
let tick = 0;
let songStep = 0; // eighths since the top: chords can start mid-bar, the comping must not restart there
let countIn = 0; // eighths of count-in left before the chords start (one bar, metronome on)
let drawnIdx = -1;
let transportReady = false;

// Put the scheduler at chord `i`'s first eighth.
function moveTo(i: number) {
  const { beats, meter } = useSong();
  const { beatsPerBar, subdivision } = METERS[meter.value];
  cursor = i;
  step = 0;
  tick = 0;
  songStep = beats.value.slice(0, i).reduce((sum, b) => sum + (b || beatsPerBar), 0) * subdivision;
}

function setupTransport() {
  if (transportReady) return;
  transportReady = true;
  const { song, idx, beats, meter, autoAdvance, chordAt } = useSong();
  watch(idx, (i) => {
    if (i === drawnIdx) return; // our own Draw update
    moveTo(i);
  });
  Tone.getTransport().scheduleRepeat((time) => {
    const n = song.value.chords.length;
    const { beatsPerBar, subdivision } = METERS[meter.value];
    if (!n || tick++ % (TICKS_PER_BEAT / subdivision)) return; // empty song, or between eighths
    if (countIn) {
      if (countIn % subdivision === 0) click('stick', time); // a stick tap on each beat of the bar
      countIn--;
      return;
    }
    // a passing chord can last half a beat: round to whole eighths (12/8 has 3 per beat)
    const len = Math.max(1, Math.round((beats.value[cursor] || beatsPerBar) * subdivision));
    const c = chordAt(cursor);
    if (c) playStep(c, step, time, len, songStep);
    // on each counted beat (the dotted quarter in 12/8), counted from the song's first downbeat
    if (metronome.value && songStep % subdivision === 0) {
      click((songStep / subdivision) % beatsPerBar ? 'beat' : 'accent', time);
    }
    step++;
    songStep++;
    if (autoAdvance.value && step >= len) {
      step = 0;
      cursor = (cursor + 1) % n; // loops back to the top at the end
      if (cursor === 0) songStep = 0;
    }
    const shown = cursor;
    Tone.getDraw().schedule(() => {
      drawnIdx = shown;
      idx.value = shown;
    }, time);
  }, '16t');
}

async function ensureLoaded() {
  if (Tone.getContext().state !== 'running') await Tone.start();
  getPiano();
  await Tone.loaded();
}

async function togglePlay() {
  const { song, idx, bpm, meter, status } = useSong();
  if (!song.value.chords.length) {
    status.value = { key: 'status.loadFirst' };
    return;
  }
  if (playing.value) {
    Tone.getTransport().stop();
    playing.value = false;
    return;
  }
  setupTransport();
  status.value = { key: 'status.loadingSamples' };
  await ensureLoaded();
  status.value = null;
  moveTo(idx.value);
  // like a drummer's sticks: one bar of taps before the first chord (4 in 4/4 and 12/8, 3 in 3/4)
  const { beatsPerBar, subdivision } = METERS[meter.value];
  countIn = metronome.value ? beatsPerBar * subdivision : 0;
  Tone.getTransport().bpm.value = bpm.value || 72;
  Tone.getTransport().start('+0.05');
  playing.value = true;
}

// --- manual play: press = chord on, release = off (a quick tap rings for one beat)
let held: { notes: string[]; at: number } | null = null;
let pressId = 0; // guards against releasing before a slow first press finishes

async function press(i: number) {
  const { chordAt, idx } = useSong();
  const c = chordAt(i);
  if (!c) return;
  release();
  const id = ++pressId;
  // Only the very first press awaits (audio unlock + sample download); after that it's immediate.
  if (Tone.getContext().state !== 'running' || !getPiano().loaded) await ensureLoaded();
  if (id !== pressId) return; // let go (or pressed another) while loading
  const { bass, tones } = voicing(c);
  const notes = [bass, ...tones].map(note);
  // Tone.now() is ~100ms in the future (scheduler look-ahead); immediate() plays right now.
  const now = Tone.immediate();
  notes.forEach((n, k) => getPiano().triggerAttack(n, now + k * ROLL, k ? 0.55 : 0.7));
  held = { notes, at: now };
  idx.value = i;
  downIdx.value = i;
}

function release() {
  pressId++;
  downIdx.value = null;
  if (!held) return;
  const { bpm } = useSong();
  const now = Tone.immediate();
  const tap = now - held.at < TAP_SECONDS;
  getPiano().triggerRelease(held.notes, now + (tap ? 60 / (bpm.value || 72) : 0));
  held = null;
}

/** True while a chord is held by hand (Space or pointer). */
const isHeld = () => held !== null;

/** Unlock audio early, so the first chord press doesn't pay for it. */
function unlockAudio() {
  if (Tone.getContext().state !== 'running') void Tone.start();
}

function setTempo(value: number) {
  Tone.getTransport().bpm.value = value || 72;
}

export function usePiano() {
  return { playing, downIdx, metronome, togglePlay, press, release, isHeld, unlockAudio, setTempo };
}
