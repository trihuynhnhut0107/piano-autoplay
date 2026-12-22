<script setup lang="ts">
// Lyrics-with-[chords] editor. Docks left on wide screens (song stays visible), overlays on small ones.
const { text, useText, markTextReplaced, onTextInput } = useSong();
const { t } = useI18n();

const open = defineModel<boolean>('open', { default: false });

// Bookmarklet: copies the song's lines (with [chords]) from a hopamchuan page. Its alerts use the
// language picked here at the time it is dragged to the bookmarks bar.
const bookmarklet = computed(() => 'javascript:' + encodeURIComponent(
  "(()=>{const l=[...document.querySelectorAll('#song-lyric .chord_lyric_line')]" +
  `.map(d=>d.textContent).join('\\n');if(!l)return alert(${JSON.stringify(t('drawer.bookmarkletNoChords'))});` +
  `navigator.clipboard.writeText(l).then(()=>alert(${JSON.stringify(t('drawer.bookmarkletCopied'))}))})()`,
));

const box = ref<HTMLTextAreaElement>();
watch(open, (isOpen) => isOpen && nextTick(() => box.value?.focus()));

// Pasting over everything (or into an empty box) brings in another song.
function onPaste() {
  const el = box.value;
  if (el && el.selectionEnd - el.selectionStart === el.value.length) markTextReplaced();
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false;
}
</script>

<template>
  <div v-if="open" class="scrim" aria-hidden="true" @click="open = false" />
  <aside
    v-show="open"
    id="paste-drawer"
    class="drawer"
    :aria-label="t('drawer.title')"
    @keydown="onKeyDown"
  >
    <div class="drawer-head">
      <h2>{{ t('drawer.title') }}</h2>
      <button class="btn btn-ghost btn-icon" type="button" :aria-label="t('drawer.close')" @click="open = false">
        <Icon name="lucide:x" aria-hidden="true" />
      </button>
    </div>
    <label for="lyrics" class="muted hint">
      {{ t('drawer.hint') }}
    </label>
    <textarea
      id="lyrics"
      ref="box"
      v-model="text"
      class="field"
      spellcheck="false"
      placeholder="[G] Ngày thay [C/G] đêm, vội [G] trôi giấc [D/F#] mơ êm [Em7] đềm"
      @input="onTextInput"
      @paste="onPaste"
    />
    <button class="btn btn-primary" type="button" @click="useText">
      <Icon name="lucide:check" aria-hidden="true" />
      {{ t('drawer.use') }}
    </button>
    <i18n-t keypath="drawer.tip" tag="p" class="muted hint" scope="global">
      <template #bookmarklet>
        <a class="bookmarklet" :href="bookmarklet" @click.prevent>
          <Icon name="lucide:bookmark" aria-hidden="true" />{{ t('drawer.bookmarklet') }}
        </a>
      </template>
    </i18n-t>
  </aside>
</template>

<style scoped>
.drawer {
  position: fixed;
  z-index: 30;
  inset: 0 auto 0 0;
  width: min(440px, 100vw);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  background: var(--surface);
  border-right: 1px solid var(--border);
  box-shadow: var(--shadow);
}
.scrim {
  position: fixed;
  inset: 0;
  z-index: 29;
  background: rgb(0 0 0 / 0.5);
}
.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
h2 {
  margin: 0;
  font-size: 18px;
}
.hint {
  font-size: 14px;
  margin: 0;
}
textarea {
  flex: 1;
  min-height: 200px;
  padding: var(--space-3);
  resize: none;
  font-size: 15px;
  line-height: 1.7;
  background: var(--bg);
}
.bookmarklet {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--chip);
  color: var(--fg);
  font-weight: 600;
  text-decoration: none;
  cursor: grab;
}
/* wide screens: docked panel, no scrim; the page shifts right (see app.vue) */
@media (min-width: 1100px) {
  .scrim {
    display: none;
  }
  .drawer {
    box-shadow: none;
    z-index: 20;
  }
}
</style>
