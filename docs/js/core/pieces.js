// 36 種棋子的編制、軍階與剋制表。
// clash() 是全案唯一的交戰判定來源：引擎、AI、棋子圖鑑、交戰查詢都用它。

export const ARMY = 0;
export const NAVY = 1;
export const AIR = 2;
export const BRANCH_NAME = ['陸軍', '海軍', '空軍'];

/** 棋子代碼。順序即為佈陣字串使用的 36 進位代碼，勿更動。 */
export const T = {
  CIC: 0, COR: 1, LTG: 2, DIV: 3, BRG: 4, REG: 5, BAT: 6, COM: 7, PLT: 8,
  RIF: 9, MEC: 10, ARM: 11, CHM: 12, SIG: 13, ENG: 14, FLG: 15,
  MG: 16, TK: 17, ART: 18, AA: 19, MSL: 20, ATM: 21,
  BOM: 22, GAS: 23, MIN: 24, TRP: 25, FRT: 26,
  BB: 27, CA: 28, GB: 29, DD: 30, SS: 31,
  FTR: 32, BMR: 33, HEL: 34, REC: 35,
  // 尚未翻開的敵棋：只知道軍種
  U_ARMY: 36, U_NAVY: 37, U_AIR: 38,
};
export const TYPES = 36;

const G_CMD = '指揮層級';
const G_FIELD = '野戰兵科';
const G_SUP = '後勤單位';
const G_FLAG = '軍旗';
const G_WPN = '陸軍武器';
const G_SPC = '特殊戰術';
const G_NAVY = '海軍';
const G_AIR = '空軍';
export const GROUPS = [G_CMD, G_FIELD, G_SUP, G_FLAG, G_WPN, G_SPC, G_NAVY, G_AIR];

// rank：官兵軍階（9 最高，0 為兵級，−1 表示不以軍階論勝負）
const rows = [
  // key, 全名, 棋面, 枚數, 類別, 軍種, 軍階, 子力值
  ['CIC', '總司令', '司令', 1, G_CMD, ARMY, 9, 62],
  ['COR', '兵團司令', '兵團', 1, G_CMD, ARMY, 8, 46],
  ['LTG', '軍長', '軍長', 1, G_CMD, ARMY, 7, 38],
  ['DIV', '師長', '師長', 2, G_CMD, ARMY, 6, 30],
  ['BRG', '旅長', '旅長', 2, G_CMD, ARMY, 5, 24],
  ['REG', '團長', '團長', 2, G_CMD, ARMY, 4, 18],
  ['BAT', '營長', '營長', 2, G_CMD, ARMY, 3, 14],
  ['COM', '連長', '連長', 2, G_CMD, ARMY, 2, 10],
  ['PLT', '排長', '排長', 3, G_CMD, ARMY, 1, 7],
  ['RIF', '步槍兵', '步槍', 4, G_FIELD, ARMY, 1, 9],
  ['MEC', '機械化步兵', '機步', 3, G_FIELD, ARMY, 2, 14],
  ['ARM', '裝甲兵', '裝甲', 2, G_FIELD, ARMY, 4, 22],
  ['CHM', '化學兵', '化學', 1, G_SUP, ARMY, 0, 15],
  ['SIG', '通訊兵', '通訊', 1, G_SUP, ARMY, 0, 22],
  ['ENG', '工兵', '工兵', 1, G_SUP, ARMY, 0, 26],
  ['FLG', '軍旗', '軍旗', 1, G_FLAG, ARMY, -1, 1000],
  ['MG', '機關槍', '機槍', 2, G_WPN, ARMY, -1, 26],
  ['TK', '坦克', '坦克', 2, G_WPN, ARMY, -1, 44],
  ['ART', '大炮', '大炮', 2, G_WPN, ARMY, -1, 38],
  ['AA', '高射炮', '高炮', 2, G_WPN, ARMY, -1, 36],
  ['MSL', '飛彈', '飛彈', 1, G_WPN, ARMY, -1, 36],
  ['ATM', '原子炮', '原子', 1, G_WPN, ARMY, -1, 60],
  ['BOM', '炸彈', '炸彈', 2, G_SPC, ARMY, -1, 28],
  ['GAS', '毒氣', '毒氣', 2, G_SPC, ARMY, -1, 28],
  ['MIN', '地雷', '地雷', 2, G_SPC, ARMY, -1, 14],
  ['TRP', '陷阱', '陷阱', 2, G_SPC, ARMY, -1, 18],
  ['FRT', '炮壘', '炮壘', 2, G_SPC, ARMY, -1, 22],
  ['BB', '主力艦', '主力', 2, G_NAVY, NAVY, 7, 42],
  ['CA', '巡洋艦', '巡洋', 2, G_NAVY, NAVY, 6, 34],
  ['GB', '炮艦', '炮艦', 2, G_NAVY, NAVY, -1, 38],
  ['DD', '驅逐艦', '驅逐', 2, G_NAVY, NAVY, -1, 24],
  ['SS', '潛水艇', '潛艇', 2, G_NAVY, NAVY, -1, 34],
  ['FTR', '戰鬥機', '戰機', 1, G_AIR, AIR, -1, 66],
  ['BMR', '轟炸機', '轟炸', 1, G_AIR, AIR, -1, 46],
  ['HEL', '武裝直升機', '直升', 1, G_AIR, AIR, -1, 40],
  ['REC', '偵察機', '偵察', 1, G_AIR, AIR, -1, 40],
];
export const PIECES = rows.map(([key, name, face, count, group, branch, rank, value], id) => ({
  id, key, name, face, count, group, branch, rank, value,
}));
export const PER_SIDE = PIECES.reduce((n, p) => n + p.count, 0); // 63

