// 產生示範棋譜：讓兩位人物以完整棋力對弈，挑出以奪旗收場、長短適中的對局，寫成 js/data 裡的 demos.js。
// 用法：node tools/make_demos.mjs [army|theater]（四組並行）
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { Match } from '../js/ui/match.js';
import { createHost } from '../js/ai/host.js';
import { BIOS } from '../js/data/bios.js';

const PAIRS = [['napoleon', 'sunwu'], ['chinggis', 'takenaka'], ['jeanne', 'constantine'], ['rommel', 'zhuge']];
// 希望的回合數範圍；其中不超過 good 的，找到就不再往下找
const WANT = {
  theater: { file: 'demos.js', name: '', level: 'std', from: 40, to: 78, good: 62 },
  army: { file: 'army/demos.js', name: '陸軍棋的', level: 'max', from: 24, to: 44, good: 36 },
};

function play([red, blue], seed, game) {
  const host = createHost();
  const deploys = [host.deploy({ persona: red, seed, game }), host.deploy({ persona: blue, seed: seed + 1, game })];
  const m = new Match({ id: `demo-${game === 'army' ? 'army-' : ''}${red}-${blue}`, kind: 'exhibit', deploys, cfg: { game }, seed, seats: [red, blue].map((p) => ({ type: 'ai', name: BIOS[p].name, persona: p, level: 'max' })) });
  m.seats.forEach((s, k) => { s.key = `k${k}`; host.open({ key: s.key, persona: s.persona, seed: seed + k, level: WANT[game].level, game }); });
  while (!m.over) {
    const side = m.S.side;
    const V = m.view(side);
    const { a, why } = host.think({ key: m.seats[side].key, V, intel: m.its[side].toJSON(), foeP: m.foeGuess(side), why: 'mind' });
    const ev = m.act(a);
    if (why) m.credit(side, why.model);
    m.seats.forEach((s, k) => { if (k === side) host.note({ key: s.key, V, a }); host.feel({ key: s.key, ev, side: k }); });
  }
  return m;
}

if (isMainThread) {
  const game = process.argv[2] || 'theater';
  const all = await Promise.all(PAIRS.map((pair, i) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { pair, i, game } });
    w.on('message', done);
    w.on('error', fail);
  })));
  const list = all.filter(Boolean).slice(0, 3);
  for (const r of all) console.log(r && [r.id, r.over, r.ply / 2, r.log.length]);
  writeFileSync(new URL(`../js/data/${WANT[game].file}`, import.meta.url), `// ${WANT[game].name}示範棋譜：由 tools/make_demos.mjs 產生，雙方都由電腦操作。\nexport const DEMOS = ${JSON.stringify(list, null, 1)};\n`);
} else {
  const { pair, i, game } = workerData;
  const { from, to, good } = WANT[game];
  let best = null;
  for (let n = 0; n < 24; n++) {
    const m = play(pair, 5100 + i * 1000 + n * 7, game);
    const rounds = m.S.ply / 2;
    if (m.over.why !== 'flag' || rounds > to || rounds < from) continue;
    if (!best || rounds < best.ply / 2) best = m.toRecord();
    if (rounds < good) break;
  }
  if (best) {
    best.at = 0;
    best.note = `示範棋譜，共 ${Math.ceil(best.ply / 2)} 回合，以奪旗分出勝負`;
  }
  parentPort.postMessage(best);
}
