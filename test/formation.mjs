import { makeFormation } from '../docs/js/ai/formation.js';
import * as R from '../docs/js/core/rules.js';
import * as P from '../docs/js/core/pieces.js';
import { cellOf, idx } from '../docs/js/core/board.js';
import { rng } from './random.mjs';
const t0 = Date.now();
for (let i = 0; i < 500; i++) {
  const d = makeFormation({ axis: (i % 3) - 1 }, rng(i + 1));
  const e = R.checkDeploy(d);
  if (e) throw new Error(e);
}
console.log('500 formations ok', Date.now() - t0, 'ms');
const d = makeFormation({ axis: 1 }, rng(5));
const m = new Map(R.unpackDeploy(d));
for (let r = 16; r >= 0; r--) {
  let s = String(r + 1).padStart(2) + ' ';
  for (let c = 0; c < 7; c++) s += m.has(idx(c, r)) ? P.PIECES[m.get(idx(c, r))].face + ' ' : ' ．． ';
  console.log(s);
}
