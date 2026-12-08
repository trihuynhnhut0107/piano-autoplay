<script setup lang="ts">
// Song title + facts, versions, status line, and the sheet's edit tools.
const { title, meta, song, meter, url, status, editing, history, missingLines, fill, undo } = useSong();
const { versions, openLink } = useHopamchuan();
const { release } = usePiano();
const { t } = useI18n();

// A bare song link means the main version, which the list shows first.
const selectedVersion = computed(() =>
  versions.value.some((v) => v.url === url.value) ? url.value : versions.value[0]?.url ?? '');

const facts = computed(() => [
  meta.value.singer && { icon: 'lucide:mic-vocal', text: meta.value.singer },
  song.value.key && { icon: 'lucide:key-round', text: t('song.key', { key: song.value.key }) },
  meta.value.rhythm && { icon: 'lucide:audio-waveform', text: meta.value.rhythm },
  { icon: 'lucide:metronome', text: t('song.meter', { meter: meter.value }) },
  { icon: 'lucide:music', text: t('song.chords', { n: song.value.chords.length }, song.value.chords.length) },
].filter((f): f is { icon: string; text: string } => Boolean(f)));

function toggleEditing() {
  editing.value = !editing.value;
  release();
}

function onVersion(e: Event) {
  if (e.target instanceof HTMLSelectElement) openLink(e.target.value);
}
</script>

<template>
  <section class="song-header" aria-labelledby="song-title">
    <div class="title-row">
      <h1 id="song-title">{{ title || t('song.untitled') }}</h1>
      <label v-if="versions.length > 1" class="version">
        <span class="label">{{ t('song.version') }}</span>
        <select class="field" :value="selectedVersion" @change="onVersion">
          <option v-for="v in versions" :key="v.url" :value="v.url">{{ v.label }}</option>
        </select>
      </label>
    </div>
    <ul class="facts">
      <li v-for="f in facts" :key="f.text">
        <Icon :name="f.icon" aria-hidden="true" />{{ f.text }}
      </li>
    </ul>
    <p v-if="status" class="status muted" role="status" aria-live="polite">{{ formatMessage(t, status) }}</p>
    <div class="tools" role="toolbar" :aria-label="t('song.editTools')">
      <button
        class="btn"
        type="button"
        :aria-pressed="editing"
        :title="t('song.editTitle')"
        @click="toggleEditing"
      >
        <Icon name="lucide:pencil" aria-hidden="true" />
        {{ editing ? t('song.doneEditing') : t('song.edit') }}
      </button>
      <button
        v-if="missingLines"
        class="btn"
        type="button"
        :title="t('song.fillTitle')"
        @click="fill"
      >
        <Icon name="lucide:wand-sparkles" aria-hidden="true" />
        {{ t('song.fill') }}
        <span class="count">{{ missingLines }}</span>
      </button>
      <button v-if="history.length" class="btn btn-ghost" type="button" :title="t('song.undoTitle')" @click="undo">
        <Icon name="lucide:undo-2" aria-hidden="true" />
        {{ t('song.undo') }}
      </button>
    </div>
    <p v-if="editing" class="edit-help">
      <Icon name="lucide:info" aria-hidden="true" />
      <i18n-t keypath="song.editHelp" tag="span" scope="global">
        <template #option><kbd>Option</kbd></template>
        <template #alt><kbd>Alt</kbd></template>
      </i18n-t>
    </p>
  </section>
</template>

<style scoped>
.song-header {
  display: grid;
  grid-template-columns: minmax(0, 1fr); /* long version names must not widen the page */
  gap: var(--space-3);
  padding: var(--space-6) 0 var(--space-4);
  border-bottom: 1px solid var(--border);
}
.title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: var(--space-3);
}
h1 {
  margin: 0;
  font-size: clamp(24px, 4vw, 34px);
  line-height: 1.2;
  letter-spacing: -0.01em;
}
.version {
  display: grid;
  gap: var(--space-1);
  max-width: 100%;
}
.version select {
  width: min(360px, 100%);
  text-overflow: ellipsis;
}
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.facts li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--surface-2);
  font-size: 14px;
}
.status {
  margin: 0;
  min-height: 1.5em;
  font-size: 14px;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.count {
  min-width: 22px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12px;
  font-weight: 700;
  line-height: 22px;
}
.edit-help {
  margin: 0;
  line-height: 1.9;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--primary) 18%, transparent);
  font-size: 14px;
}
.edit-help .iconify {
  margin-right: 4px;
  vertical-align: -2px;
}
</style>
