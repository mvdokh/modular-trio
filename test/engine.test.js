// Checks the sound engine by measurement. Run: node test/engine.test.js
const dir=require('path').join(__dirname,'../docs'); const F=require(dir+'/engine.js'), {JACK_SIGNAL:J,KNOB_REST:K,PATCHES:P}=require(dir+'/patches.js');
const {Engine,IN,KNOB,OUT,law}=F(); const fs=48000; let bad=0; const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m); if(!c)bad++;};
const mk=(k,c,u,kb={})=>{const e=new Engine(fs);e.msg({knobs:{...K,...k},cables:c.map(([a,b])=>[J[a],b]),keys:kb,power:Object.fromEntries((u||['400']).map(x=>[x,true])),listen:'line'});return e;};
const run=(e,s)=>{const n=Math.round(s*fs),L=new Float32Array(n),R=new Float32Array(n);e.process(L,R,n);return L;};
const freq=(L,a=0)=>{let c=0,f,l;for(let i=a+1;i<L.length;i++)if(L[i-1]<=0&&L[i]>0){const t=i-L[i]/(L[i]-L[i-1]);if(f===undefined)f=t;l=t;c++;}return (c-1)/((l-f)/fs);};
ok(KNOB.every(k=>k in K)&&Object.keys(K).every(k=>KNOB.includes(k)),'every knob has a rest value');
for(const p of P){const used=new Set();for(const [a,b] of p.c){if(!(a in J))ok(0,p.name+' bad out '+a);if(!IN.includes(b))ok(0,p.name+' bad in '+b);if(used.has(a)||used.has(b))ok(0,p.name+' jack twice '+a+' '+b);used.add(a);used.add(b);}
 for(const k in p.k)if(!KNOB.includes(k))ok(0,p.name+' knob '+k);
 const t=Date.now(),e=mk(p.k,p.c,p.u,p.kb);if(p.name.startsWith('Play'))e.msg({press:['16',4]});const L=run(e,8),ms=Date.now()-t;let pk=0,sq=0,nan=0;for(const x of L){if(!isFinite(x))nan++;pk=Math.max(pk,Math.abs(x));sq+=x*x;}
 ok(!nan&&pk>.08&&pk<.8,`${p.name}: peak ${pk.toFixed(2)} rms ${Math.sqrt(sq/L.length).toFixed(3)} cpu ${(ms/80).toFixed(1)}% cables ${p.c.length}`);}
// pitch: 1 V/oct
for(const [o,n] of [['sq','sq.o1'],['saw','saw.o1'],['sin','sin.o1']]){const base=freq(run(mk({[o+'.tune']:Math.log2(110/4)/10},[[n,'spk.left']]),1),4800);
 const up=freq(run(mk({[o+'.tune']:Math.log2(110/4)/10,'seq.s1':12/66},[[n,'spk.left'],['seq.o1',o+'.key'],['lfo.s1','seq.clkin']].slice(0,2)),.1),2400);
 ok(Math.abs(base-110)<.6,`${o} at 110 Hz: ${base.toFixed(2)}`);
 const e=mk({[o+'.tune']:Math.log2(110/4)/10,...Object.fromEntries(Array.from({length:16},(_,i)=>['seq.s'+(i+1),12/66]))},[[n,'spk.left'],['seq.o1',o+'.key']]);const f=freq(run(e,1),4800);ok(Math.abs(f-220)<1.2,`${o} +1 V: ${f.toFixed(2)}`);}
