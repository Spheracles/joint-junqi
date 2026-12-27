// 幕僚說話的共同部分：兩種玩法的 explain.js 都用這裡組成建議。
import { bioOf, voiceOf } from '../data/words.js';

export const pct = (p) => `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`;
const pick = (list, rand) => list[Math.floor(rand() * list.length) % list.length];

/** 說明一枚敵棋最可能是誰。G 是這個玩法的棋種資料。 */
export function suspect(G, sc, id) {
  const { S } = sc;
  if (S.T[id] < G.TYPES) return G.nameOfType(S.T[id]);
  const k = id - sc.base;
  const list = sc.types[k].map((t) => [t, sc.P[k * G.TYPES + t]]).sort((a, b) => b[1] - a[1]);
  if (list.length === 1) return `已可斷定是${G.nameOfType(list[0][0])}`;
  const top = list.slice(0, 2).filter(([, p]) => p > 0.08);
  if (!top.length) return `共有 ${list.length} 種可能`;
  return `最可能是${top.map(([t, p]) => `${G.nameOfType(t)}（${pct(p)}）`).join('或')}`;
}

/** 攻擊目標是誰、勝算多少。 */
export function battleFacts(G, sc, f) {
  const { S } = sc;
  const t = S.T[f.target];
  const odds = [`勝 ${pct(f.pw)}`];
  if (f.pb > 0.01) odds.push(`同歸 ${pct(f.pb)}`);
  if (f.pl > 0.01) odds.push(`敗 ${pct(f.pl)}`);
  if (f.pn > 0.01) odds.push(`無結果 ${pct(f.pn)}`);
  const out = [
    `${G.nameOf(S.C[f.target])} 的${t >= G.TYPES ? G.nameOfType(t) + suspect(G, sc, f.target) : `敵棋是${G.nameOfType(t)}`}。`,
    `推算${odds.join('、')}。`,
  ];
  if (f.flag > 0.12 && f.flag < 0.999) out.push(`軍旗在這裡的機率是 ${pct(f.flag)}。`);
  return out;
}

/** 走到空位又沒有其他理由可說時，至少交代這一步安不安全。 */
export const quietFact = (f) => (f.exposed < 1 ? '這一步是調整位置，推算敵方下一步很難威脅到這枚棋子。' : '這一步是調整位置，不會立刻交戰。');

/** 組成一則幕僚建議。 */
export function compose(game, brain, f, rand, { title, facts, risk }) {
  const { id } = brain.persona;
  const voice = voiceOf(game, id);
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
    title,
    model: m,
    modelName: bioOf(game, id).models[m][0],
    line: pick(voice.model[m], rand),
    facts,
    risk,
    tail: pick(voice.tail[risk], rand),
    minds: (f.minds || []).map((x) => Math.round(x * 10) / 10),
    score: Math.round(f.score * 10) / 10,
    odds: f.kind === 'attack' ? [f.pw, f.pb, f.pl, f.pn] : null,
  };
}

/** 局勢摘要的開頭：敵棋還剩多少、摸清多少、子力高低。 */
export function balance(G, brain) {
  const { S, ctx } = brain;
  let n = 0;
  for (let id = 0; id < G.PIECE_MAX; id++) if (S.C[id] >= 0 && G.sideOf(id) !== S.side) n++;
  return [
    `敵方還有 ${n} 枚棋子，已摸清 ${pct(ctx.known)} 的身分。`,
    Math.abs(ctx.lead) < 0.04 ? '雙方子力相當。' : ctx.lead > 0 ? `我方子力領先約 ${pct(ctx.lead)}。` : `我方子力落後約 ${pct(-ctx.lead)}。`,
  ];
}
