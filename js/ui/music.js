// 背景音樂：主頁、美術圖鑑、人物介紹與戰鬥畫面各有一首，換頁時淡出淡入。
// 瀏覽器要等玩家第一次點擊或按鍵才准出聲，所以先記住該播哪一首，可以出聲時再開始。
import { button, dialog, h, icon, put } from './dom.js';
import { onAudio, play as chime } from './sound.js';
import { setSetting, settings } from './store.js';

/** 曲名與循環一遍的秒數；音檔由 tools/make_music.py 產生，前後各多留了一小段。 */
const TUNES = {
  home: ['兩岸旌旗', 83.47825],
  gallery: ['展間裡的音樂盒', 68.5714375],
  people: ['卷中人', 101.8181875],
  battle: ['一步一分鐘', 123.87096875],
};
const LEAD = 0.1; // 從音檔的這個位置開始循環
const FIRST = 0.22; // 第一次播放的起點，正好在第一個音之前
const LEVEL = 0.9; // 音量開到最大時的倍率；要比棋子的音效小聲

let ctx = null;
let want = ''; // 這個畫面該播的曲子
let now = null; // 正在播的：{key, src, gain, at 起點的時刻}
const files = new Map(); // 還沒解碼的音檔
const ready = new Map(); // 解碼後的聲音很占記憶體，只留最近兩首
const spots = new Map(); // 每一首上次播到哪裡

const volume = () => LEVEL * ((settings.musicVol ?? 60) / 100) ** 1.5;
const audible = () => settings.music && volume() > 0 && ctx?.state === 'running' && !document.hidden;

function load(key) {
  if (!files.has(key)) {
    const job = fetch(`audio/${key}.mp3`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
    job.catch(() => files.delete(key)); // 網路不穩時，下次換頁再試
    files.set(key, job);
  }
  return files.get(key);
}

/** 音檔本來就是 32 kHz，用同樣的取樣率解碼，記憶體可以少三分之一。 */
async function decode(key) {
  if (ready.has(key)) return ready.get(key);
  const data = await load(key);
  let sound;
  try {
    sound = await new OfflineAudioContext(2, 1, 32000).decodeAudioData(data.slice(0));
  } catch {
    sound = await ctx.decodeAudioData(data.slice(0));
  }
  ready.set(key, sound);
  if (ready.size > 2) ready.delete([...ready.keys()].find((k) => k !== key && k !== now?.key));
  return sound;
}

function fade(gain, to, sec) {
  const t = ctx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(to, t + sec);
}

function stop(sec = 1.1) {
  if (!now) return;
  const { key, src, gain, at } = now;
  spots.set(key, (ctx.currentTime - at) % TUNES[key][1]);
  fade(gain, 0, sec);
  src.stop(ctx.currentTime + sec + 0.05);
  now = null;
}

/** 讓播放的曲子跟上現在的畫面與設定。 */
async function follow() {
  if (!ctx) return;
  if (now && (now.key !== want || !audible())) stop(document.hidden ? 0.25 : 1.1);
  if (now || !want || !audible()) return;
  const key = want;
  let sound;
  try { sound = await decode(key); } catch (e) { console.warn('背景音樂無法載入', e); return; }
  if (now || key !== want || !audible()) return; // 等待時畫面或設定已經變了
  const [, len] = TUNES[key];
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = sound;
  src.loop = true;
  src.loopStart = LEAD;
  src.loopEnd = LEAD + len;
  gain.gain.value = 0;
  src.connect(gain).connect(ctx.destination);
  const spot = spots.get(key) || 0;
  src.start(0, FIRST + spot < LEAD + len ? FIRST + spot : FIRST + spot - len);
  now = { key, src, gain, at: ctx.currentTime - spot };
  fade(gain, volume(), spot ? 1.6 : 0.5);
}

/** 換到某個畫面。戰鬥音樂每一局都從頭開始，其餘接著上次的地方。 */
export function score(key) {
  if (key !== want && key === 'battle') spots.delete(key);
  want = key;
  follow();
}

onAudio((c) => { ctx = c; follow(); });
document.addEventListener('visibilitychange', follow);

// ── 聲音設定 ──
const face = (b) => put(b, icon(settings.sound || settings.music ? 'sound' : 'mute'));

function toggle(label, note, key, onchange) {
  const b = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(settings[key]), onclick: () => {
    setSetting(key, !settings[key]);
    b.setAttribute('aria-checked', String(settings[key]));
    document.querySelectorAll('.sound-b').forEach(face);
    onchange?.();
  } }, h('span', null, h('strong', { text: label }), h('span', { class: 'small muted', text: note })), h('i', { 'aria-hidden': 'true' }));
  return b;
}

export function soundPanel() {
  const dial = h('input', {
    type: 'range', min: 5, max: 100, step: 5, value: settings.musicVol ?? 60, 'aria-label': '背景音樂音量',
    oninput: () => { setSetting('musicVol', Number(dial.value)); if (now) fade(now.gain, volume(), 0.1); },
  });
  const row = h('label', { class: 'dial', hidden: !settings.music }, h('span', { text: '音樂音量' }), dial);
  const d = dialog('聲音', [
    toggle('背景音樂', `這個畫面的曲子：《${TUNES[want]?.[0] || ''}》`, 'music', () => { row.hidden = !settings.music; follow(); }),
    row,
    toggle('音效', '走棋、吃子和提示的聲音', 'sound', () => chime('pick')),
    h('div', { class: 'row end' }, button('完成', () => d.close(), 'main')),
  ]);
  d.el.classList.add('mix');
}

/** 開啟聲音設定的按鈕；頁首與對局畫面共用。 */
export function soundButton() {
  return face(h('button', { type: 'button', class: 'iconbtn sound-b', 'aria-label': '聲音設定', onclick: soundPanel }));
}
