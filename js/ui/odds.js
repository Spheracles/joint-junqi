// 玩家用的情報與勝算：與 AI 使用同一套公開資訊推理。
import { guesses } from '../core/belief.js';
import { ai } from '../ai/client.js';
import { kitOf } from '../ai/kits.js';

const loading = {};
/** 請 Worker 先算好這個玩法的佈陣常識，避免畫面停頓。 */
export function warm(cfg) {
  const kit = kitOf(cfg);
  const { key } = kit.game;
  loading[key] ||= ai.prior(key).then(kit.usePrior).catch(() => {});
  return loading[key];
}

export class Odds {
  /** @param {object} cfg 對局設定，決定是哪一種玩法 */
  constructor(cfg) {
    this.kit = kitOf(cfg);
    this.brain = new this.kit.Brain({ weights: { noise: 0 } }, 1);
    this.key = '';
  }

  /** 敵棋身分的機率分布。 */
  probs(intel) {
    if (this.pi !== intel || this.pv !== intel.version) {
      this.P = intel.probs(this.kit.prior());
      this.pi = intel;
      this.pv = intel.version;
    }
    return this.P;
  }

  guess(intel, id, max = 4) {
    return guesses(intel, this.probs(intel), id, max);
  }

  /** 某個攻擊行動的勝負機率；V 必須是輪到行動一方的視角。 */
  attack(V, intel, a) {
    const key = `${V.ply}.${V.used}.${V.bonus}.${V.free}.${intel.version}`;
    if (this.key !== key || this.V?.side !== V.side) {
      this.brain.prepare(V, null, null, this.probs(intel));
      this.key = key;
      this.V = V;
    }
    const f = this.brain.features(a, true);
    const shot = a.k === 'fly' ? this.brain.flightRisk(a.p, a.to) : 0;
    return { win: f.pw * (1 - shot), both: f.pb * (1 - shot), lose: f.pl * (1 - shot) + shot, none: f.pn * (1 - shot), shot, flag: f.flag };
  }
}
