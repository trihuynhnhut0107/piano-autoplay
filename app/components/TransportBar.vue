<script setup lang="ts">
// Fixed bottom player: progress, transport, current/next chords, playback settings.
const {
  song, meta, idx, bpm, songLength, fromLength, timing, style, meter, meterChoice, transpose, autoAdvance, chordAt, go,
} = useSong();
const meters = Object.keys(METERS);
const { playing, metronome, togglePlay, release, setTempo } = usePiano();
const { t } = useI18n();

defineEmits<{ findBpm: [] }>();

const count = computed(() => song.value.chords.length);
const current = computed(() => chordAt(idx.value)?.name ?? '–');
const upNext = computed(() => [1, 2, 3].map((k) => chordAt(idx.value + k)?.name).filter(Boolean));
const settingsOpen = ref(false); // small screens only; wide screens always show settings

watch(bpm, (value) => setTempo(value));

// Recording length as m:ss; a typo leaves the last good value in place.
const lengthText = computed({
  get: () => formatSeconds(songLength.value),
  set: (text: string) => {
    if (!text.trim()) songLength.value = 0;
    else if (parseSeconds(text)) songLength.value = parseSeconds(text);
  },
});
// "½ bar", "1 bar", "2 bars" per chord, for the Auto timing option
const autoLabel = computed(() => {
  const bars = fromLength.value.bars;
  if (!bars) return t('player.autoFit');
  return t('player.autoLength', { n: bars === 0.5 ? '½' : bars }, bars > 1 ? 2 : 1);
});

// While dragging the slider, playback doesn't move the thumb under the pointer.
const seeking = ref(false);
const seekValue = ref(0);
watch(idx, (i) => {
  if (!seeking.value) seekValue.value = i;
}, { immediate: true });
function onSeek(e: Event) {
  if (!(e.target instanceof HTMLInputElement)) return;
  seekValue.value = Number(e.target.value);
  go(seekValue.value, true);
}

// The bar wraps to more rows on narrow screens: publish its real height so the page reserves room.
const bar = ref<HTMLElement>();
let resizeObserver: ResizeObserver | undefined;
onMounted(() => {
  resizeObserver = new ResizeObserver(([entry]) => {
    const height = entry?.borderBoxSize[0]?.blockSize ?? 0;
    document.documentElement.style.setProperty('--transport-h', `${Math.ceil(height)}px`);
  });
  if (bar.value) resizeObserver.observe(bar.value);
});
onBeforeUnmount(() => resizeObserver?.disconnect());

// The pointer can be released outside the slider.
const stopSeeking = () => (seeking.value = false);
onMounted(() => window.addEventListener('pointerup', stopSeeking));
onBeforeUnmount(() => window.removeEventListener('pointerup', stopSeeking));

function fromTop() {
  release();
  go(0, true);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!playing.value) void togglePlay();
}
</script>

