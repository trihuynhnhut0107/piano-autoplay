<script setup lang="ts">
// The page: wires the components together and owns the page-wide keyboard / paste handlers.
const { song, idx, editing, go, undo, loadText, restore } = useSong();
const { playing, togglePlay, press, release, isHeld, unlockAudio } = usePiano();
const { loadVersions, openLink } = useHopamchuan();

const { locale } = useI18n();
useHead({ htmlAttrs: { lang: locale } }); // screen readers + hyphenation follow the UI language

const bpmOpen = ref(false);
const pasteOpen = ref(false);

const inField = (e: Event) => e.target instanceof Element && e.target.matches('input, textarea, select');
// Space/Enter activate a control reached with Tab: leave those alone. After a mouse click the button
// keeps focus too, but then the shortcut should win, not a repeat of the click. (:focus-visible can't
// tell them apart: Chrome turns it on for any key press.)
let tabbing = false;
const onControl = (e: Event) => e.target instanceof Element &&
  (e.target.closest('dialog') !== null || (tabbing && e.target.matches('button, a, summary')));

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Tab') tabbing = true;
  if (inField(e)) return;
  if (onControl(e) && ['Space', 'Enter'].includes(e.code)) return;
  // clicked (not keyboard-focused) button: stop Space/Enter from clicking it again
  if (['Space', 'Enter'].includes(e.code) && e.target instanceof HTMLButtonElement) {
    e.preventDefault();
    e.target.blur();
  }
  if (editing.value && (e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault();
    undo();
  } else if (e.code === 'Space' && !playing.value) {
    e.preventDefault();
    if (!e.repeat) void press(idx.value);
  } else if (e.code === 'Space' || e.code === 'ArrowRight') {
    e.preventDefault();
    go(idx.value + 1);
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    go(idx.value - 1);
  } else if (e.code === 'Enter' || e.code === 'KeyP') {
    void togglePlay();
  }
}

function onPointerDown() {
  tabbing = false;
}

// Releasing Space moves on to the next chord.
function onKeyUp(e: KeyboardEvent) {
  if (e.code !== 'Space' || playing.value || inField(e) || onControl(e)) return;
  const wasHeld = isHeld();
  release();
  if (wasHeld) go(idx.value + 1);
}

// Cmd/Ctrl+V outside a text box: a link loads it, anything else is treated as lyrics with [chords].
function onPaste(e: ClipboardEvent) {
  if (inField(e)) return; // normal paste inside fields
  const text = e.clipboardData?.getData('text') ?? '';
  if (!text.trim()) return;
  e.preventDefault();
  if (/^https?:\/\/\S+$/.test(text.trim())) {
    openLink(text);
  } else {
    pasteOpen.value = true;
    loadText(text);
  }
}

onMounted(() => {
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('paste', onPaste);
  document.addEventListener('pointerdown', onPointerDown, { capture: true });
  // Unlock audio on the first interaction anywhere, so the first chord press doesn't pay for it.
  document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  document.addEventListener('keydown', unlockAudio, { once: true, capture: true });
  const savedUrl = restore();
  if (savedUrl) void loadVersions(savedUrl);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUp);
  document.removeEventListener('paste', onPaste);
  document.removeEventListener('pointerdown', onPointerDown, { capture: true });
});

</script>

<template>
  <div class="app" :class="{ docked: pasteOpen }">
    <AppHeader v-model:paste-open="pasteOpen" />
    <main class="stage">
      <EmptyState v-if="!song.lines.length" @open-text="pasteOpen = true" />
      <template v-else>
        <SongHeader />
        <ChordSheet />
      </template>
    </main>
    <TransportBar @find-bpm="bpmOpen = true" />
  </div>
  <PasteDrawer v-model:open="pasteOpen" />
  <BpmDialog v-model:open="bpmOpen" />
</template>

<style>
/* the transport bar is fixed: keep scrolled-to chips and the last lyrics above it */
html {
  scroll-padding: 80px 0 calc(var(--transport-h) + 24px);
}
.stage {
  max-width: 880px;
  margin: 0 auto;
  padding: 0 var(--space-4) calc(var(--transport-h) + var(--space-8));
}
/* wide screens: the lyrics drawer docks on the left and the page makes room for it */
@media (min-width: 1100px) {
  .app.docked {
    --dock: 440px;
    padding-left: var(--dock);
  }
}
</style>
