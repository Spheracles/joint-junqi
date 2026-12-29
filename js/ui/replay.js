// 對局重播：沿用對局畫面，加上逐步前進、後退與快轉。
import { h, icon, put, wait, choice } from './dom.js';
import { PlayScreen } from './play.js';
import { honorCard } from './honor.js';

export class ReplayScreen extends PlayScreen {
  /** match 必須由 Match.fromRecord 建立，帶有 script。 */
  constructor(root, match, o) {
    match.seats.forEach((x) => { x.type = 'past'; });
    super(root, match, { ...o, side: -1, view: o.view ?? 'all' });
    this.paused = true;
    this.at(o.from || 0);
  }

  controls() {
    this.playBtn = h('button', { type: 'button', class: 'btn small', onclick: () => this.toggle() });
    const step = (ic, label, fn) => h('button', { type: 'button', class: 'iconbtn', 'aria-label': label, onclick: fn }, icon(ic));
    this.range = h('input', { type: 'range', min: 0, max: this.m.script.length, value: 0, 'aria-label': '對局進度', oninput: () => { this.paused = true; this.paintPlay(); this.at(Number(this.range.value)); } });
    this.where = h('span', { class: 'num' });
    this.paused = true;
    this.paintPlay();
    return h('div', { class: 'ctl' },
      h('div', { class: 'row tight' }, step('first', '回到開局', () => this.jump(0)), step('back', '上一步', () => this.jump(this.pos - 1)), this.playBtn,
        step('step', '下一步', () => this.forward()),
        choice('播放速度', [['1', '1×'], ['2', '2×'], ['5', '5×']], '1', (v) => { this.speed = Number(v); this.board.speed = this.speed; })),
      h('label', { class: 'seek' }, this.range, this.where),
      choice('視角', [['all', '全知'], ['none', '雙方蓋牌'], ['0', '紅軍視角'], ['1', '藍軍視角']], String(this.eye), (v) => {
        this.look(v);
      }));
  }

  start() { this.toggle(); }

  toggle() {
    if (this.pos >= this.m.script.length) this.at(0);
    super.toggle();
    if (!this.paused) this.run();
  }

  /** 直接跳到第 n 個行動。 */
  at(n) {
    this.pos = Math.max(0, Math.min(n, this.m.script.length));
    this.m.seek(this.pos);
    this.trail = [];
    this.lines = [];
    this.refresh();
    this.mark2();
  }

  jump(n) {
    this.paused = true;
    this.paintPlay();
    if (!this.busy) this.at(n);
  }

  mark2() {
    this.range.value = this.pos;
    this.where.textContent = `${this.pos}／${this.m.script.length}`;
  }

  async forward() {
    this.paused = true;
    this.paintPlay();
    await this.one();
  }

  async one() {
    if (this.busy || this.dead || this.pos >= this.m.script.length) return false;
    const ok = await this.enact(this.m.script[this.pos]);
    if (!ok) return false;
    this.pos++;
    if (!this.dead) this.mark2();
    return true;
  }

  async run() {
    if (this.going) return;
    this.going = true;
    while (!this.paused && !this.dead && (await this.one())) await wait(420 / this.speed);
    this.going = false;
    if (this.dead) return;
    if (this.pos >= this.m.script.length) {
      this.paused = true;
      this.paintPlay();
    }
  }

  // 重播不計時、不觸發結算，也不要求電腦思考
  tick() { /* 不計時 */ }

  async loop() { /* 由 run 控制 */ }

  finish() { /* 已有結果 */ }

  /** 重播到最後：結果與勝利感言。 */
  endCard() {
    const { m } = this;
    return m.over && m.script ? h('div', { class: 'ctx-in' }, h('p', { class: 'small', text: `結果：${this.o.result || '對局結束'}` }), honorCard(m)) : null;
  }

  idleCard() {
    return this.endCard() || h('p', { class: 'muted small', text: '可以拖曳進度條，或點棋盤上的棋子查看資料。' });
  }

  paintTurn() {
    super.paintTurn();
    put(this.pips);
  }
}
