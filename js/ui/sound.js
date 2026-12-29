// 用 WebAudio 即時合成的短音效，不需要任何音檔。首次點擊後才會啟用。
import { settings } from './store.js';

let ctx = null;
let out = null; // 所有聲音都先經過壓縮，連發加上爆炸時才不會破音
const heard = new Set();
/** 開始能夠（或暫時不能）出聲時通知；背景音樂靠它知道什麼時候可以播放。 */
export const onAudio = (fn) => { heard.add(fn); if (ctx) fn(ctx); };
export function unlock() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      out = ctx.createDynamicsCompressor();
      out.connect(ctx.destination);
      ctx.onstatechange = () => {
        if (ctx.state !== 'running') GESTURES.forEach((k) => addEventListener(k, wake, true)); // 被來電之類的事打斷後，等下一次點擊再恢復
        heard.forEach((fn) => fn(ctx));
      };
      heard.forEach((fn) => fn(ctx));
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* 沒有音效也能玩 */ }
}
// 觸控時要到手指放開才算玩家的動作，所以按下、放開都試，直到真的發得出聲音為止
const GESTURES = ['pointerdown', 'pointerup', 'click', 'keydown'];
function wake() {
  if (ctx?.state === 'running') GESTURES.forEach((k) => removeEventListener(k, wake, true));
  else unlock();
}
GESTURES.forEach((k) => addEventListener(k, wake, true));