export const UNKNOWN_NAME = ['未明陸軍', '未明軍艦', '未明飛機'];
export const nameOfType = (t) => (t < TYPES ? PIECES[t].name : UNKNOWN_NAME[t - TYPES]);

// 常用屬性攤平成陣列，供 AI 大量運算時快速查詢
const flat = (fn, extra = [0, 0, 0]) => {
  const a = PIECES.map(fn);
  return [...a, ...extra];
};
export const BRANCH = Uint8Array.from(flat((p) => p.branch, [ARMY, NAVY, AIR]));
export const RANK = Int8Array.from(flat((p) => p.rank, [-1, -1, -1]));
export const VALUE = Float64Array.from(flat((p) => p.value, [22, 34, 48]));
export const COUNT = Uint8Array.from(PIECES.map((p) => p.count));
/** 官兵：指揮層級、野戰兵科、後勤單位。 */
export const IS_INF = Uint8Array.from(flat((p) => (p.id <= T.ENG ? 1 : 0)));
/** 專業兵科：不受裝甲威懾限制。 */
export const IS_SPECIALIST = Uint8Array.from(
  flat((p) => (p.id === T.CHM || p.id === T.SIG || p.id === T.ENG ? 1 : 0)),
);
/** 不可移動：軍旗、地雷、陷阱、炮壘。 */
export const IS_FIXED = Uint8Array.from(
  flat((p) => ([T.FLG, T.MIN, T.TRP, T.FRT].includes(p.id) ? 1 : 0)),
);
/** 六種陸軍武器。 */
export const IS_WEAPON = Uint8Array.from(flat((p) => (p.group === G_WPN ? 1 : 0)));

// ── 交戰結果 ────────────────────────────────────────────
export const WIN = 1; // 攻方勝，守方陣亡
export const LOSE = 2; // 攻方敗，攻方陣亡
export const BOTH = 3; // 同歸於盡
export const NONE = 4; // 不分勝負，雙方原位
export const REPEL = 5; // 裝甲威懾，攻擊無效
export const RESULT_NAME = ['', '攻方勝', '守方勝', '同歸於盡', '不分勝負', '攻擊受阻'];

const W = WIN;
const L = LOSE;
const B = BOTH;
const O = NONE;

// 海軍剋制（列攻、欄守：主力、巡洋、炮艦、驅逐、潛艇）
const SEA_TABLE = [
  [B, W, W, W, L],
  [L, B, W, W, L],
  [L, L, B, W, L],
  [L, L, L, B, W],
  [W, W, W, L, B],
];

/** 官兵（含登陸艦）攻擊：a 為進攻者代碼，rank 為生效軍階。 */
function infantryAttack(a, d, x) {
  const eng = a === T.ENG;
  if (IS_INF[d] || d === T.BB || d === T.CA) {
    if (d === T.ARM && x.deter && !IS_SPECIALIST[a]) return REPEL;
    if (d === T.RIF && (x.dugIn || x.city)) return B;
    let ra = RANK[a];
    if (x.boost && ra < 9) ra += 1;
    const rd = RANK[d];
    return ra > rd ? W : ra === rd ? B : L;
  }
  switch (d) {
    case T.FLG: return W;
    case T.MSL: return B;
    case T.BOM: return eng ? W : B;
    case T.MIN: return eng ? W : B;
    case T.GAS: return eng || a === T.CHM ? W : L;
    case T.TRP: return eng ? W : L;
    case T.FRT: return eng ? W : L;
    case T.FTR: return L;
    case T.BMR: case T.HEL: case T.REC: return W; // 僅停放於機場時才碰得到
    default: return L; // 其餘武器
  }
}

