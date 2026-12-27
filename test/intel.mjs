// 情報推理的正確性：真實身分永遠不可被排除；抽樣必須符合候選與編制。
import * as R from '../docs/js/core/rules.js';
import * as P from '../docs/js/core/pieces.js';
import { Intel } from '../docs/js/core/intel.js';
import { rng, randomDeploy } from './random.mjs';

let checks = 0;
let certain = 0;
let total = 0;
for (let g = 0; g < 40; g++) {
  const rand = rng(77 + g);
  const S = R.newGame([randomDeploy(rand), randomDeploy(rand)], { rounds: 160, quiet: 100 });
  const its = [Intel.start(S, 0), Intel.start(S, 1)];
  while (!S.over) {
    const all = R.allActions(S);
    const hits = all.filter((x) => x.tg >= 0 || (x.k === 'mv' && S.at[x.to] >= 0));
    const pool = hits.length && rand() < 0.6 ? hits : all;
    const a = pool.length ? pool[(rand() * pool.length) | 0] : { k: 'end' };
    if (a.k === 'purge' && rand() < 0.95) continue;
    const before = S.T.slice();
    const ev = [];
    R.apply(S, a, ev);
    for (const it of its) {
      for (const v of ev) it.observe(v, before);
      for (let k = 0; k < P.PER_SIDE; k++) {
        checks++;
        if (!it.cand[k][S.T[it.base + k]]) {
          throw new Error(`排除了真實身分 ${P.nameOfType(S.T[it.base + k])} ${JSON.stringify(ev)}`);
        }
      }
    }
  }
  for (const it of its) {
    const pr = it.probs();
    for (let k = 0; k < P.PER_SIDE; k++) {
      total++;
      if (pr[k * P.TYPES + S.T[it.base + k]] > 0.99) certain++;
    }
    for (let n = 0; n < 20; n++) {
      const s = it.sample(pr, rand);
      const left = Array.from(P.COUNT);
      s.forEach((t, k) => {
        left[t]--;
        if (!it.cand[k][t]) throw new Error('抽樣違反候選');
      });
      if (left.some((x) => x !== 0)) throw new Error('抽樣違反編制');
    }
  }
}
console.log({ checks, identifiedAtEnd: (certain / total).toFixed(3) });
