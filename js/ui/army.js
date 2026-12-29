// 陸軍棋在畫面上特有的部分：棋子與位置說明、佈陣範本、開局選項。
// 每個匯出的名稱都與 theater.js 相同，由 skins.js 依玩法取用。
import { GAMES } from '../core/games.js';
import { PIECE_INFO } from '../data/army/guide.js';
import { flags, head, skillList } from './cards.js';
import { h } from './dom.js';
import { SIDE_NAME } from './tell.js';

const G = GAMES.army;
const { IS_CAMP, IS_FIXED, IS_HQ, RANK, landOf, nameOf, nameOfType, sideOf } = G;

const ORDINAL = ['', '最低', '第八', '第七', '第六', '第五', '第四', '第三', '第二', '最高'];
/** 棋子的軍階；不比軍階的回傳空字串。 */
export const rankOf = (t) => (RANK[t] ? `軍階${ORDINAL[RANK[t]]}` : '');
/** 模型旁邊的提示：軍階，或是為什麼沒有軍階。 */
export const rankLine = (t) => (t >= G.TYPES ? '身分尚未公開' : RANK[t] ? `軍階：${ORDINAL[RANK[t]]}` : `不比軍階，${G.PIECES[t].group}`);

/** 己方（或已亮明）棋子的說明。 */
export function pieceCard(V, id, own) {
  const t = V.T[id];
  const cell = V.C[id];
  const info = PIECE_INFO[t];
  const notes = [];
  if (own && V.R[id]) notes.push('位置已公開');
  if (IS_CAMP[cell]) notes.push('在行營裡，不會被攻擊');
  if (IS_HQ[cell] && !IS_FIXED[t]) notes.push('在大本營裡，不能再移動');
  return h('div', { class: 'ctx-in' },
    head(G, t, sideOf(id), nameOfType(t), `${nameOf(cell)}，${info.role}`),
    flags(notes),
    h('p', { class: 'small', text: IS_FIXED[t] ? info.tip : `${info.move}。` }),
    skillList(info.skills));
}

/** 空著的行營與大本營；一般的兵站回傳 null。 */
export function siteCard(V, cell) {
  if (!IS_CAMP[cell] && !IS_HQ[cell]) return null;
  return h('div', { class: 'ctx-in' },
    h('h3', { text: `${nameOf(cell)} ${SIDE_NAME[landOf(cell)]}${IS_CAMP[cell] ? '行營' : '大本營'}` }),
    h('p', { class: 'small', text: IS_CAMP[cell] ? '棋子待在裡面不會被攻擊，可以往八個方向進出。' : '軍旗藏在兩座大本營的其中一座。任何棋子進來之後，就不能再移動。' }));
}

/** 每回合只走一枚棋子，不需要顯示命令狀態。 */
export const chips = () => null;
export const spent = () => '';
export const extra = () => null;
export const sites = () => null;
export const ROOMY = false; // 棋盤是直的，右側欄不會擠到它

export const passes = false; // 一定要走棋，不能主動結束回合
export const HEAVY = 36; // 失去子力值這麼高的棋子，幕僚會特別出聲
export const SCORE = '剩餘兵力'; // 裁判計分的分數叫什麼
export const IDLE = '點選自己的棋子，再點要去的地方，走完就換對手。黃點是可以去的地方，紅框是可以攻擊的敵棋。';

// ── 佈陣 ──
/** 佈陣範本；左右都以自己的方向來看，因此紅藍共用。 */
export const presets = () => [
  ['均衡佈陣', {}, '攻守各半，適合第一次遊玩。'],
  ['左翼強攻', { axis: -1, mass: 1.7, bold: 0.8, guard: 0.8 }, '從你的陣地往前看，主力集中在左邊的鐵路。'],
  ['右翼強攻', { axis: 1, mass: 1.7, bold: 0.8, guard: 0.8 }, '從你的陣地往前看，主力集中在右邊的鐵路。'],
  ['鐵壁護旗', { guard: 1.8, mass: 0.6, bold: 0.2, decoy: 0 }, '地雷圍住軍旗，大棋留在後方接應。'],
  ['虛張聲勢', { decoy: 1, guard: 0.9, bold: 0.7 }, '把地雷分到另一座大本營旁，引對手猜錯軍旗的位置。'],
];
export const DEPLOY_HINT = '軍旗必須在兩座大本營之一。地雷只能放在最後兩列，炸彈不能放在最前面一列，行營要先空著。';
/** 棋盤太小時，先放大到哪一格附近。 */
export const homeCell = (side) => G.cellOf(side ? 'C10' : 'C3');

// ── 開局選項：[設定欄位, 標題, { 代號: [名稱, 說明, 規則設定] }] ──
export const OPTIONS = [
  ['length', '對局長度', {
    full: ['完整對局', '最多 200 回合，通常 10 到 30 分鐘就會分出勝負。', { rounds: 200, quiet: 40 }],
    fast: ['快局', '最多 50 回合，時間到由裁判依剩餘兵力判定。', { rounds: 50, quiet: 20 }],
  }],
];
/** 已經取消、只會出現在舊棋譜裡的規則：[設定欄位, 內容, 名稱]。 */
export const RETIRED = [['mine', 'stay', '地雷留在原地']];
