# Chord-round timing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chord lengths come from the fixed bar grid; each line's chords are sorted into round
(main) chords, decorations and carried chords, and only main chords get regular slots.

**Architecture:** New pure module `shared/utils/rounds.ts` decides each chord's role from the song's
key, a built-in round catalog and the song's repeated lines. `shared/utils/timing.ts` fits main
chords with a pow2-aligned DP, then splits decoration and carry beats off their host chords.

**Tech Stack:** TypeScript (node type stripping), Nuxt 4 composable `useSong`, `node check.ts` asserts.

**Spec:** `docs/superpowers/specs/2026-12-06-chord-round-timing-design.md`

## Global Constraints

- Allowed main-chord lengths: ½, 1, 2 or 4 bars (pow2 slots), aligned: start % length === 0.
- Decorations after a host take half its slot, split evenly, at least 1 beat each.
- A carried chord and the next line's first chord share that chord's slot: carry gets floor(b/2).
- Match = 3+ merged chords of one line following one round cyclically; root only; minor key → relative major.
- Even mode, chord-only lines (1 bar each), chordless lyric lines, meters, BPM unchanged.

## Review Focus

- Song with no `Tone:` line → key from the most common chord (test in Task 1).
- Line that is a single chord followed by a line starting with the same chord → not a carry (Task 1).
- Unparseable chord name (e.g. `N.C.`) in a line → never matches a round, no crash (Task 1).
- Three decorations on a 2-beat host → every chip ≥ 1 beat (Task 2, `splitHost`).
- 3/4 line with a decoration → beats still sum to the line's bars (Task 2).

---

### Task 1: Chord roles (`shared/utils/rounds.ts`)

**Files:** Create `shared/utils/rounds.ts`; Test: `check.ts`

**Interfaces:**
- Produces: `export type Role = 'main' | 'deco' | 'carry'`;
  `export function chordRoles(song: Song): Role[]` (indexed like `song.chords`; chords on
  chord-only lines are 'main');
  `export function songTonic(song: Song): number` (major tonic pitch class).

- [ ] Step 1: tests in `check.ts` (roles for the song's text):
  - `Tone [C]` + verse lines `[Cmaj7]Bước đầu [Em7]tiên, đừng [Fmaj7]khóc khi chợt nhìn [G7]thấy người ta [Cmaj7]vui` /
    `[Cmaj7]Bước thứ [Em7]hai, dòng [Fmaj7]tin nhắn cũ, giữa đêm đừng [G7]cố xem [Cmaj7]lại`
    → `main main main main carry main main main main main`.
  - `Đã để [Fmaj7]dành cho nhau những [G]thứ chân thành [C]nhất [Dm7]-[E7]-` → `main main main deco deco`.
  - `[Am7]Cảm ơn, cảm [D7]ơn, cảm ơn` → `main main` (no round, all main).
  - minor key: `Tone [Am]` + `[Am]a a [F]a a [C]a a [G]a a [Bb]a a` → Bb is deco (axis round 6-4-1-5).
  - song loop: `[C]a a [Ab]a a [Bb]a a` twice, then `[C]a a [Ab]a a [Bb]a a [E]a a` → E deco.
  - `songTonic` with no Tone line, chords Am Am F G → 0 (C).
  - `[C]a a a a` then `[C]a a a a` → both main (single-chord line can't carry).
  - `[N.C.]a a [C]a a [F]a a [G]a a` → N.C. deco, no throw.
- [ ] Step 2: `pnpm check` fails (module missing).
- [ ] Step 3: implement. Catalog (degrees as semitones from tonic): 1564, 1645, 1345, 1325, 4536,
  6251, 251, 145, Canon 15634145, 6543, 436. Degree = (root − tonic) mod 12, null for unparseable.
  Per sung line: drop carry, merge consecutive equal degrees, find the longest cyclic run (≥3) over
  the catalog (ties: earliest start); if none, over song loops (merged degree sequences, length ≥3,
  appearing on ≥2 lines); if none, all main.
- [ ] Step 4: `pnpm check` passes.

### Task 2: Grid fit with roles (`shared/utils/timing.ts`)

**Files:** Modify `shared/utils/timing.ts`, `app/composables/useSong.ts:69-73`, `check.ts:44-87`

**Interfaces:**
- Consumes: `chordRoles(song)` from Task 1.
- Produces: `chordBeats(song: Song, opts?: TimingOptions): number[]` (was `lines`);
  `export function splitHost(total: number, count: number): number[]` → `[host, ...pieces]`.

- [ ] Step 1: tests:
  - verse lines (barsPerLine 4) → `[4,4,4,4,2, 2,4,4,4,4]` (whatever the syllables).
  - `[Fmaj7]…[G]…[C]nhất [Dm7]-[E7]-` (barsPerLine 4) → mains `Fmaj7 G C` regular, C's slot split `host, 1, 1`.
  - `splitHost(4, 2)` → `[2, 1, 1]`; `splitHost(4, 1)` → `[2, 2]`; `splitHost(2, 3)` → every piece ≥ 1.
  - regular-only: `[C]a a [G]a a a a a a [Am]a a a a [F]a a [G]` (4 bars) never yields a 6.
  - 3/4 verse line → `[3,3,6,6,6]`-style lengths only (3, 6, 12).
  - update the old tests whose expectations relied on syllable stretching or 1½-bar chords; drop the
    1½-bar test (`[6,2,4,2,2]`), it contradicts the spec.
- [ ] Step 2: `pnpm check` fails.
- [ ] Step 3: implement: `nextStarts`/`irregular`/`IRREGULAR_COST` replaced by an aligned-pow2 segment
  test in `bestStarts` (end segment included); `fitLine` gets main chords only; then decos via
  `splitHost` on the host before them (decos before the first main use the first main); then carry
  splits the next sung line's first chord. `useSong` passes `song.value`.
- [ ] Step 4: `pnpm check` and `pnpm typecheck` pass; mutation check: allow unaligned segments → a test fails.

### Task 3: Docs and browser check

- [ ] Update `docs/chord-timing.md` §7 and "Not done yet" (round catalog, roles, carry; drop the 1½-bar text).
- [ ] Load the Bí kíp song in the running dev server, confirm verse chips `4 4 4 4 2 / 2 4 4 4 4`, no console errors.
