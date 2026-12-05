// Tempo estimate from mono PCM: spectral-flux onset envelope -> autocorrelation -> best beat period.
// Pure JS (no Web Audio), so it runs in the browser and in `node check.mjs`.

function fft(re, im) { // in-place radix-2
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

// Onset strength per frame (~86 frames/s).
export function onsetEnvelope(samples, sampleRate) {
  const dec = Math.max(1, Math.floor(sampleRate / 11025)); // downsample to ~11 kHz
  const sr = sampleRate / dec, N = 512, hop = 128;
  const x = new Float32Array(Math.floor(samples.length / dec));
  for (let i = 0; i < x.length; i++) { let s = 0; for (let k = 0; k < dec; k++) s += samples[i * dec + k]; x[i] = s / dec; }
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const frames = Math.max(0, Math.floor((x.length - N) / hop));
  const env = new Float32Array(frames);
  let prev = new Float32Array(N / 2);
  for (let f = 0; f < frames; f++) {
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let i = 0; i < N; i++) re[i] = x[f * hop + i] * win[i];
    fft(re, im);
    const mag = new Float32Array(N / 2);
    let flux = 0;
    for (let b = 1; b < N / 2; b++) {
      mag[b] = Math.log1p(100 * Math.hypot(re[b], im[b]));
      flux += Math.max(0, mag[b] - prev[b]);
    }
    env[f] = flux;
    prev = mag;
  }
  // remove slow loudness changes: subtract a ~0.5s moving average, keep the positive part
  const w = 21, out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0, c = 0;
    for (let k = Math.max(0, f - w); k <= Math.min(frames - 1, f + w); k++) { s += env[k]; c++; }
    out[f] = Math.max(0, env[f] - s / c);
  }
  return { env: out, fps: sr / hop };
}

// Returns { bpm, confidence (0..1, how much the winner beats the runner-up), candidates }.
// min..max should span one octave (max = 2*min) so half/double-time is resolved by the range.
export function detectBpm(samples, sampleRate, { min = 70, max = 140 } = {}) {
  const { env: raw, fps } = onsetEnvelope(samples, sampleRate);
  const mean = raw.reduce((a, b) => a + b, 0) / (raw.length || 1);
  const env = raw.map((v) => v - mean); // zero-mean, so autocorrelation isn't biased toward short lags
  const ac = (lag) => { // autocorrelation at a (fractional) lag, linearly interpolated
    const l0 = Math.floor(lag), t = lag - l0;
    let s = 0;
    for (let i = 0; i + l0 + 1 < env.length; i++) s += env[i] * (env[i + l0] * (1 - t) + env[i + l0 + 1] * t);
    return s;
  };
  // Score a beat period by itself + 2-beat and bar (4-beat) periods + the 8th-note subdivision.
  // Picked by benchmark on 21 Apple Music previews with known tempos: 20/21 right (miss: an intro with no beat).
  const score = (bpm) => { const L = (60 * fps) / bpm; return ac(L) + ac(2 * L) + ac(4 * L) + 0.5 * ac(L / 2); };
  const scores = [];
  for (let b = min; b <= max; b += 0.5) scores.push({ bpm: b, s: score(b) });
  const peaks = scores.filter((p, i) => (i === 0 || p.s >= scores[i - 1].s) && (i === scores.length - 1 || p.s >= scores[i + 1].s))
    .sort((a, b) => b.s - a.s);
  if (!peaks.length || !peaks[0].s) return { bpm: null, confidence: 0, candidates: [] };
  const best = peaks[0], second = peaks.find((p) => Math.abs(p.bpm - best.bpm) > 4);
  return {
    bpm: Math.round(best.bpm),
    confidence: second ? Math.min(1, (best.s - second.s) / best.s * 4) : 1,
    candidates: peaks.slice(0, 3).map((p) => Math.round(p.bpm)),
  };
}
