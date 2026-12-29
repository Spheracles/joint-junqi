// 連線棋譜：兩種玩法的隨機對局，經過「編碼 → 傳送 → 解碼 → 重建」後，都必須與原局完全一致；並測試逾時判定與延遲。
import assert from 'node:assert/strict';
import { Match } from '../js/ui/match.js';
import { Table } from '../js/net/table.js';
import { mulberry } from '../js/ai/brain.js';
import { makeFormation } from '../js/ai/formation.js';
import { KITS } from '../js/ai/kits.js';
import { GAMES } from '../js/core/games.js';
import { actionsOf, allActions } from '../js/core/rules.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 公布在大廳的整份狀態必須小於平台上限 4096 bytes；以最長的暱稱與用滿的聊天額度估算
const NAME = '諸葛孔明先生的棋友小隊一號';
const weigh = (table, k, ply) => Buffer.byteLength(JSON.stringify({
  v: 2, t: { id: 'abcdef', role: 'play', tok: 'abcdefgh', ply, done: 1, info: { ...table.info, names: [NAME.slice(0, 12), NAME.slice(0, 12)], toks: ['abcdefgh', 'abcdefgh'] }, ...table.write(k), talk: 'x'.repeat(1400) },
}));
/** 局面的完整內容；陸軍棋沒有設施與連動標記。 */
const digest = (S) => JSON.stringify([[...S.T], [...S.C], [...S.R], S.side, S.ply, [...S.viol], S.over, [...(S.ctl || [])], S.once, S.marks]);
let longest = 0;
let sent = 0;

function game(seed, cfg, smart) {
  const K = KITS[cfg.game];
  const prior = K.prior();
  const rand = mulberry(seed);
  const deploys = [K.makeFormation({}, rand), K.makeFormation({}, rand)];
  const m = new Match({ kind: 'online', deploys, cfg, seats: [{}, {}], seed });
  const info = { id: 'x', cfg, names: ['a', 'b'], toks: ['1', '2'] };
  const mine = [new Table(info), new Table(info)]; // 兩位玩家各自的桌
  const fan = new Table(info); // 觀眾
  const wire = [{}, {}];
  const post = (k) => { wire[k] = JSON.parse(JSON.stringify(mine[k].write(k))); longest = Math.max(longest, weigh(mine[k], k, m.S.ply)); sent++; };
  for (const k of [0, 1]) { mine[k].seats[k].dep = deploys[k]; post(k); }
  mine[0].read(1, wire[1]); mine[1].read(0, wire[0]);
  const brains = [new K.Brain({}, seed + 1), new K.Brain({}, seed + 2)];
  let n = 0;
  while (!m.over && n++ < 4000) {
    const { side, ply } = m.S;
    let a;
    const r = rand();
    if (r < 0.01) a = m.timeoutAction();
    else if (r < 0.02) a = m.isLegal({ k: 'end' }) ? { k: 'end' } : { k: 'time' };
    else if (r < 0.0215) a = { k: 'resign', side: rand() < 0.5 ? 0 : 1 };
    else if (smart) a = brains[side].decide(m.view(side), m.its[side], { prior }).a;
    else { const all = K.game.allActions(m.S); a = all.length ? all[Math.floor(rand() * all.length)] : K.game.anyAction(m.S); }
    const ev = m.act(a);
    assert.ok(ev, `不合法 ${JSON.stringify(a)}`);
    if (a.k === 'resign') { mine[a.side].seats[a.side].resign = true; post(a.side); } else { mine[side].add(side, ply, a, m.S.ply !== ply); post(side); }
    if (n % 9 === 0 || m.over) {
      for (const k of [0, 1]) { mine[k].read(1 - k, wire[1 - k]); fan.read(k, wire[k]); }
      const want = m.log.map((e) => e.a);
      for (const t of [mine[0], mine[1], fan]) {
        const got = t.derive();
        assert.equal(got.length, want.length);
        const r2 = new Match({ kind: 'watch', deploys, cfg, seats: [{}, {}] });
        r2.seek(got.length, got);
        assert.equal(digest(r2.S), digest(m.S));
      }
    }
  }
  return m;
}

const RUNS = {
  theater: [10, (g) => ({ game: 'theater', mode: g % 3 ? 'joint' : 'single', rounds: 150, quiet: 40 })],
  army: [40, () => ({ game: 'army', rounds: 200, quiet: 40 })],
};
for (const [key, [games, cfg]] of Object.entries(RUNS)) {
  const t0 = Date.now();
  const why = {};
  longest = sent = 0;
  for (let g = 0; g < games; g++) { const m = game(300 + g, cfg(g), g % 2 === 0); why[m.over?.why] = (why[m.over?.why] || 0) + 1; }
  console.log(GAMES[key].name, '重建一致', why, '單方最長', longest, 'bytes，傳送', sent, '次，', Date.now() - t0, 'ms');
}

