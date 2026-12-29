// 開局前的共用選項：依遊戲模式不同的規則設定、先後手、棋力。
import { LEVELS } from '../ai/host.js';
import { gameOf } from '../core/games.js';
import { load, save } from './store.js';
import { choice, h } from './dom.js';
import { mode, onMode } from './mode.js';
import { SKINS } from './skins.js';

export const SIDES = { 0: ['紅軍先手', '由你先行動。'], 1: ['藍軍後手', '由對手先行動。'], any: ['隨機', '開局時抽籤決定。'] };
export const LEVEL_TEXT = {
  max: ['最強', '每道命令都會往後推演，是預設的棋力。'],
  std: ['標準', '不往後推演，偶爾會看漏。'],
  easy: ['入門', '判斷較粗略，適合熟悉規則。'],
};
if (Object.keys(LEVELS).some((k) => !LEVEL_TEXT[k])) throw new Error('棋力說明不完整');

// 兩種模式的規則選項各自記住，切換模式時不會互相影響；欄位名稱前面加上模式代號
const slot = (game, key) => (game === 'theater' ? key : `${game}-${key}`);
const each = (fn) => Object.entries(SKINS).flatMap(([game, skin]) => skin.OPTIONS.map(([key, , table]) => fn(slot(game, key), table)));
/** 規則選項的預設值與檢查方式，供 remembered() 使用；每個選項的第一項就是預設。 */
export const RULE_DEFAULTS = Object.fromEntries(each((k, table) => [k, Object.keys(table)[0]]));
export const RULE_VALID = Object.fromEntries(each((k, table) => [k, (v) => Object.hasOwn(table, v)]));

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

/** 目前模式的規則選項；切換模式時自動換成另一組。o 是記住的設定，onchange 在改變後呼叫。 */
export function ruleOptions(o, onchange) {
  const box = h('div', { class: 'opts-in' });
  const paint = () => {
    const game = mode();
    box.replaceChildren(...SKINS[game].OPTIONS.map(([key, label, table]) => {
      const k = slot(game, key);
      return option(label, table, o[k], (v) => { o[k] = v; onchange(); });
    }));
  };
  onMode(paint);
  paint();
  return box;
}

/** 設定 → 對局的規則設定。 */
export function cfgOf(game, o) {
  return Object.assign({ game }, ...SKINS[game].OPTIONS.map(([key, , table]) => table[o[slot(game, key)]][2]));
}
/** 對局的規則設定用到哪些選項：[標題, [名稱, 說明, 規則設定]]。認不得的內容一律當成預設。 */
function chosen(cfg) {
  const G = gameOf(cfg);
  const full = { ...G.DEFAULT_CONFIG, ...cfg };
  return SKINS[G.key].OPTIONS.map(([, label, table]) => {
    const all = Object.values(table);
    return [label, all.find(([, , rule]) => Object.entries(rule).every(([k, v]) => full[k] === v)) || all[0], all[0]];
  });
}
/** 別人送來的規則設定：只留下這裡提供的選項。 */
export const cleanCfg = (cfg) => Object.assign({ game: gameOf(cfg).key }, ...chosen(cfg).map(([, pick]) => pick[2]));
/** 這份設定用到哪些已經取消的規則；只有舊棋譜會有。 */
export const retired = (cfg) => (SKINS[gameOf(cfg).key].RETIRED || []).filter(([key, value]) => cfg?.[key] === value).map(([, , name]) => name);
/** 對局的規則設定 → 看得懂的短句，例如「陸軍棋，快局」。預設的規則不必提。 */
export const cfgText = (cfg) => [gameOf(cfg).name, ...retired(cfg), ...chosen(cfg).filter(([, pick, first]) => pick !== first).map(([, [name]]) => name)].join('，');

export const drawSide = (v) => (v === 'any' ? (Math.random() < 0.5 ? 0 : 1) : Number(v));
export const newSeed = () => (Math.random() * 1e9) | 0;
