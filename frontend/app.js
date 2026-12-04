'use strict';

const $ = (s) => document.querySelector(s);
const EMOTIONS = ['joy', 'sadness', 'energy', 'calm', 'mystery', 'tension'];
const LABELS = { joy: 'Joy', sadness: 'Sadness', energy: 'Energy', calm: 'Calm', mystery: 'Mystery', tension: 'Tension' };

const TRACKS = [
  { key: 'kick',  label: 'KICK',    short: 'KICK', color: '#ff3b4e' },
  { key: 'snare', label: 'SNARE',   short: 'SNR',  color: '#ff9a2e' },
  { key: 'hat',   label: 'HI-HAT',  short: 'HH',   color: '#2de2c0' },
  { key: 'clap',  label: 'CLAP',    short: 'CLP',  color: '#ff2de0' },
  { key: 'tom',   label: 'TOM',     short: 'TM',   color: '#8b7bff' },
  { key: 'ride',  label: 'RIDE',    short: 'RD',   color: '#3d8bff' },
  { key: 'perc',  label: 'PERC',    short: 'PR',   color: '#22e0f0' },
  { key: 'bass',  label: 'AI_BASS', short: 'BS',   color: '#a855f7' },
];
const MEL = { key: 'melody', label: 'MELODY', short: 'MEL', color: '#f472b6' };
const MIX = [...TRACKS, MEL];

const rand = () => Math.floor(Math.random() * 1e9) + 1;

const S = {
  emotion: 'joy', intensity: 0.5, bars: 4, seed: rand(),
  comp: null, bpm: 100, swing: 10,
  playing: false, cur: -1, viewBar: 0,
  loop: true, ending: false, rec: false,
  master: 80, mix: {},
};
for (const t of MIX) S.mix[t.key] = { vol: 80, trim: 100, pan: 0, mute: false, solo: false, fx: false };

let ctx = null, master = null, analyser = null, noise = null, timer = null, bus = null;
let freqData = null, waveData = null;
let recorder = null, recChunks = [], recDest = null;
const nextStep = { time: 0, step: 0 };
let queue = [];
const level = {};
let masterLevel = 0;

/* ------------------------------------------------------------ API */

async function api(path, params) {
  const q = new URLSearchParams(params);
  const r = await fetch(`/api/${path}?${q}`);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

let toastTimer = null;
function toast(msg, ok) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('ok', !!ok);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}

function setStatus(ok) {
  $('#status').classList.toggle('ok', ok);
  $('#status').title = ok ? 'D engine · online' : 'D engine · offline';
}

/* ------------------------------------------------------------ composition */

function indexMelody(c) {
  c._byStart = new Map();
  for (const n of c.melody) {
    if (!c._byStart.has(n.start)) c._byStart.set(n.start, []);
    c._byStart.get(n.start).push(n);
  }
}

function setComp(c) {
  indexMelody(c);
  S.comp = c;
  S.bpm = c.bpm;
  S.swing = Math.round(c.swing * 200);
  if (S.viewBar >= c.bars) S.viewBar = 0;
  if (S.cur >= c.bars * 16) S.cur = -1;

  $('#bpm').value = S.bpm;
  $('#bpmv').textContent = S.bpm;
  $('#bpmTop').textContent = S.bpm;
  $('#swing').value = S.swing;
  $('#swv').textContent = S.swing;
  $('#project').textContent = `${LABELS[c.emotion].toUpperCase()}_${c.seed}`;
  $('#info').textContent = `${c.scale} · root ${c.rootNote} · ${c.bars} bars`;

  buildBarTabs();
  refreshGrid();
  refreshMelodyRow();
}

async function generate() {
  try {
    const c = await api('generate', {
      emotion: S.emotion, seed: S.seed, intensity: S.intensity, bars: S.bars,
    });
    setComp(c);
    setStatus(true);
    return true;
  } catch (e) {
    setStatus(false);
    toast('Generation failed: ' + e.message);
    return false;
  }
}

