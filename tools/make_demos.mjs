// 產生示範棋譜：讓兩位人物以完整棋力對弈，挑出以奪旗收場的對局，寫成 docs/js/data/demos.js。
// 用法：node tools/make_demos.mjs（四組並行）
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { Match } from '../docs/js/ui/match.js';
import { createHost } from '../docs/js/ai/host.js';
import { BIOS } from '../docs/js/data/bios.js';

const PAIRS = [['napoleon', 'sunwu'], ['chinggis', 'takenaka'], ['jeanne', 'constantine'], ['rommel', 'zhuge']];

function game([red, blue], seed) {
  const host = createHost();
  const deploys = [host.deploy({ persona: red, seed }), host.deploy({ persona: blue, seed: seed + 1 })];
  const m = new Match({ id: `demo-${red}-${blue}`, kind: 'exhibit', deploys, cfg: {}, seed, seats: [red, blue].map((p) => ({ type: 'ai', name: BIOS[p].name, persona: p, level: 'max' })) });
  m.seats.forEach((s, k) => { s.key = `k${k}`; host.open({ key: s.key, persona: s.persona, seed: seed + k, level: 'std' }); });
  while (!m.over) {
    const side = m.S.side;
    const V = m.view(side);
    const { a } = host.think({ key: m.seats[side].key, V, intel: m.its[side].toJSON(), foeP: m.foeGuess(side) });
    const ev = m.act(a);
    m.seats.forEach((s, k) => { if (k === side) host.note({ key: s.key, V, a }); host.feel({ key: s.key, ev, side: k }); });
  }
  return m;
}

if (isMainThread) {
  const all = await Promise.all(PAIRS.map((pair, i) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { pair, i } });
    w.on('message', done);
    w.on('error', fail);
  })));
  const list = all.filter(Boolean).slice(0, 3);
  for (const r of all) console.log(r && [r.id, r.over, r.ply / 2, r.log.length]);
  writeFileSync(new URL('../docs/js/data/demos.js', import.meta.url), `// 示範棋譜：由 tools/make_demos.mjs 產生，雙方都由電腦操作。\nexport const DEMOS = ${JSON.stringify(list, null, 1)};\n`);
} else {
  const { pair, i } = workerData;
  let best = null;
  for (let n = 0; n < 24; n++) {
    const m = game(pair, 5100 + i * 1000 + n * 7);
    const rounds = m.S.ply / 2;
    if (m.over.why !== 'flag' || rounds > 78 || rounds < 40) continue;
    if (!best || rounds < best.ply / 2) best = m.toRecord();
    if (rounds < 62) break;
  }
  if (best) {
    best.at = 0;
    best.note = `示範棋譜，共 ${Math.ceil(best.ply / 2)} 回合，以奪旗分出勝負`;
  }
  parentPort.postMessage(best);
}
