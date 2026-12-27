// 先後手勝率：兩邊用同一套設定自我對弈，看紅、藍是否公平。用法：node test/sides.mjs <場數> <mode>
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
if (isMainThread) {
  const n = Number(process.argv[2] || 80);
  const mode = process.argv[3] || 'joint';
  const parts = await Promise.all([0, 1, 2, 3].map((k) => new Promise((d, f) => { const w = new Worker(new URL(import.meta.url), { workerData: { k, n: Math.ceil(n / 4), mode } }); w.on('message', d); w.on('error', f); })));
  const t = parts.flat();
  const c = (f) => t.filter(f).length;
  console.log(mode, '紅勝', c((x) => x[0] === 0), '藍勝', c((x) => x[0] === 1), '和', c((x) => x[0] < 0), '平均回合', (t.reduce((s, x) => s + x[2], 0) / t.length).toFixed(0), JSON.stringify(t.reduce((o, x) => { o[x[1]] = (o[x[1]] || 0) + 1; return o; }, {})));
} else {
  const { play } = await import('./selfplay.mjs');
  const out = [];
  for (let i = 0; i < workerData.n; i++) {
    const r = play({}, {}, 90000 + workerData.k * 1000 + i, { mode: workerData.mode, rounds: 150, quiet: 40 });
    out.push([r.S.over.w, r.S.over.why, r.S.ply / 2]);
  }
  parentPort.postMessage(out);
}