async function remix() {
  try {
    const c = await api('remix', {
      emotion: S.emotion, seed: S.seed, intensity: S.intensity, bars: S.bars,
      newSeed: rand(), amount: $('#amount').value / 100,
    });
    setComp(c);
  } catch (e) {
    toast('Remix failed: ' + e.message);
  }
}

/* ------------------------------------------------------------ construction de l'UI */

const cells = {};
const colCells = [];
const numEls = [];
const meterEls = {};

function buildGrid() {
  const g = $('#grid');
  const trk = document.createElement('div');
  trk.className = 'trk';
  trk.textContent = 'TRACKS';
  g.appendChild(trk);
  for (let i = 0; i < 16; i++) {
    const n = document.createElement('div');
    n.className = 'num';
    n.textContent = i + 1;
    g.appendChild(n);
    numEls.push(n);
    colCells.push([]);
  }

  for (const t of MIX) {
    const label = document.createElement('div');
    label.className = 'tl';
    label.style.setProperty('--c', t.color);
    label.innerHTML = `<span>${t.label}</span><i></i>`;
    g.appendChild(label);

    cells[t.key] = [];
    const isMel = t.key === 'melody';
    for (let i = 0; i < 16; i++) {
      const el = document.createElement(isMel ? 'div' : 'button');
      el.className = 'cell' + (i % 4 === 0 ? ' beat' : '') + (isMel ? ' mel' : '');
      el.style.setProperty('--c', t.color);
      if (!isMel) {
        el.onclick = () => {
          if (!S.comp) return;
          const row = S.comp.drums[t.key];
          row[i] = row[i] ? 0 : 100;
          refreshGrid();
        };
      }
      g.appendChild(el);
      cells[t.key].push(el);
      colCells[i].push(el);
    }
  }
}

function refreshGrid() {
  if (!S.comp) return;
  for (const t of TRACKS) {
    const row = S.comp.drums[t.key] || [];
    for (let i = 0; i < 16; i++) cells[t.key][i].classList.toggle('on', (row[i] || 0) > 0);
  }
}

function refreshMelodyRow() {
  const c = S.comp;
  if (!c) return;
  const base = S.viewBar * 16;
  const pitches = c.melody.map((n) => n.pitch);
  const lo = pitches.length ? Math.min(...pitches) : 0;
  const hi = pitches.length ? Math.max(...pitches) : 1;

  for (let i = 0; i < 16; i++) {
    const step = base + i;
    const el = cells.melody[i];
    const starts = c._byStart.get(step);
    const covered = !starts && c.melody.some((n) => n.start < step && step < n.start + n.length);
    el.classList.toggle('on', !!starts);
    el.classList.toggle('sus', covered);
    if (starts) {
      const top = Math.max(...starts.map((n) => n.pitch));
      const rel = hi === lo ? 1 : (top - lo) / (hi - lo);
      el.style.opacity = (0.55 + 0.45 * rel).toFixed(2);
    } else {
      el.style.opacity = '';
    }
  }
}

function buildBarTabs() {
  const box = $('#barTabs');
  box.innerHTML = '';
  const n = S.comp ? S.comp.bars : S.bars;
  for (let b = 0; b < n; b++) {
    const btn = document.createElement('button');
    btn.textContent = b + 1;
    btn.className = b === S.viewBar ? 'on' : '';
    btn.onclick = () => { S.viewBar = b; syncBarTabs(); refreshMelodyRow(); };
    box.appendChild(btn);
  }
}

function syncBarTabs() {
  [...$('#barTabs').children].forEach((b, i) => b.classList.toggle('on', i === S.viewBar));
}

