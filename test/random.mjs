// 隨機對局：驗證不變量、行動編碼往返、以及「合法行動不洩漏暗棋」。
import * as R from '../docs/js/core/rules.js';
import * as P from '../docs/js/core/pieces.js';
import * as B from '../docs/js/core/board.js';

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
export function randomDeploy(rand) {
  // 先放限制多的棋子
  const order = [];
  for (const p of P.PIECES) for (let k = 0; k < p.count; k++) order.push(p.id);
  const tight = (t) => (t === P.T.FLG ? 0 : P.BRANCH[t] ? 1 : P.IS_WEAPON[t] ? 2 : P.IS_FIXED[t] ? 3 : 4);
  order.sort((a, b) => tight(a) - tight(b));
  const free = new Set(R.HOME);
  const list = [];
  for (const t of order) {
    const opts = [...free].filter((c) => R.canPlace(t, c));
    const c = opts[(rand() * opts.length) | 0];
    free.delete(c);
    list.push([c, t]);
  }
  return R.packDeploy(list);
}
const key = (a) => R.encodeAction(a);

function checkState(S) {
  let n = 0;
  for (let id = 0; id < R.PIECE_MAX; id++) {
    const c = S.C[id];
    if (c < 0) continue;
    n++;
    if (S.at[c] !== id) throw new Error('at/C 不一致');
    const b = P.BRANCH[S.T[id]];
    if (b === P.ARMY && !B.isLand(c)) throw new Error('陸軍下海');
    if (b === P.NAVY && B.isLand(c) && !(B.LANDING[c] && (S.T[id] === P.T.BB || S.T[id] === P.T.CA))) throw new Error('艦艇非法登陸');
    if (b === P.AIR && !B.IS_NODE[c] && !(S.T[id] === P.T.HEL && B.isLand(c))) throw new Error('飛機離線');
  }
  const occ = S.at.reduce((a, x) => a + (x >= 0 ? 1 : 0), 0);
  if (occ !== n) throw new Error('棋盤棋數不符');
}

if (process.argv[1]?.endsWith('random.mjs')) {
  const games = Number(process.argv[2] || 60);
  const why = {};
  const kinds = {};
  let plies = 0;
  let acts = 0;
  let maxActs = 0;
  const t0 = Date.now();
  for (let g = 0; g < games; g++) {
    const rand = rng(1000 + g);
    const dep = [randomDeploy(rand), randomDeploy(rand)];
    for (const d of dep) {
      const e = R.checkDeploy(d);
      if (e) throw new Error(e);
    }
    const S = R.newGame(dep, { mode: g % 3 ? 'joint' : 'single', rounds: 400, quiet: 200 });
    const log = [];
    while (!S.over) {
      const all = R.allActions(S);
      maxActs = Math.max(maxActs, all.length);
      // 合法行動只能依賴公開資訊
      if (acts % 7 === 0) {
        const V = R.viewFor(S, S.side);
        const hid = R.allActions(V).map(key).sort().join('|');
        if (hid !== all.map(key).sort().join('|')) throw new Error('合法行動洩漏了暗棋資訊');
      }
      let a;
      if (!all.length || rand() < 0.03) a = { k: 'end' };
      else {
        const hits = all.filter((x) => x.tg >= 0 || (x.k === 'mv' && S.at[x.to] >= 0));
        const pool = hits.length && rand() < 0.5 ? hits : all;
        a = pool[(rand() * pool.length) | 0];
        if ((a.k === 'purge' || a.k === 'mark') && rand() < 0.9) continue;
      }
      const enc = key(a);
      const back = R.decodeAction(enc);
      if (key(back) !== enc || !R.isLegal(S, back)) throw new Error(`編碼往返失敗 ${enc}`);
      kinds[a.k] = (kinds[a.k] || 0) + 1;
      R.apply(S, back, []);
      log.push(enc);
      acts++;
      if (acts % 5 === 0) checkState(S);
    }
    // 重播必須得到相同局面
    const Z = R.newGame(dep, S.cfg);
    for (const e of log) R.apply(Z, R.decodeAction(e));
    if (Z.C.join() !== S.C.join() || JSON.stringify(Z.over) !== JSON.stringify(S.over)) throw new Error('重播結果不同');
    why[S.over.why + ':' + S.over.w] = (why[S.over.why + ':' + S.over.w] || 0) + 1;
    plies += S.ply;
  }
  console.log({ games, why, kinds, avgPlies: plies / games, acts, maxActs, ms: Date.now() - t0 });
}
