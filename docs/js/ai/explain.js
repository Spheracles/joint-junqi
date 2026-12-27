// 把大腦算出來的特徵翻譯成幕僚的話：哪個心智模型主導、這一步做什麼、勝算與風險各是多少。
// 所有數字都來自同一次計算，不另外編造。

import { FACILITIES, FAC_AT, FACILITY_NAME, nameOf } from '../core/board.js';
import { AIR, NAVY, PER_SIDE, T, TYPES, UNKNOWN_NAME, nameOfType } from '../core/pieces.js';
import { VOICES } from '../data/voices.js';
import { BIOS } from '../data/bios.js';

const pct = (p) => `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`;
const pick = (list, rand) => list[Math.floor(rand() * list.length) % list.length];

/** 說明一枚敵棋最可能是誰。 */
export function suspect(sc, id) {
  const S = sc.S;
  if (S.T[id] < TYPES) return nameOfType(S.T[id]);
  const k = id - sc.base;
  const list = sc.types[k].map((t) => [t, sc.P[k * TYPES + t]]).sort((a, b) => b[1] - a[1]);
  if (list.length === 1) return `已可斷定是${nameOfType(list[0][0])}`;
  const top = list.slice(0, 2).filter(([, p]) => p > 0.08);
  if (!top.length) return `共有 ${list.length} 種可能`;
  return `最可能是${top.map(([t, p]) => `${nameOfType(t)}（${pct(p)}）`).join('或')}`;
}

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
    const cell = S.C[f.target];
    out.push(`${nameOf(cell)} 的${S.T[f.target] >= TYPES ? UNKNOWN_NAME[S.T[f.target] - TYPES] : '敵棋'}${S.T[f.target] >= TYPES ? suspect(sc, f.target) : `是${nameOfType(S.T[f.target])}`}。`);
    const odds = [`勝 ${pct(f.pw)}`];
    if (f.pb > 0.01) odds.push(`同歸 ${pct(f.pb)}`);
    if (f.pl > 0.01) odds.push(`敗 ${pct(f.pl)}`);
    if (f.pn > 0.01) odds.push(`無結果 ${pct(f.pn)}`);
    out.push(`推算${odds.join('、')}。`);
    if (f.flag > 0.12) out.push(`軍旗在這裡的機率是 ${pct(f.flag)}。`);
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
  return out;
}

/** 組成一則幕僚建議。 */
export function advice(brain, f, rand) {
  const { S } = brain;
  const id = brain.persona.id;
  const voice = VOICES[id];
  const bio = BIOS[id];
  const risk = riskOf(f);
  // 沒有任何模型明顯加分時，以貢獻最大者為準
  let m = f.model;
  if (m < 0 && f.minds?.length) m = f.minds.indexOf(Math.max(...f.minds));
  if (m < 0) m = 0;
  return {
    a: f.a,
    id: f.id,
    b: f.b,
    kind: f.kind,
    target: f.target,
    title: headline(S, f.a),
    model: m,
    modelName: bio.models[m][0],
    line: pick(voice.model[m], rand),
    facts: facts(brain, f),
    risk,
    tail: pick(voice.tail[risk], rand),
    minds: (f.minds || []).map((x) => Math.round(x * 10) / 10),
    score: Math.round(f.score * 10) / 10,
    odds: f.kind === 'attack' ? [f.pw, f.pb, f.pl, f.pn] : null,
  };
}

/** 局勢摘要：兩三句話，都是可驗證的判斷。 */
export function overview(brain) {
  const { S, sc, ctx } = brain;
  const out = [];
  out.push(`敵方還有 ${countFoe(S)} 枚棋子，已摸清 ${pct(ctx.known)} 的身分。`);
  if (Math.abs(ctx.lead) < 0.04) out.push('雙方子力相當。');
  else out.push(ctx.lead > 0 ? `我方子力領先約 ${pct(ctx.lead)}。` : `我方子力落後約 ${pct(-ctx.lead)}。`);
  if (ctx.siege > 0.3 && brain.flagCell >= 0) out.push(`敵棋正在接近 ${nameOf(brain.flagCell)} 的軍旗，務必留心。`);
  else if (ctx.hot >= 0 && ctx.hotV > 9) out.push(`最該留意的是 ${nameOf(S.C[ctx.hot])} 的${nameOfType(S.T[ctx.hot])}，敵方下一步可能攻擊它。`);
  if (ctx.cutMe) out.push('兵站已失守，重武器受到限制。');
  const flag = [...brain.flagOdds].sort((x, y) => y.p - x.p)[0];
  if (flag && flag.p > 0.45) out.push(`敵方軍旗很可能在 ${nameOf(flag.cell)}（${pct(flag.p)}）。`);
  return out.join('');
}
const countFoe = (S) => {
  const base = (1 - S.side) * PER_SIDE;
  let n = 0;
  for (let id = base; id < base + PER_SIDE; id++) if (S.C[id] >= 0) n++;
  return n;
};