// 最長的對局：每回合都用滿命令，一路下到回合上限，仍須放得進大廳
for (const cfg of [{ game: 'theater', mode: 'joint', rounds: 150, quiet: 150 }, { game: 'army', rounds: 200, quiet: 200 }]) {
  const { game: G, makeFormation: form } = KITS[cfg.game];
  const rand = mulberry(77);
  const deploys = [form({}, rand), form({}, rand)];
  const m = new Match({ kind: 'online', deploys, cfg, seats: [{}, {}] });
  const table = new Table({ id: 'x', cfg, names: ['a', 'b'], toks: ['1', '2'] });
  deploys.forEach((d, k) => { table.seats[k].dep = d; });
  let orders = 0;
  while (!m.over) {
    const { side, ply } = m.S;
    const all = G.allActions(m.S).filter((a) => a.k === 'fly' || a.k === 'mv');
    const calm = all.filter((a) => (a.k === 'mv' ? m.S.at[a.to] < 0 : true) && !(a.tg >= 0 && rand() < 0.7));
    const a = calm.length ? calm[Math.floor(rand() * calm.length)] : G.anyAction(m.S);
    m.act(a);
    orders++;
    table.add(side, ply, a, m.S.ply !== ply || !!m.over);
  }
  const size = Math.max(weigh(table, 0, m.S.ply), weigh(table, 1, m.S.ply));
  console.log(G.name, '最長對局', m.S.ply >> 1, '回合', orders, '道命令', m.over.why, '，單方狀態', size, 'bytes');
  assert.ok(size < 4096);
}

// 陸軍棋的逾時判定：對手一整回合沒走，由另一方判定；之後才送到的那一步不得生效
{
  const { game: G, makeFormation: form } = KITS.army;
  const rand = mulberry(9);
  const deploys = [form({}, rand), form({}, rand)];
  const info = { id: 'x', cfg: { game: 'army' }, names: ['a', 'b'], toks: ['1', '2'] };
  const A = new Table(info); const B = new Table(info);
  A.seats[0].dep = deploys[0]; B.seats[1].dep = deploys[1];
  B.read(0, A.write(0)); A.read(1, B.write(1));
  const m = new Match({ kind: 'online', deploys, cfg: info.cfg, seats: [{}, {}] });
  const step = (table, side, a) => { const { ply } = m.S; assert.ok(m.act(a)); table.add(side, ply, a, true); };
  step(A, 0, G.allActions(m.S)[0]); B.read(0, A.write(0));
  step(B, 1, G.allActions(m.S)[0]); A.read(1, B.write(1));
  B.seats[1].claims[2] = 0; // 藍方判定：第 2 手沒有收到任何行動
  assert.deepEqual(B.derive().map((x) => x.k), ['mv', 'mv', 'time']);
  A.add(0, 2, G.allActions(m.S)[0], true); // 紅方其實走了，但晚到
  B.read(0, A.write(0)); A.read(1, B.write(1));
  assert.ok(same(A.derive(), B.derive()) && A.derive().length === 3, '雙方結論必須一致');
  const m2 = new Match({ kind: 'online', deploys, cfg: info.cfg, seats: [{}, {}] });
  const seq = A.derive(); m2.seek(seq.length, seq);
  assert.deepEqual([m2.S.ply, m2.S.viol[0], m2.S.over], [3, 1, null]);
  // 不走棋卻送出「結束回合」：只能算逾時，不能藉此跳過
  const C = new Table(info);
  C.read(0, { dep: deploys[0], log: '|' }); C.read(1, { dep: deploys[1], log: '' });
  assert.deepEqual(C.derive().map((x) => x.k), ['time']);
  // 用對方的棋子編號、或不存在的位置：在該處停住
  for (const log of ['mz0a|', 'm0zz|', 'm000|']) {
    const D = new Table(info);
    D.read(0, { dep: deploys[0], log }); D.read(1, { dep: deploys[1], log: '' });
    assert.equal(D.derive().length, 0, log);
  }
  console.log('陸軍棋的逾時判定與異常行動一致');
}

