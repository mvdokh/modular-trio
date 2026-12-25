/* Sound engine for the 16, the 170 and the 400.
   Everything is computed one sample at a time, in volts, at twice the output rate, so any output can feed
   any input on any unit (including feedback loops and audio-rate modulation) exactly as with real cables.
   The function is self-contained: the page turns it into text and runs it inside an AudioWorklet.

   Names: the 400's signals and knobs have no prefix, the 170's start with "r." and the 16's with "k.". */
function engineFactory() {
  // Output signals. Jacks that are copies of each other (three saw outputs, say) share one signal.
  const KB_OUT = ['cv1', 'cv2', 'cv3', 'cvk', 'gt1', 'gt2', 'gt3', 'gtk', 'po'];
  const OUT = ['sq', 'saw', 'sin', 'mix', 'lfoS', 'lfoT', 'flt', 'env1', 'vca1', 'vca2', 'env2', 'clk', 'po', 'seq', 'white', 'sawn', 'spk', 'rnd',
    'r.sq', 'r.lfoS', 'r.lfoT', 'r.flt', 'r.env', 'r.vca', 'r.spk', ...KB_OUT.map(n => 'r.' + n), ...KB_OUT.map(n => 'k.' + n)];
  const IN = ['sq.control', 'sq.key', 'sq.pwm', 'saw.control', 'saw.key', 'saw.fm', 'sin.control', 'sin.key', 'sin.fm',
    'mix.1', 'mix.2', 'mix.3', 'flt.cl', 'flt.in', 'flt.cr', 'env1.trig', 'env2.trig', 'vca1.in', 'vca1.control', 'vca2.in', 'vca2.control',
    'seq.dir', 'seq.clkin', 'seq.reset', 'seq.d1', 'seq.d2', 'seq.d3', 'seq.d4', 'spk.left', 'spk.right', 'rnd.in', 'rnd.clock',
    'r.sq.control', 'r.sq.key', 'r.sq.pwm', 'r.flt.cl', 'r.flt.in', 'r.flt.cr', 'r.env.trig', 'r.vca.in', 'r.vca.control', 'r.spk.left', 'r.spk.right', 'r.clock', 'r.reset',
    'k.clock', 'k.reset'];
  const KNOB = ['sq.cl', 'sq.pl', 'sq.tune', 'saw.cl', 'saw.fl', 'saw.tune', 'sin.cl', 'sin.fl', 'sin.tune',
    'mix.k1', 'mix.k2', 'mix.k3', 'mix.m', 'lfo.rate', 'flt.ll', 'flt.res', 'flt.lr', 'flt.freq',
    'env1.a', 'env1.d', 'env1.s', 'env1.r', 'env2.a', 'env2.d', 'env2.s', 'env2.r', 'vca1.gain', 'vca1.level', 'vca2.gain', 'vca2.level',
    'seq.tempo', 'spk.vol', 'rnd.level', 'rnd.rate', ...Array.from({ length: 16 }, (_, i) => 'seq.s' + (i + 1)),
    'r.sq.cl', 'r.sq.pl', 'r.sq.tune', 'r.lfo.rate', 'r.flt.ll', 'r.flt.res', 'r.flt.lr', 'r.flt.freq', 'r.env.a', 'r.env.d', 'r.env.s', 'r.env.r',
    'r.vca.gain', 'r.vca.level', 'r.spk.vol', 'r.tempo', 'k.tempo'];
  const find = (list, n) => { const i = list.indexOf(n); if (i < 0) throw new Error('no such name: ' + n); return i; };

  // Knob laws, shared with the panel read-out.
  const law = {
    osc: t => 4 * 2 ** (10 * t),             // Hz: 4 Hz (usable as an lfo) to 4 kHz
    lfo: t => 0.06 * 2 ** (14 * t),          // Hz: one cycle in 17 s, up to about 1 kHz
    cutoff: t => 25 * 2 ** (8.3 * t),        // Hz
    tempo: t => 1.5 * 2 ** (4.3 * t),        // steps per second (400 sequencer)
    bpm: t => 30 + 270 * t,                  // beats per minute (16 and 170 keyboard)
    rand: t => 0.2 * 2 ** (9 * t),           // samples per second
    attack: t => 0.001 * 2 ** (12 * t),      // s
    decay: t => 0.004 * 2 ** (11 * t),       // s
  };
  const PP = 5.5, HALF = PP / 2, HI = 2;     // 5.5 V peak to peak; inputs trigger as a signal crosses 2 V
  const rail = v => { const a = Math.abs(v); return a < 5.5 ? v : Math.sign(v) * (5.5 + 2 * Math.tanh((a - 5.5) / 2)); };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const blep = (t, d) => {
    if (t < d) { t /= d; return t + t - t * t - 1; }
    if (t > 1 - d) { t = (t - 1) / d; return t * t + t + t + 1; }
    return 0;
  };
  class Biquad {
    constructor(type, f, q, fs, db = 0) {
      const w = 2 * Math.PI * f / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
      let b, a;
      if (type === 'lp') { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
      else if (type === 'hp') { b = [(1 + c) / 2, -1 - c, (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
      else { b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]; }
      this.b0 = b[0] / a[0]; this.b1 = b[1] / a[0]; this.b2 = b[2] / a[0]; this.a1 = a[1] / a[0]; this.a2 = a[2] / a[0];
      this.z1 = this.z2 = 0;
    }
    run(x) {
      const y = this.b0 * x + this.z1;
      this.z1 = this.b1 * x - this.a1 * y + this.z2;
      this.z2 = this.b2 * x - this.a2 * y;
      return y;
    }
  }

  /* ---------- modules. Each reads E.o through its input jacks and writes its own outputs. ---------- */
  class Module {
    constructor(E) { this.E = E; this.o = E.o; this.s = E.s; this.p = E.p; this.outs = []; }
    out(n) { const i = find(OUT, n); this.outs.push(i); return i; }
    in(n) { return find(IN, n); }
    knob(n) { return find(KNOB, n); }
    v(i) { const a = this.s[i]; return a < 0 ? 0 : this.o[a]; }
    slow() {}
  }
  class Pitch extends Module {               // what the three oscillators share: tune, key (1 V/octave), control, slow drift
    constructor(E, id) {
      super(E); this.ph = 0; this.drift = 0; this.dTo = 0; this.O = this.out(id);
      this.iC = this.in(id + '.control'); this.iK = this.in(id + '.key'); this.kC = this.knob(id + '.cl'); this.kT = this.knob(id + '.tune');
    }
    slow() { if (Math.random() < 0.0004) this.dTo = (Math.random() - 0.5) * 0.004; this.drift += (this.dTo - this.drift) * 0.0004; }
    freq() { return Math.min(20000, 4 * 2 ** (10 * this.p[this.kT] + this.v(this.iK) + this.v(this.iC) * this.p[this.kC] + this.drift)); }
  }
  class Square extends Pitch {               // past the middle of the pwm range the pulse narrows to nothing and it goes quiet
    constructor(E, id) { super(E, id); this.iP = this.in(id + '.pwm'); this.kP = this.knob(id + '.pl'); }
    tick() {
      const d = Math.min(0.45, this.freq() * this.E.dt);
      this.ph += d; this.ph -= Math.floor(this.ph);
      const duty = 0.5 - 0.5 * (this.s[this.iP] < 0 ? PP : this.v(this.iP)) * this.p[this.kP] / HALF;
      if (duty <= 0.004) this.o[this.O] = -HALF;
      else if (duty >= 0.996) this.o[this.O] = HALF;
      else {
        let q = this.ph - duty; if (q < 0) q += 1;
        this.o[this.O] = HALF * ((this.ph < duty ? 1 : -1) + blep(this.ph, d) - blep(q, d));
      }
    }
  }
  class FmOsc extends Pitch {                // saw or sine, with linear fm
    constructor(E, id) { super(E, id); this.iF = this.in(id + '.fm'); this.kF = this.knob(id + '.fl'); this.sine = id === 'sin'; }
    tick() {
      const f = this.freq() * Math.max(0, 1 + this.v(this.iF) * this.p[this.kF] * 1.2);
      const d = this.sine ? f * this.E.dt : Math.min(0.45, f * this.E.dt);
      this.ph += d; this.ph -= Math.floor(this.ph);
      this.o[this.O] = this.sine ? HALF * Math.sin(2 * Math.PI * this.ph) : HALF * (2 * this.ph - 1 - blep(this.ph, d));
    }
  }
  class Lfo extends Module {
    constructor(E, u) { super(E); this.S = this.out(u + 'lfoS'); this.T = this.out(u + 'lfoT'); this.k = this.knob(u + 'lfo.rate'); this.ph = 0; }
    slow() { this.f = law.lfo(this.p[this.k]) * this.E.dt; }
    tick() {
      if ((this.ph += this.f) >= 1) this.ph -= 1;
      this.o[this.S] = this.ph < 0.5 ? PP : 0;
      this.o[this.T] = PP * (this.ph < 0.5 ? 2 * this.ph : 2 - 2 * this.ph);
    }
  }
  class Env extends Module {
    constructor(E, id) { super(E); this.O = this.out(id); this.i = this.in(id + '.trig'); this.k = ['a', 'd', 's', 'r'].map(n => this.knob(id + '.' + n)); this.e = 0; this.st = 0; this.g = false; }
    slow() {
      const c = s => 1 - Math.exp(-this.E.dt / s), [a, d, s, r] = this.k, p = this.p;
      this.ca = c(law.attack(p[a]) / 1.466); this.cd = c(law.decay(p[d]) / 3); this.sus = p[s]; this.cr = c(law.decay(p[r]) / 3);
    }
    tick() {
      const t = this.v(this.i), g = this.g ? t > 1 : t > HI;
      if (g && !this.g) this.st = 1;
      this.g = g;
      if (!g) this.e -= this.e * this.cr;
      else if (this.st === 1) { this.e += (1.3 - this.e) * this.ca; if (this.e >= 1) { this.e = 1; this.st = 2; } }
      else this.e += (this.sus - this.e) * this.cd;
      this.o[this.O] = this.e * PP;
    }
  }
  class Vca extends Module {                 // with nothing in control, the gain knob works by hand
    constructor(E, id) { super(E); this.O = this.out(id); this.iI = this.in(id + '.in'); this.iC = this.in(id + '.control'); this.kG = this.knob(id + '.gain'); this.kL = this.knob(id + '.level'); }
    tick() { this.o[this.O] = this.v(this.iI) * this.p[this.kL] * this.p[this.kG] * (this.s[this.iC] < 0 ? 1 : clamp(this.v(this.iC) / PP, 0, 1.3)); }
  }
  class Filter extends Module {              // 24 dB/octave ladder low-pass, self-oscillates near the top of the resonance knob
    constructor(E, id) {
      super(E); this.O = this.out(id); this.a = this.b = this.c = this.d = 0;
      this.iL = this.in(id + '.cl'); this.iR = this.in(id + '.cr'); this.iI = this.in(id + '.in');
      this.kL = this.knob(id + '.ll'); this.kR = this.knob(id + '.lr'); this.kF = this.knob(id + '.freq'); this.kQ = this.knob(id + '.res');
    }
    tick() {
      const p = this.p, fc = clamp(25 * 2 ** (8.3 * p[this.kF] + this.v(this.iL) * p[this.kL] + this.v(this.iR) * p[this.kR]), 12, 20000);
      const g = Math.tan(Math.PI * fc * this.E.dt), G = g / (1 + g), k = p[this.kQ] * 4.6;
      const x = this.v(this.iI) * 0.22 + (Math.random() - 0.5) * 2e-5;
      const S = (1 - G) * (((this.a * G + this.b) * G + this.c) * G + this.d);
      let u = Math.tanh((x - k * S) / (1 + k * G * G * G * G)), v;
      v = (u - this.a) * G; u = v + this.a; this.a = u + v;
      v = (u - this.b) * G; u = v + this.b; this.b = u + v;
      v = (u - this.c) * G; u = v + this.c; this.c = u + v;
      v = (u - this.d) * G; u = v + this.d; this.d = u + v;
      this.o[this.O] = rail(u / 0.22 * (1 + 0.3 * k));
    }
  }
  class Mixer extends Module {
    constructor(E) { super(E); this.O = this.out('mix'); this.i = [1, 2, 3].map(n => this.in('mix.' + n)); this.k = ['k1', 'k2', 'k3', 'm'].map(n => this.knob('mix.' + n)); }
    tick() { const p = this.p, i = this.i, k = this.k; this.o[this.O] = rail((this.v(i[0]) * p[k[0]] + this.v(i[1]) * p[k[1]] + this.v(i[2]) * p[k[2]]) * p[k[3]]); }
  }
  class Noise extends Module {               // white, and a saw wave that picks a new random speed on every cycle
    constructor(E) { super(E); this.W = this.out('white'); this.S = this.out('sawn'); this.ph = 0; this.f = 1000; }
    tick() {
      this.o[this.W] = Math.random() * PP;
      if ((this.ph += this.f * this.E.dt) >= 1) { this.ph -= 1; this.f = 200 * 2 ** (Math.random() * 6); }
      this.o[this.S] = this.ph * PP;
    }
  }
  class Rand extends Module {                // sample and hold
    constructor(E) { super(E); this.O = this.out('rnd'); this.iI = this.in('rnd.in'); this.iC = this.in('rnd.clock'); this.kL = this.knob('rnd.level'); this.kR = this.knob('rnd.rate'); this.ph = 0; this.held = 0; }
    slow() { this.f = law.rand(this.p[this.kR]) * this.E.dt; }
    tick() {
      let take;
      if (this.s[this.iC] >= 0) take = this.E.rise(this.iC, this.v(this.iC));
      else if ((this.ph += this.f) >= 1) { this.ph -= 1; take = true; }
      if (take) this.held = this.v(this.iI) * this.p[this.kL];
      this.o[this.O] = this.held;
    }
  }
  class Speaker extends Module {             // a cable in just one side is heard on both
    constructor(E, id) { super(E); this.O = this.out(id); this.iL = this.in(id + '.left'); this.iR = this.in(id + '.right'); this.k = this.knob(id + '.vol'); this.a = this.b = 0; this.hp = 1 - Math.exp(-2 * Math.PI * 28 * E.dt); }
    tick() {
      let l = this.v(this.iL), r = this.v(this.iR);
      if (this.s[this.iL] < 0) l = r; else if (this.s[this.iR] < 0) r = l;
      this.a += (l - this.a) * this.hp; this.b += (r - this.b) * this.hp;
      const vol = this.p[this.k] ** 2 / HALF;
      l = (l - this.a) * vol; r = (r - this.b) * vol;
      this.E.l += l; this.E.r += r;
      this.o[this.O] = 0.65 * Math.tanh((l + r) / 2);
    }
  }
  class Sequencer extends Module {           // the 400's 16 steps
    constructor(E) {
      super(E); this.C = this.out('clk'); this.P = this.out('po'); this.O = this.out('seq');
      [this.iDir, this.iClk, this.iRst, ...this.iD] = ['dir', 'clkin', 'reset', 'd1', 'd2', 'd3', 'd4'].map(n => this.in('seq.' + n));
      this.kT = this.knob('seq.tempo'); this.kS = this.knob('seq.s1');
      this.idx = 0; this.dir = 1; this.ph = 0; this.div = 1; this.hi = 0;
    }
    slow() { this.f = law.tempo(this.p[this.kT]) * this.E.dt; }
    full(i) { return this.E.t[this.kS + i] >= 0.995; }
    length() { for (let i = 1; i < 16; i++) if (this.full(i)) return i; return 16; }  // ends just before the first step knob turned fully up
    goto(i) { this.idx = i > 0 && this.full(i) ? 0 : i; }
    step() {
      let i = this.idx + this.dir;
      if (i > 15) i = 0;
      if (i < 0) i = this.length() - 1;
      this.goto(i); this.div ^= 1;
    }
    tick() {
      const E = this.E, up = i => E.rise(i, this.v(i));
      if (this.s[this.iClk] >= 0) { if (up(this.iClk)) this.step(); this.hi = E.gate[this.iClk]; }
      else { if ((this.ph += this.f) >= 1) { this.ph -= 1; this.step(); } this.hi = this.ph < 0.5; }
      if (up(this.iDir)) this.dir = -this.dir;
      if (up(this.iRst)) this.goto(0);
      const D = this.iD, jump = up(D[0]) | up(D[1]) | up(D[2]) | up(D[3]);
      if (jump) this.goto((E.gate[D[0]] | 0) + 2 * (E.gate[D[1]] | 0) + 4 * (E.gate[D[2]] | 0) + 8 * (E.gate[D[3]] | 0));
      this.o[this.C] = this.hi ? 5 : 0; this.o[this.P] = this.div ? 3 : 0; this.o[this.O] = this.p[this.kS + this.idx] * PP;
    }
  }

  /* ---------- the 16: a four-track keyboard sequencer, also built into the 170 ----------
     State that is saved: { slot, act, slots[16], set, run }. act is the slot being played and edited.
     A track: s steps [key, semitones, ticks] or null, L length, m/am speeds, sw swing, fx, mute, arp, at arp pattern,
     ah held arp notes [key, semitones], kn the 16 knob pitches in semitones, sc scale, o octave, tr transpose. */
  const SCALE = [[0, 2, 4, 5, 7, 9, 11], [1, 3, 6, 8, 10], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 1, 4, 5, 7, 8, 11]], MINOR = [0, 2, 3, 5, 7, 8, 10];
  const SCALE_NAME = ['natural', 'accidental', 'chromatic', 'arabic'], TRACK = ['T1', 'T2', 'T3', 'TK'], SPEED = [0.25, 0.5, 1, 2, 4];
  const FX = ['none', 'short', 'chop', 'legato', 'glide'];
  const ARP = ['up', 'down', 'up and down', 'ping-pong', 'ordered', 'ordered and back', 'up double', 'down double', 'up and down double', 'ordered double',
    'duplicate octave up', 'duplicate octave down', 'octave up and down', 'octave down and up', 'random', 'random with mutes'];
  const KNOB_SEMIS = 27;                     // the range of a pitch knob
  const inScale = (sc, k, minor) => { const a = sc === 1 && minor ? MINOR : SCALE[sc]; return a[k % a.length] + 12 * Math.floor(k / a.length); };
  const scaleKnobs = (sc, minor) => Array.from({ length: 16 }, (_, k) => Math.min(KNOB_SEMIS, inScale(sc, k, minor)));
  const newTrack = (sc = 0) => ({ s: [], L: 0, m: 2, am: 2, sw: 0, fx: 0, mute: 0, arp: 0, at: 0, ah: [], kn: scaleKnobs(sc), sc, o: 0, tr: 0 });
  const newSlot = () => ({ t: [0, 1, 2, 3].map(() => newTrack()) });
  const newKeys = () => ({ slot: 0, act: newSlot(), slots: Array(16).fill(null), set: { sync: 0, quant: 0, minor: 0, po2: 0, din: 0, dinReset: 0 }, run: false, trk: 0 });
  const int = (v, a, b, d) => Number.isFinite(v) ? clamp(Math.round(v), a, b) : d;
  const cleanTrack = d => {
    const t = newTrack(int(d?.sc, 0, 3, 0));
    t.s = (Array.isArray(d?.s) ? d.s : []).slice(0, 64).map(n => Array.isArray(n) ? [int(n[0], 0, 15, 0), int(n[1], -48, 48, 0), int(n[2], 1, 256, 3)] : null);
    t.L = int(d?.L, 0, 64, 0);
    for (const [k, a, b] of [['m', 0, 4], ['am', 0, 4], ['sw', 0, 12], ['fx', 0, 4], ['mute', 0, 1], ['arp', 0, 1], ['at', 0, 15], ['o', -2, 2], ['tr', 0, 15]]) t[k] = int(d?.[k], a, b, t[k]);
    t.ah = (Array.isArray(d?.ah) ? d.ah : []).slice(0, 16).filter(Array.isArray).map(n => [int(n[0], 0, 15, 0), int(n[1], -48, 48, 0)]);
    if (Array.isArray(d?.kn)) t.kn = t.kn.map((v, i) => Number.isFinite(d.kn[i]) ? clamp(d.kn[i], 0, KNOB_SEMIS) : v);
    return t;
  };
  const cleanSlot = d => ({ t: [0, 1, 2, 3].map(i => cleanTrack(d?.t?.[i])) });
  const cleanKeys = d => {                   // accept only what the instrument could have made
    const k = newKeys();
    k.slot = int(d?.slot, 0, 15, 0); k.act = cleanSlot(d?.act); k.slots = k.slots.map((_, i) => d?.slots?.[i] ? cleanSlot(d.slots[i]) : null);
    for (const n in k.set) k.set[n] = d?.set?.[n] ? 1 : 0;
    k.run = !!d?.run; k.trk = int(d?.trk, 0, 3, 0);
    return k;
  };
  const copy = v => JSON.parse(JSON.stringify(v));
  // The order in which an arp pattern plays its notes; a null is a rest.
  const arpOrder = (type, pool, pitch) => {
    const up = [...pool].sort((a, b) => pitch(a) - pitch(b)), down = [...up].reverse(), oct = (l, n) => l.map(([k, s]) => [k, s + n]), twice = l => l.flatMap(n => [n, n]);
    const any = () => pool[Math.floor(Math.random() * pool.length)];
    return [() => up, () => down, () => [...up, ...down], () => pool.length < 3 ? up : [...up, ...down.slice(1, -1)], () => pool, () => [...pool, ...[...pool].reverse()], () => twice(up), () => twice(down),
      () => twice([...up, ...down]), () => twice(pool), () => up.flatMap(([k, s]) => [[k, s], [k, s + 12]]), () => up.flatMap(([k, s]) => [[k, s], [k, s - 12]]),
      () => [...up, ...oct(up, 12), ...up, ...oct(up, -12)], () => [...up, ...oct(up, -12), ...up, ...oct(up, 12)], () => pool.map(any), () => pool.map(() => Math.random() < 0.3 ? null : any())][type]();
  };

  const NONE = [];
  class Keys extends Module {
    constructor(E, u) {
      super(E);
      this.CV = ['cv1', 'cv2', 'cv3', 'cvk'].map(n => this.out(u + n)); this.G = ['gt1', 'gt2', 'gt3', 'gtk'].map(n => this.out(u + n)); this.P = this.out(u + 'po');
      this.iC = this.in(u + 'clock'); this.iR = this.in(u + 'reset'); this.kT = this.knob(u + 'tempo');
      this.load(newKeys());
    }
    load(d) {
      const was = this.st;
      this.st = cleanKeys(d); this.time = 0; this.dirty = false; this.said = null;
      this.down = new Map(); this.live = []; this.prog = false; this.nav = false; this.pc = 0; this.pOct = 0; this.repl = null; this.digit = 0;
      this.saving = false; this.solo = -1; this.trkSel = -1; this.skip = -1; this.flash = 0; this.pend = [];
      this.vo = [0, 1, 2, 3].map(() => ({ g: false, to: 2, cv: 2, end: 0, last: -1, w: 0, base: 0, m0: 0, ap: 0, al: -1, ai: 0, tp: 0, seq: [], aend: 0, pre: 0 }));
      this.master = 0; this.pulse = -1; this.pAt = -9; this.rate = 0; this.bright = 0;
      if (this.st.run) this.start();
      return was;
    }
    // Undo: change what is programmed without stopping the music.
    swap(d) { const run = this.st.run; this.st = cleanKeys(d); this.st.run = run; this.pc = Math.min(this.pc, this.T.L); this.dirty = false; }
    get T() { return this.st.act.t[this.st.trk]; }
    say(a, b = '') { this.said = [a, b]; }
    touch() { this.dirty = true; }
    minor() { return this.st.set.minor; }
    // Pitch of a key on a track: the knobs on T1 to T3, the scale itself on TK.
    semis(t, k) { const T = this.st.act.t[t]; if (t === 3) return inScale(T.sc, k, this.minor()); return this.st.set.quant ? Math.round(T.kn[k]) : T.kn[k]; }
    volts(t, k, s) { const T = this.st.act.t[t]; return clamp((24 + this.semis(t, k) + s + 12 * T.o + T.tr) / 12, 0, 5.5); }
    held(b) { return this.down.has(b); }
    use(...b) { for (const x of b) { const d = this.down.get(x); if (d) d.used = true; } }

    /* transport */
    start() { this.st.run = true; this.rewind(); }
    rewind() { this.master = 0; this.pulse = -1; this.vo.forEach(v => { v.last = -1; v.base = 0; v.m0 = 0; v.tp = 0; v.ai = 0; v.al = -1; v.ap = 0; v.end = 0; v.g = false; }); }
    stop() { this.st.run = false; this.vo.forEach(v => { v.g = false; v.last = -1; }); }
    rebase() { this.vo.forEach((v, i) => { const T = this.st.act.t[i]; v.base += (this.master - v.m0) * SPEED[T.m]; v.m0 = this.master; }); }
    later(f) { if (this.st.set.sync && this.st.run) this.pend.push(f); else f(); }   // synchronized timing waits for the pattern to come round

    /* the buttons: 'oct' '+' '-' 'program' 'clear' 'trk' 'run' 'arp' 'hold' 'save', and keys 0 to 15 */
    press(b) {
      if (this.down.has(b)) return;
      this.down.set(b, { at: this.time, used: false });
      const h = n => this.held(n), T = this.T, st = this.st;
      if (typeof b === 'number') return this.key(b);
      if (b === 'trk') this.trkSel = -1;
      if (b === 'program') { this.digit = 0; if (st.run) this.repl = null; }
      if (b === 'hold' && T.arp && this.live.length) { for (const n of this.live) this.arpHold(n.k, n.s, true); this.use('hold'); }
      if (b === '+' || b === '-') {
        const d = b === '+' ? 1 : -1;
        if (h('oct')) {
          this.use('oct', b);
          if (this.prog) { this.pOct = clamp(this.pOct + d, -2, 2); this.say('octave for new notes', this.sign(this.pOct)); } else { T.o = clamp(T.o + d, -2, 2); this.touch(); this.say(`${TRACK[st.trk]} octave`, this.sign(T.o)); }
        } else if (h('program')) { this.use('program', b); this.setLength(T.L + d); }
        else if (h('trk')) { this.use('trk', b); T.sw = clamp(T.sw + d, 0, 12); this.touch(); this.say(`${TRACK[st.trk]} swing`, (50 + T.sw * 25 / 12).toFixed(0) + '%'); }
        else if (h('arp')) { this.use('arp', b); T.am = clamp(T.am + d, 0, 4); this.touch(); this.say('arp speed', 'x' + SPEED[T.am]); }
        else if (h('run')) { this.use('run', b); this.speed(clamp(T.m + d, 0, 4)); }
        else if (h('hold') && this.prog) { this.use('hold', b); this.noteLength(d, true); }
      }
      if (b === 'clear') this.clear();
    }
    sign(n) { return (n > 0 ? '+' : '') + n; }
    speed(m) { const i = this.st.trk; this.later(() => { this.rebase(); this.st.act.t[i].m = m; this.touch(); }); this.say(`${TRACK[i]} speed`, 'x' + SPEED[m]); }
    setLength(n) { const T = this.T; T.L = clamp(n, 1, 64); this.touch(); this.say(`${TRACK[this.st.trk]} pattern length`, T.L + (T.L === 1 ? ' step' : ' steps')); }
    where() { return this.nav ? this.pc : Math.max(0, this.pc - 1); }
    noteLength(n, add) {
      const s = this.T.s[this.where()];
      if (!s) return this.say('That step is empty.');
      s[2] = clamp(add ? s[2] + n : n, 1, 256); this.touch(); this.say(`step ${this.where() + 1} length`, `${s[2]} ticks (4 to a step)`);
    }
    arpHold(k, s, add) {
      const a = this.T.ah, i = a.findIndex(n => n[0] === k && n[1] === s);
      if (i < 0) a.push([k, s]); else if (!add) a.splice(i, 1);
      this.touch(); this.say('held arp notes', String(a.length));
    }
    wipe(T) { T.s = []; T.L = 0; this.pc = 0; this.nav = false; this.touch(); this.say(`${TRACK[this.st.trk]} pattern cleared.`); }
    clear() {
      const h = n => this.held(n), T = this.T, st = this.st;
      if (h('oct')) {
        this.use('oct', 'clear');
        if (h('trk')) { this.use('trk'); st.act.t.forEach(t => { t.o = 0; t.tr = 0; }); this.say('Transpose reset on every track.'); } else { T.o = 0; this.pOct = 0; this.say(`${TRACK[st.trk]} octave`, '0'); }
        this.touch();
      } else if (h('program')) { this.use('program', 'clear'); this.wipe(T); }
      else if (h('trk')) { this.use('trk', 'clear'); this.wipe(T); }
      else if (h('hold')) { this.use('hold', 'clear'); T.ah = []; this.touch(); this.say('Held arp notes cleared.'); }
      else if (h('arp')) { this.use('arp', 'clear'); T.am = 2; this.touch(); this.say('arp speed', 'x1'); }
      else if (h('run')) { this.use('run', 'clear'); this.speed(2); }
      else if (this.saving) { this.use('save', 'clear'); this.saving = false; this.say('Not saved.'); }
      else if (h('save')) return;            // both held for 3 seconds clears the slot, see beat()
      else if (this.prog && !st.run) {
        this.use('clear');
        if (this.nav) { T.s[this.pc] = null; this.say(`step ${this.pc + 1}`, 'empty'); } else this.write(null);
        this.touch();
      }
    }
    key(n) {
      const h = x => this.held(x), T = this.T, st = this.st;
      if (h('oct')) {
        this.use('oct');
        if (h('trk')) { this.use('trk'); st.act.t.forEach(t => { t.tr = n; }); this.say('every track transposed', `+${n} semitones`); } else { T.tr = n; this.say(`${TRACK[st.trk]} transposed`, `+${n} semitones`); }
        this.touch();
      } else if (h('trk')) {
        this.use('trk');
        if (n < 4) {
          if (this.trkSel === n) { const t = st.act.t[n]; t.mute ^= 1; this.say(TRACK[n], t.mute ? 'muted' : 'playing'); }
          else { st.trk = this.trkSel = n; this.pc = 0; this.nav = false; this.say(`Track ${TRACK[n]} selected.`, st.act.t[n].mute ? 'It is muted.' : ''); }
        } else if (n < 8) { this.solo = n - 4; this.say(`${TRACK[n - 4]} solo`, 'while the key is held'); }
        else if (n < 12) { T.fx = T.fx === n - 7 ? 0 : n - 7; this.say(`${TRACK[st.trk]} effect`, FX[T.fx]); }
        else { T.sc = n - 12; if (st.trk < 3) T.kn = scaleKnobs(T.sc, this.minor()); this.say(`${TRACK[st.trk]} scale`, SCALE_NAME[T.sc] + (T.sc === 1 && this.minor() ? ' (minor)' : '')); }
        this.touch();
      } else if (h('save')) {
        this.use('save');
        if (this.saving) { st.slots[n] = copy(st.act); st.slot = n; this.saving = false; this.flash = this.time + 0.5; this.say(`Saved to slot ${n + 1}.`); }
        else this.later(() => { this.rebase(); st.act = st.slots[n] ? copy(st.slots[n]) : newSlot(); st.slot = n; this.vo.forEach((v, i) => { v.m0 = this.master; }); this.touch(); this.say(`Slot ${n + 1}`, st.slots[n] ? 'recalled' : 'is empty, ready to program'); });
        this.touch();
      } else if (h('arp')) { this.use('arp'); T.at = n; this.vo[st.trk].ai = 1e9; this.touch(); this.say('arp pattern', ARP[n]); }
      else if (h('hold') && (T.arp || this.prog)) { this.use('hold'); if (this.prog && !T.arp) this.noteLength(n + 1); else this.arpHold(n, this.shift()); }
      else if (h('program') && !st.run) {
        this.use('program');
        const d = (n + 1) % 10, two = this.digit * 10 + d;
        if (this.digit && n < 10 && two >= 17 && two <= 64) { this.setLength(two); this.digit = 0; } else { this.setLength(n + 1); this.digit = n < 9 ? n + 1 : 0; }
      } else this.play(n);
    }
    shift() { const s = (this.held('+') ? 1 : 0) - (this.held('-') ? 1 : 0); this.use('+', '-'); return s; }
    play(n) {
      const st = this.st, T = this.T, t = st.trk, v = this.vo[t], s = this.shift() + (this.prog ? 12 * this.pOct : 0), e = { k: n, s, t, rec: null };
      const into = this.held('program') && st.run;
      if (into) { this.use('program'); if (!this.repl) this.repl = []; }
      if (st.run && (this.prog || into)) {   // live: onto the nearest step
        if (!T.L) T.L = 16;
        const i = Math.round(v.w), at = i % T.L, note = [n, s, 3], list = into ? this.repl : T.s;
        while (list.length < at) list.push(null);
        list[at] = note; e.rec = note; e.w = v.w; if (i > Math.floor(v.w)) this.skip = i;
        this.touch(); this.say(`recorded on step ${at + 1}`, `key ${n + 1}`);
      } else if (this.prog) { this.write([n, s, 3]); }
      this.live.push(e);
    }
    write(note) {
      const T = this.T;
      if (this.pc > 63) return this.say('The pattern is full: 64 steps.');
      while (T.s.length < this.pc) T.s.push(null);
      T.s[this.pc] = note; if (this.pc >= T.L) T.L = this.pc + 1;
      this.touch(); this.say(`step ${this.pc + 1} of ${T.L}`, note ? `key ${note[0] + 1}${note[1] ? ' ' + this.sign(note[1]) + ' semitones' : ''}` : 'empty');
      if (!this.nav) this.pc++;
    }
    release(b) {
      const d = this.down.get(b); if (!d) return;
      this.down.delete(b);
      const T = this.T, st = this.st;
      if (typeof b === 'number') {
        this.solo = -1;
        for (const n of this.live) if (n.k === b && n.rec) { n.rec[2] = 4 * clamp(Math.round(this.vo[n.t].w - n.w), 1, 4) - 1; this.touch(); }
        this.live = this.live.filter(n => n.k !== b); return;
      }
      if (b === 'program' && this.repl) { T.s = this.repl; this.repl = null; this.touch(); this.say('Pattern replaced.'); return; }
      if (b === 'save' && this.saving) { this.saving = false; if (!d.used) { st.slots[st.slot] = copy(st.act); this.touch(); this.flash = this.time + 0.5; this.say(`Saved to slot ${st.slot + 1}.`); } return; }
      if (d.used) return;
      if (b === 'run') { if (st.run) this.stop(); else this.start(); this.touch(); this.say(st.run ? 'Running.' : 'Stopped.', st.run && this.s[this.iC] >= 0 ? 'Following the clock input.' : ''); }
      if (b === 'program') { this.prog = !this.prog; this.pc = 0; this.nav = false; this.pOct = 0; this.say(this.prog ? 'Program mode.' : 'Program mode off.', this.prog ? (st.run ? 'Play keys to record them live.' : 'Each key adds a step, clear adds a rest.') : `${T.L} steps on ${TRACK[st.trk]}.`); }
      if (b === 'arp') { T.arp ^= 1; this.vo[st.trk].al = -1; this.vo[st.trk].g = false; this.touch(); this.say(`${TRACK[st.trk]} arp`, T.arp ? `on, ${ARP[T.at]}` : 'off'); }
      if ((b === '+' || b === '-') && this.prog && !st.run && T.L) {
        const q = b === '+' ? 1 : -1;
        this.pc = this.nav ? (this.pc + q + T.L) % T.L : q > 0 ? 0 : clamp(this.pc - 1, 0, T.L - 1); this.nav = true;
        const n = T.s[this.pc], v = this.vo[st.trk];
        if (n) { v.to = v.cv = this.volts(st.trk, n[0], n[1]); v.pre = this.time + 0.18; }
        this.say(`step ${this.pc + 1} of ${T.L}`, n ? `key ${n[0] + 1}, ${n[2]} ticks` : 'empty');
      }
    }
    // Holding a key while switching on chooses a setting, as on the hardware.
    boot(keys) {
      const s = this.st.set, names = ['instant timing', 'synchronized timing', 'free cv knobs', 'cv knobs snap to semitones', 'accidental scale: black keys', 'accidental scale: minor', '', '', 'po sync normal', 'po sync double', 'normal clock divider', 'din sync clock divider', 'reset input resets', 'reset input starts and stops'];
      if (keys.includes('program') && keys.includes('clear')) { const set = s; this.load(newKeys()); this.st.set = set; this.touch(); this.say('Every pattern on every slot cleared.'); return; }
      const k = keys.find(n => typeof n === 'number'); if (k === undefined) return;
      const f = [['sync', 0], ['sync', 1], ['quant', 0], ['quant', 1], ['minor', 0], ['minor', 1], 0, 0, ['po2', 0], ['po2', 1], ['din', 0], ['din', 1], ['dinReset', 0], ['dinReset', 1]][k];
      if (f) { s[f[0]] = f[1]; this.say('setting', names[k]); } else if (k === 15) { for (const n in s) s[n] = 0; this.say('Settings back to default.'); } else this.say(`Setting ${k + 1} has no function here.`);
      this.touch();
    }
    swing(ph, sw) { if (!sw) return ph; const a = 1 + sw / 24, pair = 2 * Math.floor(ph / 2), x = ph - pair; return pair + (x < a ? x / a : 1 + (x - a) / (2 - a)); }

    // Runs every 16 samples: a sixth of a millisecond.
    beat(h) {
      const E = this.E, st = this.st, was = this.master; this.time += h;
      const sv = this.down.get('save'), cl = this.down.get('clear');
      if (sv && !sv.used) {
        if (cl && !cl.used) { if (this.time - Math.max(sv.at, cl.at) > 3) { this.use('save', 'clear'); st.slots[st.slot] = null; st.act = newSlot(); this.touch(); this.flash = this.time + 0.8; this.say(`Slot ${st.slot + 1} cleared.`); } }
        else if (!this.saving && this.time - sv.at > 3) { this.saving = true; this.say('Save mode.', `Release to save to slot ${st.slot + 1}, or press 1 to 16 for another slot, or clear to cancel.`); }
      }
      // clock
      const own = law.bpm(this.p[this.kT]) / 15, ext = this.s[this.iC] >= 0;
      const rv = this.v(this.iR), rUp = E.rise(this.iR, rv);
      if (st.set.dinReset) { if (rUp && !st.run) this.start(); else if (!E.gate[this.iR] && st.run && this.s[this.iR] >= 0) this.stop(); } else if (rUp) this.rewind();
      if (ext) {
        const k = this.p[this.kT], q = (k < 1 / 3 ? 4 : k < 2 / 3 ? 2 : 1) * (st.set.din ? 3 : 1);
        if (E.rise(this.iC, this.v(this.iC))) {
          const iv = this.time - this.pAt; this.pAt = this.time;
          if (iv >= 0.012 && iv <= 1.5) this.rate = 1 / q / iv;
          if (st.run) { this.pulse++; this.master = this.pulse / q; }
        }
        if (st.run) this.master = this.pulse < 0 ? 0 : Math.min(this.master + this.rate * h, (this.pulse + 1) / q - 1e-7);
      } else if (st.run) { this.master += own * h; this.pulse = 0; }
      const go = st.run && this.pulse >= 0, dm = go ? Math.max(0, this.master - was) : ext && this.rate ? this.rate * h : own * h;

      for (let t = 0; t < 4; t++) {
        const T = st.act.t[t], v = this.vo[t], L = T.L || 16, on = this.solo >= 0 ? t === this.solo : !T.mute, glide = T.fx === 4;
        const mine = this.live.length ? this.live.filter(n => n.t === t) : NONE;
        const hit = (to, now, len) => { v.to = to; if (!glide) v.cv = to; v.end = Math.max(v.g ? v.end : 0, now + len); v.g = true; };
        const cut = len => T.fx === 1 ? 0.16 : T.fx === 3 ? 1e6 : len;
        if (go) {
          v.w = this.swing(v.base + (this.master - v.m0) * SPEED[T.m], T.sw);
          const i = Math.floor(v.w + 1e-9);
          if (i !== v.last) {
            v.last = i; const at = i % L;
            if (at === 0 && t === st.trk && this.pend.length) { this.pend.splice(0).forEach(f => f()); }
            if (!T.arp) {
              const n = T.s[at]; if (t === 0 && at === 0) this.bright = this.time + 0.09;
              if (t === st.trk && this.skip === i) this.skip = -1;
              else if (n && at < L && on) { if (T.fx === 3) v.end = 0; hit(this.volts(t, n[0], n[1]), i, cut(n[2] / 4)); }
            } else if (t === 0 && at === 0) this.bright = this.time + 0.09;
            if (t === st.trk && this.prog && cl && !cl.used && T.s[at]) { T.s[at] = null; this.touch(); }
          }
          if (!T.arp && v.g && v.w >= v.end) v.g = false;
        } else if (!T.arp) v.g = false;
        if (T.arp) {
          if (!(T.ah.length || mine.length) || !on) { v.g = false; v.al = -1; v.ap = 0; v.ai = 0; v.seq = []; }
          else {
            if (v.al >= 0) v.ap += dm * SPEED[T.m] * SPEED[T.am];
            const i = Math.floor(v.ap);
            if (i !== v.al) {
              if (v.al >= 0 && v.ai >= v.seq.length && go && T.L) v.tp = (v.tp + 1) % T.L;
              v.al = i;
              if (v.ai >= v.seq.length) {
                const pool = T.ah.map(n => [n[0], n[1]]);
                for (const n of mine) if (!pool.some(q => q[0] === n.k && q[1] === n.s)) pool.push([n.k, n.s]);
                v.ai = 0; v.seq = arpOrder(T.at, pool, n => this.semis(t, n[0]) + n[1]);
              }
              const n = v.seq[v.ai++], q = go && T.L ? T.s[v.tp] : null, add = q ? this.semis(t, q[0]) - this.semis(t, 0) + q[1] : 0;
              if (n) hit(this.volts(t, n[0], n[1] + add), i, cut(0.75));
            }
            if (v.g && v.ap >= v.end) v.g = false;
          }
        }
        const top = !T.arp && mine.length ? mine[mine.length - 1] : null;
        if (top) { v.to = this.volts(t, top.k, top.s); if (!glide) v.cv = v.to; }
        if (glide) v.cv += (v.to - v.cv) * (1 - Math.exp(-h / 0.045));
        const pos = T.arp ? v.ap : v.w, seq = v.g && (T.fx !== 2 || (pos * 4) % 1 < 0.5);
        this.o[this.CV[t]] = v.cv; this.o[this.G[t]] = top || seq || v.pre > this.time ? 5 : 0;
      }
      const x = this.master * (st.set.po2 ? 1 : 0.5);
      this.o[this.P] = go && x - Math.floor(x) < 0.2 ? 2.6 : 0;
      this.go = go;
    }
    tick() {}
    // left light, right light: 0 off, 1 dim, 2 bright
    lights() {
      const T = this.T, fast = Math.floor(this.time * 12) % 2 ? 2 : 0;
      const L = this.held('oct') ? (this.st.act.t.some(t => t.tr || t.o) ? 2 : 1) : this.prog ? 2 : T.arp && T.ah.length ? 2 : 0;
      const R = this.saving || this.flash > this.time ? fast : this.go ? (this.bright > this.time ? 2 : (this.master / 4) % 1 < 0.22 ? 1 : 0) : 0;
      return [L, R];
    }
  }

  const UNITS = {
    400: E => ({ lfo: new Lfo(E, ''), seq: new Sequencer(E), noise: new Noise(E), rand: new Rand(E), env1: new Env(E, 'env1'), env2: new Env(E, 'env2'), sin: new FmOsc(E, 'sin'), saw: new FmOsc(E, 'saw'), sq: new Square(E, 'sq'),
      mix: new Mixer(E), flt: new Filter(E, 'flt'), vca1: new Vca(E, 'vca1'), vca2: new Vca(E, 'vca2'), spk: new Speaker(E, 'spk') }),
    170: E => ({ keys: new Keys(E, 'r.'), lfo: new Lfo(E, 'r.'), env: new Env(E, 'r.env'), sq: new Square(E, 'r.sq'), flt: new Filter(E, 'r.flt'), vca: new Vca(E, 'r.vca'), spk: new Speaker(E, 'r.spk') }),
    16: E => ({ keys: new Keys(E, 'k.') }),
  };

  class Engine {
    constructor(fs) {
      this.fs = fs; this.sr = fs * 2; this.dt = 1 / this.sr;
      this.o = new Float64Array(OUT.length); this.s = new Int16Array(IN.length).fill(-1);
      this.p = new Float64Array(KNOB.length);   // smoothed knob positions
      this.t = new Float64Array(KNOB.length);   // where the knobs really are
      this.gate = new Uint8Array(IN.length); this.n = 0; this.first = true; this.l = this.r = 0;
      this.unit = {}; this.on = {}; this.mods = []; this.keys = [];
      for (const u in UNITS) { this.unit[u] = UNITS[u](this); this.on[u] = false; }
      const fc = Math.min(19000, fs * 0.43);
      this.dec = [0, 1].map(() => [new Biquad('lp', fc, 0.541, this.sr), new Biquad('lp', fc, 1.307, this.sr)]);
      this.box = [new Biquad('hp', 210, 0.9, fs), new Biquad('pk', 1700, 1.1, fs, 5), new Biquad('lp', 6800, 0.8, fs)];
      this.listen = 'line'; this.amp = 0; this.kAmp = 1 - Math.exp(-1 / (0.012 * fs));
      this.probe = -1; this.ring = new Float32Array(2048); this.rp = 0;
      this.bLen = Math.round(fs * 3 / 200); this.bN = 0; this.bMin = 1e9; this.bMax = -1e9;
      this.slowMin = new Float32Array(200); this.slowMax = new Float32Array(200); this.sp = 0;
      this.mean = 0; this.kMean = 1 - Math.exp(-2 * Math.PI * 4 / fs); this.above = false; this.cross = 0; this.crossN = 0; this.rate = 0;
    }
    kb(u) { return this.unit[u].keys; }
    msg(m) {
      if (m.knobs) for (const k in m.knobs) { const i = KNOB.indexOf(k); if (i >= 0) this.t[i] = m.knobs[k]; }
      if (this.first && m.knobs) { this.p.set(this.t); this.first = false; }
      if (m.cables) { this.s.fill(-1); for (const [from, to] of m.cables) { const a = OUT.indexOf(from), b = IN.indexOf(to); if (a >= 0 && b >= 0) this.s[b] = a; } }
      if (m.keys) for (const u in m.keys) { this.kb(u).load(m.keys[u]); this.kb(u).epoch = m.epoch; }
      if (m.swap) for (const u in m.swap) { this.kb(u).swap(m.swap[u]); this.kb(u).epoch = m.epoch; }
      if (m.restart) { const q = this.unit[400].seq; q.idx = q.ph = 0; q.div = q.dir = 1; }
      if (m.power) {
        for (const u in m.power) {
          const on = !!m.power[u]; if (on === this.on[u]) continue;
          this.on[u] = on;
          if (on && this.kb(u)) { const k = this.kb(u); k.load(k.st); k.boot(m.boot || []); }
          for (const x of Object.values(this.unit[u])) for (const i of x.outs) this.o[i] = 0;
        }
        const on = Object.keys(UNITS).filter(u => this.on[u]);
        this.mods = on.flatMap(u => Object.values(this.unit[u]).filter(x => !(x instanceof Keys))); this.keys = on.map(u => this.kb(u)).filter(Boolean);
      }
      if (m.press) { const [u, b] = m.press; if (this.on[u]) this.kb(u).press(b); }
      if (m.release) { const [u, b] = m.release; if (this.on[u]) this.kb(u).release(b); }
      if (m.pitch) { const [u, t, k, v] = m.pitch; this.kb(u).st.act.t[t].kn[k] = v; }
      if (m.listen) this.listen = m.listen;
      if (m.probe !== undefined) {
        const i = OUT.indexOf(m.probe);
        if (i !== this.probe) { this.probe = i; this.slowMin.fill(0); this.slowMax.fill(0); this.bMin = 1e9; this.bMax = -1e9; this.bN = 0; }
      }
    }
    // True once each time the signal at input i rises past the 2 V threshold.
    rise(i, v) { const was = this.gate[i], now = was ? (v > 1 ? 1 : 0) : (v > HI ? 1 : 0); this.gate[i] = now; return now === 1 && !was; }
    tick() {
      const M = this.mods;
      if ((this.n++ & 15) === 0) {
        const p = this.p, t = this.t;
        for (let i = 0; i < p.length; i++) p[i] += (t[i] - p[i]) * 0.035;
        for (let i = 0; i < M.length; i++) M[i].slow();
        for (let i = 0; i < this.keys.length; i++) this.keys[i].beat(16 * this.dt);
      }
      this.l = this.r = 0;
      for (let i = 0; i < M.length; i++) M[i].tick();
    }
    process(L, R, n) {
      const [[a1, a2], [b1, b2]] = this.dec, [h, q, w] = this.box, to = this.mods.length || this.keys.length ? 1 : 0;
      for (let i = 0; i < n; i++) {
        this.tick(); a2.run(a1.run(this.l)); b2.run(b1.run(this.r));
        this.tick(); let l = a2.run(a1.run(this.l)), r = b2.run(b1.run(this.r));
        if (this.listen === 'box') l = r = 0.9 * w.run(q.run(h.run((l + r) / 2)));
        this.amp += (to - this.amp) * this.kAmp;
        L[i] = 0.8 * Math.tanh(l) * this.amp; R[i] = 0.8 * Math.tanh(r) * this.amp;
        // scope
        const x = this.probe < 0 ? 0 : this.o[this.probe];
        this.ring[this.rp] = x; this.rp = (this.rp + 1) & 2047;
        this.mean += (x - this.mean) * this.kMean;
        const up = this.above ? x > this.mean - 0.05 : x > this.mean + 0.05;
        if (up && !this.above) this.cross++;
        this.above = up;
        if (++this.crossN >= this.fs / 4) { this.rate = this.cross * 4; this.cross = this.crossN = 0; }
        if (x < this.bMin) this.bMin = x;
        if (x > this.bMax) this.bMax = x;
        if (++this.bN >= this.bLen) {
          this.slowMin[this.sp] = this.bMin; this.slowMax[this.sp] = this.bMax; this.sp = (this.sp + 1) % 200;
          this.bN = 0; this.bMin = 1e9; this.bMax = -1e9;
        }
      }
    }
    // What the panels need to draw: lights, the keyboards' state when it changed, and a trace of the probed signal.
    report() {
      const fast = this.rate > 40, q = this.unit[400].seq, m = { led: this.on[400] && q.idx === 0 && q.hi ? 1 : 0, fast, kb: {} };
      for (const u of ['16', '170']) if (this.on[u]) {
        const k = this.kb(u), r = m.kb[u] = { lights: k.lights(), run: k.st.run, prog: k.prog, trk: k.st.trk, slot: k.st.slot, epoch: k.epoch };
        if (k.dirty) { r.st = copy(k.st); k.dirty = false; }
        if (k.said) { r.say = k.said; k.said = null; }
      }
      if (fast) {
        const W = 480, at = i => this.ring[(this.rp + i) & 2047];
        let j = 0;
        for (let i = 1; i < 2048 - W; i++) if (at(i - 1) <= this.mean && at(i) > this.mean) { j = i; break; }
        m.wave = Float32Array.from({ length: W }, (_, i) => at(i + j));
      } else {
        m.lo = Float32Array.from({ length: 200 }, (_, i) => this.slowMin[(this.sp + i) % 200]);
        m.hi = Float32Array.from({ length: 200 }, (_, i) => this.slowMax[(this.sp + i) % 200]);
      }
      return m;
    }
  }
  return { Engine, OUT, IN, KNOB, law, newKeys, cleanKeys, newTrack, scaleKnobs, KNOB_SEMIS, SCALE_NAME, TRACK, inScale };
}

// Runs inside the audio thread.
function registerSynth() {
  const { Engine } = engineFactory();
  registerProcessor('modular-trio', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.e = new Engine(sampleRate); this.b = 0;
      this.port.onmessage = m => this.e.msg(m.data);
    }
    process(_, [out]) {
      this.e.process(out[0], out[1] || out[0], out[0].length);
      if (++this.b % 12 === 0) this.port.postMessage(this.e.report());
      return true;
    }
  });
}
if (typeof registerProcessor === 'function') registerSynth();
if (typeof module !== 'undefined') module.exports = engineFactory;
