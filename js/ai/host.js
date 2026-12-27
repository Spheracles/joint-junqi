// AI 主機：保管每位 AI 的大腦，回答「下一步怎麼走」與「幕僚有什麼建議」。
// 平常跑在 Web Worker 裡；環境不支援時，同一份程式直接在主執行緒執行。

import { AIR, ARMY, NAVY } from '../core/pieces.js';
import { State } from '../core/rules.js';
import { Intel } from '../core/intel.js';
import { Brain, openingPrior } from './brain.js';
import { PERSONA_BY_ID, personaStyles } from './personas.js';
import { makeFormation } from './formation.js';
import { mulberry } from './random.js';
import { advice, overview } from './explain.js';

/** 棋力等級。rolls 為每道命令往後推演的次數，ms 為時間上限；一般電腦約 1 秒算完，手機較慢時以上限為準。 */
export const LEVELS = {
  max: { name: '最強', ms: 1300, rolls: 260 },
  std: { name: '標準', ms: 0, noise: 2.5 },
  easy: { name: '入門', ms: 0, noise: 11, weights: { risk: 0.35, chance: 0.2, info: 0.6 } },
};

/** 跨執行緒傳來的是純資料，補回 State 的方法。 */
const revive = (V) => Object.setPrototypeOf(V, State.prototype);

export function createHost() {
  const minds = new Map();
  const get = (key) => {
    const m = minds.get(key);
    if (!m) throw new Error('找不到這位 AI');
    return m;
  };

  return {
    open({ key, persona, seed, level = 'max' }) {
      const base = PERSONA_BY_ID[persona] || {};
      const lv = LEVELS[level] || LEVELS.max;
      const weights = { ...base.weights, ...(lv.weights || {}) };
      if (lv.noise) weights.noise = lv.noise;
      minds.set(key, { brain: new Brain({ ...base, weights }, seed), lv, rand: mulberry(seed ^ 0x5bd1e995) });
      openingPrior(personaStyles());
      return true;
    },
    /** 佈陣常識表，供介面計算勝算時沿用。 */
    prior: () => openingPrior(personaStyles()),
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
    deploy({ persona, style, seed }) {
      return makeFormation(style || PERSONA_BY_ID[persona]?.style || {}, mulberry(seed));
    },

    /** 替電腦玩家決定下一道命令。why 為真時附上理由（只給觀戰解說用，對局中不得外洩）。 */
    think({ key, V, intel, foeP, why = false, ms = Infinity }) {
      const m = get(key);
      revive(V);
      const { a, best, ranked } = m.brain.decide(V, Intel.fromJSON(intel), {
        prior: openingPrior(personaStyles()), ms: Math.min(m.lv.ms, ms), foeP, deep: { rolls: m.lv.rolls },
      });
      return { a, rolls: ranked.rolls || 0, why: why && best ? advice(m.brain, best, m.rand) : null };
    },

    /** 幕僚建議：總評，加上陸、海、空各自的首選與備案。 */
    advise({ key, V, intel, foeP, only = -1 }) {
      const m = get(key);
      revive(V);
      const { brain, rand } = m;
      const it = Intel.fromJSON(intel);
      const { a, ranked } = brain.decide(V, it, {
        prior: openingPrior(personaStyles()), ms: m.lv.ms, foeP, deep: { rolls: m.lv.rolls, top: 8 }, wide: only >= 0 ? 160 : 90,
      });
      const list = only >= 0 ? ranked.filter((f) => f.id === only) : ranked;
      const out = { say: overview(brain), rolls: ranked.rolls || 0, worlds: ranked.worlds || 0, best: null, branches: [], piece: null };
      const make = (f) => advice(brain, f, rand);
      if (only >= 0) {
        out.piece = distinct(list, 3).map(make);
        return out;
      }
      const floor = V.cfg.mode === 'joint' ? 0.9 : -1e9;
      for (const b of [ARMY, NAVY, AIR]) {
        const mine = ranked.filter((f) => f.b === b && f.score > floor);
        const open = V.cfg.mode === 'single' ? V.ord[3] > 0 : V.ord[b] > 0 || (b === ARMY && V.bonus > 0);
        out.branches.push({ b, open, list: open ? distinct(mine, 2).map(make) : [] });
      }
      if (a.k !== 'end' && a.k !== 'relay' && ranked[0]) out.best = make(ranked[0]);
      out.end = a.k === 'end';
      out.relay = a.k === 'relay';
      return out;
    },
  };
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
