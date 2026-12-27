// 交戰查詢：任選攻守兩枚棋子，說明能不能打、結果如何、哪些情境會改變結果。
// 棋子圖鑑與規則速查都由這裡產生，與引擎共用 clash()。
import {
  AIR, ARMY, BOTH, BRANCH, IS_FIXED, IS_INF, IS_SPECIALIST, IS_WEAPON, LOSE, NAVY, NONE, RANK, REPEL, T, TYPES, WIN, clash,
} from './pieces.js';

const PARKED = '飛機停在自家機場時';
const LANDED = '軍艦登陸之後';
const LANDER = (t) => t === T.BB || t === T.CA;

/** 能否構成攻擊；可以時回傳情境，不行時回傳原因。 */
function setting(a, d) {
  if (a === T.FLG || a === T.MIN || a === T.TRP) return { no: '不能移動，也不會主動攻擊。' };
  if (a === T.REC) return { no: '偵察機只能翻開敵棋，不能攻擊。' };
  const ba = BRANCH[a];
  const bd = BRANCH[d];
  if (d === T.FLG && (a === T.MSL || a === T.FTR || a === T.HEL)) return { no: '軍旗必在城市，而它不能攻擊城市。' };
  if (a === T.FRT && IS_FIXED[d]) return { no: '雙方都不能移動，不會相遇。' };
  if (ba === ARMY) {
    if (a === T.FRT) return bd === AIR ? { no: '炮壘打不到飛機。' } : { x: { land: bd === ARMY }, how: '相鄰八格內開火' };
    if (bd === NAVY) {
      if (a === T.MSL) return { x: {}, how: '沿航線發射' };
      return LANDER(d) ? { x: { land: true }, how: LANDED } : { no: '陸軍碰不到海上的軍艦。' };
    }
    if (bd === AIR) {
      if (a === T.AA) return { x: { air: true, land: true }, how: '兩格內主動射擊' };
      if (a === T.TK) return { x: { air: true, land: true }, how: '飛機停在相鄰節點' };
      if (a === T.MSL) return { x: { air: true, land: true }, how: '沿航線發射' };
      return { x: { air: false, land: true }, how: PARKED };
    }
    return { x: { land: true }, how: a === T.MSL ? '沿航線發射或近身' : '走到對方所在的格子' };
  }
  if (ba === NAVY) {
    if (bd === NAVY) return { x: { land: false }, how: '海上接觸' };
    if (bd === AIR) return a === T.GB || a === T.DD ? { x: { air: true, land: false }, how: '飛機停在海面節點' } : { no: '這種軍艦打不到飛機。' };
    if (LANDER(a)) return { x: { land: true }, how: '搶灘登陸' };
    return a === T.GB ? { x: { land: true }, how: '沿岸炮擊兩格' } : { no: '這種軍艦不能攻擊陸地。' };
  }
  if (a === T.FTR) return { x: { air: bd === AIR, land: bd !== NAVY }, how: '停在相鄰一格出擊' };
  if (bd === NAVY) return LANDER(d) ? { x: { land: true }, how: LANDED } : { no: '打不到海上的軍艦。' };
  if (bd === AIR) return a === T.BMR ? { x: { air: false, land: true }, how: PARKED } : { no: '不能攻擊飛機。' };
  return { x: { land: true }, how: a === T.BMR ? '兩格內投彈' : '停在相鄰一格出擊' };
}