function tone(freq, at, len, type = 'triangle', vol = 0.12, slide = 0) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + len + 0.02);
}
/** 沙沙的聲音。type 與 to 可以做出風切、水花與引擎；to 是結束時的頻率。 */
function noise(at, len, vol = 0.16, cut = 900, type = 'lowpass', to = 0) {
  const n = Math.floor(ctx.sampleRate * len);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = buf;
  f.type = type;
  f.frequency.setValueAtTime(cut, at);
  if (to) f.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.value = vol;
  src.connect(f).connect(g).connect(out);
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
const shotAt = (t, vol = 0.2, cut = 2400) => { noise(t, 0.09, vol, cut); tone(170, t, 0.07, 'square', vol * 0.3, -110); };
const boomAt = (t, size = 1) => { noise(t, 0.35 + 0.35 * size, 0.22 + 0.1 * size, 520, 'lowpass', 90); tone(96, t, 0.3 + 0.25 * size, 'sine', 0.2 + 0.08 * size, -58); };
const many = (n, gap, fn) => { for (let i = 0; i < n; i++) fn(i * gap, i); };

/** 模型交戰的音效：出手、命中與倒下各有自己的聲音。k 為播放速度。 */
const BATTLE = {
  // 出手
  order: (t) => { [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.07, 0.14, 'square', 0.045)); },
  strike: (t) => { tone(1250, t, 0.06, 'square', 0.06); tone(1650, t + 0.08, 0.06, 'square', 0.06); noise(t + 0.02, 0.14, 0.12, 2600, 'bandpass'); },
  slash: (t) => noise(t, 0.16, 0.4, 900, 'bandpass', 5200),
  dig: (t) => noise(t, 0.16, 0.36, 600, 'bandpass', 2600),
  punch: (t) => noise(t, 0.12, 0.42, 500, 'bandpass', 1800),
  bash: (t) => noise(t, 0.14, 0.42, 400, 'bandpass', 1500),
  charge: (t) => { [392, 523, 659].forEach((f, i) => tone(f, t + i * 0.06, 0.1, 'square', 0.04)); noise(t, 0.3, 0.1, 400, 'bandpass', 1800); },
  shot: (t) => shotAt(t, 0.24),
  snipe: (t) => { shotAt(t, 0.3, 3600); noise(t + 0.06, 0.4, 0.07, 1800, 'bandpass', 500); },
  burst: (t, k) => many(7, 0.045 / k, (d) => shotAt(t + d, 0.16, 2100)),
  auto: (t, k) => many(6, 0.055 / k, (d) => shotAt(t + d, 0.2, 1500)),
  gatling: (t, k) => many(12, 0.027 / k, (d) => shotAt(t + d, 0.13, 2600)),
  strafe: (t, k) => { noise(t, 0.5 / k, 0.14, 700, 'bandpass', 2600); many(10, 0.032 / k, (d) => shotAt(t + d, 0.12, 2400)); },
  flak: (t, k) => many(8, 0.042 / k, (d, i) => { shotAt(t + d, 0.17, 1300); tone(i % 2 ? 210 : 180, t + d, 0.05, 'square', 0.03); }),
  blast: (t) => { noise(t, 0.26, 0.34, 1500, 'lowpass', 300); tone(120, t, 0.16, 'sawtooth', 0.08, -70); },
  lob: (t) => { tone(240, t, 0.1, 'sine', 0.2, -120); noise(t, 0.08, 0.14, 900); },
  toss: (t) => noise(t, 0.2, 0.34, 500, 'bandpass', 1300),
  bomb: (t) => { noise(t, 0.2, 0.28, 500, 'bandpass', 1300); many(3, 0.06, (d) => tone(1500, t + d, 0.03, 'square', 0.03)); },
  torch: (t) => noise(t, 0.26, 0.26, 700, 'bandpass', 2000),
  flare: (t) => { noise(t, 0.3, 0.16, 1200, 'bandpass', 4200); tone(700, t, 0.28, 'triangle', 0.04, 700); },
  chem: (t) => { noise(t, 0.18, 0.09, 600, 'bandpass', 1500); many(3, 0.05, (d) => tone(620 + d * 5000, t + d, 0.05, 'sine', 0.05)); },
  gas: (t) => noise(t, 0.42, 0.18, 5200, 'highpass'),
  volley: (t, k) => many(4, 0.06 / k, (d) => noise(t + d, 0.24, 0.16, 500, 'bandpass', 2800)),
  missiles: (t, k) => many(4, 0.06 / k, (d) => { noise(t + d, 0.34, 0.2, 350, 'bandpass', 2200); tone(90, t + d, 0.2, 'sawtooth', 0.04, 90); }),
  gunship: (t, k) => { many(9, 0.05 / k, (d) => noise(t - 0.1 + d, 0.05, 0.12, 300)); many(4, 0.06 / k, (d) => noise(t + d, 0.24, 0.16, 500, 'bandpass', 2800)); },
  beam: (t) => { tone(1500, t, 0.26, 'sawtooth', 0.09, -900); tone(3000, t, 0.2, 'sine', 0.08, -1700); },
  scan: (t) => many(3, 0.08, (d) => tone(1900, t + d, 0.07, 'sine', 0.07, 500)),
  sun: (t) => [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.05, 0.24, 'sine', 0.05)),
  zap: (t) => { many(6, 0.035, (d, i) => tone(i % 2 ? 1900 : 900, t + d, 0.03, 'sawtooth', 0.06)); noise(t, 0.24, 0.14, 4200, 'highpass'); },
  wave: (t) => [392, 523, 392, 659].forEach((f, i) => tone(f, t + i * 0.075, 0.1, 'sawtooth', 0.055)),
  cannon: (t) => { boomAt(t, 0.7); noise(t, 0.08, 0.3, 2600); },
  howitzer: (t) => { boomAt(t, 1); noise(t, 0.08, 0.3, 2200); },
  atomic: (t) => { boomAt(t, 1.4); tone(60, t, 0.7, 'sawtooth', 0.1, -25); },
  broadside: (t, k) => many(4, 0.07 / k, (d) => boomAt(t + d, 0.45)),
  vls: (t, k) => many(3, 0.09 / k, (d) => { noise(t + d, 0.4, 0.2, 300, 'bandpass', 2400); tone(80, t + d, 0.24, 'sawtooth', 0.04, 120); }),
  torpedo: (t) => { tone(1100, t, 0.3, 'sine', 0.09, -60); noise(t + 0.03, 0.34, 0.14, 380, 'lowpass', 900); },
  bombs: (t) => { tone(1500, t, 0.3, 'sine', 0.08, -1000); noise(t - 0.1, 0.4, 0.1, 260); },
  mine: (t) => { tone(1800, t, 0.05, 'square', 0.08); noise(t + 0.03, 0.08, 0.3, 1400, 'bandpass'); },
  snap: (t) => { tone(300, t, 0.12, 'sawtooth', 0.1, 500); },
  wavering: (t) => noise(t, 0.3, 0.3, 500, 'bandpass', 1100),
  rush: (t) => noise(t, 0.2, 0.4, 400, 'bandpass', 1700),
  // 命中
  hitSlash: (t) => { tone(2300, t, 0.22, 'triangle', 0.15, -900); tone(3100, t, 0.12, 'square', 0.03, -600); noise(t, 0.06, 0.2, 5000, 'highpass'); },
  hitDust: (t) => { noise(t, 0.2, 0.26, 700); tone(140, t, 0.14, 'triangle', 0.16, -70); },
  hitPunch: (t) => { noise(t, 0.12, 0.3, 1000); tone(190, t, 0.13, 'sine', 0.26, -120); },
  hitSpark: (t) => { tone(2700, t, 0.09, 'triangle', 0.12, -1300); noise(t, 0.08, 0.3, 3600, 'bandpass'); },
  hitBlast: (t) => boomAt(t, 0.7),
  hitBig: (t) => boomAt(t, 1.3),
  hitMine: (t) => boomAt(t, 1.2),
  hitNuke: (t) => { boomAt(t, 2); tone(46, t, 1.1, 'sine', 0.3, -14); noise(t + 0.1, 0.9, 0.2, 260); },
  hitBurst: (t) => { boomAt(t, 0.9); noise(t + 0.05, 0.6, 0.2, 1500, 'bandpass', 500); },
  hitFlak: (t, k) => many(4, 0.05 / k, (d) => boomAt(t + d, 0.25)),
  hitFire: (t) => { noise(t, 0.5, 0.24, 900, 'bandpass', 380); tone(110, t, 0.2, 'sawtooth', 0.06, -40); },
  hitGas: (t) => { tone(2500, t, 0.05, 'triangle', 0.06, 900); noise(t, 0.6, 0.15, 3600, 'bandpass', 1500); many(4, 0.09, (d) => tone(300 + d * 1200, t + 0.1 + d, 0.06, 'sine', 0.06, 160)); },
  hitZap: (t) => { noise(t, 0.2, 0.2, 5200, 'highpass'); tone(1300, t, 0.2, 'sawtooth', 0.07, -1000); },
  hitSnap: (t) => { noise(t, 0.05, 0.4, 3200); tone(900, t, 0.16, 'square', 0.09, -640); tone(1700, t + 0.01, 0.22, 'triangle', 0.07, -300); },
  clink: (t) => { tone(1900, t, 0.1, 'triangle', 0.13, -300); noise(t, 0.05, 0.24, 3000, 'bandpass'); },
  // 倒下
  topple: (t) => { many(3, 0.09, (d, i) => { noise(t + d, 0.05, 0.2 / (i + 1), 1100); tone(330 - i * 40, t + d, 0.05, 'triangle', 0.12 / (i + 1), -120); }); },
  fly: (t) => tone(500, t, 0.5, 'triangle', 0.11, 1300),
  sink: (t) => { noise(t, 0.6, 0.16, 700, 'lowpass', 200); many(6, 0.08, (d, i) => tone(260 + ((i * 97) % 200), t + 0.1 + d, 0.07, 'sine', 0.07, 180)); },
  crash: (t) => { tone(1100, t, 0.34, 'sine', 0.08, -800); boomAt(t + 0.32, 0.6); },
  wreck: (t) => { noise(t, 0.3, 0.2, 2200, 'bandpass', 700); tone(420, t, 0.12, 'square', 0.05, -260); },
};
/** 播放交戰音效；at 為幾秒之後。 */
export function battle(name, speed = 1, at = 0) {
  if (!settings.sound || !ctx || ctx.state !== 'running') return;
  try {
    BATTLE[name](ctx.currentTime + 0.12 * (name === 'gunship' || name === 'bombs') + 0.005 + at, speed);
  } catch { /* 略過 */ }
}

export function play(name) {
  if (!settings.sound || !ctx || ctx.state !== 'running') return;
  try {
    FX[name](ctx.currentTime + 0.005);
  } catch { /* 略過 */ }
}
