// 逐條驗證陸軍棋的規則。每一條都對應遊戲概覽裡寫給玩家看的文字。
import * as R from '../js/core/army/rules.js';
import * as P from '../js/core/army/pieces.js';
import * as B from '../js/core/army/board.js';
import { GAMES } from '../js/core/games.js';
import { randomDeploy, rng } from './random.mjs';

const { T } = P;
const at = B.cellOf;
let n = 0;
const bad = [];
const ok = (name, cond) => { n++; if (!cond) bad.push(name); };

/** 擺一個殘局：list 為 [棋種, 位置, 方]，雙方自動補上軍旗與一枚不礙事的棋子。 */
function setup(list, { side = 0, extra = true, cfg = {} } = {}) {
  const S = new R.State();
  S.cfg = { ...R.DEFAULT_CONFIG, ...cfg };
  const next = [0, P.PER_SIDE];
  const add = (key, cell, s) => {
    const id = next[s]++;
    S.T[id] = T[key];
    S.C[id] = at(cell);
    S.at[at(cell)] = id;
    return id;
  };
  const ids = list.map(([k, c, s]) => add(k, c, s));
  if (extra) {
    if (!list.some(([k, , s]) => k === 'FLG' && s === 0)) add('FLG', 'B1', 0);
    if (!list.some(([k, , s]) => k === 'FLG' && s === 1)) add('FLG', 'B12', 1);
    add('PLT', 'C1', 0);
    add('PLT', 'C12', 1);
  }
  S.side = side;
  S.ply = side;
  return [S, ...ids];
}
const go = (S, p, c) => {
  const a = { k: 'mv', p, to: at(c) };
  if (!R.isLegal(S, a)) throw new Error(`測試用行動不合法 ${P.nameOfType(S.T[p])} → ${c}`);
  const ev = [];
  R.apply(S, a, ev);
  return ev;
};
const dead = (S, id) => S.C[id] < 0;
const reach = (S, id) => new Set(R.actionsOf(S, id).map((a) => B.nameOf(a.to)));
const only = (set, text) => [...set].sort().join(' ') === text.split(' ').sort().join(' ');