/** Potard : glisser verticalement, double-clic = valeur par defaut. */
function makeKnob(min, max, val, def, onChange) {
  const el = document.createElement('div');
  el.className = 'knob';
  el.innerHTML = '<i></i>';
  let v = val, y0 = 0, v0 = 0;
  const draw = () => el.style.setProperty('--a', (-135 + ((v - min) / (max - min)) * 270) + 'deg');
  draw();
  el.onpointerdown = (e) => { el.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = v; };
  el.onpointermove = (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    v = Math.max(min, Math.min(max, v0 + ((y0 - e.clientY) * (max - min)) / 120));
    draw();
    onChange(v);
  };
  el.ondblclick = () => { v = def; draw(); onChange(v); };
  return el;
}

function knobBox(caption, knob) {
  const w = document.createElement('div');
  w.className = 'kw';
  w.appendChild(knob);
  const s = document.createElement('span');
  s.textContent = caption;
  w.appendChild(s);
  return w;
}

function buildMixer() {
  const box = $('#strips');
  const all = [...MIX, { key: 'master', short: 'Master', color: '#e6e9ff' }];
  for (const t of all) {
    const isMaster = t.key === 'master';
    const s = document.createElement('div');
    s.className = 'strip';
    s.style.setProperty('--c', t.color);
    s.innerHTML = `<div class="slabel">${isMaster ? 'Master' : t.short}</div><div class="meter"><i></i><i></i></div>`;
    meterEls[t.key] = [...s.querySelectorAll('.meter i')];

    if (!isMaster) {
      const m = S.mix[t.key];
      s.appendChild(knobBox('Gain', makeKnob(0, 150, 100, 100, (v) => { m.trim = v; updateGains(); })));
      s.appendChild(knobBox('Pan', makeKnob(-100, 100, 0, 0, (v) => { m.pan = v; updateGains(); })));
      for (const [cls, txt, prop] of [['m', 'Mute', 'mute'], ['s', 'Solo', 'solo'], ['f', 'FX', 'fx']]) {
        const b = document.createElement('button');
        b.className = 'sbtn ' + cls;
        b.textContent = txt;
        b.onclick = () => { m[prop] = !m[prop]; b.classList.toggle('on', m[prop]); updateGains(); };
        s.appendChild(b);
      }
    }

    const fader = document.createElement('input');
    fader.type = 'range'; fader.className = 'v'; fader.min = 0; fader.max = 100; fader.value = 80;
    fader.oninput = () => {
      if (isMaster) S.master = Number(fader.value);
      else S.mix[t.key].vol = Number(fader.value);
      updateGains();
    };
    s.appendChild(fader);

    const tag = document.createElement('div');
    tag.className = 'stag';
    tag.textContent = isMaster ? 'Master' : t.short;
    s.appendChild(tag);
    box.appendChild(s);
  }
}

function buildEmotionSelect() {
  const sel = $('#emotion');
  for (const e of EMOTIONS) {
    const o = document.createElement('option');
    o.value = e;
    o.textContent = LABELS[e].toUpperCase();
    sel.appendChild(o);
  }
  sel.value = S.emotion;
}

function bindControls() {
  $('#play').onclick = () => (S.playing ? stop() : play());
  $('#stop').onclick = stop;
  $('#rec').onclick = toggleRec;
  $('#loop').onclick = () => { S.loop = !S.loop; $('#loop').classList.toggle('on', S.loop); };
  $('#remix').onclick = remix;
  $('#demo').onclick = toggleDemo;
  $('#regen').onclick = () => {
    S.seed = rand();
    $('#seed').value = S.seed;
    generate();
  };

  $('#btnAccount').onclick = () => toast('Compte invité', true);
  $('#btnSync').onclick = async () => { if (await generate()) toast('Synchronisé avec le moteur D', true); };
  $('#btnSettings').onclick = (e) => { e.stopPropagation(); $('#menu').classList.toggle('show'); };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.setwrap')) $('#menu').classList.remove('show');
  });

  $('#emotion').onchange = (e) => { S.emotion = e.target.value; generate(); };
  $('#intensity').oninput = () => {};
  $('#intensity').onchange = (e) => { S.intensity = e.target.value / 100; generate(); };
  $('#amount').oninput = (e) => { $('#amv').textContent = e.target.value; };
  $('#bars').onchange = (e) => { S.bars = Number(e.target.value); generate(); };
  $('#seed').value = S.seed;
  $('#seed').onchange = (e) => {
    S.seed = Math.max(1, Math.floor(Number(e.target.value)) || 1);
    e.target.value = S.seed;
    generate();
  };

  $('#bpm').oninput = (e) => {
    S.bpm = Number(e.target.value);
    $('#bpmv').textContent = S.bpm;
    $('#bpmTop').textContent = S.bpm;
  };
  $('#swing').oninput = (e) => {
    S.swing = Number(e.target.value);
    $('#swv').textContent = S.swing;
  };

  $('#exWav').onclick = exportWav;
  $('#exMidi').onclick = exportMidi;
  $('#exJson').onclick = exportJson;

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      S.playing ? stop() : play();
    }
  });
}