// pwm vanish
const rms=L=>Math.sqrt(L.slice(9600).reduce((a,x)=>a+x*x,0)/(L.length-9600));
ok(rms(run(mk({'sq.pl':.3},[['sq.o1','spk.left']]),1))>.05,'square audible at pwm 30%');ok(rms(run(mk({'sq.pl':.6},[['sq.o1','spk.left']]),2).slice(48000))<.003,'square silent past the middle');
// filter self oscillation, silent when low
ok(rms(run(mk({'flt.res':1,'flt.freq':.5},[['flt.o1','spk.left']]),3))>.05,'filter self-oscillates at full resonance: '+freq(run(mk({'flt.res':1,'flt.freq':.5},[['flt.o1','spk.left']]),3),96000).toFixed(0)+' Hz, cutoff '+law.cutoff(.5).toFixed(0));
ok(rms(run(mk({'flt.res':.6,'flt.freq':.5},[['flt.o1','spk.left']]),3))<.002,'filter quiet at 60% resonance');
// slope
const g=f=>rms(run(mk({'sin.tune':Math.log2(f/4)/10,'flt.res':0,'flt.freq':Math.log2(500/25)/8.3},[['sin.o1','flt.in'],['flt.o1','spk.left']]),1));const db=20*Math.log10(g(2000)/g(4000));ok(db>20&&db<27,'filter slope '+db.toFixed(1)+' dB/oct');
// sequencer
const seqLog=(k,c,s,ev)=>{const e=mk(k,c),out=[];let last=-1;for(let i=0;i<s*fs*2;i++){e.tick();if(e.unit[400].seq.idx!==last){out.push(e.unit[400].seq.idx+1);last=e.unit[400].seq.idx;}}return out;};
ok(seqLog({'seq.tempo':.6},[],2).slice(0,18).join()===[...Array(16).keys()].map(i=>i+1).concat(1,2).join(),'16 steps forward');
ok(seqLog({'seq.tempo':.6,'seq.s6':1},[],2).slice(0,7).join()==='1,2,3,4,5,1,2','step 6 at max gives 5 steps');
{const e=mk({'seq.tempo':.6},[]);e.unit[400].seq.dir=-1;const o=[];let l=-1;for(let i=0;i<fs;i++){e.tick();if(e.unit[400].seq.idx!==l){o.push(e.unit[400].seq.idx+1);l=e.unit[400].seq.idx;}}ok(o.slice(0,4).join()==='1,16,15,14','reverse '+o.slice(0,4));}
{let r=[];for(const d of [1,2,3,4]){const e=mk({'seq.tempo':0,'lfo.rate':.6},[['lfo.s1','seq.d'+d]]);e.unit[400].lfo.ph=.6;const o=new Set();for(let i=0;i<9000;i++){e.tick();o.add(e.unit[400].seq.idx+1);}r.push([...o].join('>'));}ok(r.join(' ')==='1>2 1>3 1>5 1>9','D1-D4 jump: '+r.join(' '));}
{const e=mk({'seq.tempo':.5},[['seq.clock','env1.trig'],['seq.po','env2.trig']]);let a=0,b=0,s=0,pi=0;const g=[0,0];for(let i=0;i<fs*8;i++){e.tick();if(e.unit[400].seq.idx!==pi){s++;pi=e.unit[400].seq.idx;}if(e.unit[400].env1.g&&!g[0])a++;if(e.unit[400].env2.g&&!g[1])b++;g[0]=e.unit[400].env1.g;g[1]=e.unit[400].env2.g;}ok(Math.abs(a-s)<=1&&Math.abs(b-s/2)<=1,`steps ${s}, clock trigs ${a}, po trigs ${b}`);}
{const e=mk({'rnd.rate':.5},[]);run(e,1);ok(e.o[OUT.indexOf('rnd')]===0,'rand is silent with nothing to sample');}

