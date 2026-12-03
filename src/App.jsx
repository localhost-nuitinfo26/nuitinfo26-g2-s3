import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as Ic from './icons.jsx';

/* ───────────── Réglages de la simulation ───────────── */
const RISE_EVERY = 20; // secondes entre deux hausses automatiques
const BASE = { temp: 24.5, smoke: 12, co: 6, hum: 46 };
const STEP = { temp: 4.2, smoke: 11, co: 15, hum: -1.6 };
const CAP = { temp: 72, smoke: 140, co: 170 };
const STAGES = ['calme', 'vigilance', 'alerte', 'feu'];
const STAGE_LABEL = { calme: 'Calme', vigilance: 'Vigilance', alerte: 'Alerte', feu: 'Feu détecté' };
const STAGE_TEXT = {
  calme: 'Aucune anomalie. Le capteur surveille la pièce.',
  vigilance: 'La chaleur et la fumée montent. Restez attentif.',
  alerte: 'Risque élevé. Vérifiez la pièce maintenant.',
  feu: 'Incendie probable. Évacuez et appelez les secours.',
};
const EVENT_TEXT = {
  vigilance: 'Hausse de chaleur et de fumée détectée',
  alerte: 'Seuil d’alerte dépassé',
  feu: 'Incendie probable détecté',
  calme: 'Retour à la normale',
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = () => Math.random() - 0.5;
const clock = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function fireScore(v, rate) {
  const t = clamp((v.temp - 26) / 32, 0, 1);
  const s = clamp((v.smoke - 15) / 85, 0, 1);
  const c = clamp((v.co - 8) / 112, 0, 1);
  const bonus = clamp(rate / 6, 0, 1) * 8; // une montée rapide de température pèse davantage
  return clamp(Math.round((0.4 * t + 0.35 * s + 0.25 * c) * 100 + bonus), 0, 100);
}
const rateLabel = (r) => { const v = Math.abs(r) < 0.05 ? 0 : r; return (v > 0 ? '+' : '') + v.toFixed(1); };
const stageOf = (score) => (score >= 80 ? 'feu' : score >= 55 ? 'alerte' : score >= 30 ? 'vigilance' : 'calme');

/* ───────────── Son et notifications ───────────── */
function useAlarmAudio() {
  const ctx = useRef(null);
  const unlock = useCallback(() => {
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx.current = ctx.current || new C();
      if (ctx.current.state === 'suspended') ctx.current.resume();
      return ctx.current;
    } catch { return null; }
  }, []);
  const tone = useCallback((freq, dur, type = 'square', vol = 0.07) => {
    const c = ctx.current;
    if (!c || c.state !== 'running') return;
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime;
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }, []);
  return { unlock, tone };
}

function pushNotification(title, body, sticky) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, tag: 'naba-fire', requireInteraction: !!sticky });
    }
  } catch { /* ignoré */ }
}

