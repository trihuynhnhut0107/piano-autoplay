# Piano Autoplay

Paste a [hopamchuan.com](https://hopamchuan.com) song link (or lyrics with `[Chord]` markers) and play the chords on piano to sing along.

```
python3 serve.py   # then open http://localhost:8000
node check.mjs     # parser self-check
```

- Auto-play (block / ballad / arpeggio, BPM, beats per chord, transpose) or press/hold chords manually (Space = next chord).
- Pick between song versions, edit chords by drag & drop (Option/Alt to duplicate, double-click to rename/delete).
- `serve.py` serves the app and proxies hopamchuan pages (the site sends no CORS headers).
