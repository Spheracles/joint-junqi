// 陸軍棋的交戰查詢：任選攻守兩枚棋子，說明結果與要留意的地方。與引擎共用 clash()。
import { BOTH, IS_FIXED, LOSE, RANK, T, TYPES, WIN, clash } from './pieces.js';

const NAME = { [WIN]: '攻方勝', [LOSE]: '守方勝', [BOTH]: '同歸於盡' };
export const verdict = (r) => NAME[r] || '無法攻擊';

/** @returns {{r:number, how:string, notes:string[]}} r 為 0 表示無法攻擊 */
export function matchup(a, d) {
  if (IS_FIXED[a]) return { r: 0, how: a === T.FLG ? '軍旗不能移動，也不會主動攻擊。' : '地雷不能移動，只能等對手踩上來。', notes: [] };
  const notes = [];
  if (d === T.FLG) notes.push('奪下軍旗，立即獲勝。任何會走的棋子都能奪旗，炸彈也可以。');
  else if (d === T.MIN && a !== T.BOM) notes.push(a === T.ENG ? '工兵排除地雷後，會留在那個位置。' : '地雷預設會留在原地；開局時若選了「同歸於盡」，地雷也會一起移除。');
  else if (a === T.BOM || d === T.BOM) notes.push('炸彈不論主動攻擊或被攻擊，結果都一樣。');
  if (!IS_FIXED[d]) notes.push('對方待在行營裡時，不能攻擊。');
  return { r: clash(a, d), how: '走到對方所在的位置', notes };
}

/** 圖鑑用：某種棋子主動出擊時，對每一種棋子的結果分組。 */
export function attackGroups(a) {
  const g = { win: [], both: [], lose: [], none: [] };
  if (IS_FIXED[a]) return g;
  for (let d = 0; d < TYPES; d++) g[{ [WIN]: 'win', [BOTH]: 'both', [LOSE]: 'lose' }[clash(a, d)]].push(d);
  return g;
}
/** 圖鑑用：哪些棋子主動出擊能擊敗它、哪些會與它同歸。 */
export function threatsTo(d) {
  const g = { win: [], both: [], special: [] };
  for (let a = 0; a < TYPES; a++) {
    if (IS_FIXED[a]) continue;
    const r = clash(a, d);
    if (r === WIN) g.win.push(a);
    else if (r === BOTH) g.both.push(a);
  }
  return g;
}

/** 把一串棋種縮寫成好讀的詞，例如「團長以下的軍官」。 */
export function groupWords(list, nameOf) {
  const left = new Set(list);
  const out = [];
  const take = (label, test) => {
    const all = [];
    for (let t = T.CIC; t <= T.PLT; t++) if (test(t)) all.push(t);
    if (all.length < 3 || !all.every((t) => left.has(t))) return false;
    out.push(label);
    all.forEach((t) => left.delete(t));
    return true;
  };
  if (!take('所有軍官', () => true)) {
    for (let k = 3; k < 9 && !take(`${nameOf(T.PLT - k + 2)}以上的軍官`, (t) => RANK[t] >= k); k++);
    for (let k = 8; k > 2 && !take(`${nameOf(T.PLT - k + 2)}以下的軍官`, (t) => RANK[t] <= k); k--);
  }
  return [...out, ...[...left].map(nameOf)];
}
