// 把大腦算出來的特徵翻譯成幕僚的話：哪個心智模型主導、這一步做什麼、勝算與風險各是多少。
// 所有數字都來自同一次計算，不另外編造。

import { FACILITIES, FAC_AT, FACILITY_NAME, nameOf } from '../core/board.js';
import { AIR, NAVY, T, TYPES, nameOfType } from '../core/pieces.js';
import { PIECE_MAX, sideOf } from '../core/rules.js';
import { balance, battleFacts, compose, pct, quietFact } from './speech.js';

const G = { PIECE_MAX, TYPES, nameOf, nameOfType, sideOf };

const siteName = (cell) => {
  const f = FAC_AT[cell];
  return f < 0 ? '' : FACILITY_NAME[FACILITIES[f].kind];
};

/** 行動的標題，例如「坦克 E10 → F11」。 */
export function headline(S, a) {
  const name = nameOfType(S.T[a.p]);
  const from = nameOf(S.C[a.p]);
  const t = (c) => nameOf(c);
  switch (a.k) {
    case 'mv': return S.at[a.to] >= 0 ? `${name} ${from} 攻擊 ${t(a.to)}${a.ret ? '，得手後撤回' : ''}` : `${name} ${from} → ${t(a.to)}`;
    case 'fly':
      if (a.tg < 0) return `${name} ${from} → ${t(a.to)}`;
      return S.T[a.p] === T.REC ? `${name}飛往 ${t(a.to)}，偵察 ${t(a.tg)}` : `${name}飛往 ${t(a.to)}，攻擊 ${t(a.tg)}${a.tg2 >= 0 ? ` 並波及 ${t(a.tg2)}` : ''}`;
    case 'drop': return `${name}載${nameOfType(S.T[a.q])}空降 ${t(a.tg)}`;
    case 'aa': return `${name}射擊 ${t(a.tg)}`;
    case 'gun': return `${name}岸轟 ${t(a.tg)}`;
    case 'fort': return `${name}開火攻擊 ${t(a.tg)}`;
    case 'msl': return `${name}射向 ${t(a.tg)}`;
    case 'tag': return `${name}標定 ${t(a.tg)}`;
    case 'mark': return `${name}在 ${from} 佈下污染標記`;
    case 'purge': return `${name}執行全面洗消`;
    case 'relay': return `${name}動用戰場轉令`;
    default: return '結束回合';
  }
}

/** 風險等級：綜合落敗機率、代價與行動後的威脅。 */
export function riskOf(f) {
  const cost = f.loss + Math.max(0, f.exposed) + Math.max(0, f.dThreat) * 0.6;
  if (f.kind === 'attack') {
    const bad = f.pl + f.pb * 0.5;
    if (bad > 0.5 || cost > 26) return 'high';
    return bad > 0.22 || cost > 10 ? 'mid' : 'low';
  }
  return cost > 24 ? 'high' : cost > 8 ? 'mid' : 'low';
}

/** 事實說明：這一步在盤面上造成什麼。 */
export function facts(brain, f) {
  const { S, sc } = brain;
  const out = [];
  const { a } = f;
  if (f.kind === 'attack') {
    out.push(...battleFacts(G, sc, f));
  } else if (f.kind === 'recon') {
    const n = sc.types[f.target - sc.base].length;
    out.push(`${nameOf(S.C[f.target])} 的棋子目前還有 ${n} 種可能，翻開它最能縮小範圍。`);
  } else if (f.kind === 'move' || f.kind === 'drop') {
    const site = siteName(f.to);
    const k = FAC_AT[f.to];
    if (f.site > 1 && site) {
      out.push(FACILITIES[k].side === S.side ? `可以奪回我方${site}。` : `可以佔領敵方${site}。`);
    } else if (f.adv > 2) {
      out.push(f.b === NAVY ? '離敵方錨點與海岸更近。' : f.b === AIR ? '取得更好的出擊位置。' : '朝主攻方向逼近一步。');
    } else if (f.grd > 1.5) {
      out.push('靠近軍旗，加強護衛。');
    }
  } else if (a.k === 'mark') {
    out.push('周圍九格三輪內，官兵不能主動攻擊。');
  }
  if (f.dThreat < -6) out.push('能化解敵方下一步的威脅。');
  if (f.dChance > 9) out.push('下一回合會多出一個有利的攻擊機會。');
  if (f.exposed > 9) out.push('不過落點在敵方的攻擊範圍內。');
  if (f.support >= 2 && f.kind === 'move') out.push(`身旁有 ${Math.round(f.support)} 枚友軍可以接應。`);
  if (!out.length && f.kind === 'move' && f.to !== f.from) out.push(quietFact(f));
  return out;
}

/** 組成一則幕僚建議。 */
export const advice = (brain, f, rand) => compose('theater', brain, f, rand, { title: headline(brain.S, f.a), facts: facts(brain, f), risk: riskOf(f) });

/** 局勢摘要：兩三句話，都是可驗證的判斷。 */
export function overview(brain) {
  const { S, ctx } = brain;
  const out = balance(G, brain);
  if (ctx.siege > 0.3 && brain.flagCell >= 0) out.push(`敵棋正在接近 ${nameOf(brain.flagCell)} 的軍旗，務必留心。`);
  else if (ctx.hot >= 0 && ctx.hotV > 9) out.push(`最該留意的是 ${nameOf(S.C[ctx.hot])} 的${nameOfType(S.T[ctx.hot])}，敵方下一步可能攻擊它。`);
  if (ctx.cutMe) out.push('兵站已失守，重武器受到限制。');
  const flag = [...brain.flagOdds].sort((x, y) => y.p - x.p)[0];
  if (flag && flag.p > 0.45) out.push(`敵方軍旗很可能在 ${nameOf(flag.cell)}（${pct(flag.p)}）。`);
  return out.join('');
}
