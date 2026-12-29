// 勝利感言：每位人物都齊全、不重複、長度適中，挑選方式符合這一局實際用過的心智模型。
// 用法：node test/speeches.mjs
import assert from 'node:assert/strict';
import { BIOS } from '../js/data/bios.js';
import { SPEECHES, speechOf } from '../js/data/speeches.js';
import { GAMES } from '../js/core/games.js';
import { SHOWS } from '../js/data/shows.js';
import { Match } from '../js/ui/match.js';

assert.deepEqual(Object.keys(SPEECHES).sort(), Object.keys(BIOS).sort());
const all = Object.values(SPEECHES).flatMap((x) => [...x.minds, x.halt]);
for (const [id, x] of Object.entries(SPEECHES)) assert.equal(x.minds.length, BIOS[id].models.length, id);
assert.equal(new Set(all).size, all.length, '有重複的感言');
// 感言兩種玩法共用，也可能由幕僚說出口，所以不能提到只有一種玩法才有的東西，也不能斷定是怎麼贏的
for (const t of all) {
  assert.ok(t.length >= 34 && t.length <= 66 && t.endsWith('。'), `${t.length} 字：${t}`);
  assert.ok(!/軍旗|奪旗|毒氣|原子|航空|軍艦|飛彈|鐵橋|錨點/.test(t), t);
}

const key = () => Math.random().toString(36).slice(2, 10);
for (const id of Object.keys(SPEECHES)) {
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const k = key();
    const a = speechOf(id, { why: 'flag', used: [0, 6, 0, 3, 0], key: k });
    assert.ok(a.mind === 1 || a.mind === 3, '抽到沒有用過的心智模型');
    assert.equal(a.text, SPEECHES[id].minds[a.mind]);
    assert.deepEqual(speechOf(id, { why: 'flag', used: [0, 6, 0, 3, 0], key: k }), a, '同一局每次都要一樣');
    seen.add(speechOf(id, { why: 'judge', key: k }).mind);
  }
  assert.equal(seen.size, 5, '沒有紀錄時五段都要有機會');
  for (const why of ['resign', 'timeout']) assert.equal(speechOf(id, { why, used: [9, 0, 0, 0, 0], key: 'x' }).text, SPEECHES[id].halt);
}
for (const id of ['', undefined, 'nobody', 'constructor']) assert.equal(speechOf(id, { why: 'flag', key: 'x' }), null);

// 用過的心智模型與幕僚會跟著棋譜一起保存；舊棋譜沒有這兩項也能讀
for (const game of Object.keys(GAMES)) {
  const { used, staff, ...old } = SHOWS[game].demos[0];
  const m = Match.fromRecord(old);
  assert.deepEqual(m.used, [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]);
  m.staff = 'zhuge';
  m.credit(0, 2);
  m.credit(1, 4);
  m.credit(1, 9);
  m.credit(0, undefined);
  m.seek(m.script.length);
  const back = Match.fromRecord(JSON.parse(JSON.stringify(m.toRecord())));
  assert.deepEqual([back.staff, back.used], ['zhuge', [[0, 0, 1, 0, 0], [0, 0, 0, 0, 1]]]);
  assert.deepEqual(Match.fromRecord({ ...old, used: 'x' }).used, [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]);
}
console.log(`${all.length} 段勝利感言都齊全，挑選與保存都正確`);