// 01 棋盤與編制 ─────────────────────────────────────────
{
  const count = (a) => a.reduce((x, y) => x + y, 0);
  ok('60 個位置，10 座行營，4 座大本營', B.CELLS === 60 && count(B.IS_CAMP) === 10 && count(B.IS_HQ) === 4);
  ok('每方 25 枚，剛好放滿行營以外的位置', P.PER_SIDE === 25 && R.HOME.filter((c) => !B.IS_CAMP[c]).length === 25);
  ok('棋盤轉半圈完全相同', B.ROAD.every((list, i) => list.every((j) => B.ROAD[B.mirror(i)].includes(B.mirror(j)))
    && B.IS_CAMP[i] === B.IS_CAMP[B.mirror(i)] && B.IS_HQ[i] === B.IS_HQ[B.mirror(i)] && B.RAIL[i] === B.RAIL[B.mirror(i)]));
  ok('兩方只有三欄相通', ['A', 'B', 'C', 'D', 'E'].map((c) => B.ROAD[at(`${c}6`)].includes(at(`${c}7`))).join() === 'true,false,true,false,true');
}
// 02 佈陣 ───────────────────────────────────────────────
{
  const can = (t, c) => R.canPlace(T[t], at(c));
  ok('軍旗只能在大本營', can('FLG', 'B1') && can('FLG', 'D1') && !can('FLG', 'C1') && !can('FLG', 'B2'));
  ok('地雷限後兩列', can('MIN', 'A1') && can('MIN', 'D1') && can('MIN', 'E2') && !can('MIN', 'A3'));
  ok('炸彈不能放前線', can('BOM', 'C5') && can('BOM', 'B1') && !can('BOM', 'C6'));
  ok('行營開局要空著', !can('PLT', 'B3') && !can('CIC', 'C4') && !can('BOM', 'D5'));
  ok('其他棋子到處可放', can('CIC', 'A6') && can('ENG', 'B1') && can('CIC', 'D1'));
}
// 03 走法 ───────────────────────────────────────────────
{
  let [S, a] = setup([['BAT', 'C4', 0]]);
  ok('行營八個方向都能走', only(reach(S, a), 'B3 C3 D3 B4 D4 B5 C5 D5'));
  [S, a] = setup([['BAT', 'C3', 0]]);
  ok('一般兵站走上下左右一步', only(reach(S, a), 'C2 B3 D3 C4'));
  [S, a] = setup([['BAT', 'A2', 0]]);
  ok('鐵路直行不限距離', only(reach(S, a), 'A1 B3 B2 C2 D2 E2 A3 A4 A5 A6 A7 A8 A9 A10 A11'));
  [S, a] = setup([['BAT', 'C6', 0]]);
  ok('中央渡口只通到對面前線', only(reach(S, a), 'B5 C5 D5 A6 B6 D6 E6 C7'));
  [S, a] = setup([['BAT', 'B6', 0]]);
  ok('山界不能通過', only(reach(S, a), 'B5 A6 C6 D6 E6'));
  [S, a] = setup([['BAT', 'A2', 0], ['PLT', 'A5', 0], ['PLT', 'C2', 0]]);
  ok('不能越過自己的棋子', only(reach(S, a), 'A1 B3 B2 A3 A4'));
  [S, a] = setup([['BAT', 'A2', 0], ['PLT', 'A8', 1]]);
  ok('遇敵停在該處，不能越過', reach(S, a).has('A8') && !reach(S, a).has('A9'));
  [S, a] = setup([['ENG', 'A2', 0]]);
  ok('工兵在鐵路上可以轉彎', ['E11', 'C7', 'C6', 'D7', 'E5', 'B11'].every((c) => reach(S, a).has(c)) && !reach(S, a).has('C5') && !reach(S, a).has('A12'));
  [S, a] = setup([['ENG', 'A2', 0], ['PLT', 'A3', 0], ['PLT', 'B2', 1]]);
  ok('工兵也不能越過棋子', only(reach(S, a), 'A1 B3 B2'));
  [S, a] = setup([['ENG', 'C3', 0]]);
  ok('工兵不在鐵路上時只走一步', only(reach(S, a), 'C2 B3 D3 C4'));
  [S, a] = setup([['MIN', 'A2', 0]]);
  ok('地雷不能動', !reach(S, a).size);
  [S, a] = setup([['CIC', 'D1', 0]]);
  ok('大本營裡的棋子不能動', !reach(S, a).size);
  [S, a] = setup([['BOM', 'A2', 0]]);
  ok('炸彈走法與一般棋子相同', reach(S, a).has('A11') && !reach(S, a).has('E5'));
  [S, a] = setup([['CIC', 'C8', 0], ['PLT', 'B8', 1], ['PLT', 'C9', 1]]);
  ok('不能攻擊行營裡的棋子', !reach(S, a).has('B8') && !reach(S, a).has('C9') && reach(S, a).has('D8'));
  [S, a] = setup([['CIC', 'B9', 0]]);
  ok('空的敵方行營可以進駐', reach(S, a).has('B8') && reach(S, a).has('B10') && reach(S, a).has('C9'));
}
// 04 交戰 ───────────────────────────────────────────────
{
  const fight = (x, y, cfg) => {
    const [S, a, d] = setup([[x, 'C9', 0], [y, 'C10', 1]], { cfg });
    S.at[S.C[a]] = -1;
    S.C[a] = at('B10');
    S.at[at('B10')] = a;
    const ev = go(S, a, 'C10');
    return [dead(S, a), dead(S, d), S, ev, a, d];
  };
  const order = ['CIC', 'COR', 'DIV', 'BRG', 'REG', 'BAT', 'COM', 'PLT', 'ENG'];
  let good = true;
  order.forEach((x, i) => order.forEach((y, j) => {
    const [da, dd] = fight(x, y);
    good &&= i < j ? !da && dd : i === j ? da && dd : da && !dd;
  }));
  ok('比軍階：大勝小、同階同歸', good);
  ok('炸彈與任何棋子同歸於盡', [...order, 'BOM'].every((x) => { const [a, b] = fight('BOM', x); const [c, d] = fight(x, 'BOM'); return a && b && c && d; }));
  const mine = (x, cfg) => {
    const [S, a, d] = setup([[x, 'C11', 0], ['MIN', 'D11', 1]], { cfg });
    go(S, a, 'D11');
    return [dead(S, a), dead(S, d), S.at[at('D11')] === a].join();
  };
  ok('工兵排雷後留在該處', mine('ENG') === 'false,true,true' && mine('ENG', { mine: 'stay' }) === 'false,true,true');
  ok('地雷炸掉來犯的棋子後一起移除', order.slice(0, 8).every((x) => mine(x) === 'true,true,false'));
  ok('舊棋譜：地雷留在原地', order.slice(0, 8).every((x) => mine(x, { mine: 'stay' }) === 'true,false,false'));
  ok('炸彈可以炸掉地雷', mine('BOM') === 'true,true,false');
  const [, , S, ev, a, d] = fight('DIV', 'REG');
  ok('勝者進駐對方的位置', S.C[a] === at('C10') && S.at[at('C10')] === a && S.C[d] === -1);
  ok('交戰事件不洩漏身分', !JSON.stringify(ev).includes('"t"') && ev.map((v) => v.e).join() === 'fight,dead,move,turn');
}
// 05 司令與軍旗 ─────────────────────────────────────────
{
  let [S, a, d, f] = setup([['BOM', 'C9', 0], ['CIC', 'C10', 1], ['FLG', 'D12', 1]]);
  let ev = go(S, a, 'C10');
  ok('司令陣亡就亮出軍旗', dead(S, d) && S.R[f] === 1 && ev.some((v) => v.e === 'flagshow' && v.id === f && v.cell === at('D12')) && !S.over);
  ok('亮旗後對手看得見', R.viewFor(S, 0).T[f] === T.FLG && R.viewFor(S, 1).T[a] === T.U);
  [S, a, f] = setup([['ENG', 'B11', 0], ['FLG', 'B12', 1]]);
  ev = go(S, a, 'B12');
  ok('踏進敵方軍旗所在的大本營就獲勝', S.over?.w === 0 && S.over.why === 'flag');
  [S, a, f] = setup([['BOM', 'B11', 0], ['FLG', 'B12', 1]]);
  go(S, a, 'B12');
  ok('炸彈也能奪旗', S.over?.w === 0 && S.C[a] === at('B12'));
  [S, a] = setup([['COM', 'D11', 0], ['PLT', 'D12', 1]]);
  go(S, a, 'D12');
  S.side = 0;
  ok('攻進沒有軍旗的大本營，之後就不能再動', !S.over && !reach(S, a).size);
}
// 06 結束與計時 ─────────────────────────────────────────
{
  let [S, a] = setup([['BAT', 'A2', 0], ['PLT', 'A3', 1], ['MIN', 'A12', 1]], { extra: false });
  S.T[2] = T.FLG; S.C[2] = at('B1'); S.at[at('B1')] = 2;
  go(S, a, 'A3');
  ok('沒有棋子能動就落敗', S.over?.w === 0 && S.over.why === 'stuck');
  [S, a] = setup([['PLT', 'A2', 0], ['PLT', 'A3', 1]], { extra: false });
  go(S, a, 'A3');
  ok('雙方同時失去最後能動的棋子判和', S.over?.w === -1 && S.over.why === 'stuck');
  [S] = setup([['BAT', 'A2', 0]]);
  R.apply(S, { k: 'time' });
  ok('逾時一次換手', S.viol[0] === 1 && S.side === 1 && !S.over);
  go(S, R.allActions(S)[0].p, B.nameOf(R.allActions(S)[0].to));
  R.apply(S, { k: 'time' });
  ok('違規兩次失格', S.over?.w === 1 && S.over.why === 'timeout');
  [S] = setup([['BAT', 'A2', 0]]);
  R.apply(S, { k: 'resign', side: 1 });
  ok('可以在對方回合認輸', S.over?.w === 0 && S.over.why === 'resign');
  [S, a] = setup([['BAT', 'A2', 0], ['CIC', 'C9', 1]], { cfg: { quiet: 10 } });
  while (!S.over) R.apply(S, R.allActions(S).find((x) => S.at[x.to] < 0));
  ok('久無棋子陣亡由裁判計分', S.over?.why === 'judge' && S.over.w === 1 && S.ply === 20);
  [S] = setup([]);
  ok('輪到自己時不能停著不走', !R.isLegal(S, { k: 'end' }) && R.isLegal(S, R.anyAction(S)));
}

