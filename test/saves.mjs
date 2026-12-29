// 舊存檔與舊棋譜：地雷改成炸過就移除之後，改版前存下的對局仍要能接著下、能照原樣重播。
// 用法：node test/saves.mjs
import assert from 'node:assert/strict';
import { GAMES } from '../js/core/games.js';
import { T } from '../js/core/army/pieces.js';
import { Match } from '../js/ui/match.js';
import { renew } from '../js/ui/saved.js';
import { cfgOf, cfgText, cleanCfg, RULE_DEFAULTS, retired } from '../js/ui/setup.js';
import { randomDeploy, rng } from './random.mjs';

const G = GAMES.army;
const OLD = { game: 'army', mine: 'stay', rounds: 200, quiet: 40 };
let kept = 0;
let moved = 0;
for (let g = 0; g < 60; g++) {
  const rand = rng(900 + g);
  const m = new Match({ kind: 'pve', deploys: [randomDeploy(rand, G), randomDeploy(rand, G)], cfg: OLD, seats: [{ type: 'human', name: '你' }, { type: 'ai', name: '孫武', persona: 'sunwu' }] });
  let blown = false; // 有沒有地雷炸過
  for (let n = 0; n < 10 + g * 2 && !m.over; n++) {
    const all = G.allActions(m.S);
    const hits = all.filter((a) => m.S.at[a.to] >= 0);
    const pool = hits.length && rand() < 0.5 ? hits : all;
    const a = pool[(rand() * pool.length) | 0];
    const d = m.S.at[a.to];
    blown ||= d >= 0 && m.S.T[d] === T.MIN && ![T.ENG, T.BOM].includes(m.S.T[a.p]);
    m.act(a);
  }
  const rec = JSON.parse(JSON.stringify(m.toRecord()));
  const now = renew(rec);
  const back = Match.fromRecord(now);
  back.seek(back.script.length);
  assert.equal(back.log.length, m.log.length, '存檔要能完整接回');
  assert.deepEqual([...back.S.C], [...m.S.C], '接回後棋子的位置不變');
  assert.deepEqual(back.S.over, m.S.over);
  if (!blown) assert.equal(now.cfg.mine, 'gone', '還沒有地雷炸過，就改用現在的規則');
  if (now.cfg.mine === 'gone') moved++;
  else {
    kept++;
    assert.equal(now, rec);
    assert.deepEqual(retired(now.cfg), ['地雷留在原地']);
  }
  assert.equal(renew(now), now, '再接一次結果相同');
  // 重播一律照原來的規則
  const film = Match.fromRecord(rec, 'replay');
  film.seek(film.script.length);
  assert.deepEqual([...film.S.C], [...m.S.C]);
}
assert.ok(kept > 5 && moved > 5, `兩種情形都要測到：沿用 ${kept}、改用 ${moved}`);

// 新開的對局沒有這個選項，一律炸過就移除；別人送來的設定也改不了
assert.ok(!Object.keys(RULE_DEFAULTS).some((k) => k.includes('mine')));
for (const cfg of [cfgOf('army', RULE_DEFAULTS), cleanCfg(OLD), cleanCfg({ game: 'army', mine: 'stay', rounds: 50, quiet: 20 })]) {
  assert.equal(new Match({ kind: 'pve', deploys: [randomDeploy(rng(1), G), randomDeploy(rng(2), G)], cfg, seats: [{}, {}] }).cfg.mine, 'gone');
}
assert.equal(cfgText(OLD), '陸軍棋，地雷留在原地');
assert.equal(cfgText({ ...OLD, mine: 'gone' }), '陸軍棋');
assert.equal(cfgText({ game: 'army', mine: 'gone', rounds: 50, quiet: 20 }), '陸軍棋，快局');
assert.equal(cfgText({ game: 'theater' }), '陸海空全域');
console.log(`舊存檔都接得回來：${moved} 局改用現在的規則，${kept} 局照原來的規則下完`);
