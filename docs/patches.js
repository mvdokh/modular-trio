/* Which signal each output jack carries. Several jacks can be copies of one signal. */
const JACK_SIGNAL = {
  'sq.o1': 'sq', 'sq.o2': 'sq', 'sq.o3': 'sq', 'saw.o1': 'saw', 'saw.o2': 'saw', 'saw.o3': 'saw', 'sin.o1': 'sin', 'sin.o2': 'sin', 'sin.o3': 'sin',
  'mix.out': 'mix', 'lfo.s1': 'lfoS', 'lfo.s2': 'lfoS', 'lfo.t1': 'lfoT', 'lfo.t2': 'lfoT', 'flt.o1': 'flt', 'flt.o2': 'flt', 'flt.o3': 'flt',
  'env1.o1': 'env1', 'env1.o2': 'env1', 'env2.o1': 'env2', 'env2.o2': 'env2', 'vca1.o1': 'vca1', 'vca1.o2': 'vca1', 'vca2.o1': 'vca2', 'vca2.o2': 'vca2',
  'seq.clock': 'clk', 'seq.po': 'po', 'seq.o1': 'seq', 'seq.o2': 'seq', 'seq.o3': 'seq', 'noi.w1': 'white', 'noi.w2': 'white', 'noi.s1': 'sawn', 'noi.s2': 'sawn',
  'spk.out': 'spk', 'rnd.o1': 'rnd', 'rnd.o2': 'rnd',
  // the 170
  'r.lfo.s1': 'r.lfoS', 'r.lfo.s2': 'r.lfoS', 'r.lfo.t1': 'r.lfoT', 'r.lfo.t2': 'r.lfoT', 'r.sq.o1': 'r.sq', 'r.sq.o2': 'r.sq', 'r.sq.o3': 'r.sq', 'r.flt.o1': 'r.flt', 'r.flt.o2': 'r.flt', 'r.flt.o3': 'r.flt',
  'r.env.o1': 'r.env', 'r.env.o2': 'r.env', 'r.vca.o1': 'r.vca', 'r.vca.o2': 'r.vca', 'r.spk.out': 'r.spk',
};
// the keyboard jacks, on the 170 (r.) and the 16 (k.)
for (const u of ['r.', 'k.']) for (const [jack, signal] of [['cv1', 'cv1'], ['cv2', 'cv2'], ['cv3', 'cv3'], ['gt1', 'gt1'], ['gt2', 'gt2'], ['gt3', 'gt3'], ['kg1', 'gtk'], ['kg2', 'gtk'], ['kg3', 'gtk'], ['kc1', 'cvk'], ['kc2', 'cvk'], ['kc3', 'cvk'], ['po', 'po']]) JACK_SIGNAL[u + jack] = u + signal;
/* Knob positions before anything is touched (0 = fully left, 1 = fully right). */
const KNOB_REST = {
  'sq.cl': 0, 'sq.pl': 0, 'sq.tune': 0.5, 'saw.cl': 0, 'saw.fl': 0, 'saw.tune': 0.5, 'sin.cl': 0, 'sin.fl': 0, 'sin.tune': 0.5,
  'mix.k1': 0.7, 'mix.k2': 0.7, 'mix.k3': 0.7, 'mix.m': 0.8, 'lfo.rate': 0.3, 'flt.ll': 0, 'flt.res': 0.2, 'flt.lr': 0, 'flt.freq': 0.7,
  'env1.a': 0.05, 'env1.d': 0.55, 'env1.s': 0.4, 'env1.r': 0.5, 'env2.a': 0.05, 'env2.d': 0.55, 'env2.s': 0.4, 'env2.r': 0.5,
  'vca1.gain': 0.8, 'vca1.level': 0.8, 'vca2.gain': 0.8, 'vca2.level': 0.8, 'seq.tempo': 0.35, 'spk.vol': 0.6, 'rnd.level': 0.7, 'rnd.rate': 0.5,
};
for (let i = 1; i <= 16; i++) KNOB_REST['seq.s' + i] = 0;
Object.assign(KNOB_REST, { 'r.sq.cl': 0, 'r.sq.pl': 0, 'r.sq.tune': 0.4, 'r.lfo.rate': 0.3, 'r.flt.ll': 0, 'r.flt.res': 0.2, 'r.flt.lr': 0, 'r.flt.freq': 0.7,
  'r.env.a': 0.05, 'r.env.d': 0.55, 'r.env.s': 0.4, 'r.env.r': 0.5, 'r.vca.gain': 0.8, 'r.vca.level': 0.8, 'r.spk.vol': 0.6, 'r.tempo': 1 / 3, 'k.tempo': 1 / 3 });

