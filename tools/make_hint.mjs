// 從示範棋譜裡挑出最適合說明「棋盤提示」的一刻，寫進 js/data 裡的 hint.js。
// 事先算好，網頁開啟時只需要快轉一次。用法：node tools/make_hint.mjs [army|theater]
import { writeFileSync } from 'node:fs';
import { GAMES } from '../js/core/games.js';
import { Match } from '../js/ui/match.js';

globalThis.addEventListener ??= () => {}; // 畫面模組載入時會登記事件，這裡用不到
const { reach } = await import('../js/ui/figures.js');

const game = process.argv[2] || 'theater';
const file = `../js/data/${game === 'army' ? 'army/' : ''}`;
const { DEMOS } = await import(`${file}demos.js`);
const G = GAMES[game];
const { BRANCH, IS_FIXED, T } = G;
const most = (cap) => (x) => Math.min(cap, x.moves.length);
const attack = (x) => Math.min(3, x.hits.length) * 3 + Math.min(4, x.moves.length);
/** 每一種示範：[代號, 哪些棋子適合, 給分]。 */
const WANT = {
  theater: [
    ['army', (x) => G.IS_INF[x.t] && x.t !== T.ENG && !x.hits.length, most(8)],
    ['navy', (x) => BRANCH[x.t] === 1, most(12)],
    ['air', (x) => [T.FTR, T.BMR, T.REC].includes(x.t), most(14)],
    ['hit', (x) => BRANCH[x.t] === 0 && x.hits.length && x.moves.length, attack],
  ],
  army: [
    ['road', (x) => x.t !== T.ENG && G.IS_CAMP[x.c] && !x.hits.length, most(8)],
    ['rail', (x) => x.t !== T.ENG && G.RAIL[x.c] && !x.hits.length && x.moves.length > 4, most(10)],
    ['eng', (x) => x.t === T.ENG && G.RAIL[x.c] && x.moves.length > 7, most(18)],
    ['hit', (x) => x.t !== T.ENG && x.hits.length && x.moves.length, attack],
  ],
};

let best = null;
/** 看過第 demo 份棋譜的每一刻，記下最合適的。 */
function scan(demo) {
  const m = Match.fromRecord(DEMOS[demo], 'replay');
  for (let n = game === 'army' ? 6 : 30; n < m.script.length - (game === 'army' ? 6 : 20); n++) look(m, demo, n);
}
function look(m, demo, n) {
  m.seek(n);
  if (m.S.side !== 0 || m.acts) return;
  const S = m.view(0);
  const list = [];
  for (let id = 0; id < G.PER_SIDE; id++) {
    if (S.C[id] >= 0 && !IS_FIXED[S.T[id]] && G.canOrder(S, id)) list.push({ id, t: S.T[id], c: S.C[id], ...reach(G, S, id) });
  }
  const pick = { demo, n };
  let score = 0;
  for (const [key, fits, rate] of WANT[game]) {
    const top = list.filter(fits).sort((a, b) => rate(b) - rate(a))[0];
    if (!top) { score = -1; break; }
    pick[key] = top.id;
    score += key === 'hit' ? top.hits.length * 3 : top.moves.length;
  }
  if (score > (best?.score ?? 0)) best = { score, pick };
}
DEMOS.forEach((_, i) => scan(i));
if (!best) throw new Error('這份棋譜裡沒有合適的一刻');
writeFileSync(new URL(`${file}hint.js`, import.meta.url), `// 由 tools/make_hint.mjs 產生：用第幾份示範棋譜的第幾步、哪四枚棋子說明提示。\nexport const HINT = ${JSON.stringify(best.pick)};\n`);
console.log('評分', best.score, best.pick);
