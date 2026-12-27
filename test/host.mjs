// AI 主機的基本行為：開局、思考、幕僚建議、只問一枚棋子。
import * as R from '../docs/js/core/rules.js';
import { Intel } from '../docs/js/core/intel.js';
import { createHost } from '../docs/js/ai/host.js';
const host = createHost();
const d0 = host.deploy({ persona: 'zhuge', seed: 5 });
const d1 = host.deploy({ persona: 'rommel', seed: 6 });
const S = R.newGame([d0, d1], {});
const its = [Intel.start(S, 0), Intel.start(S, 1)];
host.open({ key: 'a', persona: 'zhuge', seed: 3, level: 'max' });
host.open({ key: 'b', persona: 'rommel', seed: 4, level: 'std' });
const send = (x) => structuredClone(x);
let n = 0;
while (!S.over && n < 160) {
  const side = S.side;
  const arg = { key: side ? 'b' : 'a', V: send(R.viewFor(S, side)), intel: its[side].toJSON(), foeP: its[side].probs() };
  if (side === 0 && n % 40 === 0) {
    const t = performance.now();
    const r = host.advise(send(arg));
    console.log(`\n── 第 ${(S.ply >> 1) + 1} 回合（${Math.round(performance.now() - t)} ms，推演 ${r.rolls} 次）`, r.say);
    for (const b of r.branches) for (const x of b.list.slice(0, 1)) console.log(['陸', '海', '空'][b.b], x.title, `［${x.modelName}］`, x.line, x.facts.join(''), x.tail, x.risk, x.minds.join('/'), x.score);
  }
  const { a } = side ? host.think(send(arg)) : { a: (host.advise({ ...send(arg) }).best?.a) || { k: 'end' } };
  const V = R.viewFor(S, side);
  host.note({ key: side ? 'b' : 'a', V, a });
  const types = S.T; const ev = [];
  R.apply(S, a, ev);
  for (const it of its) for (const v of ev) it.observe(v, types);
  host.feel({ key: 'a', ev, side: 0 }); host.feel({ key: 'b', ev, side: 1 });
  n++;
  if (side === 0 && n > 100) break;
}
