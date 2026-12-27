// 資訊卡的共用零件：棋子牌、未明敵棋、勝算條。各玩法自己的棋子與設施說明在 theater.js、army.js。
import { emblem, h } from './dom.js';

export const percent = (p) => `${Math.round(p * 100)}%`;

/** 靜態棋子牌，用在卡片、圖鑑與列表。G 為玩法。 */
export function tile(G, t, side, cls = '') {
  const hid = t >= G.TYPES;
  return h('span', { class: `tile pc g-${G.key} s${side} b${G.BRANCH[t]}${hid ? ' hid' : ''} ${cls}`.trim() },
    h('span', { class: 'pc-b' }, hid ? emblem(G.BRANCH[t]) : h('b', { text: G.PIECES[t].face })));
}

export const head = (G, t, side, title, sub) => h('div', { class: 'card-h' }, tile(G, t, side),
  h('div', null, h('h3', { text: title }), h('p', { class: 'muted small', text: sub })));

export const flags = (list) => list.length > 0 && h('p', { class: 'flags' }, list.map((x) => h('span', { class: 'tag', text: x })));

export const skillList = (skills) => skills.length > 0 && h('details', { class: 'more' }, h('summary', { text: `能力：${skills.map((x) => x[0]).join('、')}` }),
  skills.map(([n, d]) => h('p', { class: 'small' }, h('strong', { text: `${n}　` }), d)));

/** 未明敵棋：列出最可能的身分。 */
export function suspectCard(G, V, id, guess, moves) {
  const t = V.T[id];
  const cell = V.C[id];
  return h('div', { class: 'ctx-in' },
    head(G, t, G.sideOf(id), `${G.nameOf(cell)} 的${G.nameOfType(t)}`, moves ? `曾行動 ${moves} 次` : '開局至今未移動'),
    h('p', { class: 'small', text: guess.total > 1 ? `還有 ${guess.total} 種可能，機率最高的是：` : '依公開資訊已可斷定：' }),
    h('ul', { class: 'bars' }, guess.list.map(([k, p]) => h('li', null,
      h('span', { text: G.nameOfType(k) }), h('i', { style: { '--p': Math.max(0.02, p) } }), h('b', { class: 'num', text: percent(p) })))));
}

/** 攻擊前的勝算條。 */
export function oddsBar(o) {
  const parts = [['win', '勝', o.win], ['both', '同歸', o.both], ['none', '無結果', o.none], ['lose', '敗', o.lose]].filter(([, , p]) => p > 0.004);
  return h('div', { class: 'odds', role: 'img', 'aria-label': parts.map(([, n, p]) => `${n} ${percent(p)}`).join('，') },
    h('div', { class: 'odds-bar' }, parts.map(([c, , p]) => h('i', { class: c, style: { '--p': p } }))),
    h('div', { class: 'odds-l' }, parts.map(([c, n, p]) => h('span', { class: c }, `${n} `, h('b', { class: 'num', text: percent(p) })))));
}
