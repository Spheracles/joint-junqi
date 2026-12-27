// 遊戲概覽裡的兩塊互動圖：棋盤提示示範、棋盤導覽。都直接使用真正的棋盤與規則引擎。
import { FACILITIES, NODES, RAIL, CELLS, mirror } from '../core/board.js';
import { nameOfType } from '../core/pieces.js';
import { HOME, State, actionsOf } from '../core/rules.js';
import { DEMOS } from '../data/demos.js';
import { HINT } from '../data/hint.js';
import { BoardView } from './board-view.js';
import { choice, h, put } from './dom.js';
import { Match } from './match.js';

/** 一枚棋子這一刻走得到與打得到的格子。 */
export function reach(S, id) {
  const acts = actionsOf(S, id).filter((a) => a.k === 'mv' || a.k === 'fly');
  const hits = new Set();
  const moves = new Set();
  for (const a of acts) {
    if (a.k === 'mv') (S.at[a.to] >= 0 ? hits : moves).add(a.to);
    else if (a.tg >= 0) hits.add(a.tg);
    else moves.add(a.to);
  }
  return { hits: [...hits], moves: [...moves] };
}

export function hintFigure() {
  const el = h('section', { class: 'fig' });
  const board = new BoardView({ controls: false, label: '示範盤面' });
  const note = h('div', { class: 'fig-t', 'aria-live': 'polite' });
  const m = Match.fromRecord(DEMOS[0], 'replay');
  m.seek(HINT.n);
  const S = m.view(0);
  const text = {
    army: (t) => [`${nameOfType(t)}可以走到黃點`, '陸軍每道命令走兩格，不能斜走，也不能越過其他棋子。踏上鐵路時可以走得更遠。'],
    navy: (t) => [`${nameOfType(t)}在海上走三格`, '黃點是這艘軍艦到得了的海格。主力艦與巡洋艦還能從這裡登上對岸。'],
    air: (t) => [`${nameOfType(t)}沿著白色航線飛`, '飛機可以越過任何棋子，但途中若有敵方高射炮或戰鬥機，可能會被擊落。'],
    hit: (t) => [`${nameOfType(t)}可以攻擊紅框裡的敵棋`, '點一下紅框，會先列出勝、敗與同歸於盡的機率，以及對方最可能是誰；確認之後才會真的出手。'],
  };
  const show = (k) => {
    const id = HINT[k];
    const cell = S.C[id];
    const x = reach(S, id);
    board.sync(S);
    board.hint({ sel: cell, moves: x.moves, hits: k === 'hit' ? x.hits : [], air: k === 'air' });
    const [title, body] = text[k](S.T[id]);
    put(note, h('h4', { text: title }), h('p', { text: body }));
    const all = [cell, ...x.moves, ...(k === 'hit' ? x.hits : [])];
    const ys = all.map((c) => (c / 17) | 0);
    const xs = all.map((c) => c % 17);
    const span = Math.max(Math.max(...xs) - Math.min(...xs) + 3, Math.max(...ys) - Math.min(...ys) + 3, 7);
    const mid = Math.round((Math.max(...ys) + Math.min(...ys)) / 2) * 17 + Math.round((Math.max(...xs) + Math.min(...xs)) / 2);
    view = () => board.zoomTo(17.6 / span, mid);
    view();
  };
  let view = () => {};
  const opts = [['army', '陸軍'], ['navy', '海軍'], ['air', '空軍'], ['hit', '攻擊']];
  put(el, h('div', { class: 'fig-b' }, board.el), h('div', { class: 'fig-s' }, h('h3', { text: '看懂棋盤上的提示' }), choice('示範', opts, 'army', show), note));
  new ResizeObserver(() => view()).observe(board.el);
  show('army');
  return el;
}

const AREAS = {
  city: ['城市', '雙方各三座。軍旗一定藏在自己的其中一座城市裡，另外兩座可以用來誤導對手。'],
  depot: ['兵站', '雙方各一座，是武器與裝甲兵的補給來源。被對手佔領後，飛彈與原子炮不能攻擊，其他武器只能走一格。'],
  camp: ['行營', '雙方各兩座。官兵待在裡面不會被官兵攻擊，並且可以向八個方向進出。'],
  anchor: ['錨點', '雙方各兩座，在自己的海岸旁。失去錨點會縮短軍艦航程，全部失去就不能登陸與岸轟。'],
  airbase: ['機場', '雙方各兩座，在棋盤的四個角落。飛機由此沿航線出動，也必須小心停在機場時被地面部隊偷襲。'],
  rail: ['鐵路與鐵橋', '左右兩側與上下兩端連成一圈的鐵路。海面上的兩段是跨海鐵橋，陸軍只有從這裡，或搭直升機，才能渡海。'],
  route: ['航線', '五條航線在棋盤正中央的 I9 交會。飛機只能沿著這些節點移動。'],
  home: ['佈陣區', '開局時每方 63 枚棋子可以擺放的格子。武器限兵站三格內，軍艦限錨點附近，飛機限機場與旁邊的航線起點。'],
};
const cellsOf = (k) => {
  if (k === 'rail') return Array.from({ length: CELLS }, (_, i) => i).filter((i) => RAIL[i]);
  if (k === 'route') return NODES;
  if (k === 'home') return [...HOME, ...HOME.map(mirror)];
  return FACILITIES.filter((f) => f.kind === k).map((f) => f.cell);
};

export function mapFigure() {
  const board = new BoardView({ controls: false, label: '空白棋盤' });
  const S = new State();
  for (const f of FACILITIES) S.ctl[f.id] = f.side;
  board.sync(S);
  const note = h('div', { class: 'fig-t', 'aria-live': 'polite' });
  const show = (k) => {
    board.hint({ picks: cellsOf(k), air: k === 'route' });
    put(note, h('p', null, h('strong', { text: `${AREAS[k][0]}　` }), AREAS[k][1]));
  };
  show('city');
  return h('div', { class: 'fig map' }, h('div', { class: 'fig-s' }, choice('棋盤導覽', Object.entries(AREAS).map(([k, v]) => [k, v[0]]), 'city', show), note), h('div', { class: 'fig-b' }, board.el));
}
