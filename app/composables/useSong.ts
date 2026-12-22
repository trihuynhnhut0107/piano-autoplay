// The loaded song and everything the controls change: one shared store for the whole page.
// ponytail: module-level refs instead of Pinia; the app is a single client-only page (ssr: false).
import type { Segment, Song } from '#shared/utils/chords';
import type { Meter } from '#shared/utils/timing';

export interface SongMeta {
  singer: string;
  rhythm: string;
}

/**
 * A UI message as an i18n key + values, translated where it's shown (so it follows the language
 * switch). A value may itself be a Message, e.g. a translated reason inside "Could not load: {reason}".
 */
export interface Message {
  key: string;
  params?: Record<string, string | number | Message>;
}

type Translate = (key: string, params?: Record<string, unknown>) => string;

/** Render a Message with vue-i18n's `t`. */
export function formatMessage(t: Translate, msg: Message): string {
  const params = Object.fromEntries(Object.entries(msg.params ?? {}).map(([k, v]) =>
    [k, typeof v === 'object' ? formatMessage(t, v) : v]));
  return t(msg.key, params);
}

export type Timing = 'auto' | 'fit' | 'fit1' | 'fit2' | 'fit4' | 'e2' | 'e4' | 'e8';
export type Style = 'block' | 'ballad' | 'arpeggio';

const EMPTY_META: SongMeta = { singer: '', rhythm: '' };
const DEFAULT_BPM = 72;
const LIVE_PARSE_MS = 300;

const text = ref('');
const url = ref('');
const title = ref('');
const meta = ref<SongMeta>({ ...EMPTY_META });
const song = shallowRef<Song>({ lines: [], chords: [], key: null });
const idx = ref(0);
const transpose = ref(0);
const bpm = ref(DEFAULT_BPM);
const timing = ref<Timing>('auto');
const songLength = ref(0); // the recording's length in seconds (Find BPM fills it); 0 = unknown
const style = ref<Style>('block');
const meterChoice = ref<Meter | 'auto'>('auto'); // 'auto' = from the rhythm tag
const autoAdvance = ref(true);
const editing = ref(false);
const history = ref<string[]>([]);
const status = ref<Message | null>(null);
const scrollRequest = ref(0); // bumped when the current chord should be scrolled into view

/** The song's time signature: picked in the settings, else read from its rhythm tag. */
const meter = computed<Meter>(() =>
  meterChoice.value === 'auto' ? meterOf(meta.value.rhythm) : meterChoice.value);
// odd meters have no half-bar: "Even · ½ bar" isn't offered there, so it becomes 1 bar
watch(meter, (m) => {
  if (!hasHalfBar(m) && timing.value === 'e2') timing.value = 'e4';
});

const chordAt = (i: number) => parseChord(song.value.chords[i] ?? '', transpose.value);

// Auto with a known recording length: every chord equally long, from the recording's bars.
const fromLength = computed(() => lengthBeats(song.value, {
  beatsPerBar: METERS[meter.value].beatsPerBar, bpm: bpm.value, seconds: songLength.value,
}));

/** Beats per chord: from the recording, fitted to the lyrics, or even in bars (docs/chord-timing.md). */
const beats = computed(() => {
  const t = timing.value;
  const { beatsPerBar } = METERS[meter.value];
  if (t === 'auto' && fromLength.value.bars) return fromLength.value.beats;
  // even: e2/e4/e8 = ½, 1 or 2 bars (in 4/4: 2, 4, 8 beats), so chords never cross a bar line;
  // chord-only lines (intro, breaks) keep a bar per chord, so "+1 bar rest" is a bar in every mode
  if (t.startsWith('e')) {
    const bar = chordOnlyChords(song.value);
    return song.value.chords.map((_, i) => (bar.has(i) ? 1 : Number(t.slice(1)) / 4) * beatsPerBar);
  }
  return chordBeats(song.value, {
    beatsPerBar,
    barsPerLine: Number(t.slice(3)) || 0,
    bpm: bpm.value,
  });
});

/** How many chordless lyric lines ✨ Fill chords would fill. */
const missingLines = computed(() => fillChords(songText(song.value.lines, song.value.chords)).filled);

function clampIdx(i: number) {
  return Math.min(i, Math.max(song.value.chords.length - 1, 0));
}

/** Re-parse `value` as the song, keeping the current position. */
function reparse(value: string) {
  song.value = parseSong(value);
  idx.value = clampIdx(idx.value);
}

// Loads overlap when links are opened quickly: only the newest may replace the song.
let latestLoad = 0;
const startLoad = () => ++latestLoad;
const isLatestLoad = (load: number) => load === latestLoad;

