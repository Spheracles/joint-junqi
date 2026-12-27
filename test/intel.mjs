// 情報推理的正確性：真實身分永遠不可被排除；抽樣必須符合候選與編制。兩種玩法都測。
import { GAMES } from '../js/core/games.js';
import { rng, randomDeploy } from './random.mjs';

for (const P of Object.values(GAMES)) {
  const { Intel } = P;
  let checks = 0;
  let certain = 0;
  let total = 0;
  for (let g = 0; g < 40; g++) {
    const rand = rng(77 + g);
    const S = P.newGame([randomDeploy(rand, P), randomDeploy(rand, P)], { rounds: 160, quiet: 100, mine: g % 2 ? 'gone' : 'stay' });
    const its = [Intel.start(S, 0), Intel.start(S, 1)];
    const pub = [Intel.start(S, 0), Intel.start(S, 1)]; // 只看公開資訊的旁觀者
    while (!S.over) {
      const all = P.allActions(S);
      const hits = all.filter((x) => x.tg >= 0 || (x.k === 'mv' && S.at[x.to] >= 0));
      const pool = hits.length && rand() < 0.6 ? hits : all;
      const a = pool.length ? pool[(rand() * pool.length) | 0] : P.anyAction(S);
      if (a.k === 'purge' && rand() < 0.95) continue;
      const before = S.T.slice();
      const ev = [];
      P.apply(S, a, ev);
      const shown = before.map((t, id) => (S.R[id] ? t : P.maskOf(t)));
      for (const it of its) for (const v of ev) it.observe(v, before);
      for (const it of pub) for (const v of ev) it.observePublic(v, shown);
      for (const it of [...its, ...pub]) {
        for (let k = 0; k < P.PER_SIDE; k++) {
          checks++;
          if (!it.cand[k][S.T[it.base + k]]) {
            throw new Error(`排除了真實身分 ${P.nameOfType(S.T[it.base + k])} ${JSON.stringify(ev)}`);
          }
        }
      }
    }
    for (const live of its) {
      const it = Intel.fromJSON(JSON.parse(JSON.stringify(live))); // 傳給 Worker 再還原也要一樣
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
  console.log(P.name, { checks, identifiedAtEnd: (certain / total).toFixed(3) });
}
