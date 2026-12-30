// 陸海空全域的對戰版面：把整個畫面讓給棋盤，不設右側欄。
// 設定、戰況、解說、設施控制權收成按鈕，按下才彈出視窗；視窗開著時棋局照常進行，棋盤也還能操作。
// 每一步都要用到的東西（回合與倒數、選取的棋子、幕僚的建議）留在棋盤兩側的空位。
import { h, icon, put } from './dom.js';

const PANES = {
  set: ['設定', 'sliders', '設定'],
  state: ['戰況', 'bars', '戰況'],
  log: ['解說', 'lines', '解說'],
  site: ['設施', 'site', '設施控制權'],
  net: ['連線', 'link', '連線'],
  talk: ['聊天', 'talk', '聊天'], // 線上玩家專用；左下角放得下聊天時只剩連線狀態
};

export class Desk {
  /** @param {PlayScreen} screen @param {HTMLElement} arena 棋盤與兩旁 @param {HTMLElement} side 棋盤下方的指揮欄 */
  constructor(screen, arena, side) {
    this.sc = screen;
    this.arena = arena;
    this.side = side;
    this.left = h('div', { class: 'wing left' });
    this.right = h('div', { class: 'wing right' });
    this.ctl = screen.exhibit && screen.controls();
    const keys = [this.ctl && 'set', 'state', 'log', 'site', screen.o.link && 'net'].filter(Boolean);
    this.keys = Object.fromEntries(keys.map((k) => [k, h('button', { type: 'button', class: 'dock-b', 'aria-expanded': 'false', 'aria-haspopup': 'dialog', onclick: () => this.toggle(k) })]));
    this.dock = h('div', { class: 'dock', role: 'group', 'aria-label': '對局資訊' }, Object.values(this.keys));
    this.title = h('h2');
    this.body = h('div', { class: 'pane-b' });
    // 畫面小的時候視窗會蓋住那一排按鈕，所以標題換成一排分頁，可以直接換看另一項
    this.pages = Object.fromEntries(keys.map((k) => [k, h('button', { type: 'button', class: 'pane-t', 'aria-pressed': 'false', onclick: () => this.open(k) })]));
    const head = h('header', { class: 'pane-h' }, this.title, h('div', { class: 'pane-n' }, Object.values(this.pages)), h('button', { type: 'button', class: 'iconbtn', 'aria-label': '關閉', onclick: () => this.close() }, icon('close')));
    this.win = h('section', { class: 'pane', role: 'dialog', hidden: true, tabindex: -1 }, head, this.body);
    this.drag(head);
    screen.el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.now) this.close(); });
    this.onSize = () => this.settle();
    addEventListener('resize', this.onSize);
    // 手機的螢幕鍵盤會蓋住畫面下緣，打字時把視窗墊高
    this.onKeys = () => {
      const v = visualViewport;
      this.win.style.setProperty('--kb', v.scale > 1.05 ? '0px' : `${Math.max(0, Math.round(innerHeight - v.height - v.offsetTop))}px`);
    };
    for (const t of ['resize', 'scroll']) globalThis.visualViewport?.addEventListener(t, this.onKeys);
  }

  destroy() {
    removeEventListener('resize', this.onSize);
    for (const t of ['resize', 'scroll']) globalThis.visualViewport?.removeEventListener(t, this.onKeys);
  }

  /** 依視窗大小擺放各個部分。棋盤本身不搬動。 */
  arrange(shape) {
    const { sc, arena, side, left, right, dock } = this;
    const { up, low } = sc.pods;
    const { bar, turnCard, ctx } = sc;
    const adv = sc.o.adviser ? [sc.tabBody] : [];
    const talk = sc.talk && shape === 'full' ? [sc.talk.el] : [];
    const home = arena.parentNode;
    const wings = shape === 'full' || shape === 'mini';
    if (wings) {
      arena.prepend(left);
      arena.append(right);
      side.remove();
      if (shape === 'full') {
        left.append(up, ctx, ...adv, ...talk);
        right.append(bar, dock, turnCard, low);
      } else {
        left.append(up, low);
        right.append(bar, turnCard, dock, ctx, ...adv);
      }
    } else {
      home.prepend(bar);
      arena.prepend(up);
      if (shape === 'stack') side.append(low, turnCard, ctx, dock, ...adv);
      else {
        arena.append(low);
        side.append(dock, turnCard, ctx, ...adv);
      }
      left.remove();
      right.remove();
      home.after(side);
    }
    sc.el.append(this.win);
    this.shape = shape;
    this.label();
    if (this.now === 'net') this.paint();
    sc.talk?.end();
    this.settle();
    sc.pods.fit(true);
    this.turn();
  }

  /** 輪到誰：在那一方的人物頭像旁邊標示。示範與重播沒有回合卡，三軍的命令狀態也放在這裡。 */
  turn() {
    const { sc } = this;
    const { m } = sc;
    const { S } = m;
    sc.pods.list.forEach((pod, k) => {
      const seat = m.seats[k];
      const on = !m.over && S.side === k;
      const text = !on ? '' : seat.type === 'past' || sc.hot ? '行動中' : k === sc.side ? '輪到你' : '思考中';
      pod.el.classList.toggle('live', on);
      if (pod.wait.textContent !== text) pod.wait.textContent = text;
    });
    if (!sc.exhibit) return;
    sc.chips.hidden = !!m.over;
    const home = this.shape === 'full' ? sc.pods.list[S.side].arms : this.dock;
    if (sc.chips.parentNode !== home) home.append(sc.chips);
  }

  /** 這一項的名稱：視窗小的時候，聊天和連線狀態放在同一個視窗。 */
  name(k) { return PANES[k === 'net' && this.sc.talk && this.shape !== 'full' ? 'talk' : k]; }

  label() {
    for (const [k, b] of Object.entries(this.keys)) {
      const [short, pic, full] = this.name(k);
      put(b, icon(pic), h('span', { text: short }));
      b.setAttribute('aria-label', full);
      this.pages[k].textContent = short;
      this.pages[k].setAttribute('aria-label', full);
    }
  }

  /** 對手傳來訊息，而聊天沒有顯示在畫面上。 */
  rung() {
    if (this.shape === 'full' || this.now === 'net') return;
    this.keys.net.classList.add('new');
    this.pages.net.classList.add('new');
    this.keys.net.setAttribute('aria-label', '聊天，有新訊息');
  }

  // ── 彈出視窗 ──
  toggle(k) {
    if (this.now === k) this.close();
    else this.open(k);
  }

  open(k) {
    const fresh = !this.now;
    this.now = k;
    this.title.textContent = this.name(k)[2];
    this.win.setAttribute('aria-label', this.name(k)[2]);
    this.win.dataset.pane = k;
    this.win.hidden = false;
    this.mark();
    this.paint();
    this.body.scrollTop = 0;
    if (fresh) this.settle();
    if (fresh) this.win.focus({ preventScroll: true });
  }

  close() {
    const back = this.win.contains(document.activeElement) && this.keys[this.now];
    this.now = null;
    this.win.hidden = true;
    this.mark();
    if (back) back.focus({ preventScroll: true });
  }

  mark() {
    for (const [k, b] of Object.entries(this.keys)) {
      b.setAttribute('aria-expanded', String(this.now === k));
      this.pages[k].setAttribute('aria-pressed', String(this.now === k));
    }
  }

  paint() {
    const { sc } = this;
    if (this.now === 'set') put(this.body, this.ctl);
    else if (this.now === 'net') {
      put(this.body, this.shape !== 'full' && sc.talk?.el, sc.netPanel ||= sc.o.link.panel());
      sc.talk?.end();
      this.keys.net.classList.remove('new');
      this.pages.net.classList.remove('new');
      this.label();
    }
    else this.refresh();
  }

  /** 局面變動後更新視窗內容；設定與連線會自己更新。 */
  refresh() {
    const { sc } = this;
    if (this.now === 'state') put(this.body, sc.statePanel());
    else if (this.now === 'log') put(this.body, sc.logPanel());
    else if (this.now === 'site') put(this.body, sc.skin.sites(sc.m.S));
  }

  /** 回到預設位置：電腦上在按鈕的正下方，其他版面由樣式表決定。 */
  settle() {
    const { style } = this.win;
    style.removeProperty('left');
    style.removeProperty('top');
    style.removeProperty('--room');
    if (!this.now) return;
    const r = this.dock.getBoundingClientRect();
    if (this.shape === 'stack') { // 不蓋住按鈕，可以直接換看另一項；位置太小時才往上疊
      const room = innerHeight - 6 - Math.max(...Object.values(this.keys).map((b) => b.getBoundingClientRect().bottom));
      if (room >= 180) style.setProperty('--room', `${room}px`);
    }
    if (this.shape !== 'full') return;
    this.move(r.left, r.bottom + 8);
  }

  move(x, y) {
    const { style } = this.win;
    const left = Math.max(4, Math.min(x, innerWidth - this.win.offsetWidth - 4));
    const top = Math.max(4, Math.min(y, innerHeight - 120));
    style.left = `${left}px`;
    style.top = `${top}px`;
    style.setProperty('--room', `${innerHeight - top - 10}px`);
  }

  /** 按住標題列可以搬動視窗，免得擋住想看的地方。手機上固定在畫面下緣。 */
  drag(head) {
    let from = null;
    head.addEventListener('pointerdown', (e) => {
      if (this.shape === 'stack' || e.target.closest('button')) return;
      const r = this.win.getBoundingClientRect();
      from = [e.clientX - r.left, e.clientY - r.top];
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => { if (from) this.move(e.clientX - from[0], e.clientY - from[1]); });
    for (const t of ['pointerup', 'pointercancel']) head.addEventListener(t, () => { from = null; });
  }
}