// 07 大量隨機對局：走法與另一套獨立寫法比對、資料一致、一定會結束 ───
/** 照規則文字逐格判斷，不共用引擎的搜尋。 */
function plain(S, id) {
  const from = S.C[id];
  const t = S.T[id];
  if (from < 0 || t === T.MIN || t === T.FLG || [1, 3, 56, 58].includes(from)) return '';
  const camps = 'B3 D3 C4 B5 D5 B8 D8 C9 B10 D10'.split(' ').map(at);
  const c0 = from % 5;
  const r0 = (from / 5) | 0;
  const rails = [[1, 0], [5, 0], [6, 0], [10, 0]];
  const free = (c, r) => S.at[r * 5 + c] < 0;
  const out = [];
  const rail = (c, r) => rails.some(([x]) => x === r) || ((c === 0 || c === 4) && r >= 1 && r <= 10);
  const link = (c, r, u, v) => rail(c, r) && rail(u, v) && Math.abs(c - u) + Math.abs(r - v) === 1 && !(r + v === 11 && (c === 1 || c === 3));
  const flood = new Set([from]);
  if (t === T.ENG && rail(c0, r0)) {
    for (let grew = true; grew;) {
      grew = false;
      for (const x of [...flood]) {
        if (x !== from && S.at[x] >= 0) continue;
        for (let y = 0; y < 60; y++) if (!flood.has(y) && link(x % 5, (x / 5) | 0, y % 5, (y / 5) | 0)) { flood.add(y); grew = true; }
      }
    }
  }
  for (let to = 0; to < 60; to++) {
    if (to === from) continue;
    const q = S.at[to];
    if (q >= 0 && ((q < 25) === (id < 25) || camps.includes(to))) continue;
    const c = to % 5;
    const r = (to / 5) | 0;
    const dc = Math.abs(c - c0);
    const dr = Math.abs(r - r0);
    const cross = r0 + r === 11 && dr === 1;
    let yes = dc + dr === 1 && (!cross || c !== 1 && c !== 3);
    yes ||= dc === 1 && dr === 1 && !cross && (camps.includes(from) || camps.includes(to));
    if (!yes && dr === 0 && rails.some(([x]) => x === r)) yes = Array.from({ length: dc - 1 }, (_, k) => Math.min(c, c0) + 1 + k).every((x) => free(x, r));
    if (!yes && dc === 0 && (c === 0 || c === 4) && r > 0 && r < 11 && r0 > 0 && r0 < 11) yes = Array.from({ length: dr - 1 }, (_, k) => Math.min(r, r0) + 1 + k).every((x) => free(c, x));
    yes ||= flood.has(to);
    if (yes) out.push(to);
  }
  return out.join();
}
const why = {};
let moves = 0;
for (let g = 0; g < 300; g++) {
  const rand = rng(500 + g);
  const deploys = [randomDeploy(rand, GAMES.army), randomDeploy(rand, GAMES.army)];
  for (const d of deploys) if (R.checkDeploy(d)) throw new Error(R.checkDeploy(d));
  if (R.packDeploy(R.unpackDeploy(deploys[0])) !== deploys[0]) throw new Error('佈陣字串無法還原');
  const cfg = { mine: g % 5 ? 'gone' : 'stay', rounds: 200, quiet: 40 }; // stay 只剩舊棋譜會用到
  const S = R.newGame(deploys, cfg);
  const log = [];
  while (!S.over) {
    const all = R.allActions(S);
    for (let id = 0; id < 50; id++) {
      const side = S.side;
      S.side = R.sideOf(id);
      const mine = R.actionsOf(S, id).map((a) => a.to).sort((x, y) => x - y).join();
      S.side = side;
      if (mine !== plain(S, id)) throw new Error(`走法不一致 ${P.nameOfType(S.T[id])} ${B.nameOf(S.C[id])}：${mine}｜${plain(S, id)}`);
    }
    const hits = all.filter((x) => S.at[x.to] >= 0);
    const pool = hits.length && rand() < 0.5 ? hits : all;
    const a = rand() < 0.002 ? { k: 'time' } : pool[(rand() * pool.length) | 0];
    if (a.k === 'mv') {
      const path = R.orderPath(S, a);
      if (path[0] !== S.C[a.p] || path.at(-1) !== a.to || path.some((c, i) => i && !R.isStraight(S, path[i - 1], c))) throw new Error(`路線有誤 ${path}`);
    }
    const back = R.decodeAction(R.encodeAction(a));
    if (JSON.stringify(back) !== JSON.stringify(a)) throw new Error('行動編碼無法還原');
    log.push(R.encodeAction(a));
    const before = [0, 1].map((s) => R.viewFor(S, s));
    const ev = [];
    R.apply(S, a, ev);
    moves++;
    for (const V of before) for (const v of ev) if (v.e === 'fight' && V.T[v.a] === T.U && V.T[v.d] === T.U) throw new Error('有人看不見自己的棋子');
    for (let id = 0; id < 50; id++) if (S.C[id] >= 0 && S.at[S.C[id]] !== id) throw new Error('棋盤資料不一致');
    if (S.at.reduce((x, q) => x + (q >= 0), 0) !== S.C.reduce((x, c) => x + (c >= 0), 0)) throw new Error('棋子數不一致');
  }
  const again = R.newGame(deploys, cfg);
  log.forEach((x) => R.apply(again, R.decodeAction(x)));
  if (JSON.stringify([again.over, [...again.C]]) !== JSON.stringify([S.over, [...S.C]])) throw new Error('重播結果不同');
  why[S.over.why] = (why[S.over.why] || 0) + 1;
}

if (bad.length) {
  console.log('不符：', bad);
  process.exitCode = 1;
}
console.log(`${n} 條規則${bad.length ? '' : '全部'}${n - bad.length} 條通過；隨機 300 局 ${moves} 手一致`, JSON.stringify(why));
