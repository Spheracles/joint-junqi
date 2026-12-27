// 介面端的 AI 窗口。優先使用 Web Worker，讓畫面在 AI 思考時保持流暢；
// 無法建立 Worker 時改在主執行緒計算，功能相同。

import { createHost } from './host.js';

let worker = null;
let local = null;
let seq = 0;
const jobs = new Map();
let ready = null;

function boot() {
  if (ready) return ready;
  ready = new Promise((done) => {
    const fallback = () => {
      if (local) return;
      worker?.terminate();
      worker = null;
      local = createHost();
      // 已送出但未回覆的工作，改由主執行緒重做；先補上開局設定
      for (const [id, j] of [...jobs]) {
        jobs.delete(id);
        run(j.op, j.arg).then(j.done, j.fail);
      }
      done();
    };
    try {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      const timer = setTimeout(fallback, 6000);
      worker.onerror = (e) => { e.preventDefault?.(); clearTimeout(timer); fallback(); };
      worker.onmessage = ({ data }) => {
        if (data.id === 0) {
          clearTimeout(timer);
          done();
          return;
        }
        const j = jobs.get(data.id);
        if (!j) return;
        jobs.delete(data.id);
        if (data.ok) j.done(data.out);
        else j.fail(new Error(data.out));
      };
    } catch {
      fallback();
    }
  });
  return ready;
}

const opened = new Map(); // 供備援時重建

async function run(op, arg) {
  await boot();
  if (op === 'open') opened.set(arg.key, arg);
  if (op === 'close') opened.delete(arg.key);
  if (local) {
    await new Promise((r) => { setTimeout(r, 0); });
    if (op !== 'open' && arg.key && opened.has(arg.key)) {
      try {
        return local[op](arg);
      } catch {
        local.open(opened.get(arg.key));
      }
    }
    return local[op](arg);
  }
  return new Promise((done, fail) => {
    const id = ++seq;
    jobs.set(id, { op, arg, done, fail });
    worker.postMessage({ id, op, arg });
  });
}

export const ai = {
  open: (arg) => run('open', arg),
  close: (key) => run('close', { key }),
  feel: (key, ev, side) => run('feel', { key, ev, side }),
  note: (key, V, a) => run('note', { key, V, a }),
  think: (arg) => run('think', arg),
  advise: (arg) => run('advise', arg),
  deploy: (arg) => run('deploy', arg),
  prior: (game) => run('prior', { game }),
};
