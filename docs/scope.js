/* The scope. It keeps the last seconds of one signal and works out how to draw it. No page code here, so it can be tested alone.
   Fast signals are drawn like on a bench scope: a few cycles, held still by a trigger. Slow ones (lfo, envelopes, gates) roll past, 3 seconds wide. */
class Scope {
  constructor(fs) {
    this.fs = fs;
    this.ring = new Float32Array(2 ** Math.ceil(Math.log2(fs * 0.3))); this.mask = this.ring.length - 1;
    this.per = Math.round(fs * Scope.ROLL / Scope.BINS); this.part = Math.round(fs / 8);
    this.reset(null);
  }
  /* Start on another signal. past: values spread over its last 3 seconds, oldest first. floor: smaller movements count as silence. */
  reset(past, floor = 0.02) {
    this.floor = floor; this.n = 0; this.lo = new Float32Array(Scope.BINS); this.hi = new Float32Array(Scope.BINS); this.at = 0;
    this.bn = 0; this.bl = Infinity; this.bh = -Infinity; this.pn = 0; this.crossings = []; this.wave = null; this.range = 0;
    this.span = 0.02; this.period = 0; this.lost = 0; this.off = 9; this.tick = 0; this.shape = null;
    if (past?.length) {
      const k = past.length / Scope.BINS, w = Math.floor(past.length / 24);
      for (let b = 0; b < Scope.BINS; b++) { const s = past.subarray(Math.floor(b * k), Math.max(Math.floor(b * k) + 1, Math.floor((b + 1) * k))); this.lo[b] = Math.min(...s); this.hi[b] = Math.max(...s); }
      for (let i = 14; i < 24; i++) this.count(j => past[i * w + j], w);
    }
  }
  push(data) {
    for (let i = 0; i < data.length; i++) {
      const x = data[i];
      this.ring[this.n++ & this.mask] = x;
      if (x < this.bl) this.bl = x;
      if (x > this.bh) this.bh = x;
      if (++this.bn >= this.per) { this.lo[this.at] = this.bl; this.hi[this.at] = this.bh; this.at = (this.at + 1) % Scope.BINS; this.bn = 0; this.bl = Infinity; this.bh = -Infinity; }
      if (++this.pn >= this.part) { this.pn = 0; const from = this.n - this.part; this.count(j => this.ring[(from + j) & this.mask], this.part); }
    }
  }
  // How often an eighth of a second of signal swings up through its own middle.
  count(get, len) {
    let a = Infinity, b = -Infinity, c = 0, up = true;
    for (let j = 0; j < len; j++) { const v = get(j); if (v < a) a = v; if (v > b) b = v; }
    if (b - a > this.floor) { const m = (a + b) / 2, h = (b - a) * 0.15; for (let j = 0; j < len; j++) { const v = get(j); if (up) { if (v < m - h) up = false; } else if (v > m + h) { up = true; c++; } } }
    this.crossings.push([c, a, b]); if (this.crossings.length > 10) this.crossings.shift();
  }
  // Fast or slow? A pause between notes is neither, so the picture stays as it is.
  decide() {
    const p = this.crossings, most = Math.max(0, ...p.map(q => q[0]));
    if (this.wave === null) { if (p.length) this.wave = most >= 3; }
    else if (!this.wave && p.length && p[p.length - 1][0] >= 4) this.wave = true;
    else if (this.wave && p.length >= 10 && most < 3 && Math.max(...p.map(q => q[2])) - Math.min(...p.map(q => q[1])) > this.floor * 4) this.wave = false;
  }
  // The height fits the loudest moment of the last 3 seconds, in fixed sizes, so it does not breathe with every note.
  fit() {
    let top = 0;
    for (let i = 0; i < Scope.BINS; i++) top = Math.max(top, Math.abs(this.lo[i]), Math.abs(this.hi[i]));
    if (this.bn) top = Math.max(top, Math.abs(this.bl), Math.abs(this.bh));
    const want = Scope.RANGES.find(r => r >= top * 1.08) || top * 1.08;
    if (want > this.range || (want < this.range && top * 1.08 < want * 0.9)) this.range = want;
  }
  // Length of one cycle in samples, or 0 without a steady pitch: the shift at which the signal best matches itself.
  findPeriod() {
    const best = (get, len, a, b, hop) => {
      const d = new Float32Array(b + 2); let mean = 0;
      for (let j = 0; j < len; j++) mean += get(j) / len;
      for (let t = a; t <= b; t++) { let r = 0, e = 0; for (let j = 0; j < len; j += hop) { const x = get(j) - mean, y = get(j + t) - mean; r += x * y; e += x * x + y * y; } d[t] = e > 0 ? 2 * r / e : 0; }
      const peaks = []; let t = a; while (t <= b && d[t] > 0) t++;
      for (; t < b; t++) if (d[t] > 0 && d[t] >= d[t - 1] && d[t] > d[t + 1]) peaks.push(t);
      if (!peaks.length) return [0, 0];
      const top = Math.max(...peaks.map(q => d[q])), q = peaks.find(q => d[q] >= top * 0.93), s = d[q - 1] - 2 * d[q] + d[q + 1];
      return [q + (s ? (d[q - 1] - d[q + 1]) / (2 * s) : 0), d[q]];
    };
    const R = this.ring, M = this.mask, end = this.n;
    if (Math.min(end, R.length) < 6800) return this.period;
    const f1 = end - 1190, [t1, c1] = best(j => R[(f1 + j) & M], 1024, 2, 164, 1);           // above about 300 Hz
    if (c1 > 0.97) return t1;
    const f4 = end - 6700, four = new Float32Array(1670);                                    // lower notes: on every fourth sample, then refined
    for (let j = 0; j < 1670; j++) { let v = 0; for (let k = 0; k < 4; k++) v += R[(f4 + j * 4 + k) & M]; four[j] = v / 4; }
    const [t4, c4] = best(j => four[j], 1024, 7, 640, 3);
    if (c4 < 0.85) return c1 > 0.9 ? t1 : 0;
    const c = Math.round(t4 * 4), g = end - 2048 - c - 6; let top = -2, at = c; const d = [];
    for (let t = c - 5; t <= c + 5; t++) { let r = 0, e = 0; for (let j = 0; j < 2048; j += 2) { const x = R[(g + j) & M], y = R[(g + j + t) & M]; r += (x - y) ** 2; e += x * x + y * y; } d[t] = e ? 1 - r / e : 0; if (d[t] > top) { top = d[t]; at = t; } }
    if (at === c - 5 || at === c + 5) return t4 * 4;
    const s = d[at - 1] - 2 * d[at] + d[at + 1]; return at + (s ? (d[at - 1] - d[at + 1]) / (2 * s) : 0);
  }
  /* What to draw now, or null if there is too little signal yet. cols: width of the picture.
     { wave, span: seconds, range: volts from the middle to the edge, hz: 0 if unsteady, min, max, and line or lo + hi: one value per column,
       recent: for a wave, the last 3 seconds as well } */
  frame(cols) {
    this.decide(); if (this.wave === null) return null;
    this.fit();
    return this.wave ? this.triggered(cols) : this.rolling();
  }
  rolling() {
    const N = Scope.BINS, lo = new Float32Array(N), hi = new Float32Array(N); let min = Infinity, max = -Infinity;
    for (let b = 0; b < N; b++) { const i = (this.at + b) % N; lo[b] = this.lo[i]; hi[b] = this.hi[i]; min = Math.min(min, lo[b]); max = Math.max(max, hi[b]); }
    // speed: the time between upward swings, if they are even
    const m = (min + max) / 2, h = (max - min) * 0.2, t = []; let up = true;
    if (max - min > this.floor) for (let b = 0; b < N; b++) { if (up) { if (lo[b] < m - h) up = false; } else if (hi[b] > m + h) { up = true; t.push(b); } }
    const each = t.length > 2 ? (t[t.length - 1] - t[0]) / (t.length - 1) : 0, even = each && t.every((v, i) => !i || Math.abs(v - t[i - 1] - each) <= Math.max(1.5, each * 0.08));
    return { wave: false, span: Scope.ROLL, range: this.range, hz: even ? N / Scope.ROLL / each : 0, min, max, lo, hi };
  }
  triggered(cols) {
    if (this.tick++ % 5 === 0) {
      const last = this.crossings[this.crossings.length - 1], p = last && last[2] - last[1] > this.floor ? this.findPeriod() : 0;
      if (p) { this.period = p; this.lost = 0; } else if (++this.lost > 2) this.period = 0;
      // The width follows the pitch, or without one how often the signal swings, but only once that has lasted a third of a second.
      const cycle = p || (this.lost > 5 ? this.part / Math.max(...this.crossings.map(q => q[0]), 1) : 0), cycles = cycle ? this.span * this.fs / cycle : 0;
      if (cycle) this.off = cycles < 1.6 || cycles > (p ? 6.5 : 20) ? this.off + 1 : 0;
      if (cycle && this.off >= 4) { this.span = Scope.SPANS.find(q => q * this.fs >= (p ? 2.4 : 3) * cycle) || 0.1; this.off = 0; this.shape = null; }
    }
    const R = this.ring, M = this.mask, len = this.span * this.fs, seek = Math.min(0.05 * this.fs, this.period ? this.period * 1.6 : 0.02 * this.fs), first = Math.ceil(this.n - len - seek - 2);
    if (first < 0 || this.n < len + seek + 2) return null;
    let min = Infinity, max = -Infinity;
    for (let i = first; i < this.n; i++) { const v = R[i & M]; if (v < min) min = v; if (v > max) max = v; }
    // Trigger: start where the picture looks most like the last one. If an upward crossing is right there, start exactly on it, so that a
    // steady wave cannot creep. If nothing looks alike (a new note), take the upward crossing that comes closest.
    let start = this.n - len - 1; const mid = (min + max) / 2, h = (max - min) * 0.1, K = 96, end = Math.floor(start), old = this.shape;
    if (max - min > this.floor) {
      const like = a => {                            // 1 = the same picture, 0 = nothing in common; a shift up or down does not count
        let ab = 0, aa = 1e-12, bb = 1e-12, m = 0; for (let k = 0; k < K; k++) m += R[Math.round(a + k / K * len) & M] / K;
        for (let k = 0; k < K; k++) { const v = R[Math.round(a + k / K * len) & M] - m, q = old[k]; ab += v * q; aa += v * v; bb += q * q; } return 2 * ab / (aa + bb);
      };
      let from = -1, score = 0.5;
      if (old) {
        const step = Math.max(1, Math.floor(len / 200)); let c = first;
        for (let a = first; a <= end; a += step) { const q = like(a) + 0.005 * (a - first) / seek; if (q > score) { score = q; c = from = a; } }
        if (from >= 0 && step > 1) for (let a = Math.max(first, c - step + 1); a <= Math.min(end, c + step - 1); a++) { const q = like(a); if (q > score) { score = q; from = a; } }
      }
      let armed = false, best = -Infinity, snap = null; const reach = Math.max(2, len * 0.012);
      for (let a = first; a < end; a++) {
        const u = R[a & M], v = R[(a + 1) & M];
        if (u < mid - h) armed = true;
        if (!armed || u > mid || v <= mid) continue;
        armed = false; const x = a + (mid - u) / (v - u);
        if (from >= 0) { if (Math.abs(x - from) < reach && (snap === null || Math.abs(x - from) < Math.abs(snap - from))) snap = x; }
        else { const q = (old ? like(x) : 0) + 0.01 * (a - first) / seek; if (q > best) { best = q; snap = x; } }
      }
      start = snap ?? (from >= 0 ? from : start);
      this.shape = Float32Array.from({ length: K }, (_, k) => R[Math.round(start + k / K * len) & M]);
      const m = this.shape.reduce((a, b) => a + b) / K; for (let k = 0; k < K; k++) this.shape[k] -= m;
    }
    const out = { wave: true, recent: this.rolling(), span: this.span, range: this.range, hz: this.period ? this.fs / this.period : 0, min, max };
    if (len <= cols * 2) {
      out.line = Float32Array.from({ length: cols }, (_, c) => { const x = start + c / (cols - 1) * len, i = Math.floor(x), f = x - i; return R[i & M] * (1 - f) + R[(i + 1) & M] * f; });
    } else {                                         // more samples than columns: show the full height of each column, so no peak is lost
      out.lo = new Float32Array(cols); out.hi = new Float32Array(cols);
      for (let c = 0; c < cols; c++) { let a = Infinity, b = -Infinity; for (let i = Math.floor(start + c / cols * len); i <= start + (c + 1) / cols * len; i++) { const v = R[i & M]; if (v < a) a = v; if (v > b) b = v; } out.lo[c] = a; out.hi[c] = b; }
    }
    return out;
  }
}
Scope.ROLL = 3; Scope.BINS = 600; Scope.SPANS = [0.001, 0.002, 0.003, 0.005, 0.01, 0.015, 0.02, 0.03, 0.05, 0.075, 0.1]; Scope.RANGES = [0.05, 0.1, 0.15, 0.25, 0.35, 0.5, 0.7, 1, 1.5, 2, 3, 4, 6, 8];
if (typeof module !== 'undefined') module.exports = Scope;
