<script setup lang="ts">
// Find BPM dialog: search samples, listen, detect, cross-check. Native <dialog> gives focus trap + Esc.
import type { SampleHit } from '~/composables/useBpmFinder';

const { query, hits, message, summary, search, detect, detectTop, titleMatches, prefill, apply } = useBpmFinder();
const { t, te } = useI18n();

const open = defineModel<boolean>('open', { default: false });

const dialog = ref<HTMLDialogElement>();
const player = ref<HTMLAudioElement>();
const playingUrl = ref(''); // preview playing now; <audio> needs no CORS, so it plays directly

watch(open, (isOpen) => {
  if (!isOpen) {
    dialog.value?.close();
    return;
  }
  dialog.value?.showModal();
  if (prefill()) void search();
});

function onClose() {
  open.value = false;
  player.value?.pause();
}

function togglePreview(h: SampleHit) {
  const audio = player.value;
  if (!audio) return;
  if (playingUrl.value === h.preview) {
    audio.pause();
    return;
  }
  audio.src = h.preview;
  void audio.play();
  playingUrl.value = h.preview;
}

// Switching src fires a late "pause" for the old preview: only clear if really stopped.
function onStopped() {
  if (player.value?.paused !== false) playingUrl.value = '';
}

// What a sample row shows in its result column, and its tooltip.
function resultText(h: SampleHit): string {
  if (h.state === 'pending') return '…';
  if (h.state === 'error') return '✗';
  if (h.state !== 'done') return '';
  return h.bpm ? t('bpm.value', { bpm: h.bpm }) : '?';
}
function resultDetail(h: SampleHit): string | undefined {
  if (h.state === 'error') return h.error && te(h.error) ? t(h.error) : h.error;
  if (h.state !== 'done') return undefined;
  const pct = Math.trunc((h.confidence ?? 0) * 100);
  return t('bpm.detail', { pct, list: (h.candidates ?? []).join(' / ') });
}
</script>

<template>
  <dialog ref="dialog" class="dialog" aria-labelledby="bpm-title" @close="onClose">
    <header class="head">
      <h2 id="bpm-title">
        <Icon name="lucide:radar" aria-hidden="true" />
        {{ t('bpm.title') }}
      </h2>
      <button class="btn btn-ghost btn-icon" type="button" :aria-label="t('bpm.close')" @click="open = false">
        <Icon name="lucide:x" aria-hidden="true" />
      </button>
    </header>

    <form class="search" role="search" @submit.prevent="search">
      <label for="bpm-query" class="sr-only">{{ t('bpm.queryLabel') }}</label>
      <input id="bpm-query" v-model="query" class="field" type="search" :placeholder="t('bpm.queryPlaceholder')" autofocus>
      <button class="btn" type="submit">{{ t('bpm.search') }}</button>
      <button class="btn btn-accent" type="button" :title="t('bpm.detectTopTitle')" @click="detectTop">
        {{ t('bpm.detectTop') }}
      </button>
    </form>

    <div class="summary" role="status" aria-live="polite">
      <template v-if="summary">
        <p class="result">
          <strong>{{ summary.bpm }} BPM</strong>
          <span v-if="summary.seconds" class="muted">{{ t('bpm.length', { time: formatSeconds(summary.seconds) }) }}</span>
          <span>{{ formatMessage(t, summary.verdict) }}</span>
          <span class="muted">
            {{ t('bpm.range', { min: summary.min, max: summary.max, rhythm: summary.rhythm || t('bpm.noRhythm') }) }}
          </span>
        </p>
        <div class="use">
          <button class="btn btn-primary" type="button" @click="apply(summary.bpm, summary.seconds)">{{ t('bpm.use', { bpm: summary.bpm }) }}</button>
          <button class="btn" type="button" @click="apply(summary.bpm * 2, summary.seconds)">×2 · {{ summary.bpm * 2 }}</button>
          <button class="btn" type="button" @click="apply(Math.round(summary.bpm / 2), summary.seconds)">÷2 · {{ Math.round(summary.bpm / 2) }}</button>
        </div>
      </template>
      <p v-else class="muted">{{ message ? formatMessage(t, message) : t('bpm.intro') }}</p>
    </div>

    <ul class="hits">
      <li
        v-for="h in hits"
        :key="h.preview"
        class="hit"
        :class="{ mismatch: !titleMatches(h) }"
        :title="titleMatches(h) ? undefined : t('bpm.mismatch')"
      >
        <img :src="h.img" alt="" width="44" height="44">
        <span class="name">{{ h.name }}</span>
        <span class="src">{{ h.src }}</span>
        <button
          class="btn btn-ghost btn-icon"
          type="button"
          :aria-label="t(playingUrl === h.preview ? 'bpm.pauseSample' : 'bpm.playSample', { name: h.name })"
          @click="togglePreview(h)"
        >
          <Icon :name="playingUrl === h.preview ? 'lucide:pause' : 'lucide:play'" aria-hidden="true" />
        </button>
        <button class="btn" type="button" @click="detect(h)">{{ t('bpm.detect') }}</button>
        <span class="res" :title="resultDetail(h)">{{ resultText(h) }}</span>
      </li>
    </ul>
    <audio ref="player" @pause="onStopped" @ended="onStopped" />
  </dialog>
</template>

<style scoped>
.dialog {
  width: min(720px, calc(100vw - 24px));
  max-height: calc(100dvh - 48px);
  padding: var(--space-4) var(--space-6) var(--space-6);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--fg);
  box-shadow: var(--shadow);
}
.dialog::backdrop {
  background: rgb(0 0 0 / 0.55);
  backdrop-filter: blur(2px);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
h2 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: 20px;
}
.search {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: var(--space-3) 0;
}
.search .field {
  flex: 1;
  min-width: 200px;
}
.summary p {
  margin: 0;
  font-size: 14px;
}
.result {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-3);
}
.result strong {
  font-size: 24px;
  color: var(--accent-text);
}
.use {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.hits {
  margin: var(--space-4) 0 0;
  padding: 0;
  list-style: none;
}
.hit {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto auto auto auto;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-2) 0;
  border-top: 1px solid var(--border);
}
.hit.mismatch {
  opacity: 0.55;
}
.hit img {
  border-radius: var(--radius-sm);
  background: var(--surface-2);
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
}
.src {
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 12px;
  color: var(--fg-muted);
}
.res {
  min-width: 76px;
  font-weight: 700;
  font-size: 14px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
/* narrow: the name gets its own row, the actions sit under it */
@media (max-width: 560px) {
  .hit {
    grid-template-columns: 44px auto auto auto minmax(0, 1fr);
  }
  .hit img {
    grid-row: span 2;
  }
  .name {
    grid-column: 2 / -1;
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
</style>
