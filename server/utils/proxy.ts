// The rules behind /api/fetch: what may be fetched, how much, how often, and what is remembered.
// shortcut: cache and limits live in this process's memory, move them to shared storage when
// running more than one instance.

const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;
const MAX_BYTES = 2_000_000; // a song page is ~250 KB, a 30s preview ~1 MB
const CACHE_MS = 10 * 60_000;
const CACHE_MAX_ENTRIES = 50;
const CACHE_MAX_BYTES = 1_000_000; // per entry
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60; // upstream fetches per client per window; loading a song takes 2
const RATE_MAX_AUDIO = 15; // previews among those: they cost the most traffic (Find BPM takes 2)
// Bodies are held in memory until sent and the container has 200 MB: 12 x 2 MB fits.
const MAX_ACTIVE = 12;
const MAX_ACTIVE_PER_CLIENT = 6;

export interface ProxiedBody {
  body: Uint8Array;
  contentType: string;
}

/** Whether the proxy may fetch `raw`: song pages, the two music searches, and their previews. */
export function isAllowed(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false; // not a URL at all
  }
  const { hostname: host, pathname: path } = url;
  if (!['http:', 'https:'].includes(url.protocol) || url.port) return false;
  if (host === 'hopamchuan.com' || host === 'www.hopamchuan.com') return path.startsWith('/song/');
  if (host === 'itunes.apple.com' || host === 'api.deezer.com') return path === '/search';
  return host.endsWith('.itunes.apple.com') || host.endsWith('.dzcdn.net');
}

function isPreview(url: string): boolean {
  return /\.(itunes\.apple\.com|dzcdn\.net)$/.test(new URL(url).hostname);
}

async function readCapped(res: Response): Promise<Uint8Array> {
  const chunks: BlobPart[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('response too large');
    chunks.push(chunk);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/**
 * Fetches an allowed URL; throws if it fails, is too large, redirects off the allowlist, or
 * `cancelled` fires.
 */
export async function fetchAllowed(target: string, cancelled: AbortSignal): Promise<ProxiedBody> {
  // one deadline for all redirects and the body
  const signal = AbortSignal.any([cancelled, AbortSignal.timeout(TIMEOUT_MS)]);
  let url = target;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowed(url)) throw new Error('redirected to a site that is not allowed');
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'manual', signal,
    });
    const location = res.headers.get('Location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      url = new URL(location, url).href;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`HTTP ${res.status}`);
    }
    const contentType = res.headers.get('Content-Type') ?? 'application/octet-stream';
    return { body: await readCapped(res), contentType };
  }
  throw new Error('too many redirects');
}

const cache = new Map<string, ProxiedBody & { expires: number }>();

/** Returns the remembered response for `url`, if it is still fresh. */
export function readCache(url: string): ProxiedBody | undefined {
  const entry = cache.get(url);
  return entry && entry.expires > Date.now() ? entry : undefined;
}

/** Remembers a page or search result; audio is too big to keep. */
export function writeCache(url: string, page: ProxiedBody) {
  if (page.contentType.startsWith('audio/') || page.body.length > CACHE_MAX_BYTES) return;
  cache.delete(url); // re-insert at the end, so the first key is always the oldest
  cache.set(url, { ...page, expires: Date.now() + CACHE_MS });
  const oldest = cache.keys().next().value;
  if (cache.size > CACHE_MAX_ENTRIES && oldest !== undefined) cache.delete(oldest);
}

const fetchCounts = new Map<string, { all: number; audio: number }>();
let windowStart = 0;
const active = new Map<string, number>(); // unfinished responses per client

/** Counts one upstream fetch for `client`; false when it has used up this minute's share. */
function countFetch(client: string, url: string): boolean {
  const now = Date.now();
  if (now - windowStart >= RATE_WINDOW_MS) {
    windowStart = now;
    fetchCounts.clear();
  }
  const count = fetchCounts.get(client) ?? { all: 0, audio: 0 };
  fetchCounts.set(client, count);
  count.all++;
  if (isPreview(url) && ++count.audio > RATE_MAX_AUDIO) return false;
  return count.all <= RATE_MAX;
}

/**
 * Reserves an upstream fetch of an allowed `url`; false when the client or the server is at its
 * limit. After true, call `endFetch` once the response has been sent.
 */
export function startFetch(client: string, url: string): boolean {
  const mine = active.get(client) ?? 0;
  const total = [...active.values()].reduce((sum, n) => sum + n, 0);
  if (mine >= MAX_ACTIVE_PER_CLIENT || total >= MAX_ACTIVE || !countFetch(client, url)) return false;
  active.set(client, mine + 1);
  return true;
}

/** Gives back what `startFetch` reserved. */
export function endFetch(client: string) {
  const left = (active.get(client) ?? 0) - 1;
  if (left > 0) active.set(client, left);
  else active.delete(client);
}
