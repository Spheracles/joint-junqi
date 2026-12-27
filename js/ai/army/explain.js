// 把陸軍棋大腦算出來的特徵翻譯成幕僚的話。所有數字都來自同一次計算，不另外編造。
import { IS_CAMP, landOf, nameOf } from '../../core/army/board.js';
import { T, TYPES, nameOfType } from '../../core/army/pieces.js';
import { PIECE_MAX, sideOf } from '../../core/army/rules.js';
import { balance, battleFacts, compose, pct, quietFact } from '../speech.js';

const G = { PIECE_MAX, TYPES, nameOf, nameOfType, sideOf };

/** 行動的標題，例如「師長 C6 → C7」。 */
export function headline(S, a) {
  if (a.k !== 'mv') return '時間到';
  const name = nameOfType(S.T[a.p]);
  return S.at[a.to] >= 0 ? `${name} ${nameOf(S.C[a.p])} 攻擊 ${nameOf(a.to)}` : `${name} ${nameOf(S.C[a.p])} → ${nameOf(a.to)}`;
}

/** 風險等級：綜合落敗機率、代價與行動後的威脅。 */
export function riskOf(f) {
  const cost = f.loss + Math.max(0, f.exposed) + Math.max(0, f.dThreat) * 0.6;
  if (f.kind === 'attack') {
    const bad = f.pl + f.pb * 0.5;
    if (bad > 0.5 || cost > 18) return 'high';
    return bad > 0.22 || cost > 7 ? 'mid' : 'low';
  }
  return cost > 16 ? 'high' : cost > 6 ? 'mid' : 'low';
}

/** 事實說明：這一步在盤面上造成什麼。 */
export function facts(brain, f) {
  const { S, sc } = brain;
  const out = [];
  if (f.kind === 'attack') {
    out.push(...battleFacts(G, sc, f));
    if (f.trap > 0.25 && f.trap < 0.999 && f.t !== T.ENG) out.push(`要小心這裡有 ${pct(f.trap)} 的機率是地雷。`);
  } else if (IS_CAMP[f.to]) {
    out.push(landOf(f.to) === S.side ? '進駐行營後，敵棋打不到它。' : '占住敵方陣地裡的行營，敵棋打不到它，又能就近威脅大本營。');
  } else if (f.rail && f.steps >= 3) {
    out.push(`沿鐵路一次移動 ${f.steps} 格${f.turn ? '，途中要轉彎，對手會看出這是工兵' : ''}。`);
  } else if (f.adv > 1.5) {
    out.push('朝敵方大本營逼近一步。');
  }
  if (f.grd > 1.5) out.push('靠近軍旗，加強護衛。');
  if (f.dThreat < -4) out.push('能化解敵方下一步的威脅。');
  if (f.dChance > 7) out.push('下一回合會多出一個有利的攻擊機會。');
  if (f.exposed > 6) out.push(f.kind === 'attack' ? '不過打贏之後，敵方可以立刻反擊。' : '不過落點在敵方的攻擊範圍內。');
  if (f.support >= 2) out.push(`身旁有 ${Math.round(f.support)} 枚友軍可以接應。`);
  if (!out.length) out.push(quietFact(f));
  return out;
}

export const advice = (brain, f, rand) => compose('army', brain, f, rand, { title: headline(brain.S, f.a), facts: facts(brain, f), risk: riskOf(f) });

/** 局勢摘要：兩三句話，都是可驗證的判斷。 */
export function overview(brain) {
  const { S, ctx } = brain;
  const out = balance(G, brain);
  if (ctx.siege > 0.45 && brain.flagCell >= 0) out.push(`敵棋正在接近 ${nameOf(brain.flagCell)} 的軍旗，務必留心。`);
  else if (ctx.hot >= 0 && ctx.hotV > 5) out.push(`最該留意的是 ${nameOf(S.C[ctx.hot])} 的${nameOfType(S.T[ctx.hot])}，敵方下一步可能攻擊它。`);
  const flag = [...brain.flagOdds].sort((x, y) => y.p - x.p)[0];
  if (flag.p > 0.999) out.push(`敵方軍旗確定在 ${nameOf(flag.cell)}。`);
  else if (flag.p > 0.62) out.push(`敵方軍旗比較可能在 ${nameOf(flag.cell)}（${pct(flag.p)}）。`);
  return out.join('');
}