/* ------------------------------------------------------------ mixage */

function effGain(key) {
  const m = S.mix[key];
  const anySolo = Object.values(S.mix).some((x) => x.solo);
  if (m.mute || (anySolo && !m.solo)) return 0;
  return (m.vol / 80) * (m.trim / 100);
}

function updateGains() {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const tr of MIX) {
    const b = bus[tr.key], m = S.mix[tr.key];
    b.in.gain.setTargetAtTime(effGain(tr.key), t, 0.01);
    b.pan.pan.setTargetAtTime(m.pan / 100, t, 0.01);
    b.send.gain.setTargetAtTime(m.fx ? 0.45 : 0, t, 0.02);
  }
  master.gain.setTargetAtTime(S.master / 100, t, 0.01);
}

/** Echo partage (bouton FX de chaque piste). */
function makeFx(c, dest) {
  const input = c.createGain();
  const dl = c.createDelay(1);
  dl.delayTime.value = 0.28;
  const fb = c.createGain();
  fb.gain.value = 0.38;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3500;
  const wet = c.createGain();
  wet.gain.value = 0.6;
  input.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl);
  lp.connect(wet); wet.connect(dest);
  return input;
}

function makeBus(c, dest) {
  const fxIn = makeFx(c, dest);
  const b = {};
  for (const tr of MIX) {
    const m = S.mix[tr.key];
    const g = c.createGain();
    g.gain.value = effGain(tr.key);
    const p = c.createStereoPanner();
    p.pan.value = m.pan / 100;
    const send = c.createGain();
    send.gain.value = m.fx ? 0.45 : 0;
    g.connect(p); p.connect(dest);
    p.connect(send); send.connect(fxIn);
    b[tr.key] = { in: g, pan: p, send };
  }
  return b;
}

/* ------------------------------------------------------------ voix audio */