/* ───────────── Petits composants ───────────── */
function Sparkline({ points }) {
  if (points.length < 2) return null;
  const w = 300, h = 84, pad = 8;
  const min = Math.min(...points) - 1, max = Math.max(...points) + 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * w, h - pad - ((p - min) / (max - min)) * (h - pad * 2)]);
  const line = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${line} L${w} ${h} L0 ${h} Z`} className="spark-fill" />
      <path d={line} className="spark-line" />
    </svg>
  );
}

function Ring({ remaining, paused }) {
  const r = 24, c = 2 * Math.PI * r;
  const off = c * (1 - clamp(remaining / RISE_EVERY, 0, 1));
  return (
    <div className="ring" role="timer" aria-label={`Prochaine hausse dans ${remaining} secondes`}>
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r={r} className="ring-bg" />
        <circle cx="30" cy="30" r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={off} />
      </svg>
      <span>{paused ? <Ic.Pause width={16} height={16} /> : remaining + ' s'}</span>
    </div>
  );
}

/* ───────────── Application ───────────── */
export default function App() {
  const sim = useRef({
    step: 0, cur: { ...BASE }, target: { ...BASE },
    nextAt: Date.now() + RISE_EVERY * 1000, remaining: RISE_EVERY * 1000, paused: false,
    tHist: Array.from({ length: 40 }, () => BASE.temp),
  });
  const [view, setView] = useState({ ...BASE, score: 0, rate: 0, remaining: RISE_EVERY, paused: false, step: 0, tHist: sim.current.tHist });
  const [events, setEvents] = useState([]);
  const [soundOn, setSoundOn] = useState(true);
  const [armed, setArmed] = useState(false);
  const [acked, setAcked] = useState(false);
  const [toast, setToast] = useState(null);
  const prevStage = useRef('calme');
  const { unlock, tone } = useAlarmAudio();

  const stage = stageOf(view.score);
  const rank = STAGES.indexOf(stage);

  /* moteur : un tick par seconde, une hausse toutes les 20 s */
  useEffect(() => {
    const id = setInterval(() => {
      const s = sim.current, now = Date.now();
      if (!s.paused && now >= s.nextAt) {
        s.step += 1;
        s.target = {
          temp: Math.min(CAP.temp, s.target.temp + STEP.temp + rand() * 1.2),
          smoke: Math.min(CAP.smoke, s.target.smoke + STEP.smoke + rand() * 3),
          co: Math.min(CAP.co, s.target.co + STEP.co + rand() * 4),
          hum: Math.max(18, s.target.hum + STEP.hum),
        };
        s.nextAt = now + RISE_EVERY * 1000;
      }
      const k = 0.28;
      s.cur = {
        temp: s.cur.temp + (s.target.temp - s.cur.temp) * k + rand() * 0.18,
        smoke: Math.max(2, s.cur.smoke + (s.target.smoke - s.cur.smoke) * k + rand() * 0.9),
        co: Math.max(1, s.cur.co + (s.target.co - s.cur.co) * k + rand() * 0.8),
        hum: s.cur.hum + (s.target.hum - s.cur.hum) * k + rand() * 0.2,
      };
      s.tHist = [...s.tHist.slice(-59), s.cur.temp];
      const ago = s.tHist[Math.max(0, s.tHist.length - 21)];
      const rate = (s.cur.temp - ago) * 3; // °C par minute
      const remaining = s.paused ? Math.ceil(s.remaining / 1000) : Math.max(0, Math.ceil((s.nextAt - now) / 1000));
      setView({ ...s.cur, score: fireScore(s.cur, rate), rate, remaining, paused: s.paused, step: s.step, tHist: s.tHist });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  /* déverrouille le son dès le premier geste (exigence des navigateurs) */
  useEffect(() => {
    const on = () => unlock();
    window.addEventListener('pointerdown', on, { once: true });
    return () => window.removeEventListener('pointerdown', on);
  }, [unlock]);

  /* changement d'état : journal, bandeau, notification */
  useEffect(() => {
    const prev = prevStage.current;
    if (stage === prev) return;
    prevStage.current = stage;
    setEvents((e) => [{ id: Date.now(), time: clock(), stage, text: EVENT_TEXT[stage] }, ...e].slice(0, 20));
    if (STAGES.indexOf(stage) > STAGES.indexOf(prev)) {
      setAcked(false);
      setToast({ id: Date.now(), stage, text: EVENT_TEXT[stage] });
      if (stage === 'vigilance' && soundOn) tone(620, 0.18, 'sine', 0.06);
      if (stage === 'alerte' || stage === 'feu') {
        pushNotification(
          stage === 'feu' ? 'Naba Sentinel : feu détecté' : 'Naba Sentinel : alerte',
          `Température ${view.temp.toFixed(1)} °C, fumée ${Math.round(view.smoke)} µg/m³, CO ${Math.round(view.co)} ppm`,
          stage === 'feu'
        );
      }
    } else {
      setToast(null);
    }
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  /* le bandeau d'avertissement et de vigilance disparaît seul */
  useEffect(() => {
    if (!toast || toast.stage === 'feu') return;
    const id = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  /* sirène : bips en alerte, sirène continue en feu */
  useEffect(() => {
    if (!soundOn || acked || rank < 2) return;
    const siren = stage === 'feu';
    let flip = false;
    const play = () => {
      if (siren) {
        tone(flip ? 980 : 720, 0.55, 'sawtooth', 0.09);
        flip = !flip;
        try { navigator.vibrate && navigator.vibrate([250, 120, 250]); } catch { /* ignoré */ }
      } else {
        tone(880, 0.22, 'square', 0.06);
      }
    };
    play();
    const id = setInterval(play, siren ? 600 : 1600);
    return () => clearInterval(id);
  }, [stage, acked, soundOn]); // eslint-disable-line react-hooks/exhaustive-deps

  /* actions */
  const arm = async () => {
    unlock();
    tone(740, 0.12, 'sine', 0.07);
    try {
      if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    } catch { /* ignoré */ }
    setArmed(true);
  };
  const silence = () => { setAcked(true); setToast(null); };
  const togglePause = () => {
    const s = sim.current, now = Date.now();
    if (s.paused) { s.nextAt = now + s.remaining; s.paused = false; }
    else { s.remaining = Math.max(0, s.nextAt - now); s.paused = true; }
  };
  const reset = () => {
    const s = sim.current;
    s.step = 0; s.cur = { ...BASE }; s.target = { ...BASE };
    s.nextAt = Date.now() + RISE_EVERY * 1000; s.remaining = RISE_EVERY * 1000; s.paused = false;
    s.tHist = Array.from({ length: 40 }, () => BASE.temp);
    setAcked(false); setToast(null);
    setView({ ...BASE, score: 0, rate: 0, remaining: RISE_EVERY, paused: false, step: 0, tHist: s.tHist });
  };
  const igniteNow = () => {
    const s = sim.current, n = 7;
    s.step = n;
    s.target = { temp: BASE.temp + STEP.temp * n, smoke: BASE.smoke + STEP.smoke * n, co: BASE.co + STEP.co * n, hum: BASE.hum + STEP.hum * n };
    s.nextAt = Date.now() + RISE_EVERY * 1000;
  };

  const last = events[0];
  const tiles = [
    { key: 'temp', label: 'Température', value: view.temp.toFixed(1), unit: '°C', icon: Ic.Thermo, pct: (view.temp - 20) / 50, hot: view.temp >= 45, hint: 'Alerte à 45 °C' },
    { key: 'smoke', label: 'Fumée', value: Math.round(view.smoke), unit: 'µg/m³', icon: Ic.Smoke, pct: view.smoke / 140, hot: view.smoke >= 60, hint: 'Alerte à 60 µg/m³' },
    { key: 'co', label: 'Monoxyde de carbone', value: Math.round(view.co), unit: 'ppm', icon: Ic.Wind, pct: view.co / 170, hot: view.co >= 70, hint: 'Alerte à 70 ppm' },
    { key: 'hum', label: 'Humidité', value: Math.round(view.hum), unit: '%', icon: Ic.Drop, pct: view.hum / 100, hot: false, hint: 'Baisse pendant un feu' },
  ];
  const ladder = [
    { s: 'calme', icon: Ic.Check },
    { s: 'vigilance', icon: Ic.Bell },
    { s: 'alerte', icon: Ic.Alert },
    { s: 'feu', icon: Ic.Flame },
  ];
  const alarmActive = rank >= 2 && !acked;

  return (
    <div className={'page page-' + stage}>
      {toast && (
        <div className={'toast toast-' + toast.stage} role="alert">
          <Ic.Alert width={22} height={22} />
          <div>
            <b>{toast.stage === 'feu' ? 'Feu détecté' : toast.stage === 'alerte' ? 'Alerte' : 'Vigilance'}</b>
            <span>{toast.text}</span>
          </div>
          {alarmActive && <button onClick={silence}>Couper le son</button>}
        </div>
      )}

      <header className="head">
        <span className="dot-ring" aria-hidden="true" />
        <div className="head-row">
          <h1>Naba Sentinel</h1>
          <button className={'pill' + (armed ? ' pill-on' : '')} onClick={arm} disabled={armed}>
            {armed ? 'Alertes actives' : 'Activer les alertes'}
          </button>
        </div>
        <p>Détecteur d’incendie connecté. Il mesure la chaleur, la fumée et le CO, puis vous prévient avant que le feu ne se propage.</p>
      </header>

      <main className="layout">
        <div className="col">
          <article className="card dark sensor">
            <div className="tile-ico"><Ic.Radio width={26} height={26} /></div>
            <div className="sensor-txt">
              <b>Capteur NS-04</b>
              <span>Bâtiment A, salle 12</span>
              <small>En ligne, mise à jour chaque seconde</small>
            </div>
            <span className={'status-dot s-' + stage} title={STAGE_LABEL[stage]} />
          </article>

          <article className={'card hero hero-' + stage}>
            <div className="hero-top">
              <span>Risque d’incendie</span>
              <em>{STAGE_LABEL[stage]}</em>
            </div>
            <div className="hero-main">
              <div>
                <div className="big">{view.score}<small>%</small></div>
                <p>{STAGE_TEXT[stage]}</p>
              </div>
              <Ring remaining={view.remaining} paused={view.paused} />
            </div>
            <div className="hero-foot">
              {view.paused ? 'Montée automatique en pause' : `Prochaine hausse des mesures dans ${view.remaining} s`}
            </div>
          </article>

          <article className="card light last-alert">
            <div className="light-top"><span>Dernière alerte</span><time>{last ? last.time : '--:--:--'}</time></div>
            <b>{last ? last.text : 'Aucune alerte pour le moment'}</b>
            <p>{last ? `État : ${STAGE_LABEL[last.stage]}` : 'Les mesures montent de façon contrôlée toutes les 20 secondes.'}</p>
            <span className="light-ico"><Ic.Bell width={18} height={18} /></span>
          </article>
        </div>

        <div className="col">
          <article className={'card hero trend hero-' + stage}>
            <div className="hero-top"><span>Température</span><em>{rateLabel(view.rate)} °C/min</em></div>
            <div className="trend-val">{view.temp.toFixed(1)}<small>°C</small></div>
            <Sparkline points={view.tHist} />
            <ol className="ladder" aria-label="Niveau d’alerte">
              {ladder.map(({ s, icon: Ico }) => (
                <li key={s} className={(s === stage ? 'now ' : '') + (STAGES.indexOf(s) <= rank ? 'reached' : '')}>
                  <span><Ico width={17} height={17} /></span>{STAGE_LABEL[s]}
                </li>
              ))}
            </ol>
          </article>

          <div className="grid">
            {tiles.map(({ key, label, value, unit, icon: Ico, pct, hot, hint }) => (
              <article className={'tile' + (hot ? ' hot' : '')} key={key}>
                <span className="tile-ico sm"><Ico width={20} height={20} /></span>
                <div className="tile-val">{value}<small>{unit}</small></div>
                <b>{label}</b>
                <div className="meter"><span style={{ width: clamp(pct, 0.03, 1) * 100 + '%' }} /></div>
                <small>{hint}</small>
              </article>
            ))}
          </div>

          <article className="card light journal">
            <div className="light-top"><span>Journal</span><time>{events.length} événement{events.length > 1 ? 's' : ''}</time></div>
            {events.length === 0 && <p>Rien à signaler. Les événements apparaîtront ici.</p>}
            <ul>
              {events.slice(0, 5).map((e) => (
                <li key={e.id}><i className={'s-' + e.stage} /><div><b>{e.text}</b><small>{STAGE_LABEL[e.stage]}</small></div><time>{e.time}</time></li>
              ))}
            </ul>
          </article>
        </div>
      </main>

      <nav className="controls" aria-label="Commandes">
        {alarmActive
          ? <button className="ctl-pill alarm" onClick={silence}><Ic.Mute width={18} height={18} /> Couper l’alarme</button>
          : <button className="ctl-pill" onClick={() => setSoundOn((v) => !v)}>{soundOn ? <Ic.Volume width={18} height={18} /> : <Ic.Mute width={18} height={18} />}{soundOn ? 'Son activé' : 'Son coupé'}</button>}
        <button className="ctl-cta" onClick={igniteNow}><Ic.Flame width={18} height={18} /> Simuler un incendie</button>
        <div className="round-row">
          <button aria-label={view.paused ? 'Reprendre la montée automatique' : 'Mettre la montée en pause'} title={view.paused ? 'Reprendre' : 'Pause'} onClick={togglePause}>{view.paused ? <Ic.Play width={18} height={18} /> : <Ic.Pause width={18} height={18} />}</button>
          <button aria-label="Réinitialiser" title="Réinitialiser" onClick={reset}><Ic.Reset width={18} height={18} /></button>
        </div>
      </nav>

    </div>
  );
}
