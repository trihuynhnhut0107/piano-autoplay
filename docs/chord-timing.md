# Chord timing: where chords fall and how long they last

Our own notes on the songwriting and theory rules that `shared/utils/timing.ts` uses to turn a chord sheet
(`[C]lyrics [G]more`) into chord lengths. They draw on the topics Berklee teaches in its songwriting
courses (prosody, phrase length, harmonic rhythm: Pattison, Kachulis, Perricone) and in its
Music Theory 101/Book 1 material (meter, phrases, cadences), checked against open theory texts.
The wording here is ours. When you change a rule, update the code and this file together.

## 1. What a chord sheet tells us, and what it leaves out

A sheet puts each chord name just before the syllable where the chord changes. It gives no
durations. Players fill those in from a few conventions, and the conventions below are the ones
reliable enough to compute.

- **Chord position = change point.** The chord starts on the syllable right after its marker and lasts
  until the next marker, even across line breaks.
- **One lyric line ≈ one phrase.** Sheet lines nearly always match melodic phrases.

## 2. Meter and strong beats (theory basics)

- A bar has a fixed number of beats. `meterOf(rhythm)` reads the time signature from hopamchuan's
  rhythm tag; the player's Time setting overrides it:
  - A signature written in the tag ("Ballad 6/8") wins when the player knows it.
  - **4/4** (default): pop, ballad, bolero, slow, disco…
  - **3/4**: valse/waltz, boston.
  - **2/4**: paso doble, march, polka.
  - **12/8**: slow rock, blues/shuffle. It's a compound meter: 4 beats per bar, each a dotted quarter
    split into 3 eighths. BPM counts the dotted quarter (the beat you tap), so the lyric fit sees
    4 beats per bar, and the accompaniment plays triplet eighths. 6/8 and 9/8 count the same way
    (2 and 3 dotted-quarter beats).
  - 5/4, 6/4 and 7/4 are only picked by hand. Odd eighth meters (5/8, 7/8) aren't supported yet.
- **Accompaniment follows the meter** (`compHit` in `timing.ts`). Each meter splits its bar into beat
  groups (`METERS[m].groups`: 4/4 = 2+2, 5/4 = 3+2, 7/4 = 2+2+3); the bass (root, then fifth) falls
  on each group's first beat. Groups of 2 play the ballad (chord on the weak beat, echoed on its
  "and"), longer groups the waltz "oom-pah-pah", compound beats chord triplets. A bar of one group
  (2/4, 3/4, 6/8, 9/8) alternates root and fifth by bar. Arpeggio (`arpeggioCycle`): up and down over
  a bar of up to 9 eighths (8 in 4/4, 6 in 3/4), else over the first group (two 12/8 beats).
  The alternating bass is root then **the root's fifth** (`bassFifth`), even over a slash bass: C/E
  plays E then G. The comping pattern counts from the song's first downbeat, not from each chord, so
  a chord that starts on beat 3 doesn't restart the bar's pattern there.
- In compound meters (6/8, 9/8, 12/8) the Find BPM search range is 40–80 (the dotted quarter). The tempo detector itself still
  scores duple pulses only (see "Not done yet").
- Beats differ in weight. In 4/4, beat 1 is strongest, beat 3 next, and beats 2 and 4 are weak. In 3/4,
  only beat 1 is strong.
- **Chords change on strong beats.** Most changes fall on beat 1, then on beat 3 in 4/4.
  A change on a weak beat or an off-beat is a deliberate effect, such as a push or an anticipation,
  and a sheet can't show it.

→ We snap every change to a **bar line**, or to a **half-bar** (beat 3 in 4/4) only when a line has more chords than bars.
  3/4 (like every odd meter: 5/4, 7/4, 9/8) has no strong mid-bar beat, but its bars pair up (a strong bar, then a weak one: hypermeter),
  so a 3/4 line is fitted in pairs of bars, as if each pair were one 6/4 bar whose "half-bar" is the
  second bar. The rules in §7 then apply one level up.

## 3. Phrase length (songwriting form)

- Phrases are usually **2 or 4 bars**, sometimes 1, and they group into 8-bar sections (4 lines × 2 bars,
  or 2 × 4). Balanced, power-of-two lengths are the norm. Odd lengths (3 or 5 bars) exist as
  deliberate asymmetry but are the exception.