function makeNoise(c) {
  const b = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function noiseHit(c, out, nz, t, { type, freq, q = 1, peak, decay }) {
  const s = c.createBufferSource();
  s.buffer = nz;
  const f = c.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  s.connect(f).connect(g).connect(out);
  s.start(t);
  s.stop(t + decay + 0.02);
}

const voices = {
  kick(c, out, nz, t, v) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.4);
  },
  snare(c, out, nz, t, v) {
    noiseHit(c, out, nz, t, { type: 'highpass', freq: 1200, peak: 0.7 * v, decay: 0.18 });
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    og.gain.setValueAtTime(0.4 * v, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(og).connect(out);
    o.start(t); o.stop(t + 0.14);
  },
  hat(c, out, nz, t, v) {
    noiseHit(c, out, nz, t, { type: 'highpass', freq: 7000, peak: 0.35 * v, decay: 0.05 });
  },
  clap(c, out, nz, t, v) {
    for (const dt of [0, 0.012, 0.026]) {
      noiseHit(c, out, nz, t + dt, { type: 'bandpass', freq: 1500, q: 0.9, peak: 0.55 * v, decay: 0.03 });
    }
    noiseHit(c, out, nz, t + 0.04, { type: 'bandpass', freq: 1400, q: 0.9, peak: 0.5 * v, decay: 0.16 });
  },
  tom(c, out, nz, t, v) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(95, t + 0.2);
    g.gain.setValueAtTime(0.8 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.3);
  },
  ride(c, out, nz, t, v) {
    noiseHit(c, out, nz, t, { type: 'bandpass', freq: 9000, q: 1.4, peak: 0.28 * v, decay: 0.45 });
  },
  perc(c, out, nz, t, v) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(980, t);
    o.frequency.exponentialRampToValueAtTime(620, t + 0.05);
    g.gain.setValueAtTime(0.5 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.1);
  },
  bass(c, out, nz, t, v, ex) {
    const f = 440 * Math.pow(2, (ex.midi - 69) / 12);
    const end = t + ex.dur * 1.8;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.exponentialRampToValueAtTime(180, end);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * v, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o1.frequency.value = f;
    o2.type = 'sine'; o2.frequency.value = f / 2;
    o1.connect(lp); o2.connect(lp);
    lp.connect(g).connect(out);
    for (const o of [o1, o2]) { o.start(t); o.stop(end + 0.05); }
  },
  note(c, out, t, dur, pitch, v) {
    const freq = 440 * Math.pow(2, (pitch - 69) / 12);
    const end = t + Math.max(dur, 0.08);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + Math.max(dur, 0.15));
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * v, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.12);
    for (const [type, detune] of [['sawtooth', 0], ['square', 7]]) {
      const o = c.createOscillator(), og = c.createGain();
      o.type = type; o.frequency.value = freq; o.detune.value = detune;
      og.gain.value = type === 'square' ? 0.35 : 0.65;
      o.connect(og).connect(lp);
      o.start(t); o.stop(end + 0.15);
    }
    lp.connect(g).connect(out);
  },
};

const bassPitch = (comp) => 36 + ((comp.rootNote || 0) % 12);

/** Joue un pas sur le contexte c. Retourne les declenchements [[piste, velocite], ...]. */
function playStep(c, b, nz, comp, step, t, stepDur) {
  const total = comp.bars * 16;
  const d = step % 16;
  const m = step % total;
  const ex = { midi: bassPitch(comp), dur: stepDur };
  const hits = [];
  for (const tr of TRACKS) {
    const row = comp.drums[tr.key];
    const vel = row ? row[d] : 0;
    if (!vel) continue;
    voices[tr.key](c, b[tr.key].in, nz, t, vel / 127, ex);
    hits.push([tr.key, vel / 127]);
  }
  const notes = comp._byStart.get(m);
  if (notes) {
    for (const n of notes) {
      voices.note(c, b.melody.in, t, n.length * stepDur, n.pitch, n.velocity / 127);
      hits.push(['melody', n.velocity / 127]);
    }
  }
  return hits;
}

/* ------------------------------------------------------------ transport */

function initAudio() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = S.master / 100;
  analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.8;
  master.connect(analyser);
  analyser.connect(ctx.destination);
  noise = makeNoise(ctx);
  bus = makeBus(ctx, master);
  freqData = new Uint8Array(analyser.frequencyBinCount);
  waveData = new Uint8Array(analyser.fftSize);
}

function scheduler() {
  const c = S.comp;
  if (!c) return;
  while (nextStep.time < ctx.currentTime + 0.15) {
    const stepDur = 60 / S.bpm / 4;
    const swingDelay = nextStep.step % 2 === 1 ? (S.swing / 100) * stepDur : 0;
    const t = nextStep.time + swingDelay;
    const hits = playStep(ctx, bus, noise, c, nextStep.step, t, stepDur);
    queue.push({ t, step: nextStep.step, hits });
    nextStep.time += stepDur;
    nextStep.step = (nextStep.step + 1) % (c.bars * 16);
    if (nextStep.step === 0 && !S.loop) {
      S.ending = true;
      clearInterval(timer);
      break;
    }
  }
}

