# Piano Autoplay

Paste a [hopamchuan.com](https://hopamchuan.com) song link (or lyrics with `[Chord]` markers) and play the chords on piano to sing along.

```
python3 serve.py   # then open http://localhost:8000
node check.mjs     # parser self-check
```

- Auto-play (block / ballad / arpeggio, BPM, timing, transpose) or press/hold chords manually (Space = next chord).
- Pick between song versions, edit chords by drag & drop (Option/Alt to duplicate, double-click to rename/delete).
- Timing "Fit lyrics" (default): each chord lasts as long as the words under it, snapped to bars/half-bars; chordless lyric lines keep the previous chord ringing (`timing.js`, rules in [docs/chord-timing.md](docs/chord-timing.md)). The number on each chip is its length in beats; "Even" = the old fixed beats per chord.
- ✨ Fill chords: lyric lines with no chords (verse 2, repeated chorus) get the chords of the matching chorded lines/section (`fill.js`, rules in docs/chord-timing.md §9). Undo-able.
- 🎯 Find BPM: detects tempo from Apple Music + Deezer 30s previews (`bpm.js`), cross-checks them, and uses the site's rhythm tag to pick half/double time.
- `serve.py` serves the app and proxies hopamchuan pages + Apple/Deezer search and previews (no CORS headers on those).
