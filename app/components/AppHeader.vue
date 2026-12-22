<script setup lang="ts">
// Top bar: brand, song link input, the paste-lyrics drawer toggle and the language switch.
const { url } = useSong();
const { openLink } = useHopamchuan();
const { t, locale, locales, setLocale } = useI18n();

const pasteOpen = defineModel<boolean>('pasteOpen', { default: false });
</script>

<template>
  <header class="app-header">
    <div class="brand">
      <Icon name="lucide:piano" size="22" aria-hidden="true" />
      <span>Piano Autoplay</span>
    </div>
    <form class="link" role="search" @submit.prevent="openLink(url)">
      <label for="song-url" class="sr-only">{{ t('header.linkLabel') }}</label>
      <Icon name="lucide:link" class="link-icon" aria-hidden="true" />
      <input
        id="song-url"
        v-model="url"
        class="field"
        type="url"
        inputmode="url"
        :placeholder="t('header.linkPlaceholder')"
      >
      <button class="btn btn-primary" type="submit">{{ t('header.load') }}</button>
    </form>
    <button
      class="btn"
      type="button"
      :aria-expanded="pasteOpen"
      aria-controls="paste-drawer"
      @click="pasteOpen = !pasteOpen"
    >
      <Icon name="lucide:file-text" aria-hidden="true" />
      <span class="hide-sm">{{ t('header.lyricsText') }}</span>
    </button>
    <div class="lang" role="group" :aria-label="t('header.language')">
      <button
        v-for="l in locales"
        :key="l.code"
        class="lang-btn"
        type="button"
        :lang="l.code"
        :title="l.name"
        :aria-pressed="locale === l.code"
        @click="setLocale(l.code)"
      >
        {{ l.code.toUpperCase() }}
      </button>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
}
.brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-weight: 700;
  white-space: nowrap;
}
.link {
  position: relative;
  flex: 1;
  display: flex;
  gap: var(--space-2);
  min-width: 0;
}
.link .field {
  flex: 1;
  min-width: 0;
  padding-left: 38px;
}
.link-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--fg-muted);
  pointer-events: none;
}
.lang {
  display: flex;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.lang-btn {
  min-width: 38px;
  min-height: 36px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--fg-muted);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: background var(--fast) var(--ease), color var(--fast) var(--ease);
}
.lang-btn:hover {
  color: var(--fg);
}
.lang-btn[aria-pressed='true'] {
  background: var(--surface-2);
  color: var(--fg);
}
@media (max-width: 640px) {
  .brand span,
  .hide-sm {
    display: none;
  }
}
</style>