function play() {
  if (!S.comp || S.playing) return;
  initAudio();
  ctx.resume();
  nextStep.time = ctx.currentTime + 0.06;
  nextStep.step = 0;
  S.ending = false;
  timer = setInterval(scheduler, 25);
  S.playing = true;
  $('#play').classList.add('running');
  $('#play').textContent = '▶ PLAYING';
}

function stop() {
  if (S.rec && recorder) recorder.stop();
  if (!S.playing) return;
  if (demo.on) endDemo();
  clearInterval(timer);
  S.playing = false;
  S.ending = false;
  S.cur = -1;
  queue = [];
  $('#play').classList.remove('running');
  $('#play').textContent = '▶ PLAY';
}

function toggleRec() {
  if (S.rec) { recorder.stop(); return; }
  if (!S.comp) return;
  if (typeof MediaRecorder === 'undefined') { toast('REC non supporté par ce navigateur'); return; }
  initAudio();
  if (!recDest) {
    recDest = ctx.createMediaStreamDestination();
    master.connect(recDest);
  }
  recChunks = [];
  recorder = new MediaRecorder(recDest.stream);
  recorder.ondataavailable = (e) => recChunks.push(e.data);
  recorder.onstop = () => {
    S.rec = false;
    $('#rec').classList.remove('on');
    download(new Blob(recChunks, { type: recorder.mimeType || 'audio/webm' }), baseName() + '-rec.webm');
  };
  recorder.start();
  S.rec = true;
  $('#rec').classList.add('on');
  if (!S.playing) play();
}

/* ------------------------------------------------------------ dessin */

function fit(cv) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.floor(cv.clientWidth * dpr));
  const h = Math.max(1, Math.floor(cv.clientHeight * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  return cv.getContext('2d');
}

const HIST = 230;
const hist = new Float32Array(HIST);
let lastPush = 0;

function drawWave(now, rms) {
  const cv = $('#wave');
  const g = fit(cv);
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);

  if (now - lastPush > 40) {
    hist.copyWithin(0, 1);
    hist[HIST - 1] = S.playing ? Math.min(1, rms * 3.4) : 0.05 + 0.03 * Math.sin(now / 500);
    lastPush = now;
  }

  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#ff3df2');
  grad.addColorStop(0.5, '#8b5cf6');
  grad.addColorStop(1, '#2de2e6');
  g.fillStyle = grad;

  const bw = W / HIST;
  for (let i = 0; i < HIST; i++) {
    const h = Math.max(2, hist[i] * H * 0.92);
    g.fillRect(i * bw + bw * 0.2, (H - h) / 2, bw * 0.6, h);
  }

  // zone selectionnee (cadre cyan a droite, comme la capture)
  const x0 = W * 0.63, x1 = W - 2;
  g.fillStyle = 'rgba(45,226,230,.08)';
  g.fillRect(x0, 2, x1 - x0, H - 4);
  g.strokeStyle = 'rgba(45,226,230,.85)';
  g.lineWidth = 1.5 * (window.devicePixelRatio || 1);
  g.strokeRect(x0, 2, x1 - x0, H - 4);
}

function drawSpec(now) {
  const cv = $('#spec');
  const g = fit(cv);
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);

  const n = 44;
  const bw = W / n;
  const grad = g.createLinearGradient(0, H, 0, 0);
  grad.addColorStop(0, '#8b5cf6');
  grad.addColorStop(1, '#2de2e6');
  g.fillStyle = grad;

  for (let i = 0; i < n; i++) {
    let v;
    if (S.playing && freqData) {
      const idx = Math.floor(Math.pow(i / n, 1.7) * freqData.length * 0.5);
      v = freqData[idx] / 255;
    } else {
      v = 0.06 + 0.04 * Math.sin(now / 600 + i * 0.4);
    }
    const h = Math.max(3, v * H * 0.95);
    g.fillRect(i * bw + bw * 0.15, H - h, bw * 0.7, h);
  }
}