let textReplaced = false; // the lyrics box was emptied or pasted over: it's another song now

function loadText(value: string, songTitle = '', songMeta: SongMeta = EMPTY_META) {
  startLoad(); // a link still loading must not overwrite this text
  textReplaced = false;
  history.value = []; // undo steps belong to the previous song
  text.value = value;
  title.value = songTitle;
  meta.value = { ...songMeta };
  song.value = parseSong(value);
  idx.value = 0;
  meterChoice.value = 'auto'; // a time signature picked by hand belonged to the previous song
  songLength.value = 0; // so did the recording
  // the song header already shows title, key and chord count
  status.value = song.value.chords.length ? null : { key: 'status.noChordsInText' };
}

/** Note that the lyrics box now holds a different song, not an edit of the loaded one. */
function markTextReplaced() {
  textReplaced = true;
}

/** Use the lyrics box: an edited song keeps its title, singer and settings, a new one resets them. */
function useText() {
  if (textReplaced) return loadText(text.value);
  reparse(text.value);
  status.value = song.value.chords.length ? null : { key: 'status.noChordsInText' };
}

/** Replace the song text as one undoable edit. */
function commitText(value: string) {
  history.value.push(text.value || songText(song.value.lines, song.value.chords));
  text.value = value;
  reparse(value);
}

/** Commit edit-mode lines (chords by `name`). */
function commitLines(lines: Segment[][]) {
  commitText(songText(lines));
}

function undo() {
  const previous = history.value.pop();
  if (previous === undefined) return;
  text.value = previous;
  reparse(previous);
}

function go(i: number, scroll = false) {
  const n = song.value.chords.length;
  if (!n) return;
  idx.value = (i + n) % n;
  if (scroll) scrollRequest.value++;
}

function fill() {
  const result = fillChords(songText(song.value.lines, song.value.chords));
  if (!result.filled) return;
  commitText(result.text);
  status.value = { key: 'status.filled', params: { n: result.filled } };
}

/** Edit-mode copy of the lines, with chords by name. */
function editableLines(): Segment[][] {
  return song.value.lines.map((segs) => segs.map((t) =>
    t.chord !== undefined ? { name: song.value.chords[t.chord] } : { ...t }));
}

// Live preview while typing in the lyrics box.
let parseTimer: ReturnType<typeof setTimeout> | undefined;
function onTextInput() {
  if (!text.value.trim()) markTextReplaced();
  clearTimeout(parseTimer);
  parseTimer = setTimeout(() => reparse(text.value), LIVE_PARSE_MS);
}

// --- persistence: the current song (incl. edits) survives a reload.
// ponytail: one slot in localStorage, per-browser only; loading another song replaces it.
const SAVE_KEY = 'piano-autoplay:current';

interface Saved {
  text?: string;
  url?: string;
  title?: string;
  meta?: SongMeta;
  transpose?: number;
  bpm?: number;
  songLength?: number;
  timing?: Timing;
  style?: Style;
  meterChoice?: Meter | 'auto';
}

function persist() {
  watch([text, url, title, meta, transpose, bpm, songLength, timing, style, meterChoice], () => {
    const saved: Saved = {
      text: text.value, url: url.value, title: title.value, meta: meta.value,
      transpose: transpose.value, bpm: bpm.value, songLength: songLength.value,
      timing: timing.value, style: style.value, meterChoice: meterChoice.value,
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    } catch {
      // storage full or disabled: the song just won't survive a reload
    }
  });
}

/** Restore the last song; returns its URL (to reload the versions list), if any. */
function restore(): string {
  let saved: Saved | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null;
  } catch {
    return ''; // corrupt entry: start empty
  }
  if (saved?.text) {
    url.value = saved.url ?? '';
    transpose.value = saved.transpose ?? 0;
    if (saved.bpm) bpm.value = saved.bpm;
    loadText(saved.text, saved.title, saved.meta);
    // after loadText, which resets the length and time signature
    songLength.value = saved.songLength ?? 0;
    meterChoice.value = saved.meterChoice ?? 'auto';
    timing.value = saved.timing ?? 'auto';
    style.value = saved.style ?? 'block';
  }
  persist();
  return url.value;
}

export function useSong() {
  return {
    text, url, title, meta, song, idx, transpose, bpm, songLength, fromLength, timing, style, meterChoice, meter, autoAdvance, editing,
    history, status, scrollRequest, beats, missingLines,
    chordAt, loadText, startLoad, isLatestLoad, markTextReplaced, useText,
    reparse, commitText, commitLines, undo, go, fill, editableLines,
    onTextInput, restore,
  };
}
