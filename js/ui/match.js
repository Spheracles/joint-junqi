// 一場對局的邏輯：局面、計時、紀錄、雙方情報。不碰畫面，也不碰網路。

import { gameOf } from '../core/games.js';

export const newId = () => Math.random().toString(36).slice(2, 10);

/** 實際下到第幾回合；裁判計分是在回合結束後才判定，其餘結局發生在回合之中。 */
export const roundsOf = (ply, over) => (over?.why === 'judge' ? ply >> 1 : (ply >> 1) + 1);

export class Match {
  /**
   * @param {object} o
   * @param {string} o.kind pve｜adviser｜hotseat｜online｜watch｜exhibit｜replay
   * @param {[string,string]} o.deploys 雙方佈陣字串
   * @param {object} o.cfg 規則設定；game 決定是陸軍棋或陸海空全域
   * @param {Array} o.seats 雙方座位：{type:'human'|'ai'|'remote', name, persona, level}
   * @param {string} [o.staff] 玩家的幕僚人物
   * @param {number[][]} [o.used] 雙方五個心智模型至今各主導了幾步，用來決定勝利感言
   */
  constructor({ id = newId(), kind, deploys, cfg = {}, seats, seed = (Math.random() * 1e9) | 0, staff, used }) {
    this.id = id;
    this.kind = kind;
    this.deploys = deploys;
    this.game = gameOf(cfg);
    this.cfg = { ...this.game.DEFAULT_CONFIG, ...cfg };
    this.seats = seats;
    this.seed = seed;
    this.staff = staff;
    this.used = [0, 1].map((k) => [0, 1, 2, 3, 4].map((i) => Number(used?.[k]?.[i]) || 0));
    this.limit = this.game.TURN_SECONDS * 1000;
    this.handlers = {};
    this.reset();
  }

  reset() {
    const { Intel, newGame } = this.game;
    this.S = newGame(this.deploys, this.cfg);
    this.its = [Intel.start(this.S, 0), Intel.start(this.S, 1)];
    // 只看公開資訊的旁觀者：用來推估「對手眼中的我」
    this.pub = [Intel.start(this.S, 0), Intel.start(this.S, 1)];
    this.log = [];
    this.acts = 0; // 本回合已下的命令數
    this.clockAt = null;
  }

  on(type, fn) {
    (this.handlers[type] ||= []).push(fn);
    return () => { this.handlers[type] = this.handlers[type].filter((f) => f !== fn); };
  }

  emit(type, data) { (this.handlers[type] || []).forEach((fn) => fn(data)); }

  /** 開始或重新開始本回合的倒數。 */
  startClock(at = Date.now()) { this.clockAt = at; }

  stopClock() { this.clockAt = null; }

  left() { return this.clockAt === null ? this.limit : Math.max(0, this.limit - (Date.now() - this.clockAt)); }

  get over() { return this.S.over; }

  /** 記下 side 方這一步由第 i 個心智模型主導。 */
  credit(side, i) { if (i in this.used[side]) this.used[side][i]++; }

  view(side) {
    const { viewFor } = this.game;
    if (side === 'all') return this.S.clone();
    if (side === 'none') return viewFor(viewFor(this.S, 0), 1);
    return viewFor(this.S, side);
  }

  /** 時間用完時該採取的行動：沒下過命令算違規，否則只是結束回合。 */
  timeoutAction() { return { k: this.acts ? 'end' : 'time' }; }

  isLegal(a) { return this.game.isLegal(this.S, a); }

  /**
   * 執行一個行動並通知訂閱者。
   * @returns {Array|null} 事件；不合法時為 null
   */
  act(a) {
    if (!this.isLegal(a)) return null;
    const side = this.S.side;
    const ply = this.S.ply;
    const before = [this.view(0), this.view(1)];
    const types = this.S.T;
    const ev = [];
    this.game.apply(this.S, a, ev);
    this.learn(ev, types);
    this.log.push({ a, ply, side });
    if (this.S.ply !== ply) {
      this.acts = 0;
      this.stopClock();
    } else if (a.k !== 'relay') this.acts++;
    this.emit('act', { a, ev, side, ply, before });
    if (this.S.ply !== ply && !this.S.over) this.emit('turn', { side: this.S.side });
    if (this.S.over) {
      this.stopClock();
      this.emit('over', this.S.over);
    }
    return ev;
  }

  learn(ev, types) {
    for (const it of this.its) for (const v of ev) it.observe(v, types);
    const shown = types.map((t, id) => (this.S.R[id] ? t : this.game.maskOf(t)));
    for (const it of this.pub) for (const v of ev) it.observePublic(v, shown);
  }

  /** 對手依公開資訊，會怎麼猜測 side 方的棋子。 */
  foeGuess(side) { return this.pub[1 - side].probs(); }

  // ── 紀錄 ──
  toRecord() {
    return {
      v: 1, id: this.id, kind: this.kind, at: Date.now(), deploys: this.deploys, cfg: this.cfg,
      seats: this.seats.map(({ type, name, persona, level }) => ({ type, name, persona, level })),
      log: this.log.map((e) => this.game.encodeAction(e.a)).join(','), over: this.S.over, ply: this.S.ply,
      staff: this.staff, used: this.used,
    };
  }

  static fromRecord(r, kind = r.kind) {
    const m = new Match({ id: r.id, kind, deploys: r.deploys, cfg: r.cfg, seats: r.seats, staff: r.staff, used: r.used });
    m.script = r.log ? r.log.split(',').map(m.game.decodeAction) : [];
    return m;
  }

  /** 快轉到第 n 個行動（重播與斷線續局用）。 */
  seek(n, script = this.script) {
    this.reset();
    this.fast = true;
    for (let k = 0; k < n && k < script.length && !this.S.over; k++) {
      const a = script[k];
      if (!this.isLegal(a)) break;
      const { side, ply } = this.S;
      const types = this.S.T;
      const ev = [];
      this.game.apply(this.S, a, ev);
      this.learn(ev, types);
      this.log.push({ a, ply, side });
      if (this.S.ply !== ply) this.acts = 0;
      else if (a.k !== 'relay') this.acts++;
    }
    this.fast = false;
  }
}
