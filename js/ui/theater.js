// 陸海空全域在畫面上特有的部分：棋子與設施說明、命令狀態、佈陣範本、開局選項。
// 每個匯出的名稱都與 army.js 相同，由 skins.js 依玩法取用。
import { GAMES } from '../core/games.js';
import { PIECE_INFO } from '../data/guide.js';
import { flags, head, skillList } from './cards.js';
import { h } from './dom.js';
import { SIDE_NAME } from './tell.js';

const G = GAMES.theater;
const { BRANCH, BRANCH_NAME, FACILITIES, FACILITY_NAME, FAC_AT, IS_FIXED, PIECES, RANK, RULE, T, isCut, isParked, nameOf, nameOfType, sideOf } = G;

const RANK_NAME = ['兵級', '排長級', '連長級', '營長級', '團長級', '旅長級', '師長級', '軍長級', '兵團司令級', '總司令'];
/** 棋子的軍階；不比軍階的回傳空字串。 */
export const rankOf = (t) => (RANK[t] >= 0 && t !== T.FLG ? `${t >= T.BB ? '登陸後視為' : ''}${RANK_NAME[RANK[t]]}` : '');
/** 模型旁邊的提示：軍階，或是為什麼沒有軍階。 */
export const rankLine = (t) => (t >= G.TYPES ? '身分尚未公開' : t === T.CIC ? '軍階：最高' : !rankOf(t) ? `不比軍階，${PIECES[t].group}` : t >= T.BB ? rankOf(t) : `軍階：${rankOf(t)}`);

/** 己方（或已翻開）棋子的說明。 */
export function pieceCard(V, id, own) {
  const t = V.T[id];
  const info = PIECE_INFO[t];
  const notes = [];
  if (own && V.R[id]) notes.push('身分已暴露');
  if (t === T.RIF && V.H[id] >= 1) notes.push('陣地固守中');
  if (t === T.ARM && own) notes.push(V.U[id] >= RULE.supplyTurns ? '補給中斷，能力失效' : V.U[id] ? `離開補給 ${V.U[id]} 回合` : '補給正常');
  if (t === T.GB && V.X[id]) notes.push('須先離開岸線才能再開火');
  if (PIECES[t].group === '陸軍武器' && isCut(V, sideOf(id))) notes.push('兵站斷鏈，行動受限');
  if (BRANCH[t] === 2 && isParked(V, id)) notes.push('停放在機場');
  const rank = rankOf(t);
  return h('div', { class: 'ctx-in' },
    head(G, t, sideOf(id), nameOfType(t), `${nameOf(V.C[id])}，${info.role}${rank && `，${rank}`}`),
    flags(notes),
    h('p', { class: 'small', text: IS_FIXED[t] && t !== T.FRT ? info.tip : `${info.move}。` }),
    skillList(info.skills));
}

/** 空格上的設施；一般的格子回傳 null。 */
export function siteCard(V, cell) {
  const f = FACILITIES[FAC_AT[cell]];
  if (!f) return null;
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

/** 回合卡上的命令狀態：三軍各還有沒有命令。 */
export function chips(S) {
  const single = S.cfg.mode === 'single';
  const names = single ? ['任一軍種'] : BRANCH_NAME;
  return [names.map((n, b) => {
    const on = single ? S.ord[3] > 0 : S.ord[b] > 0 && S.used < S.cap;
    return h('span', { class: `chip${on ? ' on' : ''}`, title: on ? '還有一道命令' : '已用完或無法行動' }, n);
  }), S.bonus > 0 && h('span', { class: 'chip on extra', text: '轉令 +1' }), S.cap < 99 && h('span', { class: 'chip warn', text: '通聯癱瘓' })];
}

/** 選了棋子卻不能下令的原因。 */
export const spent = (V, t) => (V.cap < 99 ? '通聯癱瘓中，本回合只有一道命令。' : `本回合的${BRANCH_NAME[BRANCH[t]]}命令已經用完。`);

/** 雙方各處設施目前在誰手上。 */
export function sites(S) {
  const site = (k) => h('ul', { class: 'sites' }, FACILITIES.filter((f) => f.side === k).map((f) => h('li', null,
    h('i', { class: `flag s${S.ctl[f.id]}` }), `${f.name} ${FACILITY_NAME[f.kind]}`, f.kind === 'depot' && isCut(S, k) && h('span', { class: 'tag', text: '斷鏈' }))));
  return h('div', { class: 'two' }, [0, 1].map((k) => h('section', { class: 'st' }, h('h4', null, h('span', { class: `tag s${k}`, text: `${SIDE_NAME[k]}本土` })), site(k))));
}

/** 戰況最後的補充；side 為 −1 時是旁觀。 */
export function extra(S, side) {
  const used = (n) => (S.once[n + side] ? '已用' : '可用');
  return side >= 0 && h('p', { class: 'small muted', text: `每局一次的能力：戰場轉令${used(0)}、機降${used(2)}、電子標定${used(4)}。` });
}

export const ROOMY = true; // 棋盤格子多，對戰時不設右側欄，把寬度全部讓給棋盤（見 desk.js）

export const passes = true; // 可以主動結束回合
export const HEAVY = 36; // 失去子力值這麼高的棋子，幕僚會特別出聲
export const SCORE = '戰果'; // 裁判計分的分數叫什麼
export const IDLE = '點選自己的棋子下令。黃點是可以去的地方，紅框是可以攻擊的敵棋；棋子右上角的小黃點表示身分已公開。';

// ── 佈陣 ──
/** 佈陣範本。axis 以 17 列那座鐵橋為正：紅軍面向海峽時在左手邊，藍軍則在右手邊。 */
export const presets = (side) => [
  ['均衡佈陣', { axis: 0 }, '攻守各半，適合第一次遊玩。'],
  ['左翼強攻', { axis: side ? -1 : 1, mass: 1.6, guard: 0.9 }, '從你的陣地往前看，主力集中在左邊的鐵橋附近。'],
  ['右翼強攻', { axis: side ? 1 : -1, mass: 1.6, guard: 0.9 }, '從你的陣地往前看，主力集中在右邊的鐵橋附近。'],
  ['鐵壁護旗', { guard: 1.7, flag: [0.6, 2, 0.6], mass: 0.7, decoy: 1.1 }, '軍旗周圍重兵把守，另設一座假旗城。'],
  ['海岸防線', { coast: 1.7, guard: 1.1, mass: 0.9 }, '炮壘與重武器靠近海岸，防止登陸。'],
];
export const DEPLOY_HINT = '軍旗必須在三座城市之一。武器放在兵站三格內，軍艦放在錨點附近，飛機放在機場與旁邊的航線起點。';
/** 棋盤太小時，先放大到哪一格附近。 */
export const homeCell = (side) => FACILITIES[side ? 13 : 3].cell;

// ── 開局選項：[設定欄位, 標題, { 代號: [名稱, 說明, 規則設定] }] ──
export const OPTIONS = [
  ['turn', '回合制度', {
    joint: ['三軍聯合制', '每回合陸、海、空軍各可下一道命令。', { mode: 'joint' }],
    single: ['傳統單令制', '每回合只動一枚棋子，節奏與傳統陸軍棋相同。', { mode: 'single' }],
  }],
  ['length', '對局長度', {
    full: ['完整對局', '最多 150 回合，約 40 到 80 分鐘。', { rounds: 150, quiet: 40 }],
    fast: ['快局', '最多 60 回合，時間到由裁判依戰果判定。', { rounds: 60, quiet: 25 }],
  }],
];
