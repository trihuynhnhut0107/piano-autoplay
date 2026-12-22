# Piano Autoplay

Paste a [hopamchuan.com](https://hopamchuan.com) song link (or lyrics with `[Chord]` markers) and play the chords on piano to sing along.

Nuxt 4 (Vue 3, TypeScript), client-only SPA plus one server route.

```
pnpm install
pnpm dev         # then open http://localhost:3000
pnpm check       # logic + i18n key self-check (plain node, no build)
pnpm typecheck
pnpm build       # .output/ — run with: node .output/server/index.mjs
```

- Auto-play (block / ballad / arpeggio, BPM, timing, transpose, metronome click with beat 1 accented and a one-bar stick count-in) or press/hold chords manually (Space = next chord).
- Pick between song versions, edit chords by drag & drop (Option/Alt to duplicate, double-click to rename/delete).
- Timing "Auto" (default): with the song's length (Length field, filled in by Find BPM from the Apple Music/Deezer track) every chord gets the same number of bars: the recording's bars ÷ the sheet's chord changes, rounded to ½/1/2/4 bars. Without a length it uses Fit lyrics.
- Timing "Fit lyrics": each line gets a fixed number of bars (auto, or 1/2/4 per line). Chords in the song's chord round (vòng hợp âm: 1-5-6-4, 1-3-4-5, Canon…, or a loop the song repeats) take regular ½/1/2/4-bar slots, passing chords after them take a short slice, and the words only choose between regular splits; chordless lyric lines keep the previous chord ringing (rules in [docs/chord-timing.md](docs/chord-timing.md)). The number on each chip is its length in beats; "Even" = a fixed ½, 1 or 2 bars per chord (chord-only lines such as breaks keep 1 bar per chord).
- Time signature (2/4, 3/4, 4/4, 5/4, 6/4, 7/4, 6/8, 9/8, 12/8): read from the song's rhythm tag (a written signature like "6/8", valse → 3/4, paso doble → 2/4, slow rock → 12/8), shown under the title, and overridable in the settings. It sets the bar length chords are fitted to and the accompaniment pattern (ballad, waltz, slow-rock triplets).
- Breaks (✎ Edit chords, hover a lyric line): "+1 bar rest" adds a bar of `[N.C.]` (no chord: silent, the metronome keeps counting), "+1 bar loop" a bar of that line's chords (cycling C → G → C… on repeated clicks), before the next lyrics. Each click adds one bar to the break line under it. Chord-only lines last a bar per chord in every Auto/Fit mode.
- ✨ Fill chords: lyric lines with no chords (verse 2, repeated chorus) get the chords of the matching chorded lines/section (docs/chord-timing.md §9). Undo-able.
- 🎯 Find BPM: detects tempo from Apple Music + Deezer 30s previews, cross-checks them, and uses the site's rhythm tag to pick half/double time.

## Deploy

Live at https://autoplay.caxau.space, on the VM managed by the `caxau-infra` repo. The server needs no env vars or secrets.

1. Merge a pull request to `main` (the Validate workflow must pass).
2. Here: Actions → **Build image** on `main` (pushes `ghcr.io/trihuynhnhut0107/piano-autoplay`).
3. In `caxau-infra`: Actions → **Deploy** with project `piano-autoplay`, service `web`, tag `latest` (or `rollback`).

Run the same image locally: `docker build -t piano-autoplay . && docker run --rm -p 3000:3000 piano-autoplay`

## Layout

| Path | What |
|---|---|
| `shared/utils/` | Pure logic, no DOM/audio: `chords.ts` (parsing), `timing.ts` (chord lengths), `rounds.ts` (chord rounds: main vs passing chords), `fill.ts` (missing chords), `bpm.ts` (tempo detection). Auto-imported in app + server; `check.ts` tests them. |
| `server/api/fetch.get.ts` | `/api/fetch?url=` proxy for hopamchuan pages + Apple/Deezer search and previews (they send no CORS headers). Allowlisted URLs only (`server/utils/proxy.ts`), pages cached for 10 minutes, at most 60 upstream fetches (15 of them previews) per client per minute, and 6 at once per client, 12 in all. The limit trusts `X-Forwarded-For`, so keep the server behind a proxy that sets it (Caddy does). |
| `public/salamander/` | Piano samples: Salamander Grand Piano by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) (see its `LICENSE.txt`). |
| `app/composables/` | `useSong` (song state, edits, undo, persistence), `usePiano` (Tone.js playback), `useHopamchuan` (loading songs/versions), `useBpmFinder`. |
| `app/components/` | `AppHeader` (link input), `PasteDrawer` (lyrics text), `SongHeader` (title, facts, edit tools), `ChordSheet` (sheet + drag & drop), `TransportBar` (fixed player + settings), `BpmDialog`, `EmptyState`. |
| `i18n/locales/{en,vi}.json` | UI text in English and Vietnamese (`@nuxtjs/i18n`, no URL prefixes; browser language picks the first locale, the EN/VI switch is kept in a cookie). Add a string to both files; `pnpm check` fails if the files' keys differ or the app uses a missing key. Status messages are stored as `{ key, params }` (`formatMessage`) so they re-translate on switch. |
| `app/assets/main.css` | Design tokens (dark default, light via OS setting), buttons, fields. Font: Be Vietnam Pro via `@nuxt/fonts` (Vietnamese subset); icons: Lucide via `@nuxt/icon`. |