// ---- the 16
const kb=(k={},c=[],u=['16'],st={})=>{const e=mk(k,c,u,{16:st});e.K=e.unit[16].keys;return e;};
const go=(e,s)=>{for(let i=0;i<s*fs*2;i++)e.tick();};
const tap=(e,...b)=>{for(const x of b){e.msg({press:['16',x]});go(e,.01);e.msg({release:['16',x]});go(e,.01);}};
const combo=(e,mods,...b)=>{for(const m of mods)e.msg({press:['16',m]});tap(e,...b);for(const m of mods)e.msg({release:['16',m]});go(e,.005);};
const o=(e,n)=>e.o[OUT.indexOf('k.'+n)];
const eq=(a,b,m)=>ok(JSON.stringify(a)===JSON.stringify(b),m+': '+JSON.stringify(a));
const near=(a,b,m)=>ok(Math.abs(a-b)<.002,m+': '+a.toFixed(3)+' V');
{const e=kb();e.msg({press:['16',0]});go(e,.01);near(o(e,'cv1'),2,'key 1 on T1');ok(o(e,'gt1')===5&&o(e,'gt2')===0,'gate 1 high while held');e.msg({release:['16',0]});go(e,.01);ok(o(e,'gt1')===0,'gate low on release');
 e.msg({press:['16','+']});e.msg({press:['16',4]});go(e,.01);near(o(e,'cv1'),2+8/12,'+ and key 5 is a semitone up');e.msg({release:['16',4]});e.msg({release:['16','+']});
 combo(e,['oct'],'+');e.msg({press:['16',7]});go(e,.01);near(o(e,'cv1'),4,'octave up, key 8');e.msg({release:['16',7]});combo(e,['oct'],'clear');ok(e.K.T.o===0,'oct + clear resets');
 combo(e,['oct','trk'],3);ok(e.K.st.act.t.every(t=>t.tr===3),'oct + trk + 4 transposes all');combo(e,['oct','trk'],'clear');ok(e.K.st.act.t.every(t=>t.tr===0),'oct + trk + clear resets all');
 combo(e,['trk'],3);ok(e.K.st.trk===3,'trk + 4 selects TK');combo(e,['trk'],14);e.msg({press:['16',1]});go(e,.01);near(o(e,'cvk'),2+1/12,'TK chromatic key 2');e.msg({release:['16',1]});
 combo(e,['trk'],0,0);ok(e.K.st.trk===0&&e.K.T.mute===1,'trk + 1 + 1 mutes T1');combo(e,['trk'],0,0);ok(e.K.T.mute===0,'and unmutes');
 combo(e,['trk'],15);eq(e.K.T.kn.slice(0,8),[0,1,4,5,7,8,11,12],'arabic scale sets the knobs');combo(e,['trk'],12);
 combo(e,['trk'],'+','+');ok(e.K.T.sw===2,'trk and + adds swing');combo(e,['trk'],11);ok(e.K.T.fx===4,'trk + FX4 is glide');combo(e,['trk'],11);ok(e.K.T.fx===0,'again turns it off');}
{const e=kb();tap(e,'program');ok(e.K.prog&&e.K.lights()[0]===2,'program mode, left light on');tap(e,0,2,'clear',4);eq(e.K.T.s,[[0,0,3],[2,0,3],null,[4,0,3]],'step programming');ok(e.K.T.L===4,'length 4');
 tap(e,'-','-');ok(e.K.pc===2,'- steps back');tap(e,6);eq(e.K.T.s[2],[6,0,3],'replaces that step');combo(e,['hold'],7);ok(e.K.T.s[2][2]===8,'hold + 8 sets 8 ticks');combo(e,['hold'],'-');ok(e.K.T.s[2][2]===7,'hold and - gives 7');
 combo(e,['program'],2,1);ok(e.K.T.L===32,'program + 3 + 2 sets 32 steps');combo(e,['program'],3,9);ok(e.K.T.L===40,'10 counts as zero: 40');combo(e,['program'],3);ok(e.K.T.L===4,'program + 4');combo(e,['program'],'+');ok(e.K.T.L===5,'program and + adds one');ok(e.K.prog,'combos do not leave program mode');
 combo(e,['program'],'clear');ok(e.K.T.L===0,'program + clear empties it');tap(e,'program');ok(!e.K.prog,'program again leaves');}
