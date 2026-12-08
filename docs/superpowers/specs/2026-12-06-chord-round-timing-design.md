# Chord timing from the time grid and the song's chord rounds

## Why

Chords sometimes arrive late. Today a chord's length follows the syllables sung over it, so a wordy
stretch holds a chord for 8 beats where the real song changes on the next bar. Two verse lines of
"Bí kíp sinh tồn" with the same chords come out `2 2 4 4 4` and `2 2 8 2 2`. Singers sing extra
syllables faster; the bars and the chord changes stay regular.

## What changes (decided with the user)

1. **Time first.** The time signature (Time menu) and bars per line (Timing menu, "Fit to lyrics ·
   N bars/line"; Auto = one song-wide size from the typical line, as now) fix each line's length.
   Chords never stretch a line. Exception: more than 2 main chords per bar, which can't fit.
2. **Chord rounds (vòng hợp âm).** Each line's chords are matched against a built-in list of common
   rounds. Chords that are part of a round are the line's **main** chords; the rest of the line's
   chords are **decoration** (passing chords, turnarounds).
3. **The song's own loop, when no built-in round fits.** A chord sequence that repeats on 2+ lines of
   the song counts as a round for that song.
4. **Regular slots.** Main chords split the line's bars into regular lengths only: ½, 1, 2 or 4 bars,
   each starting on a matching boundary (a 2-bar chord starts on bar 1 or 3). The syllables only
   pick which regular split fits the words best.
5. **Decorations are short.** Decorations after a main chord take half of that chord's slot, shared
   evenly (at least 1 beat each); the main chord keeps the rest.
6. ~~Carried chords~~ (removed at the user's request: a line ending on the chord the next starts
   with gets no special handling; each chip keeps its normal slot, here and in Auto).

Result for the verse (4 bars per line): `[Cmaj7 2] [Em7 2] [Fmaj7 4] [G7 4] [Cmaj7 4]`, every verse
line the same, whatever the words.

## Built-in rounds

From pop-theory sources (Open Music Theory "pop schemas", Berklee, JustinGuitar, Wikipedia's list of
chord progressions) plus common Vietnamese ballad loops. Written as scale degrees in the major key,
matched cyclically (any rotation counts, so I–V–vi–IV also covers vi–IV–I–V and IV–I–V–vi):

| Round | Degrees | In C |
| --- | --- | --- |
| Axis / "four chords" | 1 5 6 4 | C G Am F |
| Doo-wop | 1 6 4 5 | C Am F G |
| 1-3-4-5 ballad | 1 3 4 5 | C Em F G |
| 1-3-2-5 | 1 3 2 5 | C Em Dm G |
| Royal road | 4 5 3 6 | F G Em Am |
| Circle | 6 2 5 1 | Am Dm G C |
| ii–V–I | 2 5 1 | Dm G C |
| Three-chord | 1 4 5 | C F G |
| Canon | 1 5 6 3 4 1 4 5 | C G Am Em F C F G |
| Lament (minor) | 6 5 4 3 | Am G F E |
| "Just the two of us" | 4 3 6 | F E7 Am |

Matching rules:
- **Root only.** A chord's degree is its root relative to the key; the quality is ignored, so Em7, Em
  and E7 are all "3". That keeps secondary dominants (E7 in 4-3-6) and 7th colours matching.
- **Minor keys.** A minor key uses its relative major (Am → C), so i–VI–III–VII is the axis round.
- **The key** comes from the sheet's `Tone:` line, else the song's most common chord root.
- **A run is a match** when 3 or more of a line's chords, in order (consecutive repeats merged), follow
  one round step by step. A 3-chord round needs all 3.
- **No match on the line**, from either the built-in list or the song's own loop: every chord on the
  line is a main chord (plain regular split, rule 4).

## Not changing

Even mode, chord-only lines (1 bar per chord), chordless lyric lines (previous chord rings on), BPM,
meters and the accompaniment. Repeated progressions are not forced to share one rhythm (the earlier
"option B"); the regular slots make them agree in most songs anyway.

## Approaches considered

- **A: fixed grid, regular patterns** (picked), now with rounds deciding which chords are main.
- **B: keep lyric weighting, make repeated progressions match.** Dropped: one-off lines stay odd.
- **C: fixed grid, chords on any beat.** Dropped: still treats syllables as time, the cause of late
  chords.

## Left to the builder

- **Ties between rounds:** take the longest run.
- **Chords before the matched round** stay main (decided while building: in `[F]…[G]…[C]…[Dm]…[G]`
  the 2-5-1 run G C Dm G would otherwise make a 6-syllable F a passing chord). Only chords after
  the round are decoration.
- **Tests:** in `check.ts`, built from the verse and pre-chorus lines above, plus a minor-key case
  and a song-loop case.
- **Docs:** update `docs/chord-timing.md` to match.

## Follow-up: equal chord lengths from the recording (decided with the user)

Lyrics alone don't show how many bars a song has; the recording does. A Length field (m:ss),
filled in by Find BPM from the track's duration, gives total bars = length × BPM ÷ 60 ÷ beats per
bar. Timing "Auto" (the new default) shares them evenly: bars per chord = total ÷ chord changes
(every chip counts, a repeated chord too), rounded to ½, 1, 2 or 4 bars. The lyrics are only for
singing along. Without a length Auto falls back to Fit lyrics, which keeps the round logic above.
Not done: following the recording's structure (intro, repeated choruses); the rounding absorbs it.