- Phrase length tends to stay the same through a section, so one length per song is a good default.
- **BPM counts the beat (the tactus)**, the pulse people tap their foot to. The time signature says how
  beats group into bars. Drum feel (half-time, double-time) doesn't change bar length; what tells a
  listener where the bar is, more than the drums, is the **harmonic rhythm** (chords tend to change
  every bar) and **absolute time** (bars cluster around 2 seconds). Source: de Clercq, "Measuring a
  Measure", *Music Theory Online* 22.3 (2016).
- So a tempo is ambiguous by a factor of 2 (61 or 122 BPM is the same song), and what the ear holds
  steady is seconds, not beats. A sung syllable lasts roughly as long at any tempo: averaged over a
  line, with held notes and breaths, about **2 syllables per second**. Slow ballads (60–80 BPM) set
  lyrics in eighth notes, 2 syllables per beat; mid and up-tempo songs (100+ BPM) about 1 per beat.
  Vietnamese makes counting easy: one written word is one syllable.

→ `syllablesPerBeat(bpm)` = the power of two nearest 2.1 × 60 ÷ BPM: 2 below ~85 BPM, 1 above, ½ above
  ~180. Doubling the BPM halves it, so the fitted chords last the same seconds whichever octave the
  tempo was counted in, and the BPM detector's octave choice can't throw the lyric fit off.
→ `autoBars`: bars per line = the next power of two ≥ median syllables per line ÷ syllables per beat ÷
  beats per bar, capped at 4 (8 in 3/4, whose bars are half as long and pair up). An 8-syllable line in 4/4 gets 1 bar at 72 BPM and 2 bars at 120 BPM:
  3.3s or 4s. The Timing menu can override this with 1, 2 or 4 bars per line.