/** @returns {{r:number, how:string, notes:string[]}} r 為 0 表示無法攻擊 */
export function matchup(a, d) {
  const s = setting(a, d);
  if (s.no) return { r: 0, how: s.no, notes: [] };
  const r = clash(a, d, s.x);
  const notes = [];
  const alt = (x, text) => {
    const q = clash(a, d, { ...s.x, ...x });
    if (q !== r) notes.push(text(NAME[q]));
  };
  if (IS_INF[a] || LANDER(a)) {
    if (d === T.RIF) alt({ dugIn: true }, (n) => `步槍兵已固守一回合，或身在城市時：${n}。`);
    if (d === T.ARM && !IS_SPECIALIST[a]) alt({ deter: true }, (n) => `裝甲兵補給正常時會威懾來犯官兵：${n}。`);
    if (IS_INF[a] && IS_INF[d]) alt({ boost: true }, (n) => `進攻方身旁有補給正常的裝甲兵時：${n}。`);
  }
  if (d === T.FLG && r === WIN) notes.push('奪下軍旗，立即獲勝。');
  if (a === T.MSL) notes.push('飛彈不能打城市與機場。');
  if (a === T.FTR || a === T.HEL) notes.push('不能攻擊位在城市裡的棋子。');
  return { r, how: s.how, notes };
}
const NAME = { [WIN]: '攻方勝', [LOSE]: '守方勝', [BOTH]: '同歸於盡', [NONE]: '不分勝負', [REPEL]: '攻擊受阻，雙方留在原地' };
export const verdict = (r) => NAME[r] || '無法攻擊';

/** 圖鑑用：某種棋子主動出擊時，對每一種棋子的結果分組。 */
export function attackGroups(a) {
  const g = { win: [], both: [], lose: [], none: [] };
  for (let d = 0; d < TYPES; d++) {
    const { r } = matchup(a, d);
    if (r === WIN) g.win.push(d);
    else if (r === BOTH) g.both.push(d);
    else if (r === LOSE) g.lose.push(d);
    else if (r === NONE) g.none.push(d);
  }
  return g;
}
/** 圖鑑用：哪些棋子主動出擊能擊敗它、哪些會與它同歸；special 為停放或登陸後才碰得到的對手。 */
export function threatsTo(d) {
  const g = { win: [], both: [], special: [] };
  for (let a = 0; a < TYPES; a++) {
    const { r, how } = matchup(a, d);
    if (r !== WIN && r !== BOTH) continue;
    if (how === PARKED || how === LANDED) {
      if (r === WIN) g.special.push(a);
    } else g[r === WIN ? 'win' : 'both'].push(a);
  }
  return g;
}

/** 把一串棋種縮寫成好讀的詞，例如「所有官兵」。 */
export function groupWords(list, nameOf) {
  const left = new Set(list);
  const out = [];
  const take = (label, test) => {
    const all = [];
    for (let t = 0; t < TYPES; t++) if (test(t)) all.push(t);
    if (all.length > 2 && all.every((t) => left.has(t))) {
      out.push(label);
      all.forEach((t) => left.delete(t));
    }
  };
  take('所有官兵', (t) => IS_INF[t]);
  take('所有陸軍武器', (t) => IS_WEAPON[t]);
  take('所有軍艦', (t) => BRANCH[t] === NAVY);
  take('所有飛機', (t) => BRANCH[t] === AIR);
  // 官兵只到某一階為止時，用「某階以下」表示
  const inf = [];
  for (let t = 0; t < TYPES; t++) if (IS_INF[t] && t !== T.FLG) inf.push(t);
  for (let k = 1; k <= 9; k++) {
    const high = inf.filter((t) => RANK[t] >= k);
    if (high.length > 4 && high.every((t) => left.has(t))) {
      out.push(`${nameOf(inf.find((t) => RANK[t] === k))}以上的官兵`);
      high.forEach((t) => left.delete(t));
      break;
    }
  }
  for (let k = 9; k >= 1; k--) {
    const low = inf.filter((t) => RANK[t] < k);
    if (low.length > 3 && low.every((t) => left.has(t))) {
      const top = inf.find((t) => RANK[t] === k - 1);
      out.push(`${nameOf(top)}以下的官兵`);
      low.forEach((t) => left.delete(t));
      break;
    }
  }
  return [...out, ...[...left].map(nameOf)];
}