function updatePlayhead() {
  const col = S.cur < 0 ? -1 : S.cur % 16;
  if (col === updatePlayhead.last) return;
  updatePlayhead.last = col;
  for (let i = 0; i < 16; i++) {
    const on = i === col;
    numEls[i].classList.toggle('now', on);
    for (const el of colCells[i]) el.classList.toggle('now', on);
  }
  if (S.playing && S.cur >= 0) {
    const bar = Math.floor(S.cur / 16);
    if (bar !== S.viewBar) {
      S.viewBar = bar;
      syncBarTabs();
      refreshMelodyRow();
    }
  }
}
updatePlayhead.last = -2;

function setMeter(key, v) {
  const h = Math.min(100, v * 100);
  const m = meterEls[key];
  m[0].style.height = h + '%';
  m[1].style.height = h * 0.92 + '%';
}

function updateMeters() {
  for (const tr of MIX) {
    level[tr.key] = (level[tr.key] || 0) * 0.9;
    setMeter(tr.key, effGain(tr.key) === 0 ? 0 : level[tr.key]);
  }
  masterLevel *= 0.9;
  setMeter('master', masterLevel);
}

function frame(now) {
  requestAnimationFrame(frame);

  let rms = 0;
  if (S.playing && analyser) {
    analyser.getByteTimeDomainData(waveData);
    analyser.getByteFrequencyData(freqData);
    let sum = 0, peak = 0;
    for (let i = 0; i < waveData.length; i += 4) {
      const x = (waveData[i] - 128) / 128;
      sum += x * x;
      peak = Math.max(peak, Math.abs(x));
    }
    rms = Math.sqrt(sum / (waveData.length / 4));
    masterLevel = Math.max(masterLevel, Math.min(1, peak * 1.4));
  }

  if (ctx) {
    while (queue.length && queue[0].t <= ctx.currentTime) {
      const q = queue.shift();
      S.cur = q.step;
      for (const [k, v] of q.hits) level[k] = Math.max(level[k] || 0, v);
    }
    if (S.ending && S.playing && queue.length === 0) stop();
  }

  drawWave(now, rms);
  drawSpec(now);
  updatePlayhead();
  updateMeters();
}

/* ------------------------------------------------------------ mode demo */

const DEMO_ORDER = ['energy', 'calm', 'mystery', 'tension', 'sadness', 'joy'];
const demo = { on: false, i: 0, loop: null, remixTimer: null };

async function demoTick() {
  const e = DEMO_ORDER[demo.i++ % DEMO_ORDER.length];
  S.emotion = e;
  $('#emotion').value = e;
  S.seed = rand();
  $('#seed').value = S.seed;
  await generate();
  if (!S.playing) play();
  clearTimeout(demo.remixTimer);
  demo.remixTimer = setTimeout(() => { if (demo.on) remix(); }, 8000);
}

function endDemo() {
  demo.on = false;
  clearInterval(demo.loop);
  clearTimeout(demo.remixTimer);
  $('#demo').classList.remove('running');
  $('#demo').textContent = '★ DEMO';
}

function toggleDemo() {
  if (demo.on) { endDemo(); return; }
  demo.on = true;
  demo.i = 0;
  S.loop = true;
  $('#loop').classList.add('on');
  $('#demo').classList.add('running');
  $('#demo').textContent = '★ DEMO ON';
  demoTick();
  demo.loop = setInterval(demoTick, 16000);
}

/* ------------------------------------------------------------ export */

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const baseName = () => `sonic-genome-${S.comp ? S.comp.emotion + '-' + S.comp.seed : 'take'}`;

