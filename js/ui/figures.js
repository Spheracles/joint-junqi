// 遊戲概覽裡的兩塊互動圖：棋盤提示示範、棋盤導覽。都直接使用真正的棋盤與規則引擎。
import { GAMES } from '../core/games.js';
import { SHOWS } from '../data/shows.js';
import { BoardView } from './board-view.js';
import { choice, h, put } from './dom.js';
import { Match } from './match.js';

/** 一枚棋子這一刻走得到與打得到的格子。 */
export function reach(G, S, id) {
  const acts = G.actionsOf(S, id).filter((a) => a.k === 'mv' || a.k === 'fly');
  const hits = new Set();
  const moves = new Set();
  for (const a of acts) {
    if (a.k === 'mv') (S.at[a.to] >= 0 ? hits : moves).add(a.to);
    else if (a.tg >= 0) hits.add(a.tg);
    else moves.add(a.to);
  }
  return { hits: [...hits], moves: [...moves] };
}

/** [代號, 按鈕, 標題與說明（收到棋子名稱）]。 */
const TIPS = {
  theater: [
    ['army', '陸軍', (who) => [`${who}可以走到黃點`, '陸軍每道命令走兩格，不能斜走，也不能越過其他棋子。踏上鐵路時可以走得更遠。']],
    ['navy', '海軍', (who) => [`${who}在海上走三格`, '黃點是這艘軍艦到得了的海格。主力艦與巡洋艦還能從這裡登上對岸。']],
    ['air', '空軍', (who) => [`${who}沿著發光的航線飛`, '飛機可以越過任何棋子，但途中若有敵方高射炮或戰鬥機，可能會被擊落。']],
    ['hit', '攻擊', (who) => [`${who}可以攻擊紅框裡的敵棋`, '點一下紅框，會先列出勝、敗與同歸於盡的機率，以及對方最可能是誰；確認之後才會真的出手。']],
  ],
  army: [
    ['road', '公路', (who) => [`${who}可以走到黃點`, '在公路上一次走一格，只能往上下左右。這枚棋子正在行營裡，所以連斜角也能走。']],
    ['rail', '鐵路', (who) => [`${who}沿鐵路直行`, '踏上鐵路就能一路走到底，距離不限，但不能轉彎，也不能越過其他棋子。']],
    ['eng', '工兵', (who) => [`${who}在鐵路上可以轉彎`, '只要沿途沒有棋子擋路，工兵一步就能走到鐵路上的任何位置，最適合繞到後方排除地雷。']],
    ['hit', '攻擊', (who) => [`${who}可以攻擊紅框裡的敵棋`, '點一下紅框，會先列出勝、敗與同歸於盡的機率，以及對方最可能是誰；確認之後才會真的出手。']],
  ],
};

export function hintFigure(game) {
  const G = GAMES[game];
  const { demos, hint } = SHOWS[game];
  const board = new BoardView({ game, controls: false, label: '示範盤面' });
  const note = h('div', { class: 'fig-t', 'aria-live': 'polite' });
  const m = Match.fromRecord(demos[hint.demo || 0], 'replay');
  m.seek(hint.n);
  const S = m.view(0);
  let view = () => {};
  const show = (k) => {
    const id = hint[k];
    const cell = S.C[id];
    const x = reach(G, S, id);
    const hits = k === 'hit' ? x.hits : [];
    board.sync(S);
    board.hint({ sel: cell, moves: x.moves, hits, air: k === 'air' });
    const [title, body] = TIPS[game].find(([key]) => key === k)[2](G.nameOfType(S.T[id]));
    put(note, h('h4', { text: title }), h('p', { text: body }));
    // 大棋盤只放大到用得到的範圍；陸軍棋的棋盤小，直接看全圖
    const all = [cell, ...x.moves, ...hits];
    const mid = (list) => Math.round((Math.max(...list) + Math.min(...list)) / 2);
    const cols = all.map(G.colOf);
    const rows = all.map(G.rowOf);
    const span = Math.max(Math.max(...cols) - Math.min(...cols) + 3, Math.max(...rows) - Math.min(...rows) + 3, 7);
    view = () => (game === 'army' ? board.fit() : board.zoomTo((G.COLS + 0.6) / span, G.idx(mid(cols), mid(rows))));
    view();
  };
  new ResizeObserver(() => view()).observe(board.el);
  const first = TIPS[game][0][0];
  show(first);
  return h('section', { class: `fig g-${game}` }, h('div', { class: 'fig-b' }, board.el),
    h('div', { class: 'fig-s' }, h('h3', { text: '看懂棋盤上的提示' }), choice('示範', TIPS[game].map(([k, name]) => [k, name]), first, show), note));
}