- Tried and dropped: measuring chord lengths in the 30s store preview (chromagram, labelling with the
  sheet's chords). On real mixes with vocals and drums, the measured lengths and even the detected
  key swung with the tuning, so they couldn't be trusted to set the timing.

## 4. Harmonic rhythm (how often chords change)

- Harmonic rhythm is the rate of chord change. Typical pop uses **one chord per bar** or
  **two per bar**. More than two changes per bar is rare under a sung melody.
- Harmonic rhythm often **speeds up toward a cadence**. For example, I–IV | V–I packs two chords into
  the last bar, and the final chord is then held.
- Changes don't have to be evenly spaced. A line with 3 chords in 2 bars is usually split
  2 + 1 + 1 or 1 + 1 + 2 by beats, not into thirds.

→ If a line has more chords than 2 per bar allows, the phrase is stretched (doubled) instead of
  cramming chords onto weak beats.

## 5. Prosody: words decide where the change lands

- Prosody is the fit between words and music. Stressed syllables fall on strong beats, and
  chord changes reinforce them.
- So the **number of syllables sung over a chord is a good proxy for how long it lasts**. A chord
  under 6 words lasts longer than one under 2.
- **Pickups:** words before the first chord of a line are sung over the previous chord, as an
  anacrusis before the downbeat. They don't shift the new chord's start.
- **Phrase endings hold.** The last syllable of a phrase is typically a long note followed by a breath
  before the next line. That's why the line's last chord gets extra weight (`HOLD = 2` syllables).

## 6. Cadences (why the end of a line matters)

- A cadence is the harmonic close of a phrase: authentic (V→I, final), half (ends on V, open),
  plagal (IV→I) or deceptive (V→vi).
- The cadence chord sits on a strong bar and is held. In the common antecedent–consequent pair,
  phrase 1 ends on a half cadence and phrase 2 ends on an authentic one.
- We don't yet use chord function for timing. Possible next step: give a V→I at a line end the
  final bar outright. See "Not done yet".

## 7a. Auto timing from the recording's length (`lengthBeats`)

Bars are hard to read from lyrics alone; the recording says how many there are. When the song's
length is known (Find BPM takes it from the Apple Music / Deezer track, or type it in the Length
field), Timing **Auto** gives every chord the same length and the lyrics are only for singing along:

- total bars = length × BPM ÷ 60 ÷ beats per bar (4:00 at 72 BPM in 4/4 = 72 bars);
- every chord chip counts, a chord repeated in a row (`…[Cmaj7]vui` / `[Cmaj7]Bước…`) too: each
  keeps the normal length;
- bars per chord = total ÷ chords, rounded to ½, 1, 2 or 4 bars (at least 1 in 3/4). The rounding
  keeps changes on bar or half-bar lines and absorbs the intro, outro and repeats the sheet leaves
  out (72 bars over 90 chords is 0.8 → 1 bar).

Chord-only lines (intro, breaks, `[N.C.]` rests) keep a bar per chord, as written; the sung chords
share the rest of the recording.

Without a length, Auto falls back to Fit lyrics (below). Doubling the BPM doubles the bars per chord,
so a chord lasts the same number of seconds either way.

## 7. The algorithm (`shared/utils/timing.ts`, `shared/utils/rounds.ts`)

**Time first.** The time signature and bars per line fix each line's length; the chords are fitted
into that grid, never the other way round. Real songs keep their chord changes regular even where
the words are crowded (singers sing extra syllables faster), so syllables only choose between
regular splits. Weighting chords by syllables alone made chords late: two verse lines of "Bí kíp
sinh tồn" with the same chords came out `2 2 4 4 4` and `2 2 8 2 2`.

**Chord roles** (`chordRoles`, one per chord):

- **Key:** the sheet's `Tone:` line, else its most common chord. A minor key reads as its relative
  major (Am → C), so minor rounds are rotations of major ones.
- **Rounds (vòng hợp âm):** a line's chords, as roots relative to the key (quality ignored, so Em7,
  Em and E7 are all "3"), consecutive repeats merged, are matched against common rounds, cyclically
  (any rotation counts). A run of **3+ chords** following one round is a match; the longest wins,
  the earliest on ties. Built-in rounds (Open Music Theory pop schemas, Berklee, JustinGuitar,
  Wikipedia's list of chord progressions, plus common Vietnamese ballad loops):

  | Round | Degrees | In C |
  | --- | --- | --- |
  | Axis / "four chords" | 1 5 6 4 | C G Am F |
  | Doo-wop | 1 6 4 5 | C Am F G |
  | Ballad | 1 3 4 5 | C Em F G |
  | | 1 3 2 5 | C Em Dm G |
  | Royal road | 4 5 3 6 | F G Em Am |
  | Circle | 6 2 5 1 | Am Dm G C |
  | ii–V–I | 2 5 1 | Dm G C |
  | Three-chord | 1 4 5 | C F G |
  | Canon | 1 5 6 3 4 1 4 5 | C G Am Em F C F G |
  | Lament (minor) | 6 5 4 3 | Am G F E |
  | "Just the two of us" | 4 3 6 | F E7 Am |

- **The song's own loop:** when no built-in round matches a line, a sequence that appears as a whole
  line on 2+ lines of the song is tried as a round.
- **main** = chords before or in the matched run. **deco** = chords after it (passing chords and
  turnarounds that lead on, like `[C]nhất [Dm7]-[E7]-`). A line's opening chords stay main even
  before a run: a long first chord isn't a passing one. No match: every chord is main.

**Beats**, for each sheet line:

1. **Chordless lyric line** (≥3 syllables, not a header such as `Verse 2:` / `[Chorus]`): the previous
   chord rings on for one full line (`bars × beatsPerBar`).
2. **Chord-only line** (intro, interlude, `[F]-[Em7]`): **one bar per chord**.
3. **Lyric line with chords:**
   - Main chords split the line (`fitLine`). Weight = syllables over the chord and its decorations,
     plus `HOLD` for the last one. Grid = bar if main chords ≤ bars, else half-bar; more than 2 per
     bar doubles the line (the one case where chords lengthen a line). 3/4 fits bar pairs.
   - Every slot is **regular**: ½, 1, 2 or 4 bars, starting on a matching boundary (a 2-bar chord
     starts on bar 1 or 3). The DP picks the regular starts closest to the syllable shares; ties go
     to the later change (§4). No 1½-bar or 3-bar chords, and no change held from beat 3 over a
     bar line.
   - Decorations take half of the main chord before them (`splitHost`), a whole beat each where
     that fits, half beats when it doesn't; the line's length never changes.

Worked examples (they are also in `check.ts`):

| Line (4/4) | Bars | Beats per chord | Why |
|---|---|---|---|
| `[C]Một hai [G]ba bốn [Am]năm sáu [F]bảy tám` | 2 (auto) | 2 2 2 2 | 4 chords in 2 bars → half-bars |
| `[C]a a a a [G]a a [D]a a` | 2 | 4 2 2 | 4 : 2 : 2+hold → changes on half-bars 0, 2, 3 |
| `[C]a a [G]a a` | 4 | 8 8 | 1 + 3 bars isn't regular |
| same, in 3/4 | 2→4 | 6 3 3 | bars pair up: 3 chords in one pair would need halves of a bar |
| verse lines (`Tone [C]`, I–iii–IV–V–I) | 4 | 2 2 4 4 4 every line | same regular split whatever the words |
| `Đã để [Fmaj7]dành cho nhau những [G]thứ chân thành [C]nhất [Dm7]-[E7]-` | 4 | 8 4 2 1 1 | IV V I round; Dm7 E7 take half of C's bar |

## 8. Fixing it when it's wrong

- The superscript number on each chord chip is its length in beats, so a bad fit shows before you play.
- To change timing, **move the chord** to the right word (✎ Edit chords). Placement drives timing.
- Use the Timing menu to override bars per line, or choose Even for a fixed ½, 1 or 2 bars per chord.

## 9. Filling in missing chord names (`shared/utils/fill.ts`, ✨ Fill chords)

Sheets often write chords only the first time: verse 2 under verse 1's progression, a repeated
chorus with bare lyrics. Songwriting convention makes this predictable: **a song re-uses its
progressions.** Repeated sections keep their harmony, and the lines inside a section often cycle
the same progression. The fill uses only the song's own chords and invents nothing from the key.

1. **Blocks.** A block is a run of consecutive lyric lines. Headers (`Ver 2:`, `[Chorus]`), blank
   lines and chord-only lines separate blocks.
2. **Repeated lyric first.** A bare line whose lyrics match a chorded line anywhere in the song takes
   that line's chords. Punctuation and case are ignored. This catches choruses.
3. **Otherwise copy the most similar block.** The template is the fully chorded block with the
   same number of lines (verse 2 = verse 1), then the closest syllable counts, then the
   nearest one before the bare block. Line *k* takes template line *k*, cycling if the template is shorter.
4. **The cadence stays at the end.** The bare block's last line always takes the template's last
   line, so the section still closes the way the original does (§6).
5. **Same relative position.** A chord before syllable *a* of a template line with *T* syllables goes
   before syllable round(*a* · *S* / *T*) of the new line with *S* syllables. Vietnamese words are one syllable each, so this lands on word boundaries.

The button appears only when there are bare lyric lines to fill and the song has chords to learn
from. The result goes through the normal edit history (Undo), and the timing rules (§7) then apply as usual.

## Not done yet

- **Theory vs estimate.** The rules above are standard theory (meter, strong beats, phrase lengths,
  harmonic rhythm, prosody, hypermeter, common rounds). Our own estimates, not theory: 2.1 sung
  syllables per second, `HOLD` = 2, "decorations take half the chord before them", and the
  round list itself. Tune them if songs consistently feel rushed or dragged.
- Compound-meter tempo detection: `detectBpm` scores beat, 2- and 4-beat periods plus a half-beat
  subdivision, which assumes duple time. In 12/8 the confusion is 3 : 1 (eighth vs dotted quarter),
  which octave folding can't fix; score the third-beat subdivision when the meter is 12/8.
- Same progression, same rhythm: not forced. Regular slots and rounds make repeated lines agree in
  most songs; a pair can still differ when one line's syllables tip the DP to another regular split.

- Chord-function rules (cadence detection, V→I gets the final bar). Add these when a song that shows
  the problem turns up.
- Syncopation and anticipations: a sheet can't show them.
- English syllables are a vowel-group heuristic. Use a dictionary if English songs sound off.
- Fill when the song has no chorded block to copy (e.g. derive I–V–vi–IV from the key): not done.
  It would be a guess, not a repeat.
- Per-section phrase lengths: a chorus that's denser than its verse uses the song-wide median.
  Split by section headers if that matters.
