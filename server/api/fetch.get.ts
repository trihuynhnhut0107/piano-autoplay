// GET /api/fetch?url=... — proxies the few sites the app reads, which send no CORS headers:
// hopamchuan song pages, Apple Music / Deezer search, and their 30s preview audio.
// The allowlist, cache and limits are in server/utils/proxy.ts.

const STALLED_MS = 30_000; // drop a client that stops reading, so it can't hold its slot

export default defineEventHandler(async (event) => {
  const target = String(getQuery(event).url ?? '');
  if (!isAllowed(target)) {
    throw createError({ statusCode: 400, statusMessage: 'Only hopamchuan.com song links are supported' });
  }
  let page = readCache(target);
  if (!page) {
    // Caddy replaces X-Forwarded-For with the real client address, so it can't be forged.
    const client = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown';
    if (!startFetch(client, target)) {
      throw createError({ statusCode: 429, statusMessage: 'Too many requests' });
    }
    const { res } = event.node;
    const closed = new AbortController();
    res.once('close', () => { // sent, failed or aborted
      closed.abort(); // a client that left must not keep a download running outside the limits
      endFetch(client);
    });
    res.setTimeout(STALLED_MS);
    try {
      page = await fetchAllowed(target, closed.signal);
    } catch (err) {
      throw createError({ statusCode: 502, statusMessage: `Fetch failed: ${String(err)}` });
    }
    writeCache(target, page);
  }
  setResponseHeaders(event, {
    'Content-Type': page.contentType,
    // Someone else's HTML on our origin: never let it run as a page of ours.
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Content-Type-Options': 'nosniff',
  });
  return page.body;
});
