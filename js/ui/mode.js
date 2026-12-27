// 遊戲模式：陸軍棋或陸海空全域。各頁共用同一個選擇，記在這台裝置。
import { GAMES } from '../core/games.js';
import { emblem, h } from './dom.js';
import { load, save } from './store.js';

const FACE = { army: [[0], '每方 25 枚，一次一步'], theater: [[0, 1, 2], '每方 63 枚，三軍協同'] };
const subs = new Set();
const saved = load('game', null);
let now = Object.hasOwn(GAMES, saved) ? saved : 'theater';

export const mode = () => now;
export const onMode = (fn) => { subs.add(fn); };
export function setMode(key) {
  if (key === now || !Object.hasOwn(GAMES, key)) return;
  now = key;
  save('game', key);
  subs.forEach((fn) => fn(key));
}

/** 切換模式的兩個按鈕。每一頁各放一組，永遠同步。 */
export function modeSwitch() {
  const items = Object.values(GAMES).map((G) => {
    const [branches, note] = FACE[G.key];
    return h('button', { type: 'button', role: 'radio', class: 'mode-i', data: { v: G.key }, onclick: () => setMode(G.key) },
      h('strong', null, G.name, h('span', { class: 'mode-e' }, branches.map((b) => emblem(b, 17)))), h('span', { text: note }));
  });
  const el = h('div', { class: 'mode', role: 'radiogroup', 'aria-label': '遊戲模式' }, items);
  const paint = () => items.forEach((b) => {
    const on = b.dataset.v === now;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  el.addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const nx = items.find((b) => b !== document.activeElement);
    nx.focus();
    nx.click();
  });
  onMode(paint);
  paint();
  return el;
}