<template>
  <section ref="bar" class="transport" :aria-label="t('player.region')">
    <div class="progress">
      <input
        type="range"
        min="0"
        :max="Math.max(count - 1, 0)"
        :value="seekValue"
        step="1"
        :aria-label="t('player.position')"
        :aria-valuetext="count ? t('player.positionText', { n: idx + 1, total: count, name: current }) : t('player.noSong')"
        :disabled="!count"
        :style="{ '--fill': count > 1 ? `${(seekValue / (count - 1)) * 100}%` : '0%' }"
        @pointerdown="seeking = true"
        @input="onSeek"
      >
      <span class="position muted">{{ count ? `${idx + 1} / ${count}` : '' }}</span>
    </div>

    <div class="main-row">
      <div class="controls">
        <button class="btn btn-ghost btn-icon" type="button" :aria-label="t('player.fromTop')" :title="t('player.fromTop')" @click="fromTop">
          <Icon name="lucide:rotate-ccw" size="20" aria-hidden="true" />
        </button>
        <button class="btn btn-ghost btn-icon" type="button" :aria-label="t('player.previous')" :title="t('player.previousTitle')" @click="go(idx - 1)">
          <Icon name="lucide:skip-back" size="20" aria-hidden="true" />
        </button>
        <button
          class="btn btn-accent play"
          type="button"
          :aria-label="playing ? t('player.stop') : t('player.play')"
          :title="playing ? t('player.stopTitle') : t('player.playTitle')"
          :disabled="!count"
          @click="togglePlay"
        >
          <Icon :name="playing ? 'lucide:pause' : 'lucide:play'" size="26" aria-hidden="true" />
        </button>
        <button class="btn btn-ghost btn-icon" type="button" :aria-label="t('player.next')" :title="t('player.nextTitle')" @click="go(idx + 1)">
          <Icon name="lucide:skip-forward" size="20" aria-hidden="true" />
        </button>
      </div>

      <div class="now" aria-live="off">
        <span class="label">{{ t('player.now') }}</span>
        <span class="chord">{{ current }}</span>
        <span v-if="upNext.length" class="next muted">
          <Icon name="lucide:chevron-right" aria-hidden="true" />{{ upNext.join('  ') }}
        </span>
      </div>

      <button
        class="btn btn-ghost settings-toggle"
        type="button"
        :aria-expanded="settingsOpen"
        aria-controls="playback-settings"
        @click="settingsOpen = !settingsOpen"
      >
        <Icon name="lucide:sliders-horizontal" aria-hidden="true" />
        <span class="sr-only">{{ t('player.settings') }}</span>
      </button>

      <div id="playback-settings" class="settings" :class="{ open: settingsOpen }">
        <div class="setting">
          <label for="bpm" class="label">{{ t('player.bpm') }}</label>
          <span class="inline">
            <input id="bpm" v-model.number="bpm" class="field bpm" type="number" min="30" max="220">
            <button class="btn btn-ghost btn-icon" type="button" :aria-label="t('player.findBpm')" :title="t('player.findBpm')" @click="$emit('findBpm')">
              <Icon name="lucide:radar" aria-hidden="true" />
            </button>
          </span>
        </div>
        <label class="setting">
          <span class="label">{{ t('player.length') }}</span>
          <input
            v-model.lazy="lengthText"
            class="field length"
            inputmode="numeric"
            placeholder="m:ss"
            :title="t('player.lengthTitle')"
          >
        </label>
        <label class="setting">
          <span class="label">{{ t('player.timing') }}</span>
          <select v-model="timing" class="field" :title="t('player.timingTitle')">
            <option value="auto">{{ autoLabel }}</option>
            <option value="fit">{{ t('player.fit') }}</option>
            <option v-for="n in [1, 2, 4]" :key="n" :value="`fit${n}`">{{ t('player.fitBars', { n }, n) }}</option>
            <option v-if="hasHalfBar(meter)" value="e2">{{ t('player.evenHalf') }}</option>
            <option v-for="n in [1, 2]" :key="n" :value="`e${n * 4}`">{{ t('player.even', { n }, n) }}</option>
          </select>
        </label>
        <label class="setting">
          <span class="label">{{ t('player.meter') }}</span>
          <select v-model="meterChoice" class="field" :title="t('player.meterTitle')">
            <option value="auto">{{ t('player.meterAuto', { meter: meterOf(meta.rhythm) }) }}</option>
            <option v-for="m in meters" :key="m" :value="m">{{ m }}</option>
          </select>
        </label>
        <label class="setting">
          <span class="label">{{ t('player.style') }}</span>
          <select v-model="style" class="field">
            <option value="block">{{ t('player.block') }}</option>
            <option value="ballad">{{ t('player.ballad') }}</option>
            <option value="arpeggio">{{ t('player.arpeggio') }}</option>
          </select>
        </label>
        <div class="setting" role="group" aria-labelledby="transpose-label">
          <span id="transpose-label" class="label">{{ t('player.transpose') }}</span>
          <span class="inline stepper">
            <button class="btn btn-icon" type="button" :aria-label="t('player.transposeDown')" @click="transpose--">
              <Icon name="lucide:minus" aria-hidden="true" />
            </button>
            <output aria-live="polite">{{ transpose > 0 ? `+${transpose}` : transpose }}</output>
            <button class="btn btn-icon" type="button" :aria-label="t('player.transposeUp')" @click="transpose++">
              <Icon name="lucide:plus" aria-hidden="true" />
            </button>
          </span>
        </div>
        <label class="setting toggle">
          <input v-model="autoAdvance" type="checkbox">
          <span>{{ t('player.autoAdvance') }}</span>
        </label>
        <label class="setting toggle" :title="t('player.metronomeTitle')">
          <input v-model="metronome" type="checkbox">
          <span>{{ t('player.metronome') }}</span>
        </label>
      </div>
    </div>
  </section>
</template>

<style scoped>
.transport {
  position: fixed;
  z-index: 15;
  right: 0;
  bottom: 0;
  left: var(--dock, 0px);
  padding: var(--space-2) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom));
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  backdrop-filter: blur(16px);
  border-top: 1px solid var(--border);
  box-shadow: var(--shadow);
}
.progress {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.progress input {
  flex: 1;
  height: 28px;
  margin: 0;
  background: transparent;
  accent-color: var(--accent);
  cursor: pointer;
  appearance: none;
}
.progress input::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(to right, var(--accent) var(--fill), var(--surface-2) var(--fill));
}
.progress input::-webkit-slider-thumb {
  appearance: none;
  width: 16px;
  height: 16px;
  margin-top: -6px;
  border-radius: 50%;
  background: var(--fg);
}
.progress input::-moz-range-track {
  height: 4px;
  border-radius: 2px;
  background: var(--surface-2);
}
.progress input::-moz-range-progress {
  height: 4px;
  border-radius: 2px;
  background: var(--accent);
}
.progress input::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border: 0;
  border-radius: 50%;
  background: var(--fg);
}
.position {
  min-width: 64px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.main-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3) var(--space-6);
}
.controls {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.play {
  width: 56px;
  height: 56px;
  padding: 0;
  border-radius: 50%;
}
.now {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
  flex: 1;
}
.chord {
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
  min-width: 3ch;
  color: var(--accent-text);
}
.next {
  display: inline-flex;
  align-items: center;
  white-space: pre;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
}
.settings {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--space-3);
}
.setting {
  display: grid;
  gap: 2px;
}
.inline {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.bpm {
  width: 76px;
}
.length {
  width: 64px;
}
.stepper output {
  min-width: 2.5ch;
  font-weight: 700;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.toggle {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--tap);
  cursor: pointer;
}
.toggle input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent);
}
.settings-toggle {
  display: none;
}
@media (max-width: 899px) {
  .settings-toggle {
    display: inline-flex;
    width: var(--tap);
    padding: 0;
  }
  .settings {
    display: none;
    width: 100%;
  }
  .settings.open {
    display: flex;
  }
  .chord {
    font-size: 24px;
  }
}
</style>
