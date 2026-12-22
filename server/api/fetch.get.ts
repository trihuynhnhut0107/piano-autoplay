// GET /api/fetch?url=... — proxies the few sites the app reads, which send no CORS headers:
// hopamchuan song pages, Apple Music / Deezer search, and their 30s preview audio.

// Only these hosts (and their subdomains), so this can't be used as an open proxy.
const ALLOWED_HOSTS = ['hopamchuan.com', 'itunes.apple.com', 'deezer.com', 'dzcdn.net'];
const TIMEOUT_MS = 15_000;

function isAllowed(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false; // not a URL at all
  }
  const host = url.hostname;
  return ['http:', 'https:'].includes(url.protocol) &&
    ALLOWED_HOSTS.some((a) => host === a || host.endsWith('.' + a));
}

export default defineEventHandler(async (event) => {
  const target = String(getQuery(event).url ?? '');
  if (!isAllowed(target)) {
    throw createError({ statusCode: 400, statusMessage: 'Only hopamchuan.com links are supported' });
  }
  let res: Response;
  try {
    res = await fetch(target, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw createError({ statusCode: 502, statusMessage: `Fetch failed: ${String(err)}` });
  }
  // a redirect must not lead the proxy off the allowlist
  if (!res.ok || !isAllowed(res.url)) {
    throw createError({ statusCode: 502, statusMessage: `Fetch failed: HTTP ${res.status}` });
  }
  setResponseHeader(event, 'Content-Type', res.headers.get('Content-Type') ?? 'application/octet-stream');
  return new Uint8Array(await res.arrayBuffer());
});
