// 用 WebAudio 即時合成的短音效，不需要任何音檔。首次點擊後才會啟用。
import { settings } from './store.js';

let ctx = null;
export function unlock() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch { /* 沒有音效也能玩 */ }
}
addEventListener('pointerdown', unlock, { once: true });
addEventListener('keydown', unlock, { once: true });

function tone(freq, at, len, type = 'triangle', vol = 0.12, slide = 0) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + len + 0.02);
}
function noise(at, len, vol = 0.16, cut = 900) {
  const n = Math.floor(ctx.sampleRate * len);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = buf;
  f.type = 'lowpass';
  f.frequency.value = cut;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(at);
}

const FX = {
  pick: (t) => tone(620, t, 0.06, 'triangle', 0.05),
  move: (t) => { noise(t, 0.05, 0.1, 1400); tone(210, t, 0.08, 'sine', 0.12, -60); },
  fight: (t) => { noise(t, 0.22, 0.24, 700); tone(130, t, 0.2, 'sawtooth', 0.06, -70); },
  reveal: (t) => { tone(520, t, 0.09, 'sine', 0.08); tone(780, t + 0.07, 0.12, 'sine', 0.08); },
  turn: (t) => { tone(440, t, 0.12, 'triangle', 0.09); tone(660, t + 0.1, 0.18, 'triangle', 0.09); },
  tick: (t) => tone(980, t, 0.045, 'square', 0.035),
  warn: (t) => { tone(300, t, 0.22, 'square', 0.06); tone(240, t + 0.2, 0.3, 'square', 0.06); },
  win: (t) => [392, 494, 587, 784].forEach((f, i) => tone(f, t + i * 0.13, 0.42, 'triangle', 0.1)),
  lose: (t) => [392, 349, 294, 220].forEach((f, i) => tone(f, t + i * 0.17, 0.46, 'triangle', 0.09)),
};
export function play(name) {
  if (!settings.sound || !ctx || ctx.state !== 'running') return;
  try {
    FX[name](ctx.currentTime + 0.005);
  } catch { /* 略過 */ }
}
