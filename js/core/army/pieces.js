// 傳統陸軍棋的 12 種棋子：編制、軍階與勝負。
// clash() 是這個玩法唯一的交戰判定來源：引擎、AI、棋子圖鑑、交戰查詢都用它。
import { BOTH, LOSE, WIN } from '../pieces.js';

export { BOTH, LOSE, RESULT_NAME, WIN } from '../pieces.js';

/** 棋子代碼。順序即為佈陣字串使用的 36 進位代碼，勿更動。 */
export const T = {
  CIC: 0, COR: 1, DIV: 2, BRG: 3, REG: 4, BAT: 5, COM: 6, PLT: 7, ENG: 8, MIN: 9, BOM: 10, FLG: 11,
  U: 12, // 尚未亮明的敵棋
};
export const TYPES = 12;

const G_CMD = '軍官';
const G_ENG = '工兵';
const G_SPC = '特殊棋子';
export const GROUPS = [G_CMD, G_ENG, G_SPC];

// rank：軍階（9 最高，1 為工兵，0 表示不以軍階論勝負）；value：子力值，也是裁判計分的點數
const rows = [
  // key, 全名, 枚數, 類別, 軍階, 子力值
  ['CIC', '司令', 1, G_CMD, 9, 60],
  ['COR', '軍長', 1, G_CMD, 8, 48],
  ['DIV', '師長', 2, G_CMD, 7, 36],
  ['BRG', '旅長', 2, G_CMD, 6, 26],
  ['REG', '團長', 2, G_CMD, 5, 19],
  ['BAT', '營長', 2, G_CMD, 4, 14],
  ['COM', '連長', 3, G_CMD, 3, 10],
  ['PLT', '排長', 3, G_CMD, 2, 7],
  ['ENG', '工兵', 3, G_ENG, 1, 16],
  ['MIN', '地雷', 3, G_SPC, 0, 12],
  ['BOM', '炸彈', 2, G_SPC, 0, 26],
  ['FLG', '軍旗', 1, G_SPC, 0, 1000],
];
export const PIECES = rows.map(([key, name, count, group, rank, value], id) => ({ id, key, name, face: name, count, group, branch: 0, rank, value }));
export const PER_SIDE = PIECES.reduce((n, p) => n + p.count, 0); // 25

export const nameOfType = (t) => (t < TYPES ? PIECES[t].name : '未明棋子');
/** 對手看不見身分時，這枚棋子的代碼。 */
export const maskOf = () => T.U;

export const BRANCH_NAME = ['陸軍'];
export const BRANCH = new Uint8Array(TYPES + 1); // 全部都是陸軍
export const RANK = Int8Array.from([...PIECES.map((p) => p.rank), 0]);
export const VALUE = Float64Array.from([...PIECES.map((p) => p.value), 20]);
export const COUNT = Uint8Array.from(PIECES.map((p) => p.count));
/** 不可移動：地雷與軍旗。 */
export const IS_FIXED = Uint8Array.from([...PIECES.map((p) => (p.id === T.MIN || p.id === T.FLG ? 1 : 0)), 0]);

/**
 * 判定一次交戰。
 * @param {number} a 進攻棋代碼
 * @param {number} d 防守棋代碼
 * @param {boolean} gone 地雷炸掉來犯的棋子後一起移除；只有重播改版前的舊棋譜才會是 false
 */
export function clash(a, d, gone = true) {
  if (d === T.FLG) return WIN;
  if (a === T.BOM || d === T.BOM) return BOTH;
  if (d === T.MIN) return a === T.ENG ? WIN : gone ? BOTH : LOSE;
  return RANK[a] > RANK[d] ? WIN : RANK[a] === RANK[d] ? BOTH : LOSE;
}
