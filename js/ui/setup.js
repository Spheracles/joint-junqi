// 開局前的共用選項：回合制、對局長度、先後手、棋力。
import { LEVELS } from '../ai/host.js';
import { load, save } from './store.js';
import { choice, h } from './dom.js';

export const TURNS = {
  joint: ['三軍聯合制', '每回合陸、海、空軍各可下一道命令。'],
  single: ['傳統單令制', '每回合只動一枚棋子，節奏與傳統陸軍棋相同。'],
};
export const LENGTHS = {
  full: ['完整對局', '最多 150 回合，約 40 到 80 分鐘。', { rounds: 150, quiet: 40 }],
  fast: ['快局', '最多 60 回合，時間到由裁判依戰果判定。', { rounds: 60, quiet: 25 }],
};
export const SIDES = { 0: ['紅軍先手', '佔西岸，先行動。'], 1: ['藍軍後手', '佔東岸，後行動。'], any: ['隨機', '開局時抽籤決定。'] };
export const LEVEL_TEXT = {
  max: ['最強', '每道命令都會往後推演，是預設的棋力。'],
  std: ['標準', '不往後推演，偶爾會看漏。'],
  easy: ['入門', '判斷較粗略，適合熟悉規則。'],
};
if (Object.keys(LEVELS).some((k) => !LEVEL_TEXT[k])) throw new Error('棋力說明不完整');

/** 讀取上次的選擇；資料損壞或過期時改用預設值。 */
export function remembered(name, defaults, valid) {
  const old = load(name, {});
  const out = { ...defaults };
  for (const k of Object.keys(defaults)) if (old && k in old && (!valid[k] || valid[k](old[k]))) out[k] = old[k];
  return out;
}
export const remember = (name, value) => save(name, value);

/** 一組附說明的選項。 */
export function option(label, table, value, onchange) {
  const note = h('p', { class: 'small muted', text: table[value][1] });
  return h('div', null, h('span', { class: 'field-l', text: label }),
    choice(label, Object.entries(table).map(([k, v]) => [k, v[0]]), String(value), (v) => { note.textContent = table[v][1]; onchange(v); }), note);
}

export const cfgOf = (o) => ({ mode: o.turn, ...LENGTHS[o.length][2] });
export const drawSide = (v) => (v === 'any' ? (Math.random() < 0.5 ? 0 : 1) : Number(v));
export const newSeed = () => (Math.random() * 1e9) | 0;
