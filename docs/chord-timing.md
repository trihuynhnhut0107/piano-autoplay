# Chord timing: where chords fall and how long they last

Our own notes on the songwriting and theory rules that `timing.js` uses to turn a chord sheet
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

- A bar has a fixed number of beats: 4/4 is the default for pop, ballad, bolero, slow rock and
  disco, and 3/4 is used for valse/waltz/boston. `meterOf(rhythm)` reads hopamchuan's rhythm tag.
- Beats differ in weight. In 4/4, beat 1 is strongest, beat 3 next, and beats 2 and 4 are weak. In 3/4,
  only beat 1 is strong.
- **Chords change on strong beats.** Most changes fall on beat 1, then on beat 3 in 4/4.
  A change on a weak beat or an off-beat is a deliberate effect, such as a push or an anticipation,
  and a sheet can't show it.

→ We snap every change to a **bar line**, or to a **half-bar** (beat 3 in 4/4) only when a line has more chords than bars.
  In 3/4 there is no half-bar, so changes snap to bars only.

## 3. Phrase length (songwriting form)

- Phrases are usually **2 or 4 bars**, sometimes 1, and they group into 8-bar sections (4 lines × 2 bars,
  or 2 × 4). Balanced, power-of-two lengths are the norm. Odd lengths (3 or 5 bars) exist as
  deliberate asymmetry but are the exception.
- Phrase length tends to stay the same through a section, so one length per song is a good default.
- In sung pop, about **one syllable lands per beat** on average, so a line's syllable count suggests its bar count.
  Vietnamese makes this easy: one written word is one syllable.

→ `autoBars`: bars per line = the next power of two ≥ (median syllables per line ÷ beats per bar),
  capped at 4. An 8-syllable line in 4/4 gets 2 bars. The Timing menu can override this with
  1, 2 or 4 bars per line.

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

## 7. The algorithm (`timing.js`)

For each sheet line:

1. **Chordless lyric line** (≥3 syllables, not a header such as `Verse 2:` / `[Chorus]`): the previous
   chord rings on for one full line (`bars × beatsPerBar`).
2. **Chord-only line** (intro, interlude, `[F]-[Em7]`): **one bar per chord**.
3. **Lyric line with chords** (`fitLine`):
   - Weight per chord = syllables sung over it, plus `HOLD` for the last chord.
   - Grid = bar if chords ≤ bars, else half-bar. If chords > 2 per bar, double the bars.
   - Each chord starts at the grid slot nearest its share of the weight. Each chord gets
     at least one slot and leaves room for the chords after it.

Worked examples (they are also in `check.mjs`):

| Line (4/4) | Bars | Beats per chord | Why |
|---|---|---|---|
| `[C]Một hai [G]ba bốn [Am]năm sáu [F]bảy tám` | 2 (auto) | 2 2 2 2 | 4 chords in 2 bars → half-bars |
| `[C]a a a a [G]a a [D]a a` | 2 | 4 2 2 | 4 : 2 : 2+hold → changes on half-bars 0, 2, 3 |
| `[C]a a [G]a a` | 4 | 4 12 | the held phrase end pulls G to bar 2 |
| same, in 3/4 | 2→4 | 6 3 3 | no half-bar, so the phrase stretches |

## 8. Fixing it when it's wrong

- The superscript number on each chord chip is its length in beats, so a bad fit shows before you play.
- To change timing, **move the chord** to the right word (✎ Edit chords). Placement drives timing.
- Use the Timing menu to override bars per line, or choose Even to go back to the old fixed beats-per-chord.

## 9. Filling in missing chord names (`fill.js`, ✨ Fill chords)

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

- Chord-function rules (cadence detection, V→I gets the final bar). Add these when a song that shows
  the problem turns up.
- Syncopation and anticipations: a sheet can't show them.
- English syllables are a vowel-group heuristic. Use a dictionary if English songs sound off.
- Fill when the song has no chorded block to copy (e.g. derive I–V–vi–IV from the key): not done.
  It would be a guess, not a repeat.
- Per-section phrase lengths: a chorus that's denser than its verse uses the song-wide median.
  Split by section headers if that matters.