// 武器之間的強弱：原子炮 > 坦克 > 大炮 > 高射炮 > 炮壘 > 機關槍
const ARMOR_ORDER = { [T.ATM]: 5, [T.TK]: 4, [T.ART]: 3, [T.AA]: 2, [T.FRT]: 1, [T.MG]: 0 };

function weaponAttack(a, d, x) {
  if (IS_INF[d] || d === T.BB || d === T.CA) return W;
  if (ARMOR_ORDER[d] !== undefined) {
    const da = ARMOR_ORDER[a];
    const dd = ARMOR_ORDER[d];
    return da > dd ? W : da === dd ? B : L;
  }
  switch (d) {
    case T.FLG: return W;
    case T.GAS: return W;
    case T.MSL: case T.BOM: case T.MIN: return B;
    case T.TRP: return L;
    case T.FTR: return a === T.AA ? W : x.air && a !== T.AA ? O : L;
    case T.HEL: return a === T.AA || a === T.TK || !x.air ? W : O;
    case T.BMR: case T.REC: return a === T.AA || !x.air ? W : O;
    default: return O;
  }
}

const NO_CTX = {};

/**
 * 判定一次交戰。
 * @param {number} a 進攻棋代碼
 * @param {number} d 防守棋代碼
 * @param {object} x 情境：
 *   deter 守方裝甲威懾有效、dugIn 步槍兵已固守、city 守方在城市內、
 *   boost 攻方獲裝甲突破支援、air 守方飛機在空中（不在自家機場）
 */
export function clash(a, d, x = NO_CTX) {
  if (IS_INF[a]) return infantryAttack(a, d, x);
  switch (a) {
    case T.MG: case T.TK: case T.ART: case T.AA: case T.ATM:
      return weaponAttack(a, d, x);
    case T.MSL:
      return d === T.TRP || d === T.FTR ? L : B;
    case T.BOM:
      if (d === T.FLG) return W;
      return d === T.TRP || d === T.FTR ? L : B;
    case T.GAS:
      if (d === T.FLG) return W;
      if (d === T.CHM || d === T.ENG) return L;
      if (IS_INF[d] || d === T.BB || d === T.CA) return W;
      if (d === T.GAS || d === T.MSL || d === T.BOM || d === T.MIN) return B;
      if (d === T.BMR || d === T.HEL || d === T.REC) return W;
      return L;
    case T.FRT: // 炮壘向相鄰一格開火，並未踏上目標格
      if (d === T.SS) return O;
      if (BRANCH[d] === NAVY || IS_INF[d] || d === T.MG || d === T.GAS) return W;
      if (d === T.MSL || d === T.BOM || d === T.FRT) return B;
      if (d === T.MIN || d === T.TRP) return O;
      return L;
    case T.BB: case T.CA:
      if (BRANCH[d] === NAVY && !x.land) return SEA_TABLE[a - T.BB][d - T.BB];
      return infantryAttack(a, d, x);
    case T.GB:
      if (BRANCH[d] === AIR) return W;
      if (BRANCH[d] === NAVY && !x.land) return SEA_TABLE[2][d - T.BB];
      if (d === T.BOM) return B;
      if (d === T.MIN || d === T.TRP || d === T.FLG) return O;
      return W; // 岸轟：沿岸陸軍、武器與炮壘（先攻者勝）
    case T.DD: case T.SS:
      if (BRANCH[d] === NAVY) return SEA_TABLE[a - T.BB][d - T.BB];
      return d === T.HEL && a === T.DD ? W : O;
    case T.FTR:
      if (d === T.FTR) return B;
      return d === T.AA || d === T.GB ? L : W;
    case T.BMR:
      if (d === T.AA || d === T.FTR) return L;
      if (d === T.BOM || d === T.GAS || d === T.MIN || d === T.TRP || d === T.FLG) return O;
      return W;
    case T.HEL:
      if (d === T.TK || d === T.AA) return L;
      if (d === T.MSL || d === T.BOM) return B;
      if (IS_INF[d] || d === T.MG || d === T.ART || d === T.BB || d === T.CA) return W;
      return O;
    default:
      return O;
  }
}