const all = (G) => Array.from({ length: G.CELLS }, (_, i) => i);
const home = (G) => [...G.HOME, ...G.HOME.map(G.mirror)];
const sites = (kind) => (G) => G.FACILITIES.filter((f) => f.kind === kind).map((f) => f.cell);
/** [代號, 名稱, 說明, 有哪些格子]。 */
const AREAS = {
  theater: [
    ['city', '城市', '雙方各三座。軍旗一定藏在自己的其中一座城市裡，另外兩座可以用來誤導對手。', sites('city')],
    ['depot', '兵站', '雙方各一座，是武器與裝甲兵的補給來源。被對手佔領後，飛彈與原子炮不能攻擊，其他武器只能走一格。', sites('depot')],
    ['camp', '行營', '雙方各兩座。官兵待在裡面不會被官兵攻擊，並且可以向八個方向進出。', sites('camp')],
    ['anchor', '錨點', '雙方各兩座，在自己的海岸旁。失去錨點會縮短軍艦航程，全部失去就不能登陸與岸轟。', sites('anchor')],
    ['airbase', '機場', '雙方各兩座，在棋盤的四個角落。飛機由此沿航線出動，也必須小心停在機場時被地面部隊偷襲。', sites('airbase')],
    ['rail', '鐵路與鐵橋', '棋盤四周連成一圈的鐵路。海面上的兩段是跨海鐵橋，陸軍只有從這裡，或搭直升機，才能渡海。', (G) => all(G).filter((i) => G.RAIL[i])],
    ['route', '航線', '五條航線在棋盤正中央的 I9 交會。飛機只能沿著這些節點移動。', (G) => G.NODES],
    ['home', '佈陣區', '開局時每方 63 枚棋子可以擺放的格子。武器限兵站三格內，軍艦限錨點附近，飛機限機場與旁邊的航線起點。', home],
  ],
  army: [
    ['camp', '行營', '雙方各五座。棋子待在裡面不會被攻擊，並且可以向八個方向進出。開局時必須空著。', (G) => all(G).filter((i) => G.IS_CAMP[i])],
    ['hq', '大本營', '雙方各兩座。軍旗一定藏在自己的其中一座裡，另一座可以用來誤導對手。任何棋子進去之後，就不能再移動。', (G) => G.HQS.flat()],
    ['rail', '鐵路', '前線與第二列的橫線，加上左右兩側的直線。一般棋子只能沿著它直行，工兵還可以轉彎。', (G) => all(G).filter((i) => G.RAIL[i])],
    ['gate', '通道', '兩軍之間隔著山界，只有 A、C、E 三欄的鐵路相通。攻守雙方都會爭奪這六個位置。', (G) => ['A6', 'C6', 'E6', 'A7', 'C7', 'E7'].map(G.cellOf)],
    ['mine', '地雷區', '地雷只能放在自己的最後兩列。看到這裡有從沒動過的棋子，就要小心。', (G) => home(G).filter((i) => G.depthOf(i) <= 1)],
    ['home', '佈陣區', '行營以外的 25 個位置，開局時剛好放滿 25 枚棋子。軍旗限大本營，地雷限最後兩列，炸彈不能放在最前面一列。', (G) => home(G).filter((i) => !G.IS_CAMP[i])],
  ],
};

export function mapFigure(game) {
  const G = GAMES[game];
  const board = new BoardView({ game, controls: false, label: '空白棋盤' });
  const S = new G.State();
  for (const f of G.FACILITIES || []) S.ctl[f.id] = f.side;
  board.sync(S);
  const note = h('div', { class: 'fig-t', 'aria-live': 'polite' });
  const show = (k) => {
    const [, name, text, cells] = AREAS[game].find(([key]) => key === k);
    board.hint({ picks: cells(G), air: k === 'route' });
    put(note, h('p', null, h('strong', { text: `${name}　` }), text));
  };
  const first = AREAS[game][0][0];
  show(first);
  return h('div', { class: `fig map g-${game}` }, h('div', { class: 'fig-s' }, choice('棋盤導覽', AREAS[game].map(([k, name]) => [k, name]), first, show), note), h('div', { class: 'fig-b' }, board.el));
}
