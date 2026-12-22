// Tempo estimate from mono PCM: spectral-flux onset envelope -> autocorrelation -> best beat period.
// Pure TS (no Web Audio), so it runs in the browser and in `node check.ts`.
// Typed-array reads use `?? 0`: indexes are in range, the default only satisfies noUncheckedIndexedAccess.

function swap(a: Float32Array, i: number, j: number): void {
  const t = a[i] ?? 0;
  a[i] = a[j] ?? 0;
  a[j] = t;
}

function fft(re: Float32Array, im: Float32Array): void { // in-place radix-2
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      swap(re, i, j);
      swap(im, i, j);
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    const wr = Math.cos(a);
    const wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k;
        const q = p + len / 2;
        const rq = re[q] ?? 0;
        const iq = im[q] ?? 0;
        const tr = rq * cr - iq * ci;
        const ti = rq * ci + iq * cr;
        const rp = re[p] ?? 0;
        const ip = im[p] ?? 0;
        re[q] = rp - tr;
        im[q] = ip - ti;
        re[p] = rp + tr;
        im[p] = ip + ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

// Average groups of `dec` samples: downsample to ~11 kHz.
function downsample(samples: Float32Array, dec: number): Float32Array {
  const x = new Float32Array(Math.floor(samples.length / dec));
  for (let i = 0; i < x.length; i++) {
    let s = 0;
    for (let k = 0; k < dec; k++) s += samples[i * dec + k] ?? 0;
    x[i] = s / dec;
  }
  return x;
}

// Remove slow loudness changes: subtract a ~0.5s moving average, keep the positive part.
function removeTrend(env: Float32Array): Float32Array {
  const w = 21;
  const out = new Float32Array(env.length);
  for (let f = 0; f < env.length; f++) {
    let s = 0;
    let c = 0;
    for (let k = Math.max(0, f - w); k <= Math.min(env.length - 1, f + w); k++) {
      s += env[k] ?? 0;
      c++;
    }
    out[f] = Math.max(0, (env[f] ?? 0) - s / c);
  }
  return out;
}

/** Onset strength per frame (~86 frames/s). */
export function onsetEnvelope(samples: Float32Array, sampleRate: number): { env: Float32Array; fps: number } {
  const dec = Math.max(1, Math.floor(sampleRate / 11025));
  const sr = sampleRate / dec;
  const N = 512;
  const hop = 128;
  const x = downsample(samples, dec);
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const frames = Math.max(0, Math.floor((x.length - N) / hop));
  const env = new Float32Array(frames);
  let prev = new Float32Array(N / 2);
  for (let f = 0; f < frames; f++) {
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    for (let i = 0; i < N; i++) re[i] = (x[f * hop + i] ?? 0) * (win[i] ?? 0);
    fft(re, im);
    const mag = new Float32Array(N / 2);
    let flux = 0;
    for (let b = 1; b < N / 2; b++) {
      mag[b] = Math.log1p(100 * Math.hypot(re[b] ?? 0, im[b] ?? 0));
      flux += Math.max(0, (mag[b] ?? 0) - (prev[b] ?? 0));
    }
    env[f] = flux;
    prev = mag;
  }
  return { env: removeTrend(env), fps: sr / hop };
}

export interface BpmResult {
  bpm: number | null;
  confidence: number; // 0..1, how much the winner beats the runner-up
  candidates: number[];
}

/**
 * Detects the tempo of mono PCM samples.
 * min..max should span one octave (max = 2*min) so half/double-time is resolved by the range.
 */
export function detectBpm(
  samples: Float32Array, sampleRate: number, { min = 70, max = 140 } = {},
): BpmResult {
  const { env: raw, fps } = onsetEnvelope(samples, sampleRate);
  const mean = raw.reduce((a, b) => a + b, 0) / (raw.length || 1);
  const env = raw.map((v) => v - mean); // zero-mean, so autocorrelation isn't biased toward short lags
  const ac = (lag: number) => { // autocorrelation at a (fractional) lag, linearly interpolated
    const l0 = Math.floor(lag);
    const t = lag - l0;
    let s = 0;
    for (let i = 0; i + l0 + 1 < env.length; i++) {
      s += (env[i] ?? 0) * ((env[i + l0] ?? 0) * (1 - t) + (env[i + l0 + 1] ?? 0) * t);
    }
    return s;
  };
  // Score a beat period by itself + 2-beat and bar (4-beat) periods + the 8th-note subdivision.
  // Picked by benchmark on 21 Apple Music previews with known tempos: 20/21 right (miss: an intro with no beat).
  const score = (bpm: number) => {
    const L = (60 * fps) / bpm;
    return ac(L) + ac(2 * L) + ac(4 * L) + 0.5 * ac(L / 2);
  };
  const scores: Array<{ bpm: number; s: number }> = [];
  for (let b = min; b <= max; b += 0.5) scores.push({ bpm: b, s: score(b) });
  const sAt = (i: number) => scores[i]?.s ?? -Infinity;
  const peaks = scores.filter((p, i) => p.s >= sAt(i - 1) && p.s >= sAt(i + 1))
    .sort((a, b) => b.s - a.s);
  const best = peaks[0];
  if (!best?.s) return { bpm: null, confidence: 0, candidates: [] };
  const second = peaks.find((p) => Math.abs(p.bpm - best.bpm) > 4);
  return {
    bpm: Math.round(best.bpm),
    confidence: second ? Math.min(1, ((best.s - second.s) / best.s) * 4) : 1,
    candidates: peaks.slice(0, 3).map((p) => Math.round(p.bpm)),
  };
}
