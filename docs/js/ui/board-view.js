// 棋盤畫面：地圖、航線、設施旗幟、棋子、提示、箭頭與交戰動畫。
// 只負責「把某個視角的局面畫出來」，不判斷規則，也拿不到被遮蔽的身分。

import { CELLS, FACILITIES, NODES, ROUTES, SIZE, cellOf, colOf, nameOf, rowOf } from '../core/board.js';
import { BRANCH, PIECES, RESULT_NAME, TYPES, nameOfType } from '../core/pieces.js';
import { PIECE_MAX, sideOf } from '../core/rules.js';
import { emblem, h, icon, put, reduced, s, wait } from './dom.js';

const X = (cell) => colOf(cell);
const Y = (cell) => SIZE - 1 - rowOf(cell);
const mid = (cell) => [X(cell) * 100 + 50, Y(cell) * 100 + 50];
const COMFORT = 44; // 手指好按的格寬

export class BoardView {
  /**
   * @param {object} o
   * @param {(cell:number) => void} [o.onTap] 點選某一格
   * @param {boolean} [o.controls] 是否附縮放按鈕
   * @param {string} [o.label] 給輔助技術的名稱
   */
  constructor({ onTap = null, controls = true, label = '棋盤' } = {}) {
    this.onTap = onTap;
    this.zoom = 1;
    this.c = 40;
    this.faces = new Array(PIECE_MAX).fill('');
    this.pcs = new Array(PIECE_MAX).fill(null);
    this.speed = 1;
    this.cursor = cellOf('E5');

    this.sites = FACILITIES.map((f) => h('i', { class: 'site', style: { '--x': X(f.cell), '--y': Y(f.cell) } }));
    this.zones = h('div', { class: 'bv-zones' });
    this.hints = h('div', { class: 'bv-hints' });
    this.army = h('div', { class: 'bv-army' });
    this.fxLayer = h('div', { class: 'bv-fx' });
    this.hover = h('i', { class: 'hl hover', hidden: true });
    this.routes = s('g', { class: 'routes' },
      ROUTES.map((r, k) => s('polyline', { class: `casing r${k}`, points: r.cells.map((c) => mid(c).join()).join(' ') })),
      ROUTES.map((r, k) => s('polyline', { class: `line r${k}`, points: r.cells.map((c) => mid(c).join()).join(' ') })),
      NODES.map((n) => s('circle', { cx: mid(n)[0], cy: mid(n)[1], r: 10 })));
    this.trace = s('g', { class: 'trace' });
    this.shots = s('g', { class: 'trace' });
    this.last = h('div', { class: 'bv-last' });
    this.arrows = s('g', { class: 'arrows' });
    this.map = h('div', { class: 'bv-map' },
      h('img', {
        src: 'img/board-1190.webp', srcset: 'img/board-1190.webp 1190w, img/board-2040.webp 2040w', sizes: '900px',
        alt: '', draggable: 'false', class: 'bv-img',
      }),
      s('svg', { class: 'bv-svg under', viewBox: '0 0 1700 1700', 'aria-hidden': 'true' }, this.routes, this.trace),
      this.zones, this.last, this.hints, this.hover, this.army,
      h('div', { class: 'bv-sites' }, this.sites),
      s('svg', { class: 'bv-svg over', viewBox: '0 0 1700 1700', 'aria-hidden': 'true' },
        s('defs', null, ['tip-hint'].map((id) => s('marker', {
          id, viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 3.4, markerHeight: 3.4, orient: 'auto-start-reverse',
        }, s('path', { d: 'M0 .8L9 5 0 9.200z', class: id })))),
        this.shots, this.arrows),
      this.fxLayer);
    this.stage = h('div', { class: 'bv-stage' },
      h('div', { class: 'bv-rows', 'aria-hidden': 'true' }, Array.from({ length: SIZE }, (_, k) => h('span', { text: SIZE - k }))),
      this.map,
      h('div', { class: 'bv-corner' }),
      h('div', { class: 'bv-cols', 'aria-hidden': 'true' }, Array.from({ length: SIZE }, (_, k) => h('span', { text: String.fromCharCode(65 + k) }))));
    this.port = h('div', { class: 'bv-port', tabindex: onTap ? 0 : null, role: onTap ? 'application' : 'img', 'aria-label': label }, this.stage);
    this.say = h('div', { class: 'sr', 'aria-live': 'polite' });
    this.el = h('div', { class: 'bv' }, this.port, this.say,
      controls && h('div', { class: 'bv-tools' },
        h('button', { type: 'button', class: 'iconbtn', 'aria-label': '放大棋盤', onclick: () => this.zoomBy(1.35) }, icon('zoomin')),
        h('button', { type: 'button', class: 'iconbtn', 'aria-label': '縮小棋盤', onclick: () => this.zoomBy(1 / 1.35) }, icon('zoomout')),
        h('button', { type: 'button', class: 'iconbtn', 'aria-label': '顯示全圖', onclick: () => this.fit() }, icon('fit'))));

    if (onTap) this.listen();
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this.el);
  }

  destroy() {
    this.ro.disconnect();
    this.el.remove();
    this.gone = true;
  }

  // ── 尺寸與縮放 ──
  layout() {
    const w = this.port.clientWidth;
    const t = this.port.clientHeight;
    if (!w || !t) return;
    this.base = Math.max(12, Math.min(w, t) / (SIZE + 0.62));
    this.apply();
  }

  apply() {
    this.c = this.base * this.zoom;
    this.el.style.setProperty('--c', `${this.c.toFixed(2)}px`);
    this.el.classList.toggle('zoomed', this.zoom > 1.02);
    this.el.classList.toggle('tiny', this.c < 27);
    this.map.firstChild.sizes = `${Math.round(this.c * SIZE)}px`;
    this.zoomFace();
  }

  /** 以某一格為中心縮放。 */
  zoomTo(z, cell = null) {
    const p = this.port;
    const old = this.c;
    const focus = cell === null
      ? [(p.scrollLeft + p.clientWidth / 2) / old, (p.scrollTop + p.clientHeight / 2) / old]
      : [X(cell) + 1.1, Y(cell) + 0.5];
    this.zoom = Math.max(1, Math.min(z, Math.max(1, 96 / this.base)));
    this.apply();
    p.scrollLeft = focus[0] * this.c - p.clientWidth / 2;
    p.scrollTop = focus[1] * this.c - p.clientHeight / 2;
  }

  zoomBy(f) { this.zoomTo(this.zoom * f); }

  fit() { this.zoomTo(1); }

  /** 手機用的單一縮放鍵：在全圖與好按的大小之間切換。 */
  toggleButton() {
    this.zoomBtn = h('button', { type: 'button', class: 'iconbtn zoom1', onclick: () => (this.zoom > 1.02 ? this.fit() : this.zoomTo(COMFORT / this.base)) });
    this.zoomFace();
    return this.zoomBtn;
  }

  zoomFace() {
    const big = this.zoom > 1.02;
    if (!this.zoomBtn || this.zoomBig === big) return;
    this.zoomBig = big;
    this.zoomBtn.setAttribute('aria-label', big ? '顯示全圖' : '放大棋盤');
    put(this.zoomBtn, icon(big ? 'fit' : 'zoomin'));
  }

  /** 小螢幕上確保某些格子看得清楚。 */
  reveal(cells) {
    if (this.zoom <= 1.02 || !cells.length) return;
    const xs = cells.map(X);
    const ys = cells.map(Y);
    const p = this.port;
    const c = this.c;
    const box = [Math.min(...xs) * c, Math.min(...ys) * c, (Math.max(...xs) + 1.7) * c, (Math.max(...ys) + 1.6) * c];
    let { scrollLeft: l, scrollTop: t } = p;
    if (box[2] - box[0] < p.clientWidth) l = Math.min(box[0], Math.max(l, box[2] - p.clientWidth));
    else l = (box[0] + box[2] - p.clientWidth) / 2;
    if (box[3] - box[1] < p.clientHeight) t = Math.min(box[1], Math.max(t, box[3] - p.clientHeight));
    else t = (box[1] + box[3] - p.clientHeight) / 2;
    p.scrollTo({ left: l, top: t, behavior: reduced() ? 'auto' : 'smooth' });
  }

  cellAt(e) {
    const r = this.map.getBoundingClientRect();
    const c = Math.floor(((e.clientX - r.left) / r.width) * SIZE);
    const y = Math.floor(((e.clientY - r.top) / r.height) * SIZE);
    if (c < 0 || y < 0 || c >= SIZE || y >= SIZE) return -1;
    return (SIZE - 1 - y) * SIZE + c;
  }

  listen() {
    const coarse = matchMedia('(pointer: coarse)');
    this.map.addEventListener('click', (e) => {
      const cell = this.cellAt(e);
      if (cell < 0) return;
      // 全圖模式下格子太小，第一下先放大到指尖按得準的大小
      if (this.c < 27 && coarse.matches) {
        this.zoomTo(COMFORT / this.base, cell);
        return;
      }
      this.cursor = cell;
      this.onTap(cell);
    });
    this.map.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const cell = this.cellAt(e);
      this.hover.hidden = cell < 0;
      if (cell >= 0) this.at(this.hover, cell);
    });
    this.map.addEventListener('pointerleave', () => { this.hover.hidden = true; });
    this.port.addEventListener('keydown', (e) => {
      const d = { ArrowUp: SIZE, ArrowDown: -SIZE, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) {
        e.preventDefault();
        const nx = this.cursor + d;
        if (nx < 0 || nx >= CELLS || (Math.abs(d) === 1 && rowOf(nx) !== rowOf(this.cursor))) return;
        this.cursor = nx;
        this.hover.hidden = false;
        this.at(this.hover, nx);
        this.reveal([nx]);
        this.say.textContent = this.tell(nx);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.onTap(this.cursor);
      }
    });
    // 雙指縮放
    let pinch = null;
    const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    this.port.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) pinch = { d: gap(e.touches), z: this.zoom };
    }, { passive: true });
    this.port.addEventListener('touchmove', (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      this.zoomTo((pinch.z * gap(e.touches)) / pinch.d);
    }, { passive: false });
    this.port.addEventListener('touchend', () => { pinch = null; }, { passive: true });
  }

  tell(cell) {
    const V = this.V;
    const id = V ? V.at[cell] : -1;
    const who = id >= 0 ? `${sideOf(id) ? '藍軍' : '紅軍'}${nameOfType(V.T[id])}` : '空格';
    return `${nameOf(cell)}，${who}`;
  }

  // ── 畫面同步 ──
  at(el, cell) {
    el.style.setProperty('--x', X(cell));
    el.style.setProperty('--y', Y(cell));
  }

  face(id, t, shown) {
    const key = `${t}|${shown}`;
    if (this.faces[id] === key) return;
    this.faces[id] = key;
    const el = this.pcs[id];
    const hid = t >= TYPES;
    el.className = `pc s${sideOf(id)} b${BRANCH[t]}${hid ? ' hid' : ''}${shown ? ' shown' : ''}`;
    put(el, h('span', { class: 'pc-b' }, hid ? emblem(BRANCH[t]) : h('b', { text: PIECES[t].face })), shown ? h('i', { class: 'pc-eye' }) : null);
  }

  /** 讓畫面與局面完全一致。V 必須是已遮蔽過的視角。 */
  sync(V) {
    this.V = V;
    for (let id = 0; id < PIECE_MAX; id++) {
      const cell = V.C[id];
      let el = this.pcs[id];
      if (cell < 0) {
        if (el) {
          el.remove();
          this.pcs[id] = null;
          this.faces[id] = '';
        }
        continue;
      }
      if (!el) {
        el = this.pcs[id] = h('div');
        this.army.append(el);
      }
      this.face(id, V.T[id], V.R[id]);
      this.at(el, cell);
    }
    FACILITIES.forEach((f, k) => { this.sites[k].className = `site s${V.ctl[f.id]} k-${f.kind}`; });
    this.drawZones(V.marks.filter((m) => V.ply < m.until));
  }

  drawZones(marks) {
    put(this.zones, marks.map((m) => h('i', { class: `zone s${m.side}`, style: { '--x': X(m.c), '--y': Y(m.c) } })));
  }

  /** 選取與可行動提示。 */
  hint({ sel = -1, moves = [], hits = [], picks = [], air = false } = {}) {
    const box = (cls) => (cell) => h('i', { class: `hl ${cls}`, style: { '--x': X(cell), '--y': Y(cell) } });
    put(this.hints, sel >= 0 && box('sel')(sel), moves.map(box('move')), hits.map(box('hit')), picks.map(box('pick')));
    this.routes.classList.toggle('on', air);
    this.el.classList.toggle('choosing', moves.length + hits.length + picks.length > 0);
  }

  /** skip：起點往前移多少，避免蓋住出發棋子的字。 */
  line(cells, cls, tip, skip = 0) {
    const pts = cells.map(mid);
    if (skip && pts.length > 1) {
      const [[x, y], [u, v]] = pts;
      const d = Math.hypot(u - x, v - y) || 1;
      pts[0] = [x + ((u - x) / d) * skip, y + ((v - y) / d) * skip];
    }
    return s('polyline', { class: cls, points: pts.map((p) => p.map(Math.round).join()).join(' '), 'marker-end': tip ? `url(#${tip})` : null });
  }

  /** 幕僚建議箭頭：[[from, to, …], …]。原地動作沒有終點，改畫一個圈。 */
  suggest(paths) {
    this.arrows.replaceChildren();
    for (const p of paths) {
      if (p.length > 1) this.arrows.append(this.line(p, 'casing', null, 40), this.line(p, 'hint', 'tip-hint', 40));
      else {
        const [cx, cy] = mid(p[0]);
        this.arrows.append(...['casing', 'hint'].map((cls) => s('circle', { class: cls, cx, cy, r: 50 })));
      }
    }
  }

  /** 雙方最近一回合的行動軌跡；線畫在棋子下方，終點另外加框。 */
  showTrace(list) {
    this.trace.replaceChildren();
    this.shots.replaceChildren();
    for (const { path, side } of list) this.trace.append(this.line(path, `t${side}`));
    put(this.last, list.map(({ path, side }) => h('i', { class: `hl last s${side}`, style: { '--x': X(path.at(-1)), '--y': Y(path.at(-1)) } })));
  }

  // ── 動畫 ──
  pause(ms) { return reduced() || document.hidden ? Promise.resolve() : wait(ms / this.speed); }

  burst(cell, text, tone = '') {
    const el = h('div', { class: `burst ${tone}`, style: { '--x': X(cell), '--y': Y(cell), '--t': `${900 / this.speed}ms` } }, h('b', { text }));
    this.fxLayer.append(el);
    setTimeout(() => el.remove(), 1000 / this.speed + 60);
  }

  /**
   * 依序播放一次行動產生的公開事件。
   * @param {Array} ev 事件
   * @param {object} V 行動後的視角局面
   */
  async play(ev, V) {
    this.el.style.setProperty('--move', `${280 / this.speed}ms`);
    for (const v of ev) {
      if (this.gone) return;
      const el = this.pcs[v.id];
      switch (v.e) {
        case 'move':
          if (!el) break;
          el.classList.add('moving');
          this.at(el, v.to);
          await this.pause(290);
          el.classList.remove('moving');
          break;
        case 'fight': {
          const a = this.pcs[v.a];
          if (a && !reduced()) {
            const dx = (X(v.cell) - X(v.from)) * this.c;
            const dy = (Y(v.cell) - Y(v.from)) * this.c;
            const k = Math.min(0.55, (0.6 * this.c) / Math.max(1, Math.hypot(dx, dy)));
            a.firstChild?.animate([{ translate: '0 0' }, { translate: `${dx * k}px ${dy * k}px` }, { translate: '0 0' }], { duration: 300 / this.speed, easing: 'ease-out' });
          }
          await this.pause(140);
          this.burst(v.cell, RESULT_NAME[v.r], ['', 'win', 'lose', 'both', 'none', 'none'][v.r]);
          await this.pause(300);
          break;
        }
        case 'dead':
          if (el) {
            el.classList.add('dead');
            await this.pause(220);
          }
          break;
        case 'reveal':
        case 'flagshow':
          if (el) {
            const t = v.e === 'reveal' ? v.t : V.T[v.id];
            if (t < TYPES) this.face(v.id, t, 1);
            if (!reduced()) el.firstChild?.animate([{ transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], { duration: 260 / this.speed });
            await this.pause(240);
          }
          break;
        case 'launch':
          this.shots.append(this.line([v.from, v.to, v.cell], 'shot'));
          await this.pause(320);
          break;
        case 'flak':
          this.burst(v.cell, '防空擊落', 'lose');
          await this.pause(300);
          break;
        case 'intercept':
          this.burst(v.cell, '遭到攔截', 'lose');
          await this.pause(300);
          break;
        case 'splash':
          this.burst(v.cell, v.hit ? '波及' : '未受影響', v.hit ? 'win' : 'none');
          await this.pause(260);
          break;
        case 'neutral':
          this.burst(v.cell, '毒氣解除', 'none');
          await this.pause(260);
          break;
        case 'purge':
          this.burst(v.cell, '全面洗消', 'win');
          await this.pause(300);
          break;
        case 'take':
          this.sites[v.f].className = `site s${v.side} k-${FACILITIES[v.f].kind} pop`;
          await this.pause(160);
          break;
        default:
      }
    }
    if (!this.gone) this.sync(V);
  }
}
