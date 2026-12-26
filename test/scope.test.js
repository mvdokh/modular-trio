// Checks what the scope shows, on plain waves and on real patches. Run: node test/scope.test.js
const path = require('path').join(__dirname, '../docs'), Scope = require(path + '/scope.js'), F = require(path + '/engine.js'), { JACK_SIGNAL: J, KNOB_REST: K, PATCHES: P } = require(path + '/patches.js');
const { Engine } = F(), fs = 48000, B = 1024; let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const feed = (s, f, sec, t0 = 0, each) => { let n = Math.round(t0 * fs); const end = n + sec * fs; while (n < end) { s.push(Float32Array.from({ length: B }, () => f(n++ / fs))); each?.(s.frame(600)); } return s.frame(600); };
const sin = (f, a = 1) => t => a * Math.sin(2 * Math.PI * f * t), cols = f => f.line || Float32Array.from(f.lo, (v, i) => (v + f.hi[i]) / 2);
const differ = (a, b) => { const x = cols(a), y = cols(b); let d = 0, e = 1e-9; for (let i = 0; i < x.length; i++) { d += (x[i] - y[i]) ** 2; e += x[i] ** 2 + y[i] ** 2; } return d / e; };

for (const hz of [30, 55, 110, 261.63, 440, 1000, 2637, 4000]) {
  let last = null, jump = 0, n = 0; const f = feed(new Scope(fs), sin(hz, 2.75), 1.5, 0, q => { if (q && last && last.span === q.span && n++ > 10) jump = Math.max(jump, differ(q, last)); last = q; });
  ok(f.wave && Math.abs(f.hz / hz - 1) < 0.003 && jump < 0.02, `sine ${hz} Hz reads ${f.hz.toFixed(2)} Hz, ${(f.span * hz).toFixed(1)} cycles shown, largest jump ${jump.toFixed(4)}`);
}
{ const f = feed(new Scope(fs), sin(440, 2.75), 1.5), k = 600 / (f.span * 440); let worst = 0; for (let i = 0; i < 600; i++) worst = Math.max(worst, Math.abs(f.line[i] - 2.75 * Math.sin(2 * Math.PI * (i / 599) * f.span * 440))); ok(worst < 0.03, `the picture is the wave itself: worst error ${worst.toFixed(3)} V of 2.75`); }
{ const f = feed(new Scope(fs), t => (t * 2) % 1 < 0.5 ? 5 : 0, 4); ok(!f.wave && Math.abs(f.hz - 2) < 0.02 && f.max === 5 && f.min === 0, `a 2 Hz gate rolls, reads ${f.hz.toFixed(2)} Hz, ${f.min} to ${f.max} V`); }
{ const f = feed(new Scope(fs), () => 2, 3.2); ok(!f.wave && f.min === 2 && f.max === 2 && !f.hz, 'a steady 2 V is a flat line at 2 V'); }
{ const s = new Scope(fs); feed(s, sin(200), 1); s.reset(null); const f = feed(s, sin(0.5, 5), 3); ok(!f.wave, 'changes from fast to slow with the jack'); }
{ const s = new Scope(fs); s.reset(Float32Array.from({ length: 3000 }, (_, i) => 5 * (i / 1000 % 1))); const f = s.frame(600); ok(f && !f.wave && Math.abs(f.hz - 1) < 0.02, 'a newly chosen slow jack has a full picture at once'); }
{ const s = new Scope(fs); s.reset(Float32Array.from({ length: 3000 }, (_, i) => Math.sin(i * 0.69))); s.push(new Float32Array(10)); ok(s.wave === null && (s.frame(600), s.wave === true), 'a newly chosen fast jack starts as a wave'); }
{ let modes = new Set(); feed(new Scope(fs), t => (t % 0.5 < 0.1 ? sin(110)(t) : 0), 6, 0, q => q && modes.add(q.wave)); ok(modes.size === 1 && modes.has(true), 'notes with pauses stay one kind of picture'); }
{ const f = feed(new Scope(fs), t => Math.random() * 5, 1.5); ok(f.wave && !f.hz, 'noise has no pitch'); }
{ const s = new Scope(44100), g = t => t; let n = 0; for (let k = 0; k < 80; k++) s.push(Float32Array.from({ length: 1024 }, () => Math.sin(2 * Math.PI * 440 * n++ / 44100))); ok(Math.abs(s.frame(600).hz - 440) < 1, 'also right at 44.1 kHz'); }

