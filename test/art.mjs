// 美術圖鑑的資料：每一格的圖檔都存在，交戰示範的結果符合實際規則。
// 用法：node test/art.mjs
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PIECES, T, clash } from '../js/core/pieces.js';
import { ORIGIN, PEOPLE_OF, RIVAL, artOf, sheetOf, thumbOf } from '../js/data/art.js';

const need = new Set();
for (const side of [0, 1]) {
  for (const p of PIECES) {
    for (let i = 0; i < (PEOPLE_OF[p.key] || 1); i++) {
      const name = i ? p.key + i : p.key;
      need.add(thumbOf(name, side));
      artOf(p.key, name, side).forEach((x) => need.add(x.src));
    }
  }
  need.add(sheetOf(side).src);
}
const root = new URL('../', import.meta.url);
for (const f of need) assert.ok(existsSync(new URL(f, root)), `缺少 ${f}`);
for (const [k, v] of Object.entries(ORIGIN)) assert.ok(k in T && v.length === 2 && v.every(Boolean), k);
for (const p of PIECES) {
  const [foe, r] = RIVAL[p.key] || ['RIF', 1];
  const still = ['MIN', 'TRP', 'FLG'].includes(p.key);
  assert.equal(still ? clash(T[foe], p.id) : clash(p.id, T[foe]), r, `${p.name}的示範與規則不符`);
}
console.log(`圖檔 ${need.size} 張都在，36 種棋子的交戰示範都符合規則`);
