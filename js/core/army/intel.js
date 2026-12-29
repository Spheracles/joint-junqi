// 陸軍棋的情報推理：由移動、鐵路轉彎、交戰結果與亮出的軍旗，推算敵棋可能的身分。
// 與陸海空全域一樣只用公開資訊，AI 不會偷看暗棋。
import { Belief } from '../belief.js';
import { CELLS, mirror } from './board.js';
import { COUNT, IS_FIXED, PER_SIDE, T, TYPES, clash } from './pieces.js';
import { canPlace } from './rules.js';

const GAME = { CELLS, COUNT, PER_SIDE, TYPES, canPlace, mirror };

export class Intel extends Belief {
  /** @param {number} side 觀察方；被推理的是另一方的 25 枚棋 */
  constructor(side) {
    super(side, GAME);
    this.gone = true; // 地雷炸過之後是否一起移除；只有舊棋譜會是 false
    this.fallen = -1; // 剛陣亡、還不知道是不是司令或軍旗的敵棋
  }

  static start(S, side) {
    const it = super.start(S, side);
    it.gone = S.cfg.mine === 'gone';
    it.settle();
    return it;
  }

  toJSON() { return { ...super.toJSON(), gone: this.gone }; }

  static fromJSON(o) {
    const it = super.fromJSON(o);
    it.gone = o.gone;
    return it;
  }

  /**
   * 吸收一個公開事件。
   * @param {object} v 事件
   * @param {ArrayLike<number>} mine 觀察方自己知道的棋種表（S.T；只讀自己的部分）
   */
  observe(v, mine) {
    const before = this.version;
    // 司令陣亡後緊接著亮出軍旗，軍旗被奪則棋局結束；兩者都沒有發生，就知道陣亡的是其他棋子
    if (this.fallen >= 0) {
      if (v.e === 'over' && v.why === 'flag') this.set(this.fallen, T.FLG);
      else if (v.e !== 'flagshow') this.keep(this.fallen, (t) => t !== T.CIC && t !== T.FLG);
      this.fallen = -1;
    }
    switch (v.e) {
      case 'move':
        if (!this.isFoe(v.id)) break;
        this.step(v.id);
        this.keep(v.id, (t) => !IS_FIXED[t] && (!v.turned || t === T.ENG));
        break;
      case 'fight':
        if (this.isFoe(v.d)) this.keep(v.d, (t) => clash(mine[v.a], t, this.gone) === v.r);
        else this.keep(v.a, (t) => !IS_FIXED[t] && (!v.turned || t === T.ENG) && clash(t, mine[v.d], this.gone) === v.r);
        break;
      case 'dead':
        if (this.isFoe(v.id)) this.fallen = v.id;
        break;
      case 'flagshow':
        if (this.isFoe(v.id)) {
          this.set(v.id, T.FLG);
          this.set(v.by, T.CIC);
        }
        break;
      default:
    }
    if (this.version !== before) this.settle();
  }

  /**
   * 旁觀者版本：雙方身分都不知道。交戰時只要一方的棋種已經確定，就能推理另一方；
   * 都不確定時，仍可由結果排除不可能的棋種（例如輸掉的一方不會是司令）。
   * @param {ArrayLike<number>} shown 已亮明者為棋種，其餘為未明
   */
  observePublic(v, shown) {
    if (v.e !== 'fight') {
      this.observe(v, shown);
      return;
    }
    const attacks = !this.isFoe(v.d);
    const id = attacks ? v.a : v.d;
    const other = shown[attacks ? v.d : v.a];
    const before = this.version;
    this.keep(id, (t) => {
      if (attacks && (IS_FIXED[t] || (v.turned && t !== T.ENG))) return false;
      for (let u = 0; u < TYPES; u++) {
        if (other < TYPES && u !== other) continue;
        if (attacks ? clash(t, u, this.gone) === v.r : !IS_FIXED[u] && clash(u, t, this.gone) === v.r) return true;
      }
      return false;
    });
    if (this.version !== before) this.settle();
  }

  /** 依編制枚數連鎖推論：名額已滿的棋種從其他棋子刪去，只剩剛好這幾枚可能時就確定下來。 */
  settle() {
    for (let changed = true; changed;) {
      changed = false;
      for (let t = 0; t < TYPES; t++) {
        const able = [];
        const sure = [];
        for (let k = 0; k < PER_SIDE; k++) {
          if (!this.cand[k][t]) continue;
          able.push(k);
          if (this.cand[k].every((x, u) => !x || u === t)) sure.push(k);
        }
        if (able.length === sure.length) continue;
        if (sure.length >= COUNT[t]) {
          for (const k of able) if (!sure.includes(k)) this.cand[k][t] = 0;
          changed = true;
        } else if (able.length === COUNT[t]) {
          for (const k of able) {
            this.cand[k].fill(0);
            this.cand[k][t] = 1;
          }
          changed = true;
        }
      }
    }
  }

  /** 一直沒動過的棋子，越到後面越像地雷、軍旗或刻意留守的棋子。 */
  weight(k, t, prior) {
    const w = super.weight(k, t, prior);
    if (this.moves[k] || IS_FIXED[t]) return w;
    let n = 0;
    for (const m of this.moves) n += m;
    return w * (0.35 + 0.65 * 0.985 ** n);
  }
}
