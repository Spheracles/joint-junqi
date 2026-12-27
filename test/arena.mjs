// 平行化的 A/B 對抗：每個設定拆成多場，分給 4 個執行緒同時跑。
// 用法：node test/arena.mjs <組數> <設定檔.mjs> [mode]
// 設定檔匯出 { base, tests: { 名稱: persona } }。
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

if (isMainThread) {
  const pairs = Number(process.argv[2] || 12);
  const file = path.resolve(process.argv[3]);
  const mode = process.argv[4] || 'joint';
  const { tests } = await import(pathToFileURL(file));
  const jobs = [];
  for (const name of Object.keys(tests)) for (let i = 0; i < pairs; i++) for (const swap of [0, 1]) jobs.push({ name, i, swap });
  const out = {};
  const t0 = Date.now();
  await Promise.all(Array.from({ length: 4 }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { file, mode } });
    const next = () => {
      const j = jobs.shift();
      if (!j) { w.terminate(); done(); return; }
      w.postMessage(j);
    };
    w.on('message', (r) => {
      const o = (out[r.name] ||= { w: 0, l: 0, d: 0, rounds: 0, n: 0, why: {}, ms: 0 });
      if (r.win < 0) o.d++; else if (r.win === r.mine) o.w++; else o.l++;
      o.rounds += r.rounds; o.n++; o.ms += r.ms; o.why[r.why] = (o.why[r.why] || 0) + 1;
      next();
    });
    w.on('error', fail);
    next();
  })));
  for (const [name, o] of Object.entries(out)) {
    console.log(name.padEnd(16), `勝${o.w} 負${o.l} 和${o.d}`, 'rate', ((o.w + o.d / 2) / o.n).toFixed(2), 'rounds', (o.rounds / o.n).toFixed(0), 'ms', (o.ms / o.n).toFixed(1), JSON.stringify(o.why));
  }
  console.log('sec', (Date.now() - t0) / 1000);
} else {
  const { play } = await import('./selfplay.mjs');
  const { base, tests } = await import(pathToFileURL(workerData.file));
  parentPort.on('message', ({ name, i, swap }) => {
    const a = tests[name];
    const cfg = { mode: workerData.mode, rounds: Number(process.env.ROUNDS || 150), quiet: 40 };
    const r = swap ? play(base, a, 7000 + Number(process.env.OFFSET || 0) + i, cfg) : play(a, base, 7000 + Number(process.env.OFFSET || 0) + i, cfg);
    parentPort.postMessage({ name, win: r.S.over.w, mine: swap ? 1 : 0, rounds: r.S.ply / 2, why: r.S.over.why, ms: r.think });
  });
}