// Real patches: flips between the two pictures, height and width changes, and how far each frame is from the one before.
// Music changes by itself, so only frames count where some trigger could have found a steady picture
// (it moves by less than 4% of the height), and the scope has to find it too: a miss is a frame that moves by more than 10%.
// That is only asked of notes that last (held). A drum or a pluck is a new picture nearly every time, and should be.
const watch = (name, unit, probe, wave, held = wave) => {
  const p = P.find(x => x.name === name && x.u.includes(unit)), e = new Engine(fs), s = new Scope(fs), L = new Float32Array(B), R = new Float32Array(B), K2 = 96;
  e.msg({ knobs: { ...K, ...p.k }, cables: p.c.map(([a, b]) => [J[a], b]), keys: p.kb || {}, power: Object.fromEntries(p.u.map(u => [u, true])), probe });
  let last = null, flips = 0, heights = 0, spans = 0, jump = 0, least = 0, n = 0, all = 0, miss = 0, busy = 0, right = true;
  for (let i = 0; i < fs * 6 / B; i++) {
    e.process(L, R, B); const m = e.report().scope; if (m.past) s.reset(m.past, probe === 'output' ? 0.003 : 0.02); s.push(m.data);
    const t0 = process.hrtime.bigint(), f = s.frame(600); busy += Number(process.hrtime.bigint() - t0) / 1e6; if (!f || i < fs / B) continue;
    if (f.wave !== wave || Math.max(...(f.recent || f).hi) > f.range || Math.min(...(f.recent || f).lo) < -f.range) right = false;   // and never clipped
    const len = f.span * fs, at = Float32Array.from({ length: K2 }, (_, k) => cols(f)[Math.round(k / K2 * 599)]);
    if (last) {
      if (last.f.wave !== f.wave) flips++; if (last.f.range !== f.range) heights++; if (last.f.span !== f.span) spans++;
      else if (f.wave && f.max - f.min > 0.05) {
        const far = get => { let d = 0; for (let k = 0; k < K2; k++) d += (get(k) - last.at[k]) ** 2; return Math.sqrt(d / K2) / f.range; };
        const now = far(k => at[k]); let low = now; all++;
        for (let a = Math.ceil(s.n - len - Math.min(0.05 * fs, s.period ? s.period * 1.6 : 0.02 * fs)); a < s.n - len - 1; a++) low = Math.min(low, far(k => s.ring[Math.round(a + k / K2 * len) & s.mask]));
        if (low < 0.04) { jump += now; least += low; n++; if (now > 0.1) miss++; }
      }
    }
    last = { f, at };
  }
  jump /= n || 1; least /= n || 1;
  ok(right && !flips && heights <= 4 && spans <= 5 && (!held || jump - least < 0.02 && miss <= n * 0.05 && n > 25), `${name}, ${probe}${held || !wave ? '' : ' (short sounds)'}: ${flips} flips, ${heights} height and ${spans} width changes, steady picture possible in ${n} of ${all} frames, missed in ${miss}, moves ${(100 * jump).toFixed(1)}% (best ${(100 * least).toFixed(1)}%), ${(busy / (6 * fs / B)).toFixed(1)} ms a frame`);
};
watch('Whole desk', '16', 'output', true); watch('Acid line', '400', 'vca1', true, false); watch('Acid line', '400', 'output', true, false); watch('Fm filter', '170', 'r.vca', true); watch('Three oscillator drone', '400', 'output', true);
watch('Simple mono synth', '170', 'output', true); watch('Simple mono synth', '170', 'r.env', false); watch('Simple mono synth', '170', 'r.cv1', false); watch('Kick and hat', '400', 'output', true, false); watch('Broken beat', '400', 'output', true, false); watch('Laser', '400', 'output', true, false); watch('Slow drift', '400', 'output', true); watch('Prelude in C', '400', 'sin', true); watch('Slow strings', '400', 'output', true); watch('Ode to Joy', '16', 'output', true); watch('Video game', '170', 'output', true, false); watch('Lfo on pitch', '400', 'lfoT', false);
{ const e = new Engine(fs), L = new Float32Array(B), R = new Float32Array(B), got = []; e.msg({ knobs: { ...K, 'sq.tune': 0.5 }, cables: [['sq', 'spk.left']], power: { 400: true }, probe: 'output' }); let same = true; for (let i = 0; i < 40; i++) { e.process(L, R, B); const d = e.report().scope.data; if (d.length !== B) same = false; for (let k = 0; k < B; k++) if (Math.abs(d[k] - (L[k] + R[k]) / 2) > 1e-6) same = false; } ok(same, 'the output picture is made of exactly the samples you hear, with none missing'); }
{ const e = new Engine(fs), L = new Float32Array(B), R = new Float32Array(B), knob = hz => Math.log2(hz / 4) / 10; let worst = 9; e.msg({ knobs: { ...K, 'sin.tune': knob(880) }, cables: [], power: { 400: true }, probe: 'output' }); for (let i = 0; i < 3.2 * fs / B; i++) e.process(L, R, B);
  e.msg({ probe: 'sin' }); e.process(L, R, B); const m = e.report().scope, s = new Scope(fs); s.reset(m.past); s.push(m.data); const r = s.rolling(); for (let b = 5; b < 590; b++) worst = Math.min(worst, (r.hi[b] - r.lo[b]) / (r.max - r.min)); ok(worst > 0.9 && r.max > 2.5, `the 3 seconds before you point at a jack are right too: a steady tone fills ${(worst * 100).toFixed(0)}% of its height everywhere`); }
console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exitCode = bad ? 1 : 0;
