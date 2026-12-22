// Find BPM: search Apple Music + Deezer, detect the tempo on their 30s previews, compare.
// Results are kept as data + i18n keys; BpmDialog renders the words.
import type { Message } from './useSong';

export interface SampleHit {
  src: 'Apple' | 'Deezer';
  name: string;
  img: string;
  preview: string;
  seconds: number; // full track length (0 = unknown)
  state?: 'pending' | 'done' | 'error';
  bpm?: number | null;
  confidence?: number; // 0..1
  candidates?: number[];
  error?: string;
}

export interface BpmSummary {
  bpm: number;
  seconds: number; // track length of the agreeing samples (median), 0 = unknown
  verdict: Message;
  min: number;
  max: number;
  rhythm: string;
}

const AGREE_WITHIN = 3; // BPM: samples this close (after folding into the range) agree

const query = ref('');
const hits = ref<SampleHit[]>([]);
const message = ref<Message | null>(null);
const summary = ref<BpmSummary | null>(null);

/**
 * Search range is one octave (max = 2*min), so half/double-time is decided by the song's rhythm tag.
 */
function bpmRange(): { min: number; max: number } {
  const { meta, meter } = useSong();
  // x/8 counts the dotted quarter (slow rock ~40–75), not the eighth-note pulse the drums play
  if (METERS[meter.value].subdivision === 3) return { min: 40, max: 80 };
  const r = meta.value.rhythm;
  if (/ballad|slow|bolero|blues/i.test(r)) return { min: 55, max: 110 };
  if (/valse|waltz/i.test(r)) return { min: 80, max: 160 };
  if (/disco|pop|rock|cha|twist|fox|dance/i.test(r)) return { min: 85, max: 170 };
  return { min: 70, max: 140 };
}

interface AppleTrack {
  trackName: string;
  artistName: string;
  artworkUrl60: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}
interface DeezerTrack {
  title: string;
  artist: { name: string };
  album?: { cover_small: string };
  preview?: string;
  duration?: number; // seconds
}

async function searchSamples(q: string): Promise<SampleHit[]> {
  const appleUrl = 'https://itunes.apple.com/search?' +
    new URLSearchParams({ term: q, country: 'vn', media: 'music', entity: 'song', limit: '4' });
  const deezerUrl = 'https://api.deezer.com/search?' + new URLSearchParams({ q, limit: '4' });
  const [apple, deezer] = await Promise.allSettled([
    proxied(appleUrl).then((r) => r.json() as Promise<{ results?: AppleTrack[] }>),
    proxied(deezerUrl).then((r) => r.json() as Promise<{ data?: DeezerTrack[] }>),
  ]);
  const appleHits = apple.status === 'fulfilled' ? apple.value.results ?? [] : [];
  const deezerHits = deezer.status === 'fulfilled' ? deezer.value.data ?? [] : [];
  return [
    ...appleHits.filter((t) => t.previewUrl).map((t): SampleHit => ({
      src: 'Apple', name: `${t.trackName} — ${t.artistName}`, img: t.artworkUrl60, preview: t.previewUrl ?? '',
      seconds: (t.trackTimeMillis ?? 0) / 1000,
    })),
    ...deezerHits.filter((t) => t.preview).map((t): SampleHit => ({
      src: 'Deezer', name: `${t.title} — ${t.artist.name}`, img: t.album?.cover_small ?? '', preview: t.preview ?? '',
      seconds: t.duration ?? 0,
    })),
  ];
}

// accent/punctuation-insensitive: "' NHỨC TIỀM THỨC |" -> "nhuctiemthuc"
function norm(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Whether a hit's title matches the loaded song (a mismatch is probably another song). */
function titleMatches(h: SampleHit): boolean {
  const title = norm(useSong().title.value);
  return !title || norm(h.name.split(' — ')[0] ?? '').includes(title);
}

async function decodeMono(buf: ArrayBuffer): Promise<{ mono: Float32Array; rate: number }> {
  const audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf);
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    audio.getChannelData(c).forEach((v, i) => (mono[i] = (mono[i] ?? 0) + v / audio.numberOfChannels));
  }
  return { mono, rate: audio.sampleRate };
}

