// AI 主機：保管每位 AI 的大腦，回答「下一步怎麼走」與「幕僚有什麼建議」。
// 平常跑在 Web Worker 裡；環境不支援時，同一份程式直接在主執行緒執行。

import { ARMY } from '../core/pieces.js';
import { kitOf } from './kits.js';
import { mulberry } from './random.js';

/** 棋力等級。rolls 為每次思考往後推演的次數，ms 為時間上限；一般電腦約 1 秒內算完，手機較慢時以上限為準。 */
export const LEVELS = {
  max: { name: '最強', ms: 1300, rolls: { theater: 260, army: 4000 } },
  std: { name: '標準', ms: 0, noise: 2.5 },
  easy: { name: '入門', ms: 0, noise: 11, weights: { risk: 0.35, chance: 0.2, info: 0.6 } },
};

export function createHost() {
  const minds = new Map();
  const get = (key) => {
    const m = minds.get(key);
    if (!m) throw new Error('找不到這位 AI');
    return m;
  };
  /** 請一位 AI 思考。跨執行緒傳來的局面是純資料，先補回方法。 */
  const consider = (m, { V, intel, foeP }, { ms, top, wide }) => {
    const { kit, brain, lv } = m;
    Object.setPrototypeOf(V, kit.game.State.prototype);
    const deep = { rolls: lv.rolls?.[kit.game.key] };
    if (top) deep.top = top;
    return brain.decide(V, kit.game.Intel.fromJSON(intel), { prior: kit.prior(), ms, foeP, deep, wide });
  };

  return {
    /** @param {string} o.game 玩法代號 */
    open({ key, persona, seed, level = 'max', game }) {
      const kit = kitOf({ game });
      const base = kit.people[persona] || {};
      const lv = LEVELS[level] || LEVELS.max;
      const weights = { ...base.weights, ...(lv.weights || {}) };
      if (lv.noise) weights.noise = lv.noise;
      minds.set(key, { kit, brain: new kit.Brain({ ...base, weights }, seed), lv, rand: mulberry(seed ^ 0x5bd1e995) });
      kit.prior();
      return true;
    },
    /** 佈陣常識表，供介面計算勝算時沿用。 */
    prior: ({ game }) => kitOf({ game }).prior(),
    close({ key }) {
      minds.delete(key);
      return true;
    },
    feel({ key, ev, side }) {
      minds.get(key)?.brain.feel(ev, side);
      return true;
    },
    note({ key, V, a }) {
      minds.get(key)?.brain.note(V, a);
      return true;
    },
    deploy({ persona, style, seed, game }) {
      const kit = kitOf({ game });
      return kit.makeFormation(style || kit.people[persona]?.style || {}, mulberry(seed));
    },

    /** 替電腦玩家決定下一步。why 為 true 時附上完整理由（只給觀戰解說用）；為 'mind' 時只說由哪個心智模型主導，不洩漏盤面。 */
    think({ key, why = false, ms = Infinity, ...scene }) {
      const m = get(key);
      const { a, best, ranked } = consider(m, scene, { ms: Math.min(m.lv.ms, ms) });
      return { a, rolls: ranked.rolls || 0, why: why && best ? reason(m.kit.advice(m.brain, best, m.rand), why) : null };
    },

    /** 幕僚建議：總評、首選與備案；陸海空全域再依軍種分開列出。only 指定只問一枚棋子。 */
    advise({ key, only = -1, ...scene }) {
      const m = get(key);
      const { brain, kit, rand, lv } = m;
      const { a, ranked } = consider(m, scene, { ms: lv.ms, top: kit.branches.length > 1 ? 8 : 0, wide: only >= 0 ? 160 : 90 });
      const out = { say: kit.overview(brain), rolls: ranked.rolls || 0, worlds: ranked.worlds || 0, best: null, branches: [], piece: null };
      const make = (f) => kit.advice(brain, f, rand);
      if (only >= 0) {
        out.piece = distinct(ranked.filter((f) => f.id === only), 3).map(make);
        return out;
      }
      out.branches = kit.branches.map((b) => plan(scene.V, b, ranked, make, kit.branches.length > 1));
      if (ranked[0] && a === ranked[0].a) out.best = make(ranked[0]);
      out.end = a.k === 'end';
      out.relay = a.k === 'relay';
      return out;
    },
  };
}

/** 對局中只交代心智模型與台詞；行動內容、勝算與盤面理由都不給。 */
const reason = (x, why) => (why === 'mind' ? { model: x.model, modelName: x.modelName, line: x.line } : x);

/** 一個軍種的首選與備案。 */
function plan(V, b, ranked, make, joint) {
  if (!joint) return { b, open: true, list: distinct(ranked, 3).map(make) };
  const { mode } = V.cfg;
  const floor = mode === 'joint' ? 0.9 : -1e9;
  const open = mode === 'single' ? V.ord[3] > 0 : V.ord[b] > 0 || (b === ARMY && V.bonus > 0);
  return { b, open, list: open ? distinct(ranked.filter((f) => f.b === b && f.score > floor), 2).map(make) : [] };
}

/** 取不同棋子（或不同目標）的前幾名，避免建議都長得一樣。 */
function distinct(ranked, n) {
  const out = [];
  for (const f of ranked) {
    if (out.some((g) => g.id === f.id && (g.target === f.target || f.kind === 'move'))) continue;
    out.push(f);
    if (out.length >= n) break;
  }
  return out;
}
