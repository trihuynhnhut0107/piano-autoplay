// Load songs (and the list of their versions) from hopamchuan.com through /api/fetch.

export interface SongVersion {
  label: string;
  url: string;
}

const versions = ref<SongVersion[]>([]);
let versionsOf = ''; // song id the versions list belongs to
let versionsRequest = 0; // the newest request; answers to older ones are dropped

// i18n keys for the proxy's own answers
const PROXY_ERRORS: Record<number, string> = {
  400: 'status.unsupportedLink',
  404: 'status.serverMissing', // the page was opened without the Nuxt server (no /api/fetch)
  429: 'status.tooManyRequests',
};

/** Fetch a page through the proxy (the site sends no CORS headers). */
export async function proxied(url: string): Promise<Response> {
  const res = await fetch('/api/fetch?url=' + encodeURIComponent(url));
  if (!res.ok) {
    throw new Error(PROXY_ERRORS[res.status] ?? (res.statusText || `HTTP ${res.status}`));
  }
  return res;
}

async function getPage(url: string): Promise<Document> {
  const html = await (await proxied(url)).text();
  return new DOMParser().parseFromString(html, 'text/html');
}

async function loadUrl(url: string) {
  const { loadText, startLoad, isLatestLoad, status } = useSong();
  const load = startLoad();
  status.value = { key: 'status.fetching' };
  try {
    const doc = await getPage(url);
    if (!isLatestLoad(load)) return;
    const lines = [...doc.querySelectorAll('#song-lyric .chord_lyric_line')].map((d) => d.textContent ?? '');
    if (!lines.length) throw new Error('status.noChordsOnPage');
    const titleEl = doc.querySelector('#song-title > span') ?? doc.querySelector('#song-title');
    const singer = [...doc.querySelectorAll('.perform-singer-list .author-item')]
      .map((a) => a.textContent?.trim() ?? '').join(' ');
    const rhythm = doc.querySelector<HTMLElement>('[data-rhythm]')?.dataset.rhythm ?? '';
    loadText(lines.join('\n'), titleEl?.textContent?.trim() ?? '', { singer, rhythm });
  } catch (err) {
    if (!isLatestLoad(load)) return;
    const message = err instanceof Error ? err.message : String(err);
    // our own failures carry an i18n key; anything else is shown as the server/browser said it
    const reason = message.startsWith('status.')
      ? { key: message }
      : message.replace(/<[^>]+>/g, ' ').trim().slice(0, 200);
    status.value = { key: 'status.loadFailed', params: { reason } };
  }
}

// One <option> label: "Name — uploader (12★)".
function versionLabel(a: HTMLAnchorElement): string {
  const item = a.closest('.list-item-white');
  const name = a.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const by = item?.querySelector('a[href*="/profile/"]')?.textContent?.trim();
  const votes = item?.querySelector<HTMLElement>('.tipsy-item')?.title.match(/\d+/)?.[0];
  return `${name}${by ? ' — ' + by : ''}${votes ? ` (${votes}★)` : ''}`;
}

/** hopamchuan lists every version of a song at /song/all/<id>/<slug>. */
async function loadVersions(url: string) {
  const request = ++versionsRequest;
  const m = /hopamchuan\.com\/song\/(\d+)\/([^/?#]+)/.exec(url);
  if (!m) {
    versions.value = [];
    versionsOf = '';
    return;
  }
  const [, id = '', slug = ''] = m;
  if (versionsOf === id) return; // same song, list already loaded
  try {
    const doc = await getPage(`https://hopamchuan.com/song/all/${id}/${slug}`);
    if (request !== versionsRequest) return;
    const seen = new Set<string>();
    const list: SongVersion[] = [];
    for (const a of doc.querySelectorAll<HTMLAnchorElement>(`.list-item-white a.link[href*="/song/${id}/"]`)) {
      // hrefs in a DOMParser document resolve against our origin: rebuild them on hopamchuan
      const href = new URL(a.getAttribute('href') ?? '', 'https://hopamchuan.com').href;
      if (seen.has(href)) continue;
      seen.add(href);
      list.push({ label: versionLabel(a), url: href });
    }
    versions.value = list;
    versionsOf = id;
  } catch {
    // the list is optional: the song itself already loaded
    if (request === versionsRequest) versions.value = [];
  }
}

/** Load a song link and its versions list. */
function openLink(link: string) {
  const { url } = useSong();
  const value = link.trim();
  if (!value) return;
  url.value = value;
  void loadUrl(value);
  void loadVersions(value);
}

export function useHopamchuan() {
  return { versions, loadUrl, loadVersions, openLink };
}