async function detect(h: SampleHit) {
  h.state = 'pending';
  try {
    const { mono, rate } = await decodeMono(await (await proxied(h.preview)).arrayBuffer());
    const r = detectBpm(mono, rate, bpmRange());
    Object.assign(h, { state: 'done', bpm: r.bpm, confidence: r.confidence, candidates: r.candidates });
  } catch (err) {
    h.state = 'error';
    h.error = err instanceof Error ? err.message : String(err);
  }
  summarize();
}

/** Use a tempo, and the recording's length along with it (when known) for the chord lengths. */
function apply(bpm: number, seconds: number) {
  const song = useSong();
  song.bpm.value = bpm;
  if (seconds) song.songLength.value = Math.round(seconds);
}

// Cross-check: the biggest group of agreeing samples wins (ties: the one spanning more services).
function summarize() {
  const { min, max } = bpmRange();
  const fold = (b: number) => {
    while (b < min) b *= 2;
    while (b >= max) b /= 2;
    return Math.round(b);
  };
  const done = hits.value.filter((h): h is SampleHit & { bpm: number } => Boolean(h.bpm));
  if (!done.length) return;
  const services = (g: SampleHit[]) => new Set(g.map((h) => h.src)).size;
  const groups = done.map((h) => done.filter((o) => Math.abs(fold(o.bpm) - fold(h.bpm)) <= AGREE_WITHIN));
  const best = groups.sort((a, b) => b.length - a.length || services(b) - services(a))[0] ?? [];
  const bpm = Math.round(best.reduce((s, h) => s + fold(h.bpm), 0) / best.length);
  let verdict: Message = { key: 'bpm.onlyOne' };
  if (best.length >= 2) {
    verdict = { key: services(best) > 1 ? 'bpm.agreeAcross' : 'bpm.agree', params: { n: best.length } };
  } else if (done.length > 1) {
    verdict = { key: 'bpm.disagree' };
  }
  const lengths = best.map((h) => h.seconds).filter(Boolean).sort((a, b) => a - b);
  const seconds = lengths[lengths.length >> 1] ?? 0;
  summary.value = { bpm, seconds, verdict, min, max, rhythm: useSong().meta.value.rhythm };
  if (best.length >= 2) apply(bpm, seconds); // confident: apply right away
}

async function search(): Promise<SampleHit[]> {
  const q = query.value.trim();
  if (!q) return [];
  summary.value = null;
  message.value = { key: 'bpm.searching' };
  hits.value = await searchSamples(q).catch(() => []);
  message.value = { key: hits.value.length ? 'bpm.pick' : 'bpm.nothingFound' };
  return hits.value;
}

/** Detect on the top title-matching hit of each service. */
async function detectTop() {
  if (!hits.value.length && !(await search()).length) return;
  // only samples whose title matches the song: a wrong song that "agrees" is worse than no answer
  const top = (['Apple', 'Deezer'] as const)
    .map((s) => hits.value.find((h) => h.src === s && titleMatches(h)))
    .filter((h): h is SampleHit => h !== undefined);
  if (!top.length) {
    message.value = { key: 'bpm.noTitled', params: { title: useSong().title.value } };
    return;
  }
  await Promise.all(top.map(detect));
}

/** Prefill the search with the loaded song; returns true when the query changed. */
function prefill(): boolean {
  const { title, meta } = useSong();
  const q = [title.value.replace(/^['‘’\s]+|[|\s]+$/g, ''), meta.value.singer].filter(Boolean).join(' ');
  if (!q || q === query.value) return false;
  query.value = q;
  return true;
}

export function useBpmFinder() {
  return { query, hits, message, summary, search, detect, detectTop, titleMatches, prefill, apply };
}
