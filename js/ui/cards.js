// 對局側欄的資訊卡：己方棋子、敵方棋子、設施。
import { FACILITIES, FACILITY_NAME, FAC_AT, nameOf } from '../core/board.js';
import { BRANCH, IS_FIXED, PIECES, RANK, T, TYPES, nameOfType } from '../core/pieces.js';
import { RULE, isCut, isParked, sideOf } from '../core/rules.js';
import { PIECE_INFO } from '../data/guide.js';
import { emblem, h } from './dom.js';
import { SIDE_NAME } from './tell.js';

export const RANK_NAME = ['兵級', '排長級', '連長級', '營長級', '團長級', '旅長級', '師長級', '軍長級', '兵團司令級', '總司令'];
export const percent = (p) => `${Math.round(p * 100)}%`;

/** 靜態棋子牌，用在卡片、圖鑑與列表。 */
export function tile(t, side, cls = '') {
  const hid = t >= TYPES;
  return h('span', { class: `tile pc s${side} b${BRANCH[t]}${hid ? ' hid' : ''} ${cls}`.trim() },
    h('span', { class: 'pc-b' }, hid ? emblem(BRANCH[t]) : h('b', { text: PIECES[t].face })));
}

const head = (t, side, title, sub) => h('div', { class: 'card-h' }, tile(t, side), h('div', null, h('h3', { text: title }), h('p', { class: 'muted small', text: sub })));

/** 己方（或已翻開）棋子的說明。 */
export function pieceCard(V, id, own) {
  const t = V.T[id];
  const info = PIECE_INFO[t];
  const cell = V.C[id];
  const flags = [];
  if (own && V.R[id]) flags.push('身分已暴露');
  if (t === T.RIF && V.H[id] >= 1) flags.push('陣地固守中');
  if (t === T.ARM && own) flags.push(V.U[id] >= RULE.supplyTurns ? '補給中斷，能力失效' : V.U[id] ? `離開補給 ${V.U[id]} 回合` : '補給正常');
  if (t === T.GB && V.X[id]) flags.push('須先離開岸線才能再開火');
  if (PIECES[t].group === '陸軍武器' && isCut(V, sideOf(id))) flags.push('兵站斷鏈，行動受限');
  if (BRANCH[t] === 2 && isParked(V, id)) flags.push('停放在機場');
  const rank = RANK[t] >= 0 && t !== T.FLG ? `，${t >= T.BB ? '登陸後視為' : ''}${RANK_NAME[RANK[t]]}` : '';
  return h('div', { class: 'ctx-in' },
    head(t, sideOf(id), nameOfType(t), `${nameOf(cell)}，${info.role}${rank}`),
    flags.length > 0 && h('p', { class: 'flags' }, flags.map((x) => h('span', { class: 'tag', text: x }))),
    h('p', { class: 'small', text: IS_FIXED[t] && t !== T.FRT ? info.tip : `${info.move}。` }),
    info.skills.length > 0 && h('details', { class: 'more' }, h('summary', { text: `能力：${info.skills.map((x) => x[0]).join('、')}` }),
      info.skills.map(([n, d]) => h('p', { class: 'small' }, h('strong', { text: `${n}　` }), d))));
}

/** 未明敵棋：列出最可能的身分。 */
export function suspectCard(V, id, guess, moves) {
  const t = V.T[id];
  const cell = V.C[id];
  return h('div', { class: 'ctx-in' },
    head(t, sideOf(id), `${nameOf(cell)} 的${nameOfType(t)}`, moves ? `曾行動 ${moves} 次` : '開局至今未移動'),
    h('p', { class: 'small', text: guess.total > 1 ? `還有 ${guess.total} 種可能，機率最高的是：` : '依公開資訊已可斷定：' }),
    h('ul', { class: 'bars' }, guess.list.map(([k, p]) => h('li', null,
      h('span', { text: nameOfType(k) }), h('i', { style: { '--p': Math.max(0.02, p) } }), h('b', { class: 'num', text: percent(p) })))));
}

export function siteCard(V, cell) {
  const f = FACILITIES[FAC_AT[cell]];
  const text = {
    city: '軍旗可能藏在城市裡。步槍兵在此防守，能與任何官兵同歸於盡。',
    depot: '武器與裝甲兵的補給來源。失守後，飛彈與原子炮不能攻擊，其他武器只能走 1 格。',
    camp: '官兵在此不會被官兵攻擊，可以八方向進出。',
    anchor: '每失去一座，己方軍艦航程少 1 格；兩座都失去時不能登陸與岸轟。',
    airbase: '每失去一座，己方飛機航程少 2 個節點。',
  }[f.kind];
  return h('div', { class: 'ctx-in' },
    h('h3', { text: `${f.name} ${SIDE_NAME[f.side]}${FACILITY_NAME[f.kind]}` }),
    h('p', null, h('span', { class: `tag s${V.ctl[f.id]}`, text: `目前由${SIDE_NAME[V.ctl[f.id]]}控制` })),
    h('p', { class: 'small', text }));
}

/** 攻擊前的勝算條。 */
export function oddsBar(o) {
  const parts = [['win', '勝', o.win], ['both', '同歸', o.both], ['none', '無結果', o.none], ['lose', '敗', o.lose]].filter(([, , p]) => p > 0.004);
  return h('div', { class: 'odds', role: 'img', 'aria-label': parts.map(([, n, p]) => `${n} ${percent(p)}`).join('，') },
    h('div', { class: 'odds-bar' }, parts.map(([c, , p]) => h('i', { class: c, style: { '--p': p } }))),
    h('div', { class: 'odds-l' }, parts.map(([c, n, p]) => h('span', { class: c }, `${n} `, h('b', { class: 'num', text: percent(p) })))));
}
