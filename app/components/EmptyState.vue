<script setup lang="ts">
// First screen: how to get a song in, and how to play it.
defineEmits<{ openText: [] }>();
const { status } = useSong(); // e.g. a failed load, before any song is shown
const { t } = useI18n();

const shortcuts = [
  { keys: ['Space'], text: 'empty.shortcutSpace' },
  { keys: ['P'], text: 'empty.shortcutPlay' },
  { keys: ['←', '→'], text: 'empty.shortcutArrows' },
  { keys: ['⌘V'], text: 'empty.shortcutPaste' },
];
</script>

<template>
  <section class="empty" aria-labelledby="empty-title">
    <Icon name="lucide:piano" size="40" class="hero-icon" aria-hidden="true" />
    <h1 id="empty-title">{{ t('empty.title') }}</h1>
    <i18n-t keypath="empty.lead" tag="p" class="muted lead" scope="global">
      <template #example><code>[Am]</code></template>
    </i18n-t>
    <p v-if="status" class="status" role="status" aria-live="polite">{{ formatMessage(t, status) }}</p>
    <button class="btn btn-primary" type="button" @click="$emit('openText')">
      <Icon name="lucide:file-text" aria-hidden="true" />
      {{ t('empty.paste') }}
    </button>
    <dl class="shortcuts">
      <div v-for="s in shortcuts" :key="s.text">
        <dt><kbd v-for="k in s.keys" :key="k">{{ k }}</kbd></dt>
        <dd class="muted">{{ t(s.text) }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.empty {
  display: grid;
  justify-items: center;
  gap: var(--space-4);
  max-width: 560px;
  margin: 10vh auto 0;
  text-align: center;
}
.hero-icon {
  color: var(--accent-text);
}
h1 {
  margin: 0;
  font-size: clamp(26px, 5vw, 36px);
  line-height: 1.2;
}
.status {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--surface-2);
  font-size: 14px;
}
.lead {
  margin: 0;
}
code {
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--chip);
  color: var(--chip-fg);
  font: 600 0.9em var(--font);
}
.shortcuts {
  display: grid;
  gap: var(--space-2);
  width: 100%;
  margin: var(--space-6) 0 0;
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  text-align: left;
}
.shortcuts div {
  display: grid;
  grid-template-columns: 96px 1fr;
  align-items: center;
  gap: var(--space-3);
}
dt {
  display: flex;
  gap: 4px;
}
dd {
  margin: 0;
  font-size: 14px;
}
</style>
