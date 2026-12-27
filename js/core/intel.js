// 情報推理：只用公開資訊（位置、移動、交戰結果、翻開的棋子）推算敵棋可能身分。
// AI、幕僚與玩家的「情報提示」共用這一份，因此 AI 不會偷看暗棋。

import { CELLS, RAIL, ROAD, TRACK, isLand, mirror } from './board.js';
import { AIR, BRANCH, COUNT, IS_FIXED, IS_INF, NAVY, PER_SIDE, T, TYPES, clash } from './pieces.js';
import { canPlace } from './rules.js';
import { Belief } from './belief.js';

// ── 不考慮阻擋時的步數，用來判斷一次移動洩漏了什麼 ──────
function steps(graph, max) {
  return Array.from({ length: CELLS }, (_, from) => {
    const d = new Uint8Array(CELLS).fill(255);
    d[from] = 0;
    let layer = [from];
    for (let k = 1; k <= max && layer.length; k++) {
      const next = [];
      for (const c of layer) for (const j of graph[c]) if (d[j] === 255) { d[j] = k; next.push(j); }
      layer = next;
    }
    return d;
  });
}
const ROAD_D = steps(ROAD, 4);
const RAIL_D = steps(TRACK, 64);

const GAME = { CELLS, COUNT, PER_SIDE, TYPES, canPlace, mirror };

export class Intel extends Belief {
  /** @param {number} side 觀察方；被推理的是另一方的 63 枚棋 */
  constructor(side) { super(side, GAME); }

  /**
   * 吸收一個公開事件。
   * @param {object} v 事件
   * @param {Uint8Array} mine 觀察方自己知道的棋種表（S.T；只讀自己的部分）
   */
  observe(v, mine) {
    switch (v.e) {
      case 'move':
        if (this.isFoe(v.id)) this.onMove(v);
        break;
      case 'fight':
        if (this.isFoe(v.d)) this.onMyAttack(v, mine[v.a]);
        else this.onFoeAttack(v, mine[v.d]);
        break;
      case 'reveal':
        if (this.isFoe(v.id)) this.set(v.id, v.t);
        break;
      case 'flagshow':
        if (this.isFoe(v.id)) {
          this.set(v.id, T.FLG);
          this.set(v.by, T.CIC);
        }
        break;
      case 'para':
        if (this.isFoe(v.by)) this.set(v.by, T.SIG);
        break;
      case 'retreat':
        if (this.isFoe(v.id)) this.set(v.id, T.MEC);
        break;
      case 'splash':
        if (this.isFoe(v.id)) this.set(v.id, T.BMR);
        if (this.isFoe(v.d)) this.keep(v.d, (t) => (IS_INF[t] || BRANCH[t] === NAVY ? 1 : 0) === v.hit);
        break;
      default:
    }
  }

  /**
   * 旁觀者版本：雙方身分都不知道，交戰只有在另一方已翻開時才能推理。
   * @param {ArrayLike<number>} shown 已翻開者為棋種，未翻開者為 36 以上
   */
  observePublic(v, shown) {
    if (v.e === 'fight') {
      const other = this.isFoe(v.d) ? v.a : v.d;
      if (shown[other] >= TYPES) return;
      // 突破支援與裝甲威懾屬於當事人才知道的資訊，一律當作可能成立
      if (this.isFoe(v.d)) {
        const land = isLand(v.cell);
        const a = shown[other];
        this.keep(v.d, (t) => {
          const x = { dugIn: v.dug, city: v.city, air: BRANCH[t] === AIR && !v.parked, land };
          return clash(a, t, x) === v.r || clash(a, t, { ...x, boost: true }) === v.r
            || (t === T.ARM && clash(a, t, { ...x, deter: true }) === v.r);
        });
      } else this.onFoeAttack({ ...v, deter: false }, shown[other]);
      return;
    }
    this.observe(v, shown);
  }

  onMove(v) {
    this.step(v.id);
    if (v.how === 'land' && !v.won) {
      const road = ROAD_D[v.from][v.to];
      const rail = RAIL[v.from] && RAIL[v.to] ? RAIL_D[v.from][v.to] : 255;
      this.keep(v.id, (t) => {
        if (IS_FIXED[t]) return false;
        if (road <= 2 || rail <= 3) return true;
        if (road === 3 && IS_INF[t]) return true;
        return t === T.ENG || (t === T.MEC && rail <= 4);
      });
    } else if (v.how === 'sea') {
      if (isLand(v.to)) this.keep(v.id, (t) => t === T.BB || t === T.CA);
    } else if (v.how === 'air') {
      // 偵察機與戰鬥機航程較遠；低空離線的只有直升機
      if (v.d > 6) this.keep(v.id, (t) => t === T.FTR || t === T.REC);
    } else {
      this.keep(v.id, (t) => !IS_FIXED[t]);
    }
  }

  /** 我方棋子（棋種 a 已知）攻擊未明敵棋。 */
  onMyAttack(v, a) {
    const land = isLand(v.cell);
    this.keep(v.d, (t) => {
      const x = { dugIn: v.dug, city: v.city, boost: v.boost, air: BRANCH[t] === AIR && !v.parked, land };
      if (clash(a, t, x) === v.r) return true;
      return t === T.ARM && clash(a, t, { ...x, deter: true }) === v.r;
    });
  }

  /** 未明敵棋攻擊我方棋子（棋種 d 已知）。 */
  onFoeAttack(v, d) {
    const x = {
      dugIn: v.dug, city: v.city, deter: v.deter, air: BRANCH[d] === AIR && !v.parked, land: isLand(v.cell),
    };
    this.keep(v.a, (t) => {
      if (IS_FIXED[t] && t !== T.FRT) return false;
      if (v.how === 'bomb' && t !== T.BMR) return false;
      if (v.how === 'strike' && t !== T.FTR && t !== T.HEL) return false;
      if (clash(t, d, x) === v.r) return true;
      return IS_INF[t] === 1 && clash(t, d, { ...x, boost: true }) === v.r;
    });
  }
}
