// audio.js — every sound is synthesized with WebAudio: no assets, no
// network. A soft pad per zone, footsteps, seal chimes, the bell toll that
// warns before turnstiles rotate, warden alerts and the win fanfare.

let ctx = null;
let master = null;
let muted = false;
let padNodes = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

function tone(freq, dur, { type = 'sine', gain = 0.18, slide = 0, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  step() { tone(180 + Math.random() * 40, 0.07, { type: 'triangle', gain: 0.05 }); },
  bump() { tone(90, 0.1, { type: 'square', gain: 0.05 }); },
  seal(n) { tone(660 + n * 110, 0.35, { gain: 0.16 }); tone(990 + n * 110, 0.4, { gain: 0.1, delay: 0.07 }); },
  shard(n) { tone(1318 + n * 90, 0.3, { type: 'sine', gain: 0.14 }); tone(1975 + n * 90, 0.42, { type: 'sine', gain: 0.08, delay: 0.06 }); },
  gateOpen() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.5, { gain: 0.14, delay: i * 0.11 })); },
  bellWarn() { tone(1180, 0.18, { gain: 0.07 }); },
  bellToll() {
    tone(196, 1.1, { gain: 0.22 }); tone(294, 0.9, { gain: 0.12 });
    tone(523, 0.6, { gain: 0.06 });
  },
  turnstile() { tone(140, 0.22, { type: 'sawtooth', gain: 0.05, slide: 90 }); },
  alert() { tone(880, 0.16, { type: 'square', gain: 0.06 }); tone(880, 0.16, { type: 'square', gain: 0.06, delay: 0.18 }); },
  hurt() { tone(220, 0.35, { type: 'sawtooth', gain: 0.14, slide: -130 }); },
  shadeSteal() { tone(1200, 0.4, { gain: 0.1, slide: -800 }); },
  rift() { tone(300, 0.45, { gain: 0.12, slide: 900 }); },
  rewind() { tone(900, 0.4, { type: 'triangle', gain: 0.1, slide: -550 }); },
  click() { tone(520, 0.06, { type: 'triangle', gain: 0.08 }); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.7, { gain: 0.15, delay: i * 0.13 })); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.6, { type: 'triangle', gain: 0.13, delay: i * 0.18 })); },
};

/** Slow two-oscillator pad; root note changes with the zone. */
export function startPad(zoneIndex) {
  if (!ctx || muted) return;
  stopPad();
  const roots = [110, 98, 87.3];
  const root = roots[zoneIndex % 3];
  const g = ctx.createGain();
  g.gain.value = 0.035;
  g.connect(master);
  padNodes = [root, root * 1.5, root * 2].map((f) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine'; osc.frequency.value = f;
    osc.connect(g); osc.start();
    return osc;
  });
  padNodes.push(g);
}

export function stopPad() {
  if (!padNodes) return;
  for (const n of padNodes) { try { n.stop ? n.stop() : n.disconnect(); } catch { /* already stopped */ } }
  padNodes = null;
}