/* Step knobs from a list of semitones: at 1 V per octave one semitone is 1/66 of the knob's 5.5 V. 'max' ends the sequence. */
const steps = (...n) => Object.fromEntries(n.map((s, i) => ['seq.s' + (i + 1), s === 'max' ? 1 : s / 66]));
/* Oscillator tune position for a frequency in Hz. */
const hz = f => Math.log2(f / 4) / 10;

/* A keyboard track from text: key numbers 1 to 16, '.' for a rest, ':n' for a length in ticks (4 to a step). */
const track = (text, more = {}) => { const s = text.split(/\s+/).map(x => { if (x === '.') return null; const [k, len] = x.split(':'); return [k - 1, 0, +(len || 3)]; }); return { s, L: s.length, ...more }; };
const tempo = bpm => (bpm - 30) / 270;

/* u: the units a patch uses. k: knobs. c: cables. kb: what is programmed into the keyboards of the 170 and the 16. */
const PATCHES = [
  { name: 'Whole desk', group: 'All three together', u: ['16', '170', '400'],
    note: 'The 16 plays the 400 and clocks its sequencer. The 400 clocks the 170, which plays the bass.',
    k: { 'k.tempo': tempo(104), 'saw.tune': hz(65.4), 'flt.freq': 0.42, 'flt.res': 0.5, 'flt.ll': 0.3, 'env1.a': 0.1, 'env1.d': 0.6, 'env1.s': 0.35, 'env1.r': 0.62, 'vca1.gain': 1, 'vca1.level': 0.9,
      'sin.tune': hz(44), 'sin.cl': 0.45, 'env2.a': 0, 'env2.d': 0.42, 'env2.s': 0, 'env2.r': 0.42, 'vca2.gain': 1, 'vca2.level': 1, 'mix.k1': 0.6, 'mix.k2': 1, 'mix.m': 1, 'spk.vol': 0.62, ...steps(0, 12, 30, 12, 0, 24, 40, 18),
      'r.tempo': 1, 'r.sq.tune': hz(32.7), 'r.sq.pl': 0.15, 'r.flt.freq': 0.5, 'r.flt.res': 0.45, 'r.env.a': 0, 'r.env.d': 0.5, 'r.env.s': 0.3, 'r.env.r': 0.4, 'r.vca.gain': 1, 'r.vca.level': 0.9, 'r.spk.vol': 0.55 },
    c: [['k.cv1', 'saw.key'], ['k.gt1', 'env1.trig'], ['saw.o2', 'flt.in'], ['flt.o3', 'vca1.in'], ['env1.o2', 'vca1.control'], ['vca1.o2', 'mix.1'], ['k.gt2', 'env2.trig'], ['env2.o1', 'sin.control'], ['env2.o2', 'vca2.control'], ['sin.o3', 'vca2.in'],
      ['vca2.o2', 'mix.2'], ['mix.out', 'spk.left'], ['k.po', 'seq.clkin'], ['seq.o1', 'flt.cl'], ['seq.clock', 'r.clock'], ['r.cv1', 'r.sq.key'], ['r.gt1', 'r.env.trig'], ['r.sq.o2', 'r.flt.in'], ['r.flt.o3', 'r.vca.in'], ['r.env.o2', 'r.vca.control'], ['r.vca.o1', 'r.spk.left']],
    kb: { 16: { run: 1, act: { t: [track('13 . 10 . 12 10 . 8 . . 10 . 9 . 8 . 11 . 10 . 8 . 6 . . 8 . 9 . 10 . .'), track('1 . . . 1 . . . 1 . . . 1 . . 1')] } }, 170: { run: 1, act: { t: [track('6 . 6 6 . 6 8 . 4 . 4 4 . 4 5 .', { o: -1 })] } } } },
  { name: 'Play the 400 from the 16', group: 'All three together', u: ['16', '400'],
    note: 'Track TK plays two oscillators. Use the keys, or your computer keyboard: A to K and Q to I.',
    k: { 'saw.tune': hz(65.4), 'sq.tune': hz(65.7), 'sq.pl': 0.12, 'mix.k1': 0.6, 'mix.k2': 0.55, 'mix.m': 0.9, 'flt.freq': 0.45, 'flt.res': 0.4, 'flt.ll': 0.4, 'env1.a': 0.25, 'env1.d': 0.6, 'env1.s': 0.5, 'env1.r': 0.62, 'vca1.gain': 1, 'vca1.level': 1, 'lfo.rate': 0.18, 'flt.lr': 0.1 },
    c: [['k.kc1', 'saw.key'], ['k.kc2', 'sq.key'], ['k.kg1', 'env1.trig'], ['saw.o1', 'mix.1'], ['sq.o1', 'mix.2'], ['mix.out', 'flt.in'], ['flt.o3', 'vca1.in'], ['env1.o1', 'flt.cl'], ['env1.o2', 'vca1.control'], ['lfo.t1', 'flt.cr'], ['vca1.o1', 'spk.left']],
    kb: { 16: { trk: 3 } } },
  { name: 'Duet', group: 'All three together', u: ['16', '170'],
    note: 'The 16 clocks the 170 and pushes its filter around, in patterns of different lengths.',
    k: { 'k.tempo': tempo(112), 'r.tempo': 1, 'r.sq.tune': hz(65.4), 'r.sq.pl': 0.1, 'r.flt.freq': 0.3, 'r.flt.res': 0.68, 'r.flt.lr': 0.55, 'r.env.a': 0, 'r.env.d': 0.52, 'r.env.s': 0.2, 'r.env.r': 0.45, 'r.vca.gain': 1, 'r.vca.level': 1 },
    c: [['k.gt1', 'r.clock'], ['k.cv2', 'r.flt.cr'], ['r.cv1', 'r.sq.key'], ['r.gt1', 'r.env.trig'], ['r.sq.o2', 'r.flt.in'], ['r.flt.o3', 'r.vca.in'], ['r.env.o2', 'r.vca.control'], ['r.vca.o1', 'r.spk.left']],
    kb: { 16: { run: 1, act: { t: [track('1:2 1:2 1:2 1:2'), track('1 8 4 12 6')] } }, 170: { run: 1, act: { t: [track('1 . 3 5 . 8 5 3 6 . 5 .')] } } } },
  { name: 'Simple mono synth', group: 'The 170, from the manual', u: ['170'],
    note: 'Square into filter, vca and speaker. Track 1 of the keyboard plays the notes.',
    k: { 'r.sq.tune': hz(65.4), 'r.flt.freq': 0.72, 'r.flt.res': 0.3, 'r.env.a': 0, 'r.env.d': 0.5, 'r.env.s': 0.3, 'r.env.r': 0.42, 'r.vca.gain': 1, 'r.vca.level': 0.9, 'r.tempo': tempo(110) },
    c: [['r.sq.o2', 'r.flt.in'], ['r.flt.o3', 'r.vca.in'], ['r.vca.o1', 'r.spk.left'], ['r.env.o2', 'r.vca.control'], ['r.cv1', 'r.sq.key'], ['r.gt1', 'r.env.trig']],
    kb: { 170: { run: 1, act: { t: [track('1 . 5 3 8 . 5 6 4 . 8 6 5 . 3 2')] } } } },
  { name: 'Fm filter', group: 'The 170, from the manual', u: ['170'],
    note: 'The lfo at audio rate growls through the filter while track 2 steps it through four settings.',
    k: { 'r.sq.tune': hz(65.4), 'r.flt.freq': 0.32, 'r.flt.res': 0.55, 'r.flt.ll': 0.22, 'r.flt.lr': 0.6, 'r.lfo.rate': 0.72, 'r.env.a': 0, 'r.env.d': 0.55, 'r.env.s': 0.35, 'r.env.r': 0.42, 'r.vca.gain': 1, 'r.vca.level': 1, 'r.tempo': tempo(104) },
    c: [['r.sq.o2', 'r.flt.in'], ['r.flt.o3', 'r.vca.in'], ['r.vca.o1', 'r.spk.left'], ['r.env.o2', 'r.vca.control'], ['r.cv1', 'r.sq.key'], ['r.gt1', 'r.env.trig'], ['r.lfo.t2', 'r.flt.cl'], ['r.cv2', 'r.flt.cr']],
    kb: { 170: { run: 1, act: { t: [track('1 . 1 3 . 1 5 . 1 . 1 8 . 7 5 3'), { ...track('1 2 3 4'), kn: [4, 21, 11, 26, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }] } } } },
  { name: 'Lfo on pitch', group: 'The 170, from the manual', u: ['170'], note: 'Turn the lfo rate up slowly until the wobble becomes a tone of its own.',
    k: { 'r.sq.tune': hz(110), 'r.sq.cl': 0.4, 'r.lfo.rate': 0.22, 'r.spk.vol': 0.5 }, c: [['r.sq.o1', 'r.spk.right'], ['r.lfo.t1', 'r.sq.control']] },
  { name: 'Arpeggio', group: 'The 170, more', u: ['170'], note: 'Four held notes, moved around by the track pattern. Hold arp and press 1 to 16 for other arp patterns.',
    k: { 'r.sq.tune': hz(65.4), 'r.sq.pl': 0.3, 'r.lfo.rate': 0.14, 'r.flt.freq': 0.45, 'r.flt.res': 0.45, 'r.flt.ll': 0.3, 'r.flt.lr': 0.35, 'r.env.a': 0, 'r.env.d': 0.5, 'r.env.s': 0.1, 'r.env.r': 0.55, 'r.vca.gain': 1, 'r.vca.level': 1, 'r.tempo': tempo(120) },
    c: [['r.sq.o2', 'r.flt.in'], ['r.flt.o3', 'r.vca.in'], ['r.vca.o1', 'r.spk.left'], ['r.env.o2', 'r.vca.control'], ['r.env.o1', 'r.flt.cr'], ['r.cv1', 'r.sq.key'], ['r.gt1', 'r.env.trig'], ['r.lfo.t1', 'r.flt.cl']],
    kb: { 170: { run: 1, act: { t: [{ ...track('1 1 4 5'), arp: 1, at: 10, ah: [[0, 0], [2, 0], [4, 0], [8, 0]] }] } } } },
  { name: 'Simple mono synth', group: 'The 400, from the manual', u: ['400'],
    note: 'Saw into filter, vca and speaker. The clock triggers the envelope, the sequencer plays the notes.',
    k: { 'saw.tune': hz(110), 'flt.freq': 0.72, 'flt.res': 0.35, 'vca1.gain': 1, 'vca1.level': 0.9, 'env1.a': 0, 'env1.d': 0.5, 'env1.s': 0.25, 'env1.r': 0.45, 'seq.tempo': 0.42,
      ...steps(0, 0, 12, 7, 3, 10, 12, 15, 0, 0, 12, 7, 5, 10, 8, 3) },
    c: [['saw.o2', 'flt.in'], ['flt.o3', 'vca1.in'], ['vca1.o1', 'spk.left'], ['env1.o2', 'vca1.control'], ['seq.clock', 'env1.trig'], ['seq.o1', 'saw.key']] },
  { name: 'Talking filter', group: 'The 400, from the manual', u: ['400'],
    note: 'Saw noise through rand picks a new filter vowel every other step.',
    k: { 'sq.tune': hz(73.4), 'flt.freq': 0.36, 'flt.res': 0.72, 'flt.ll': 1, 'rnd.level': 0.72, 'seq.tempo': 0.5, 'spk.vol': 0.66,
      ...steps(0, 0, 3, 3, 0, 0, 7, 5, 0, 0, 3, 3, 10, 10, 7, 5) },
    c: [['sq.o2', 'flt.in'], ['flt.o3', 'spk.right'], ['noi.s2', 'rnd.in'], ['rnd.o2', 'flt.cl'], ['seq.o1', 'sq.key'], ['seq.po', 'rnd.clock']] },
  { name: 'Lfo on pitch', group: 'The 400, from the manual', u: ['400'],
    note: 'Turn the lfo rate up slowly until the wobble becomes a tone of its own.',
    k: { 'sq.tune': hz(110), 'sq.cl': 0.4, 'lfo.rate': 0.22, 'spk.vol': 0.5 },
    c: [['sq.o1', 'spk.right'], ['lfo.t1', 'sq.control']] },
  { name: 'Acid line', group: 'The 400, more', u: ['400'],
    note: 'One envelope opens both the vca and the filter. Sweep the filter frequency and resonance.',
    k: { 'saw.tune': hz(55), 'flt.freq': 0.36, 'flt.res': 0.8, 'flt.ll': 0.62, 'env1.a': 0, 'env1.d': 0.46, 'env1.s': 0, 'env1.r': 0.4, 'vca1.gain': 1, 'vca1.level': 1, 'seq.tempo': 0.56, 'spk.vol': 0.68,
      ...steps(0, 12, 0, 3, 0, 15, 12, 0, 10, 0, 12, 0, 3, 5, 'max') },
    c: [['saw.o1', 'flt.in'], ['flt.o3', 'vca1.in'], ['vca1.o1', 'spk.left'], ['env1.o2', 'vca1.control'], ['env1.o1', 'flt.cl'], ['seq.clock', 'env1.trig'], ['seq.o1', 'saw.key']] },
  { name: 'Three oscillator drone', group: 'The 400, more', u: ['400'],
    note: 'All three oscillators into the mixer, with the lfo moving the pulse width and the filter.',
    k: { 'sq.tune': hz(55), 'saw.tune': hz(55.3), 'sin.tune': hz(110), 'sq.pl': 0.38, 'mix.k1': 0.6, 'mix.k2': 0.6, 'mix.k3': 0.45, 'mix.m': 0.8, 'lfo.rate': 0.1, 'flt.freq': 0.5, 'flt.res': 0.5, 'flt.ll': 0.45, 'spk.vol': 0.62 },
    c: [['sq.o1', 'mix.1'], ['saw.o1', 'mix.2'], ['sin.o1', 'mix.3'], ['mix.out', 'flt.in'], ['flt.o2', 'spk.left'], ['lfo.t1', 'flt.cl'], ['lfo.t2', 'sq.pwm']] },
  { name: 'Fm bells', group: 'The 400, more', u: ['400'],
    note: 'The square modulates the sine. Try the sine fm level and the square tune.',
    k: { 'sin.tune': hz(220), 'sin.fl': 0.4, 'sq.tune': hz(311), 'env1.a': 0, 'env1.d': 0.74, 'env1.s': 0, 'env1.r': 0.78, 'env2.a': 0, 'env2.d': 0.62, 'env2.s': 0, 'env2.r': 0.62, 'vca1.gain': 1, 'vca1.level': 0.9, 'vca2.gain': 1, 'vca2.level': 1, 'seq.tempo': 0.42, 'lfo.rate': 0.42, 'spk.vol': 0.68,
      ...steps(0, 7, 12, 14, 3, 10, 15, 19, 5, 12, 17, 'max') },
    c: [['sin.o1', 'vca1.in'], ['vca1.o1', 'spk.left'], ['env1.o1', 'vca1.control'], ['seq.po', 'env1.trig'], ['seq.o1', 'sin.key'], ['seq.o2', 'sq.key'], ['sq.o1', 'vca2.in'], ['vca2.o1', 'sin.fm'], ['env2.o1', 'vca2.control'], ['seq.clock', 'env2.trig']] },
  { name: 'Kick and hat', group: 'The 400, more', u: ['400'],
    note: 'A sine with a falling pitch makes the kick, white noise makes the hat.',
    k: { 'sin.tune': hz(42), 'sin.cl': 0.5, 'env1.a': 0, 'env1.d': 0.38, 'env1.s': 0, 'env1.r': 0.4, 'env2.a': 0, 'env2.d': 0.3, 'env2.s': 0, 'env2.r': 0.3, 'vca1.gain': 1, 'vca1.level': 1, 'vca2.gain': 0.8, 'vca2.level': 0.6, 'mix.k1': 1, 'mix.k2': 0.5, 'mix.m': 1, 'seq.tempo': 0.5, 'spk.vol': 0.72 },
    c: [['seq.po', 'env1.trig'], ['env1.o1', 'sin.control'], ['env1.o2', 'vca1.control'], ['sin.o1', 'vca1.in'], ['vca1.o1', 'mix.1'], ['seq.clock', 'env2.trig'], ['env2.o1', 'vca2.control'], ['noi.w1', 'vca2.in'], ['vca2.o1', 'mix.2'], ['mix.out', 'spk.left']] },
  { name: 'Lfo runs the sequencer', group: 'The 400, more', u: ['400'],
    note: 'The lfo square is the clock, and random voltages reverse the direction.',
    k: { 'lfo.rate': 0.46, 'saw.tune': hz(110), 'sq.tune': hz(110.6), 'mix.k1': 0.6, 'mix.k2': 0.6, 'mix.m': 0.8, 'flt.freq': 0.5, 'flt.res': 0.55, 'flt.ll': 0.45, 'env1.a': 0, 'env1.d': 0.55, 'env1.s': 0.1, 'env1.r': 0.5, 'rnd.rate': 0.35, 'rnd.level': 0.75, 'vca1.gain': 1, 'vca1.level': 1, 'spk.vol': 0.66,
      ...steps(0, 3, 7, 10, 12, 15, 19, 22, 'max') },
    c: [['lfo.s1', 'seq.clkin'], ['lfo.s2', 'env1.trig'], ['seq.o1', 'saw.key'], ['seq.o2', 'sq.key'], ['saw.o1', 'mix.1'], ['sq.o1', 'mix.2'], ['mix.out', 'flt.in'], ['flt.o3', 'vca1.in'], ['vca1.o1', 'spk.left'], ['env1.o2', 'vca1.control'], ['env1.o1', 'flt.cl'], ['noi.s1', 'rnd.in'], ['rnd.o1', 'seq.dir']] },
];
if (typeof module !== 'undefined') module.exports = { JACK_SIGNAL, KNOB_REST, PATCHES };
