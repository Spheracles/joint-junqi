// 從示範棋譜裡挑出最適合說明「棋盤提示」的一刻，寫進 docs/js/data/hint.js。
// 事先算好，網頁開啟時只需要快轉一次。用法：node tools/make_hint.mjs
import { writeFileSync } from 'node:fs';
import { BRANCH, IS_FIXED, IS_INF, T } from '../docs/js/core/pieces.js';
import { canOrder } from '../docs/js/core/rules.js';
import { DEMOS } from '../docs/js/data/demos.js';
import { reach } from '../docs/js/ui/figures.js';
import { Match } from '../docs/js/ui/match.js';

const m = Match.fromRecord(DEMOS[0], 'replay');
let best = null;
for (let n = 30; n < m.script.length - 20; n++) {
  m.seek(n);
  if (m.S.side !== 0 || m.acts) continue;
  const S = m.view(0);
  const list = [];
  for (let id = 0; id < 63; id++) {
    if (S.C[id] >= 0 && !IS_FIXED[S.T[id]] && canOrder(S, id)) list.push({ id, t: S.T[id], ...reach(S, id) });
  }
  const top = (f, score) => list.filter(f).sort((a, b) => score(b) - score(a))[0];
  const army = top((x) => IS_INF[x.t] && x.t !== T.ENG && !x.hits.length, (x) => Math.min(8, x.moves.length));
  const navy = top((x) => BRANCH[x.t] === 1, (x) => Math.min(12, x.moves.length));
  const air = top((x) => x.t === T.FTR || x.t === T.BMR || x.t === T.REC, (x) => Math.min(14, x.moves.length));
  const hit = top((x) => BRANCH[x.t] === 0 && x.hits.length && x.moves.length, (x) => Math.min(3, x.hits.length) * 3 + Math.min(4, x.moves.length));
  if (!army || !navy || !air || !hit) continue;
  const score = army.moves.length + navy.moves.length + air.moves.length + hit.hits.length * 3;
  if (!best || score > best.score) best = { score, n, army: army.id, navy: navy.id, air: air.id, hit: hit.id };
}
const { score, ...pick } = best;
writeFileSync(new URL('../docs/js/data/hint.js', import.meta.url), `// 由 tools/make_hint.mjs 產生：示範棋譜第幾步、用哪四枚棋子說明提示。\nexport const HINT = ${JSON.stringify(pick)};\n`);
console.log('評分', score, pick);
