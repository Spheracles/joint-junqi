// Web Worker 入口：收到 {id, op, arg}，回覆 {id, ok, out}。
import { createHost } from './host.js';

const host = createHost();
self.onmessage = ({ data: { id, op, arg } }) => {
  try {
    self.postMessage({ id, ok: true, out: host[op](arg) });
  } catch (e) {
    self.postMessage({ id, ok: false, out: String(e?.message || e) });
  }
};
self.postMessage({ id: 0, ok: true, out: 'ready' });