// 逾時判定：玩家下了兩道命令後斷線，對手判定；之後延遲的第三道命令不得生效
{
  const rand = mulberry(5);
  const deploys = [makeFormation({}, rand), makeFormation({}, rand)];
  const info = { id: 'x', cfg: { mode: 'joint', rounds: 150, quiet: 40 }, names: ['a', 'b'], toks: ['1', '2'] };
  const A = new Table(info); const B = new Table(info);
  A.seats[0].dep = deploys[0]; B.seats[1].dep = deploys[1];
  const m = new Match({ kind: 'online', deploys, cfg: info.cfg, seats: [{}, {}] });
  const pick = (b) => { const list = []; for (let id = m.S.side * 63; id < m.S.side * 63 + 63; id++) for (const a of m.S.C[id] >= 0 ? actionsOf(m.S, id) : []) if (a.k === 'mv' && (id - m.S.side * 63) >= 0) list.push(a); return list[b % list.length]; };
  const a1 = pick(0); m.act(a1); A.add(0, 0, a1, m.S.ply !== 0);
  B.read(0, A.write(0));
  A.read(1, B.write(1));
  assert.equal(B.derive().length, 1);
  B.seats[1].claims[0] = 1; // 判定：第 0 手只承認 1 道
  const seqB = B.derive();
  assert.deepEqual(seqB.map((x) => x.k), ['mv', 'end']);
  // A 其實又下了一道，但晚到
  const a2 = pick(40); const ply = m.S.ply; if (m.act(a2)) A.add(0, 0, a2, m.S.ply !== ply);
  B.read(0, A.write(0)); A.read(1, B.write(1));
  assert.ok(same(A.derive(), B.derive()) && A.derive().length === 2, '雙方結論必須一致');
  // 整回合沒動：記違規
  B.seats[1].segs = []; B.add(1, 1, { k: 'end' }, true); A.read(1, B.write(1));
  B.seats[1].claims[2] = 0; A.read(1, B.write(1));
  assert.deepEqual(A.derive().map((x) => x.k), ['mv', 'end', 'end', 'time']);
  // A 回來後補上空段，下一回合仍能對齊
  B.add(1, 3, { k: 'end' }, true); A.read(1, B.write(1));
  const m2 = new Match({ kind: 'online', deploys, cfg: info.cfg, seats: [{}, {}] });
  const seq = A.derive(); m2.seek(seq.length, seq);
  assert.equal(m2.S.ply, 4); assert.equal(m2.S.viol[0], 1);
  const list = []; for (let id = 0; id < 63; id++) if (m2.S.C[id] >= 0) for (const a of actionsOf(m2.S, id)) if (a.k === 'mv') list.push(a);
  A.add(0, 4, list[3], false); B.read(0, A.write(0));
  assert.ok(same(A.derive(), B.derive())); assert.equal(A.derive().length, 6);
  // 第二次整回合沒動：失格
  B.seats[1].claims[4] = 0; const last = B.derive();
  assert.equal(last.at(-1).k, 'time');
  const m3 = new Match({ kind: 'online', deploys, cfg: info.cfg, seats: [{}, {}] }); m3.seek(last.length, last);
  assert.deepEqual(m3.S.over, { w: 1, why: 'timeout' });
  console.log('逾時判定與延遲情境一致');
}
// 壞資料不會讓程式當掉
{
  const t = new Table({ id: 'x', cfg: { mode: 'joint', rounds: 150, quiet: 40 }, names: ['a', 'b'], toks: ['1', '2'] });
  for (const bad of [{ dep: 'zzz', log: 'm|||xx', claims: { a: 1, p1: 'x', p2: -1 } }, { dep: 5, log: 7, claims: [1, 2] }, { log: 'mZ', claims: null }, { log: '\u0000\u0001', resign: 'yes' }, {}]) { t.read(0, bad); t.derive(); }
  assert.equal(t.seats[0].dep, null); assert.equal(t.seats[0].resign, false); assert.equal(Object.keys(t.seats[0].claims).length, 0);
  console.log('異常資料安全');
}
// 聊天：先後順序不靠時鐘，外來內容會清理，重複送達不會重複顯示
{
  const make = () => new Table({ id: 'x', cfg: { mode: 'joint', rounds: 150, quiet: 40 }, names: ['a', 'b'], toks: ['1', '2'] });
  const [A, B] = [make(), make()];
  A.tell(0, ' 你好 '); assert.deepEqual(B.hear(0, A.write(0).talk), ['你好']); assert.deepEqual(B.hear(0, A.write(0).talk), []);
  B.tell(1, '<b>嗨</b>👨‍👩‍👧'); B.tell(1, '走吧'); A.hear(1, B.write(1).talk); A.tell(0, '好'); B.hear(0, A.write(0).talk);
  assert.deepEqual(A.talk, B.talk); assert.deepEqual(A.talk.map((m) => m.x), ['你好', '<b>嗨</b>👨‍👩‍👧', '走吧', '好']);
  assert.equal(A.tell(0, ' \u202e\n '), false);
  for (const bad of [null, 'x', 5, {}, [null, 3, { n: 'a', x: 'b' }, { n: 9, x: 5 }, { n: 1e10, x: 'z' }, { n: -1, x: 'z' }]]) assert.deepEqual(B.hear(0, bad), []);
  B.hear(0, [{ n: 50, x: '長'.repeat(999) }]); assert.equal([...B.talk.at(-1).x].length, 60);
  for (let i = 0; i < 300; i++) A.tell(0, `第${i}句`); assert.equal(A.write(0).talk.length, 20); assert.equal(A.seats[0].talk.length, 200);
  for (let i = 0; i < 30; i++) A.tell(0, '"'.repeat(60)); assert.ok(JSON.stringify(A.write(0).talk).length <= 1402);
  for (let i = 0; i < 30; i++) A.tell(0, '字'.repeat(60)); assert.ok(Buffer.byteLength(JSON.stringify(A.write(0).talk)) <= 1402); assert.ok(A.write(0).talk.length >= 6);
  console.log('聊天內容一致且安全');
}
