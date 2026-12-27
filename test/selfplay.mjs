// 自我對弈：量測勝負型態、局長與思考時間。
import * as R from '../docs/js/core/rules.js';
import * as P from '../docs/js/core/pieces.js';
import { Intel } from '../docs/js/core/intel.js';
import { Brain, openingPrior, mulberry } from '../docs/js/ai/brain.js';
import { makeFormation } from '../docs/js/ai/formation.js';

export function play(pa, pb, seed, cfg = {}, hook = null) {
  const rand = mulberry(seed);
  const prior = openingPrior();
  const S = R.newGame([makeFormation(pa.style || {}, rand), makeFormation(pb.style || {}, rand)], cfg);
  const brains = [new Brain(pa, seed * 2 + 1), new Brain(pb, seed * 2 + 2)];
  const its = [Intel.start(S, 0), Intel.start(S, 1)];
  // 旁觀者視角：只用公開資訊推測雙方，供深算時模擬對手的看法
  const pub = [Intel.start(S, 0), Intel.start(S, 1)];
  let think = 0;
  let n = 0;
  let worst = 0;
  while (!S.over) {
    const side = S.side;
    const V = R.viewFor(S, side);
    const t0 = performance.now();
    const p = side ? pb : pa;
    const opt = { prior };
    if (p.ms) {
      opt.ms = p.ms;
      opt.deep = p.deep;
      opt.foeP = pub[1 - side].probs(prior);
    }
    const { a, best } = brains[side].decide(V, its[side], opt);
    const dt = performance.now() - t0;
    think += dt;
    worst = Math.max(worst, dt);
    n++;
    if (!R.isLegal(S, a)) throw new Error(`不合法 ${JSON.stringify(a)}`);
    brains[side].note(V, a);
    const types = S.T;
    const ev = [];
    R.apply(S, a, ev);
    for (const it of its) for (const v of ev) it.observe(v, types);
    const shown = types.map((t, id) => (S.R[id] ? t : 36 + P.BRANCH[t]));
    for (const it of pub) for (const v of ev) it.observePublic(v, shown);
    brains[0].feel(ev, 0);
    brains[1].feel(ev, 1);
    hook?.(S, a, ev, best, side);
  }
  return { S, think: think / n, worst, orders: n };
}

if (process.argv[1]?.endsWith('selfplay.mjs')) {
  const games = Number(process.argv[2] || 6);
  const mode = process.argv[3] || 'joint';
  const why = {};
  let plies = 0;
  let orders = 0;
  let think = 0;
  let worst = 0;
  const t0 = Date.now();
  for (let g = 0; g < games; g++) {
    const r = play({}, {}, 100 + g, { mode, rounds: 200, quiet: 40 });
    const k = `${r.S.over.why}:${r.S.over.w}`;
    why[k] = (why[k] || 0) + 1;
    plies += r.S.ply;
    orders += r.orders;
    think += r.think;
    worst = Math.max(worst, r.worst);
    const alive = [0, 0];
    for (let id = 0; id < 126; id++) if (r.S.C[id] >= 0) alive[R.sideOf(id)]++;
    console.log(g, k, 'rounds', r.S.ply / 2, 'alive', alive.join('/'), 'score', R.scores(r.S).map((x) => x | 0).join('/'), 'ms/order', r.think.toFixed(1), 'worst', r.worst.toFixed(0));
  }
  console.log({ mode, why, avgRounds: plies / games / 2, ordersPerPly: orders / plies, think: think / games, worst, sec: (Date.now() - t0) / 1000 });
}