function exportJson() {
  if (!S.comp) return;
  const { _byStart, ...clean } = S.comp;
  clean.bpm = S.bpm;
  clean.swingPercent = S.swing;
  download(new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' }), baseName() + '.json');
}

function encodeWav(buf) {
  const ch = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate;
  const ab = new ArrayBuffer(44 + len * ch * 2);
  const dv = new DataView(ab);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, len * ch * 2, true);
  const chans = [];
  for (let i = 0; i < ch; i++) chans.push(buf.getChannelData(i));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let k = 0; k < ch; k++) {
      const x = Math.max(-1, Math.min(1, chans[k][i]));
      dv.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

async function exportWav() {
  const c = S.comp;
  if (!c) return;
  toast('Rendering WAV…', true);
  const stepDur = 60 / S.bpm / 4;
  const total = c.bars * 16;
  const loops = 2;
  const dur = total * loops * stepDur + 1.5;
  const off = new OfflineAudioContext(2, Math.ceil(44100 * dur), 44100);
  const g = off.createGain();
  g.gain.value = S.master / 100;
  g.connect(off.destination);
  const b = makeBus(off, g);
  const nz = makeNoise(off);
  for (let s = 0; s < total * loops; s++) {
    const t = s * stepDur + (s % 2 === 1 ? (S.swing / 100) * stepDur : 0);
    playStep(off, b, nz, c, s, t, stepDur);
  }
  const buf = await off.startRendering();
  download(encodeWav(buf), baseName() + '.wav');
}

function vlq(n) {
  const out = [n & 0x7f];
  n >>= 7;
  while (n > 0) { out.unshift((n & 0x7f) | 0x80); n >>= 7; }
  return out;
}

function exportMidi() {
  const c = S.comp;
  if (!c) return;
  const ST = 120; // 480 ticks par noire / 4 pas
  const total = c.bars * 16;
  const clampV = (v) => Math.max(1, Math.min(127, v));
  const ev = [];
  const add = (tick, order, bytes) => ev.push({ tick, order, bytes });

  const drumNote = { kick: 36, snare: 38, hat: 42, clap: 39, tom: 45, ride: 51, perc: 37 };
  for (const [name, note] of Object.entries(drumNote)) {
    const row = c.drums[name];
    if (!row) continue;
    for (let s = 0; s < total; s++) {
      const v = row[s % 16];
      if (v > 0) {
        add(s * ST, 1, [0x99, note, clampV(v)]);
        add(s * ST + 60, 0, [0x89, note, 0]);
      }
    }
  }
  const brow = c.drums.bass;
  if (brow) {
    const bp = bassPitch(c);
    for (let s = 0; s < total; s++) {
      const v = brow[s % 16];
      if (v > 0) {
        add(s * ST, 1, [0x90, bp, clampV(v)]);
        add(s * ST + 200, 0, [0x80, bp, 0]);
      }
    }
  }
  for (const n of c.melody) {
    add(n.start * ST, 1, [0x90, n.pitch, clampV(n.velocity)]);
    add((n.start + n.length) * ST, 0, [0x80, n.pitch, 0]);
  }
  ev.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const mpq = Math.round(60000000 / S.bpm);
  const trk = [0, 0xff, 0x51, 0x03, (mpq >> 16) & 255, (mpq >> 8) & 255, mpq & 255];
  let last = 0;
  for (const e of ev) {
    trk.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  trk.push(...vlq(Math.max(0, total * ST - last)), 0xff, 0x2f, 0x00);

  const str = (s) => [...s].map((ch) => ch.charCodeAt(0));
  const len4 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const bytes = Uint8Array.from([
    ...str('MThd'), 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    ...str('MTrk'), ...len4(trk.length), ...trk,
  ]);
  download(new Blob([bytes], { type: 'audio/midi' }), baseName() + '.mid');
}

/* ------------------------------------------------------------ demarrage */

async function init() {
  buildEmotionSelect();
  buildGrid();
  buildMixer();
  bindControls();
  buildBarTabs();
  requestAnimationFrame(frame);
  try {
    await api('health', {});
    setStatus(true);
  } catch (e) {
    setStatus(false);
  }
  await generate();
}

init();