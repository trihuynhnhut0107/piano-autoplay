<script setup lang="ts">
// The song sheet. Chips: while auto-playing, click = jump there; when stopped, press/hold = play.
// Edit mode: drag chips to move (Option/Alt = duplicate), double-click to rename/delete, and add a
// break after a line, a bar per click (rest, or that line's chords looping).
// Edits work on a copy of the lines with chord names, then rebuild the text and re-parse it.
import type { BreakKind, Segment } from '#shared/utils/chords';

const { song, idx, beats, editing, scrollRequest, transpose, chordAt, go, commitLines, editableLines } = useSong();
const { playing, downIdx, press, release } = usePiano();
const { t } = useI18n();

const sheet = ref<HTMLElement>();
const dropMark = ref<{ left: number; top: number; height: number } | null>(null);

const chipName = (i: number) => chordAt(i)?.name ?? song.value.chords[i] ?? '';
const isEmptyLine = (line: Segment[]) => line.every((seg) => seg.chord === undefined && !seg.text);
// break tools go on lyric lines only (a break line is extended from the lyric line above it)
const isLyricLine = (line: Segment[]) => line.some((seg) => /\p{L}/u.test(seg.text ?? ''));

function scrollToCurrent() {
  sheet.value?.querySelector(`.chip[data-i="${idx.value}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
watch(idx, () => playing.value && nextTick(scrollToCurrent));
watch(scrollRequest, () => nextTick(scrollToCurrent));

/** Data attributes of the chip or span under an event, if any. */
function chipIndex(e: Event): number | undefined {
  const el = e.target;
  return el instanceof HTMLElement && el.dataset.i !== undefined ? Number(el.dataset.i) : undefined;
}

function onPointerDown(e: PointerEvent) {
  const i = chipIndex(e);
  if (i === undefined || editing.value) return; // edit mode: leave the pointer to drag & drop
  e.preventDefault();
  if (playing.value) return go(i);
  if (e.target instanceof HTMLElement) e.target.setPointerCapture(e.pointerId);
  void press(i);
}

// --- drag & drop
interface DropTarget { l: number; s: number; off: number; node?: Node; offset?: number }
let dragFrom: { l: number; s: number } | null = null;

function caretAt(x: number, y: number): { node?: Node; offset: number } {
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    return { node: pos?.offsetNode, offset: pos?.offset ?? 0 };
  }
  // Safari < 18 has only the older WebKit API
  const range = document.caretRangeFromPoint?.(x, y);
  return { node: range?.startContainer, offset: range?.startOffset ?? 0 };
}

// Where in the song a screen point is: line, segment, char offset in that segment.
function dropTarget(x: number, y: number): DropTarget | null {
  const { node, offset } = caretAt(x, y);
  if (!node || !sheet.value?.contains(node)) return null;
  const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  if (!(el instanceof HTMLElement)) return null;
  if (el.dataset.s !== undefined) { // a text span or a chip
    const off = el.classList.contains('chip') ? 0 : snapToWordGap(el.textContent ?? '', offset); // never split a word
    return { l: Number(el.dataset.l), s: Number(el.dataset.s), off, node, offset: off };
  }
  if (el.dataset.l === undefined) return null;
  // the line itself (e.g. past the end): offset = child index
  const l = Number(el.dataset.l);
  const kid = el.childNodes[offset];
  if (kid instanceof HTMLElement && kid.dataset.s !== undefined) return { l, s: Number(kid.dataset.s), off: 0 };
  return { l, s: song.value.lines[l]?.length ?? 0, off: 0 };
}

function onDragStart(e: DragEvent) {
  const el = e.target;
  if (!editing.value || !(el instanceof HTMLElement) || !el.classList.contains('chip')) return;
  dragFrom = { l: Number(el.dataset.l), s: Number(el.dataset.s) };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', el.textContent ?? '');
  }
  el.classList.add('dragging');
}

function onDragEnd(e: DragEvent) {
  if (e.target instanceof HTMLElement) e.target.classList.remove('dragging');
  dropMark.value = null;
  dragFrom = null;
}

function markRect(t: DropTarget): DOMRect | undefined {
  if (t.node?.nodeType === Node.TEXT_NODE) {
    const range = document.createRange();
    range.setStart(t.node, t.offset ?? 0);
    range.collapse(true);
    return range.getClientRects()[0];
  }
  return sheet.value?.querySelector(`[data-l="${t.l}"][data-s="${t.s}"]`)?.getBoundingClientRect();
}

function onDragOver(e: DragEvent) {
  if (!dragFrom) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move';
  const t = dropTarget(e.clientX, e.clientY);
  const r = t && markRect(t);
  dropMark.value = r ? { left: r.left - 2, top: r.top, height: r.height } : null;
}

function onDrop(e: DragEvent) {
  const from = dragFrom;
  if (!from) return;
  e.preventDefault();
  dropMark.value = null;
  const t = dropTarget(e.clientX, e.clientY);
  if (!t) return;
  const lines = editableLines();
  const src = lines[from.l]?.[from.s];
  const line = lines[t.l];
  if (!src || !line) return;
  const tok: Segment = { name: src.name };
  const seg = line[t.s];
  const text = seg?.text;
  if (text !== undefined && t.off > 0 && t.off < text.length) {
    // split the text where it was dropped
    line.splice(t.s, 1, { text: text.slice(0, t.off) }, tok, { text: text.slice(t.off) });
  } else {
    line.splice(t.s + (text !== undefined && t.off > 0 ? 1 : 0), 0, tok);
  }
  if (!e.altKey) { // move = remove the original
    const fromLine = lines[from.l];
    fromLine?.splice(fromLine.indexOf(src), 1);
  }
  commitLines(lines);
}

function addBreak(l: number, kind: BreakKind) {
  const lines = editableLines();
  addBreakBar(lines, l, kind);
  commitLines(lines);
}

function onDblClick(e: MouseEvent) {
  const el = e.target;
  if (!editing.value || !(el instanceof HTMLElement) || !el.classList.contains('chip')) return;
  const l = Number(el.dataset.l);
  const s = Number(el.dataset.s);
  const lines = editableLines();
  const tok = lines[l]?.[s];
  const shown = chipName(Number(el.dataset.i));
  const value = prompt(t('sheet.renamePrompt'), shown)?.trim();
  if (value === undefined || value === shown || !tok) return;
  if (!value) {
    lines[l]?.splice(s, 1);
  } else {
    const parsed = parseChord(value, -transpose.value);
    if (!parsed) return alert(t('sheet.notAChord', { value }));
    tok.name = transpose.value ? parsed.name : value; // store in the original key
  }
  commitLines(lines);
}
</script>

<template>
  <div
    ref="sheet"
    class="sheet"
    :class="{ editing }"
    @pointerdown="onPointerDown"
    @pointerup="release"
    @pointercancel="release"
    @contextmenu="chipIndex($event) !== undefined && $event.preventDefault()"
    @dragstart="onDragStart"
    @dragend="onDragEnd"
    @dragover="onDragOver"
    @drop="onDrop"
    @dblclick="onDblClick"
  >
    <template v-for="(line, l) in song.lines" :key="l">
      <!-- the "Tone [X]" line is shown in the song header, not the sheet -->
      <div v-if="!line[0]?.meta" class="line" :data-l="l">
        <template v-for="(seg, s) in line" :key="s">
          <span
            v-if="seg.chord !== undefined"
            class="chip"
            :class="{ now: seg.chord === idx, down: seg.chord === downIdx }"
            :data-l="l"
            :data-s="s"
            :data-i="seg.chord"
            :data-beats="beats[seg.chord] ?? ''"
            :title="t('sheet.chipTitle', { name: chipName(seg.chord), beats: beats[seg.chord] ?? '' })"
            :aria-current="seg.chord === idx ? 'true' : undefined"
            :draggable="editing"
          >{{ chipName(seg.chord) }}</span>
          <span v-else :data-l="l" :data-s="s">{{ seg.text }}</span>
        </template>
        <template v-if="isEmptyLine(line)">&nbsp;</template>
        <span v-if="editing && isLyricLine(line)" class="line-tools">
          <button class="btn btn-ghost" type="button" :title="t('sheet.addRestTitle')" @click="addBreak(l, 'rest')">
            <Icon name="lucide:pause" aria-hidden="true" />{{ t('sheet.addRest') }}
          </button>
          <button class="btn btn-ghost" type="button" :title="t('sheet.addLoopTitle')" @click="addBreak(l, 'loop')">
            <Icon name="lucide:repeat" aria-hidden="true" />{{ t('sheet.addLoop') }}
          </button>
        </span>
      </div>
    </template>
  </div>
  <div
    v-if="dropMark"
    class="drop-mark"
    :style="{ left: `${dropMark.left}px`, top: `${dropMark.top}px`, height: `${dropMark.height}px` }"
  />
</template>

<style scoped>
.sheet {
  padding: var(--space-6) 0;
  font-size: clamp(17px, 2.2vw, 20px);
  line-height: 2.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.line {
  min-height: 1em;
}
.chip {
  position: relative;
  display: inline-block;
  min-width: 2.6em;
  margin: 0 4px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  background: var(--chip);
  color: var(--chip-fg);
  font-size: 0.85em;
  font-weight: 700;
  line-height: 1.9;
  text-align: center;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  touch-action: manipulation;
  transition:
    background var(--fast) var(--ease),
    color var(--fast) var(--ease),
    transform var(--fast) var(--ease);
}
.chip:hover {
  background: color-mix(in srgb, var(--chip) 70%, var(--primary));
}
/* chord length in beats, so a wrong placement is visible before playing */
.chip::after {
  content: attr(data-beats);
  margin-left: 4px;
  font-size: 0.7em;
  font-weight: 500;
  opacity: 0.65;
  vertical-align: super;
}
.chip.now {
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent);
}
.chip.down {
  transform: scale(0.94);
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.editing .chip {
  cursor: grab;
  outline: 1px dashed var(--fg-muted);
  outline-offset: 1px;
}
.editing .chip.dragging {
  opacity: 0.4;
}
/* break tools: shown on the hovered (or focused) line only, so the sheet stays readable */
.line-tools {
  display: inline-flex;
  gap: 2px;
  margin-left: var(--space-2);
  vertical-align: middle;
  opacity: 0;
  transition: opacity var(--fast) var(--ease);
}
.line:hover .line-tools,
.line-tools:focus-within {
  opacity: 1;
}
@media (hover: none) {
  .line-tools {
    opacity: 1;
  }
}
.line-tools .btn {
  font-size: 13px;
  line-height: 1.4;
  gap: 4px;
}
.drop-mark {
  position: fixed;
  z-index: 40;
  width: 3px;
  border-radius: 2px;
  background: var(--accent);
  pointer-events: none;
}
</style>