const S1=(s,more={})=>({act:{t:[{s:s.map(k=>k===null?null:[k,0,3]),L:s.length,...more}]},run:1});
const notes=(e,s,cv='cv1',g='gt1')=>{const r=[];let was=0;for(let i=0;i<s*fs*2;i++){e.tick();const x=o(e,g)>2;if(x&&!was)r.push([+(i/fs/2).toFixed(3),Math.round((o(e,cv)-2)*12)]);was=x;}return r;};
{const T120={'k.tempo':(120-30)/270};let n=notes(kb(T120,[],['16'],S1([0,2,4,null])),1.01);eq(n.map(x=>x[1]),[0,4,7,0,4,7,0],'plays the pattern and loops');ok(Math.abs(n[1][0]-n[0][0]-.125)<.002,'120 bpm is 0.125 s a step');
 n=notes(kb(T120,[],['16'],S1([0,2,4,5],{m:3})),.49);ok(n.length===8,'x2 speed: '+n.length+' notes in 4 steps');
 n=notes(kb(T120,[],['16'],S1([0,2,4,5],{sw:12})),.49);ok(Math.abs(n[1][0]-.1875)<.002&&Math.abs(n[2][0]-.25)<.002,'75% swing: '+n.map(x=>x[0]));
 n=notes(kb(T120,[],['16'],S1([0,2,4,5],{fx:2})),.12);ok(n.length===3,'chop repeats the gate: '+n.length);
 n=notes(kb(T120,[],['16'],S1([0,2,4,5],{fx:3})),.49);ok(n.length===1,'legato keeps the gate up');
 n=notes(kb(T120,[],['16'],{run:1,act:{t:[{s:[[0,0,3],[4,0,3]],L:2,arp:1,at:0,ah:[[0,0],[2,0],[4,0]]}]}}),1.49);eq(n.map(x=>x[1]).slice(0,9),[0,4,7,7,11,14,0,4,7],'arp transposed by the pattern');
 n=notes(kb(T120,[],['16'],{act:{t:[{arp:1,at:1,ah:[[0,0],[2,0],[4,0]]}]}}),.49);eq(n.map(x=>x[1]),[7,4,0,7],'arp runs with the sequencer stopped, down');
 for(let a=0;a<16;a++){const m=notes(kb(T120,[],['16'],{run:1,act:{t:[{arp:1,at:a,ah:[[0,0],[2,0],[4,0]]}]}}),2);if(m.length<(a===15?4:8))ok(0,'arp '+(a+1)+' plays '+m.length);}ok(1,'all 16 arp patterns play');
 const e=kb(T120,[],['16'],{run:1,act:{t:[{s:[],L:3},{s:[[0,0,3]],L:4}]}});ok(notes(e,.99,'cv2','gt2').length===2,'tracks have their own lengths');}
{const T={'k.tempo':(120-30)/270},e=kb(T,[],['16'],{run:1,act:{t:[{L:8}]}});tap(e,'program');go(e,.125*2-.04+.02-.04);e.msg({press:['16',3]});go(e,.125*2);e.msg({release:['16',3]});go(e,.05);const s=e.K.T.s;const at=s.findIndex(Boolean);ok(at===2&&s[at][0]===3&&s[at][2]===7,'live recording lands on the nearest step, 2 steps long: '+JSON.stringify(s));}
{const e=kb({},[],['16'],S1([0,2]));e.K.stop();e.msg({press:['16','save']});go(e,3.1);ok(e.K.saving&&true,'save held 3 s enters save mode');e.msg({release:['16','save']});go(e,.01);ok(e.K.st.slots[0]!==null,'release saves the current slot');
 combo(e,['save'],4);ok(e.K.st.slot===4&&e.K.T.L===0,'save + 5 recalls slot 5 (empty)');combo(e,['save'],0);ok(e.K.T.L===2,'save + 1 brings slot 1 back');
 e.msg({press:['16','save']});go(e,3.1);tap(e,8);e.msg({release:['16','save']});ok(e.K.st.slots[8]&&e.K.st.slot===8,'save mode + 9 saves to slot 9');
 e.msg({press:['16','clear']});e.msg({press:['16','save']});go(e,3.1);ok(e.K.st.slots[8]===null&&e.K.T.L===0,'clear + save for 3 s clears the slot');}
{const e=mk({'seq.tempo':Math.log2(8/1.5)/4.3,'k.tempo':1},[['seq.clock','k.clock']],['16','400'],{16:S1([0,2,4,5])});let n=notes(e,2);ok(Math.abs((n[9][0]-n[1][0])/8-.125)<.002,'follows an external clock 1:1');
 const e2=mk({'seq.tempo':Math.log2(8/1.5)/4.3,'k.tempo':.5},[['seq.clock','k.clock']],['16','400'],{16:S1([0,2,4,5])});n=notes(e2,3);ok(Math.abs((n[7][0]-n[1][0])/6-.25)<.004,'centre of the tempo knob halves it: '+((n[7][0]-n[1][0])/6).toFixed(3));}
{const e=mk({'k.tempo':(120-30)/270},[['k.po','seq.clkin']],['16','400'],{16:S1([0])});let c=0,l=0;for(let i=0;i<fs*4;i++){e.tick();if(e.unit[400].seq.idx!==l){c++;l=e.unit[400].seq.idx;}}ok(c===8,'po sync clocks the 400 in eighth notes: '+c+' in 2 s');}
{const e=kb();const e3=new Engine(fs);e3.msg({knobs:K,keys:{16:S1([0])},power:{16:true},boot:[3]});ok(e3.unit[16].keys.st.set.quant===1,'holding key 4 at power on snaps the cv knobs');}
{const {cleanKeys}=F();const j=JSON.stringify(cleanKeys({act:{t:[{s:'x',L:1e9,kn:['a',99]},null]},slots:[5,{}],slot:'z'}));ok(j.length>100,'bad saved data is cleaned, '+j.length+' bytes');}
// ---- the old tunes play the right notes (semitones above middle C)
const tune=(name,want,cv='cv1',g='gt1')=>{const p=P.find(x=>x.name===name),e=mk({...p.k,'k.tempo':1,'r.tempo':1},p.c,p.u,p.kb),u=p.u.includes('16')?'k.':'r.',at=n=>e.o[OUT.indexOf(u+n)],r=[];let was=0;for(let i=0;r.length<want.length&&i<fs*2*8;i++){e.tick();const x=at(g)>2;if(x&&!was)r.push(Math.round((at(cv)-2)*12));was=x;}eq(r,want,name);};
tune('Ode to Joy',[4,4,5,7,7,5,4,2,0,0,2,4,4,2,2,4,4,5,7,7,5,4,2,0,0,2,4,2,0,0]);
tune('Frère Jacques, as a round',[0,2,4,0,0,2,4,0,4,5,7,4,5,7,7,9,7,5,4,0,7,9,7,5,4,0,0,-5,0,0,-5,0]);
tune('Frère Jacques, as a round',[0,-5,0,0,-5,0,0,2,4,0],'cv2','gt2');
tune('Für Elise',[16,15,16,15,16,11,14,12,9,0,4,9,11,4,8,11,12,4,16,15,16,15,16,11,14,12,9,0,4,9,11,4,12,11,9]);
tune('Prelude in C',[0,4,7,12,16,7,12,16,0,4,7,12,16,7,12,16,0,2,9,14,17,9,14,17,0,2,9,14,17,9,14,17,-1,2,7,14,17,7,14,17]);
{const names=P.map(p=>p.group+'/'+p.name);ok(new Set(names).size===names.length,'every preset has its own name: '+P.length);ok(P.every(p=>p.c.every(([a,b])=>[a,b].every(j=>p.u.includes(j.startsWith('r.')?'170':j.startsWith('k.')?'16':'400')))),'presets only use cables on their own units');ok(P.every(p=>p.c.length<=23),'no preset needs more than 23 cables');}
console.log(bad?bad+' FAILED':'ALL PASS');
process.exitCode=bad?1:0;
