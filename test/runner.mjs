// 陸軍棋的快速推演不經過規則引擎，這裡逐步比對：走法、交戰結果與結束時機都要和引擎相同；
// 另外確認 15 位人物的佈陣全部合法。
import { GAMES } from '../js/core/games.js';
import { Runner } from '../js/ai/army/deep.js';
import { ARMY_PERSONAS } from '../js/ai/army/personas.js';
import { makeFormation } from '../js/ai/army/formation.js';
import { cover } from '../js/ai/army/scene.js';
import { rng, randomDeploy } from './random.mjs';

const G = GAMES.army;
const { CELLS, IS_CAMP, PER_SIDE, T } = G;

for (const p of ARMY_PERSONAS) {
  for (let k = 0; k < 300; k++) {
    const why = G.checkDeploy(makeFormation(p.style, rng(k + 1)));
    if (why) throw new Error(`${p.id} 的佈陣不合法：${why}`);
  }
}

let plies = 0;
const flat = new Float64Array(PER_SIDE * G.TYPES).map((_, i) => G.COUNT[i % G.TYPES] / PER_SIDE);
for (let g = 0; g < 120; g++) {
  const rand = rng(9000 + g);
  const S = G.newGame([randomDeploy(rand, G), randomDeploy(rand, G)], { mine: g % 5 ? 'gone' : 'stay', rounds: 120, quiet: 30 });
  const run = new Runner(S, flat, flat);
  run.deal(S.T.slice(PER_SIDE));
  run.T.set(run.W);
  run.C.set(S.C);
  run.at.set(S.at);
  run.cap = 0;
  while (!S.over) {
    // 走法相同
    const mine = new Set(G.allActions(S).map((a) => a.p * CELLS + a.to));
    const fast = new Set();
    for (let id = S.side * PER_SIDE; id < (S.side + 1) * PER_SIDE; id++) {
      const from = run.C[id];
      if (from < 0 || G.IS_FIXED[run.T[id]] || G.IS_HQ[from]) continue;
      cover(run.at, from, run.T[id] === T.ENG, (j, q) => {
        if (q < 0 || (G.sideOf(q) !== S.side && !IS_CAMP[j])) fast.add(id * CELLS + j);
      });
    }
    if (mine.size !== fast.size || [...mine].some((x) => !fast.has(x))) throw new Error(`第 ${g} 局第 ${S.ply} 手走法不同`);
    // 快速策略選的一定是合法走法
    const a = run.pick(S.side, rand);
    if (!mine.has(S.at[(a / CELLS) | 0] * CELLS + (a % CELLS))) throw new Error('快速策略選了不合法的走法');
    // 結果相同
    const list = [...mine];
    const x = rand() < 0.5 ? a : (() => { const m = list[(rand() * list.length) | 0]; return S.C[(m / CELLS) | 0] * CELLS + (m % CELLS); })();
    run.ply = S.ply;
    const won = run.move((x / CELLS) | 0, x % CELLS);
    G.apply(S, { k: 'mv', p: S.at[(x / CELLS) | 0], to: x % CELLS });
    if (run.C.join() !== S.C.join() || run.at.join() !== S.at.join()) throw new Error(`第 ${g} 局第 ${S.ply} 手結果不同`);
    if ((won >= 0) !== (S.over?.why === 'flag') || (won >= 0 && won !== S.over.w)) throw new Error('奪旗判定不同');
    if (!S.over && run.cap !== S.lastCap) throw new Error('最近陣亡的時間不同');
    plies++;
  }
}
console.log(`佈陣 ${ARMY_PERSONAS.length * 300} 份合法；推演與規則引擎比對 ${plies} 手，全部一致`);
