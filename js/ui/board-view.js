// 棋盤畫面：地圖、航線、設施旗幟、棋子、提示、箭頭與交戰動畫。
// 只負責「把某個視角的局面畫出來」，不判斷規則，也拿不到被遮蔽的身分。
// 棋盤可以轉向：對局時紅藍一上一下，隨時可以對調。轉向只影響畫在哪裡，格子編號不變。
// 兩種玩法共用這一套；棋盤的形狀、底圖與格子位置見 boards.js。

import { BOARDS } from './boards.js';
import { emblem, h, icon, put, reduced, s, wait } from './dom.js';
import { WINS, fightText, winner } from './tell.js';
import { modelOf, paint, pixels } from '../model/cast.js';
import { look, onLook } from './look.js';
import { SPAN, duel, flare } from './duel.js';
import { play as chime } from './sound.js';
import { SKINS } from './skins.js';

const COMFORT = 44; // 手指好按的大小
let made = 0;

export class BoardView {
  /**
   * @param {object} o
   * @param {'army'|'theater'} [o.game] 玩法
   * @param {(cell:number) => void} [o.onTap] 點選某一格
   * @param {boolean} [o.controls] 是否附縮放按鈕
   * @param {string} [o.label] 給輔助技術的名稱
   * @param {'red'|'blue'} [o.way] 哪一方在下，之後可用 orient 更換
   * @param {boolean} [o.looks] 是否跟著玩家選的「文字／模型」；規則圖解一律用文字
   */
  constructor({ game = 'theater', onTap = null, controls = true, label = '棋盤', way = 'red', looks = controls } = {}) {
    const B = BOARDS[game];
    this.B = B;
    this.G = B.game;
    // 設施與航線只有陸海空全域才有；行營與大本營的名牌只有陸軍棋才有
    const { FACILITIES = [], NODES = [], PIECE_MAX, ROUTES = [], cellOf } = this.G;
    this.onTap = onTap;
    this.way = way;
    this.tip = `tip-${++made}`; // 每個棋盤用自己的箭頭；共用的話，藏起來的那一頁會讓箭頭消失
    this.zoom = 1;
    this.c = 40;
    this.faces = new Array(PIECE_MAX).fill('');
    this.types = new Array(PIECE_MAX).fill(-1); // 棋盤上目前看得到的身分
    this.loud = false; // 是否播放交戰的音效；首頁與圖解的棋盤一律安靜
    this.hush = () => false; // 這枚棋子的身分是否不能從聲音聽出來；同一台裝置輪流下時使用
    this.figs = []; // 每枚棋子用同一種棋子的第幾位人物
    this.look = looks ? look() : 'text';
    this.pcs = new Array(PIECE_MAX).fill(null);
    this.speed = 1;
    this.cursor = cellOf(B.start);

    this.sites = FACILITIES.map((f) => this.spot('site', f.cell));
    this.zones = h('div', { class: 'bv-zones' });
    this.hints = h('div', { class: 'bv-hints' });
    this.army = h('div', { class: 'bv-army' });
    this.fxLayer = h('div', { class: 'bv-fx' });
    this.hover = this.spot('hl hover', this.cursor);
    this.hover.hidden = true;
    this.tag = h('div', { class: 'bv-tag', hidden: true });
    this.routes = s('g', { class: 'routes' },
      ['halo', 'casing', 'line'].map((cls) => ROUTES.map((r) => this.line(r.cells, cls))),
      NODES.map((n) => this.ring(n, this.G.NODE_NEXT[n].length === 1 ? 'end' : this.G.NODE_NEXT[n].length > 2 ? 'hub' : null, 10)));
    this.trace = s('g', { class: 'trace' });
    this.shots = s('g', { class: 'trace' });
    this.last = h('div', { class: 'bv-last' });
    this.arrows = s('g', { class: 'arrows' });
    this.land = h('img', {
      src: B.maps[0][0], srcset: B.maps.map(([src, w]) => `${src} ${w}w`).join(', '), sizes: '412px',
      alt: '', draggable: 'false', class: 'bv-img',
    });
    const viewBox = `0 0 ${B.w * 100} ${B.h * 100}`;
    this.map = h('div', { class: 'bv-map' },
      this.land,
      s('svg', { class: 'bv-svg under', viewBox, 'aria-hidden': 'true' }, this.routes, this.trace),
      this.zones, this.last, this.hints, this.hover, this.army,
      h('div', { class: 'bv-sites' }, this.sites),
      s('svg', { class: 'bv-svg over', viewBox, 'aria-hidden': 'true' },
        s('defs', null, s('marker', {
          id: this.tip, viewBox: '0 0 10 10', refX: 7, refY: 5, markerWidth: 3.4, markerHeight: 3.4, orient: 'auto-start-reverse',
        }, s('path', { d: 'M0 .8L9 5 0 9.200z', class: 'tip-hint' }))),
        this.shots, this.arrows),
      this.fxLayer, this.tag);
    const { xs, ys } = B.ways[way];
    const strip = (cls, list) => h('div', { class: cls, 'aria-hidden': 'true' }, list.map((v) => h('span', { style: { '--at': v } })));
    this.rows = [strip('bv-rows', ys), B.framed && strip('bv-rows far', ys)].filter(Boolean);
    this.cols = [strip('bv-cols', xs), B.framed && strip('bv-cols far', xs)].filter(Boolean);
    this.stage = h('div', { class: `bv-stage${B.framed ? ' framed' : ''}` }, this.rows, this.map, h('div', { class: 'bv-corner' }), this.cols);
    this.paintNames();
    this.port = h('div', { class: 'bv-port', tabindex: onTap ? 0 : null, role: onTap ? 'application' : 'img', 'aria-label': label }, this.stage);
    this.say = h('div', { class: 'sr', 'aria-live': 'polite' });
    this.el = h('div', { class: `bv g-${game}`, style: { '--w': B.w, '--h': B.h, '--cw': B.cw, '--ch': B.ch, '--rl': B.rim[0], '--rr': B.rim[2], '--fig': B.fig } }, this.port, this.say,
      controls && h('div', { class: 'bv-tools' },
        h('button', { type: 'button', class: 'iconbtn', 'aria-label': '放大棋盤', onclick: () => this.zoomBy(1.35) }, icon('zoomin')),
        h('button', { type: 'button', class: 'iconbtn', 'aria-label': '縮小棋盤', onclick: () => this.zoomBy(1 / 1.35) }, icon('zoomout')),
        h('button', { type: 'button', class: 'iconbtn', 'aria-label': '顯示全圖', onclick: () => this.fit() }, icon('fit'))));

    this.dress();
    if (looks) this.off = onLook(() => this.setLook(look()));
    if (onTap) this.listen();
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(this.el);
  }

  destroy() {
    this.ro.disconnect();
    this.off?.();
    this.el.remove();
    this.gone = true;
  }

  // ── 文字與模型 ──
  /** 換成另一種表現方式。局面不變，只是每枚棋子重畫一次。 */
  setLook(v) {
    if (v === this.look || this.gone) return;
    this.look = v;
    this.dress();
    this.faces.fill('');
    this.pcs.forEach((el, id) => { if (el) this.face(id, this.types[id], el.shown); });
    this.showTag(-1);
    this.layout();
  }

  dress() {
    this.el.classList.toggle('look-model', this.look === 'model');
    this.el.style.setProperty('--rt', this.rim[1]);
  }

  /** 棋盤外圍的寬度：左、上、右、下。模型比格子高，最上面一排要多留一點。 */
  get rim() {
    const { head, rim: [left, top, right, bottom] } = this.B;
    return [left, top + (this.look === 'model' ? head : 0), right, bottom];
  }

  /** 同一種棋子有好幾位人物時，依看到的先後輪流登場；同一枚棋子從頭到尾都是同一位。 */
  figure(id, t) {
    if (t >= this.G.TYPES) return 0;
    if (this.figs[id]?.t !== t) {
      const { sideOf } = this.G;
      const used = new Set(this.figs.filter((x, k) => x?.t === t && k !== id && sideOf(k) === sideOf(id)).map((x) => x.n));
      let n = 0;
      while (used.has(n)) n++;
      this.figs[id] = { t, n };
    }
    return this.figs[id].n;
  }

  /** 畫上符合目前大小的模型小圖。 */
  cast(el) {
    const { pic } = el;
    // 畫好時可能已經換回文字，或換成別的棋子，那時就不能把文字藏起來
    if (pic) paint(pic, el.model, el.team, pixels(this.c * this.B.fig), () => { if (el.pic === pic) el.classList.add('cast'); });
  }

  /** 縮放時先由瀏覽器放大縮小，停下來再換上剛好的尺寸。 */
  recast() {
    clearTimeout(this.castTimer);
    if (this.look !== 'model') return;
    this.castTimer = setTimeout(() => { if (!this.gone) this.pcs.forEach((el) => el && this.cast(el)); }, 160);
  }

  /**
   * 模型方式時，在棋子旁邊標出名稱與軍階。還沒公開的敵棋只寫得出軍種。
   * @param {number} cell 哪一格；−1 為收起來
   * @param {number} [ms] 多久之後自動消失，0 表示不會
   */
  showTag(cell, ms = 0) {
    clearTimeout(this.tagTimer);
    this.tagCell = cell;
    const id = cell >= 0 && this.V && !this.playing ? this.V.at[cell] : -1;
    this.tag.hidden = this.look !== 'model' || id < 0;
    if (this.tag.hidden) return;
    const t = this.types[id];
    put(this.tag, h('b', { text: this.G.nameOfType(t) }), h('span', { text: SKINS[this.G.key].rankLine(t) }));
    this.tag.className = `bv-tag s${this.G.sideOf(id)}`;
    const { cw, ch, w } = this.B;
    const { offsetWidth: wide, offsetHeight: tall } = this.tag;
    const { port, c } = this;
    // 放在棋子上方；上方放不下就改放下方，左右都不超出看得見的範圍
    const seen = this.corner();
    const left = Math.max(seen[0], 0) + 3;
    const right = Math.min(seen[0] + port.clientWidth, w * c) - wide - 3;
    const x = Math.max(left, Math.min(right, (this.x(cell) + cw / 2) * c - wide / 2));
    const up = (this.y(cell) + ch - 1.5) * c - tall;
    this.tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(up > seen[1] - (this.rim[1] * c) / 2 ? up : (this.y(cell) + ch + 0.12) * c)}px)`;
    if (ms) this.tagTimer = setTimeout(() => this.showTag(-1), ms);
  }

  // ── 尺寸與縮放 ──
  /** 畫面左上角落在地圖的哪裡（像素）；地圖還沒捲到邊時是負的。 */
  corner() {
    const { port, map } = this;
    const { offsetParent: box } = map;
    return [port.scrollLeft - map.offsetLeft - box.offsetLeft, port.scrollTop - map.offsetTop - box.offsetTop];
  }

  layout() {
    const p = this.port;
    const w = p.clientWidth;
    const t = p.clientHeight;
    if (!w || !t) return;
    const focus = this.focus(...(this.size || [w, t]));
    this.size = [w, t];
    const { B, rim: [left, top, right, bottom] } = this;
    const [byW, byH] = [w / (B.w + left + right), t / (B.h + top + bottom)];
    this.base = Math.max(12, Math.min(byW, byH));
    this.full = Math.max(1, byH / this.base); // 放大到這麼多倍，就剛好填滿高度
    const tight = w - this.base * (B.w + left + right) < 112; // 棋盤旁邊放不下縮放鍵，改用標題列的單一縮放鍵
    this.el.classList.toggle('tight', tight);
    this.zoomBtn?.classList.toggle('on', tight);
    this.apply();
    if (this.zoom > 1.02) this.center(focus);
  }

  /** 畫面中央落在棋盤的哪個位置，以格為單位，從左上角的外框算起。 */
  focus(w = this.port.clientWidth, t = this.port.clientHeight) {
    const { port: p, stage } = this;
    return [(p.scrollLeft + w / 2 - stage.offsetLeft) / this.c, (p.scrollTop + t / 2 - stage.offsetTop) / this.c];
  }

  /** 捲動棋盤，讓某個位置落在畫面中央。 */
  center([x, y]) {
    this.port.scrollLeft = x * this.c - this.port.clientWidth / 2;
    this.port.scrollTop = y * this.c - this.port.clientHeight / 2;
  }

  apply() {
    this.c = this.base * this.zoom;
    const size = `${this.c.toFixed(2)}px`;
    if (size !== this.el.style.getPropertyValue('--c')) this.settle(() => this.el.style.setProperty('--c', size));
    this.el.classList.toggle('zoomed', this.zoom > 1.02);
    this.el.classList.toggle('tiny', this.c < 27);
    this.recast();
    if (this.tagCell >= 0) this.showTag(-1);
    this.land.sizes = `${Math.round(this.c * this.B.w)}px`; // 放大後自動換成較細緻的地圖
    this.zoomFace();
  }

  // ── 方向 ──
  x(cell) { return this.B.ways[this.way].x[cell]; }

  y(cell) { return this.B.ways[this.way].y[cell]; }

  /** 格子中央在 SVG 裡的座標。 */
  mid(cell) { return [(this.x(cell) + this.B.cw / 2) * 100, (this.y(cell) + this.B.ch / 2) * 100]; }

  /** 畫面上第 gx 欄、第 gy 列是哪一格；超出棋盤時取最近的一格。 */
  cellIn(gx, gy) {
    const { cell, xs, ys } = this.B.ways[this.way];
    const near = (v, list) => Math.max(0, Math.min(list.length - 1, v));
    return cell[near(gy, ys) * xs.length + near(gx, xs)];
  }

  /** 畫面上 (x, y) 這一點落在哪一格，以 --c 為單位；不在格子上時取最近的一格。 */
  cellOn(x, y) {
    const { xs, ys } = this.B.ways[this.way];
    const near = (v, list, size) => list.reduce((best, a, k) => (Math.abs(a + size / 2 - v) < Math.abs(list[best] + size / 2 - v) ? k : best), 0);
    return this.cellIn(near(x, xs, this.B.cw), near(y, ys, this.B.ch));
  }

  /** 把棋盤轉到另一個方向。所有東西都留在原本的格子上，只是重新擺放。 */
  orient(way) {
    if (way === this.way) return;
    const [x, y] = this.focus();
    const [left, top] = this.rim;
    const middle = this.cellOn(x - left, y - top);
    this.way = way;
    this.settle(() => {
      this.map.querySelectorAll('.at').forEach((el) => this.at(el, el.cell));
      this.map.querySelectorAll('polyline, circle').forEach((el) => this.plot(el));
    });
    this.paintNames();
    this.flipFace();
    if (this.zoom > 1.02) this.zoomTo(this.zoom, middle);
    this.spin();
  }

  /** 改變大小或方向時，棋子直接到新的位置，不要一枚枚滑過去。 */
  settle(fn) {
    this.el.classList.add('still');
    fn();
    this.map.getBoundingClientRect(); // 先讓新位置生效，再恢復移動的動畫
    this.el.classList.remove('still');
  }

  /** 轉向的過場：棋盤從原本的樣子轉半圈，看得出是同一盤棋。 */
  spin() {
    if (reduced() || document.hidden || !this.size) return;
    this.stage.getAnimations().forEach((a) => a.cancel());
    this.stage.style.transformOrigin = this.focus().map((v) => `${v * this.c}px`).join(' ');
    this.stage.animate([{ transform: 'rotate(180deg) scale(.92)', opacity: 0.25 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2, .7, .2, 1)' });
  }

  /** 邊緣的座標：左與下；有外框的棋盤四邊都有。 */
  paintNames() {
    const { B, G } = this;
    for (const strip of this.rows) [...strip.children].forEach((el, k) => { [el.textContent] = B.edges(G.nameOf(this.cellIn(0, k))); });
    for (const strip of this.cols) [...strip.children].forEach((el, k) => { [, el.textContent] = B.edges(G.nameOf(this.cellIn(k, 0))); });
  }

  /** 以某一格為中心縮放。 */
  zoomTo(z, cell = null) {
    const { B: { cw, ch }, rim } = this;
    const focus = cell === null ? this.focus() : [this.x(cell) + rim[0] + cw / 2, this.y(cell) + rim[1] + ch / 2];
    this.zoom = Math.max(1, Math.min(z, Math.max(1, 96 / this.base)));
    this.apply();
    this.center(focus);
  }

  zoomBy(f) { this.zoomTo(this.zoom * f); }

  fit() { this.zoomTo(1); }

  /** 版面比棋盤高時，放大到剛好填滿高度。 */
  fill() { this.zoomTo(this.full || 1); }

  /** 目前是不是看著全圖，或剛好填滿的樣子。 */
  whole() { return this.zoom < 1.02 || Math.abs(this.zoom - this.full) < 0.02; }

  flipFace() {
    if (!this.flipBtn) return;
    const red = this.way === 'red';
    this.flipBtn.dataset.low = this.way;
    this.flipBtn.setAttribute('aria-label', `紅藍對調，目前${red ? '藍軍在上、紅軍在下' : '紅軍在上、藍軍在下'}`);
  }

  /** 手機用的單一縮放鍵：在全圖與好按的大小之間切換。 */
  toggleButton() {
    this.zoomBtn = h('button', { type: 'button', class: 'iconbtn zoom1', onclick: () => (this.zoom > 1.02 ? this.fit() : this.zoomTo(Math.max(1.5, COMFORT / this.base))) });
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
    const xs = cells.map((x) => this.x(x));
    const ys = cells.map((x) => this.y(x));
    const p = this.port;
    const c = this.c;
    const { B: { cw, ch }, rim } = this;
    const strip = rim[0]; // 左緣與下緣的座標條一直停在畫面上，要避開
    const box = [Math.min(...xs) * c, Math.min(...ys) * c, (Math.max(...xs) + cw + strip + 0.14) * c, (Math.max(...ys) + ch + rim[1] + strip + 0.04) * c];
    let { scrollLeft: l, scrollTop: t } = p;
    if (box[2] - box[0] < p.clientWidth) l = Math.min(box[0], Math.max(l, box[2] - p.clientWidth));
    else l = (box[0] + box[2] - p.clientWidth) / 2;
    if (box[3] - box[1] < p.clientHeight) t = Math.min(box[1], Math.max(t, box[3] - p.clientHeight));
    else t = (box[1] + box[3] - p.clientHeight) / 2;
    p.scrollTo({ left: l, top: t, behavior: reduced() ? 'auto' : 'smooth' });
  }

  cellAt(e) {
    const r = this.map.getBoundingClientRect();
    const { w, h: tall } = this.B;
    const x = ((e.clientX - r.left) / r.width) * w;
    const y = ((e.clientY - r.top) / r.height) * tall;
    return x < 0 || y < 0 || x >= w || y >= tall ? -1 : this.cellOn(x, y);
  }

  listen() {
    const coarse = matchMedia('(pointer: coarse)');
    this.map.addEventListener('click', (e) => {
      const cell = this.cellAt(e);
      if (cell < 0) return;
      this.cursor = cell;
      // 全圖模式下格子太小，第一下先放大到指尖按得準的大小；可以順便選棋，但不會直接下令
      const small = this.tooSmall && coarse.matches;
      if (small) this.zoomTo(COMFORT / this.base, cell);
      this.onTap(cell, small);
      this.showTag(cell, this.finger ? 2600 : 0);
    });
    this.map.addEventListener('pointerdown', (e) => { this.finger = e.pointerType !== 'mouse'; });
    this.map.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const cell = this.cellAt(e);
      this.hover.hidden = cell < 0;
      if (cell >= 0) this.at(this.hover, cell);
      if (cell !== this.tagCell) this.showTag(cell);
    });
    this.map.addEventListener('pointerleave', (e) => {
      this.hover.hidden = true;
      if (e.pointerType === 'mouse') this.showTag(-1);
    });
    this.port.addEventListener('keydown', (e) => {
      const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (d) {
        e.preventDefault();
        const { gx, gy } = this.B.ways[this.way];
        const nx = this.cellIn(gx[this.cursor] + d[0], gy[this.cursor] + d[1]);
        if (nx === this.cursor) return;
        this.cursor = nx;
        this.hover.hidden = false;
        this.at(this.hover, nx);
        this.reveal([nx]);
        this.showTag(nx);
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

  /** 格子小到手指按不準。 */
  get tooSmall() { return this.c < this.B.fine; }

  tell(cell) {
    const { V } = this;
    const { nameOf, nameOfType, sideOf } = this.G;
    const id = V ? V.at[cell] : -1;
    const who = id >= 0 ? `${sideOf(id) ? '藍軍' : '紅軍'}${nameOfType(V.T[id])}` : '空格';
    return `${nameOf(cell)}，${who}`;
  }

  // ── 畫面同步 ──
  /** 放到某一格，並記住是哪一格，轉向時才能重新擺放。 */
  at(el, cell) {
    el.cell = cell;
    el.style.setProperty('--x', this.x(cell));
    el.style.setProperty('--y', this.y(cell));
    if (el.pic) el.style.zIndex = Math.round(this.y(cell)) + 1; // 模型比格子高，下面一排要蓋在上面一排前面
    return el;
  }

  spot(cls, cell) { return this.at(h('i', { class: `${cls} at` }), cell); }

  /** 依目前方向算出折線或圓圈的座標。 */
  plot(el) {
    const pts = el.cells.map((c) => this.mid(c));
    if (el.tagName === 'circle') {
      el.setAttribute('cx', pts[0][0]);
      el.setAttribute('cy', pts[0][1]);
      return el;
    }
    if (el.skip && pts.length > 1) {
      const [[x, y], [u, v]] = pts;
      const [gx, gy] = this.B.gap;
      const d = Math.hypot((u - x) / gx, (v - y) / gy) || 1;
      pts[0] = [x + (u - x) / d, y + (v - y) / d];
    }
    el.setAttribute('points', pts.map((p) => p.map(Math.round).join()).join(' '));
    return el;
  }

  /** skip：起點往前移一些，避免蓋住出發棋子的字。 */
  line(cells, cls, tip = null, skip = false) {
    return this.plot(Object.assign(s('polyline', { class: cls, 'marker-end': tip && `url(#${tip})` }), { cells, skip }));
  }

  ring(cell, cls, r) { return this.plot(Object.assign(s('circle', { class: cls, r }), { cells: [cell] })); }

  face(id, t, shown) {
    this.types[id] = t;
    const key = `${t}|${shown}`;
    if (this.faces[id] === key) return;
    this.faces[id] = key;
    const el = this.pcs[id];
    const { BRANCH, PIECES, TYPES, sideOf } = this.G;
    const hid = t >= TYPES;
    el.shown = shown;
    el.pic = this.look === 'model' ? h('canvas', { class: 'pc-m', 'aria-hidden': 'true' }) : null;
    el.className = `pc at s${sideOf(id)} b${BRANCH[t]}${hid ? ' hid' : ''}${shown ? ' shown' : ''}`;
    // 模型還沒準備好之前先顯示文字
    put(el, el.pic, h('span', { class: 'pc-b' }, hid ? emblem(BRANCH[t]) : h('b', { text: PIECES[t].face })), shown ? h('i', { class: 'pc-eye' }) : null);
    el.style.zIndex = el.pic && el.cell >= 0 ? Math.round(this.y(el.cell)) + 1 : '';
    if (!el.pic) return;
    el.model = modelOf(this.G, t, this.figure(id, t));
    el.team = sideOf(id);
    this.cast(el);
  }

  /** 棋子看得見的那一層：模型，或是文字牌。 */
  body(el) { return el.classList.contains('cast') ? el.pic : el.querySelector('.pc-b'); }

  /** 讓畫面與局面完全一致。V 必須是已遮蔽過的視角。 */
  sync(V) {
    this.V = V;
    this.figs.forEach((x, id) => { if (V.T[id] < this.G.TYPES && x?.t !== V.T[id]) delete this.figs[id]; }); // 佈陣時同一個編號會換成別的棋子
    for (let id = 0; id < this.pcs.length; id++) {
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
    this.sites.forEach((el, k) => { el.className = `site at s${V.ctl[k]} k-${this.G.FACILITIES[k].kind}`; });
    if (V.marks) this.drawZones(V.marks.filter((m) => V.ply < m.until));
    if (this.tagCell >= 0) this.showTag(this.tagCell, this.finger ? 2600 : 0);
  }

  drawZones(marks) {
    put(this.zones, marks.map((m) => this.spot(`zone s${m.side}`, m.c)));
  }

  /** 選取與可行動提示。 */
  hint({ sel = -1, moves = [], hits = [], picks = [], air = false } = {}) {
    const box = (cls) => (cell) => this.spot(`hl ${cls}`, cell);
    put(this.hints, sel >= 0 && box('sel')(sel), moves.map(box('move')), hits.map(box('hit')), picks.map(box('pick')));
    this.routes.classList.toggle('on', air);
    this.el.classList.toggle('choosing', moves.length + hits.length + picks.length > 0);
  }

  /** 幕僚建議箭頭：[[from, to, …], …]。原地動作沒有終點，改畫一個圈。 */
  suggest(paths) {
    this.arrows.replaceChildren();
    for (const p of paths) {
      if (p.length > 1) this.arrows.append(this.line(p, 'casing', null, true), this.line(p, 'hint', this.tip, true));
      else this.arrows.append(this.ring(p[0], 'casing', 50), this.ring(p[0], 'hint', 50));
    }
  }

  /** 雙方最近一回合的行動軌跡；線畫在棋子下方，終點另外加框。 */
  showTrace(list) {
    this.trace.replaceChildren();
    this.shots.replaceChildren();
    for (const { path, side } of list) this.trace.append(this.line(path, `t${side}`));
    put(this.last, list.map(({ path, side }) => this.spot(`hl last s${side}`, path.at(-1))));
  }

  // ── 動畫 ──
  pause(ms) { return reduced() || document.hidden ? Promise.resolve() : wait(ms / this.speed); }

  burst(cell, text, tone = '') {
    const el = this.at(h('div', { class: `burst at ${tone}`, style: { '--t': `${900 / this.speed}ms` } }, h('b', { text })), cell);
    this.fxLayer.append(el);
    // 靠近棋盤邊緣時，把字往裡面挪，才不會被切掉
    const b = el.firstChild;
    const { cw, ch, w } = this.B;
    const x = (this.x(cell) + cw / 2) * this.c;
    const half = b.offsetWidth / 2 + 3;
    b.style.left = `${Math.max(half, Math.min(w * this.c - half, x)) - x}px`;
    b.style.top = `${Math.max(0, b.offsetHeight * 1.25 - (this.y(cell) + ch / 2) * this.c)}px`;
    setTimeout(() => el.remove(), 1000 / this.speed + 60);
  }

  /** 交戰要不要用模型演出來。 */
  get acting() { return this.look === 'model' && !reduced() && !document.hidden && this.map.offsetParent !== null; } // 切到別頁時棋盤不在畫面上，不必演

  /** 在某一格前面搭起舞台，整個留在看得見的範圍裡。回傳舞台、模型一單位的長度，以及那一格在舞台上的位置。 */
  scene(cell) {
    const { port, c, B } = this;
    const [left, top] = this.corner();
    const [x0, y0] = [Math.max(0, left), Math.max(0, top)]; // 看得見的那一塊地圖
    const [wide, tall] = [Math.min(B.w * c, left + port.clientWidth) - x0, Math.min(B.h * c, top + port.clientHeight) - y0];
    const unit = Math.max(38, Math.min(wide / SPAN[0], tall / SPAN[1], 84));
    const [w, t] = SPAN.map((v) => v * unit);
    const fit = (at, size, from, room) => (size > room ? from + (room - size) / 2 : Math.max(from, Math.min(from + room - size, at - size / 2)));
    const x = fit((this.x(cell) + B.cw / 2) * c, w, x0, wide);
    const y = fit((this.y(cell) + B.ch / 2) * c, t, y0, tall);
    const canvas = h('canvas');
    const el = h('div', { class: 'bv-duel', style: { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${t}px` } }, canvas);
    this.fxLayer.append(el);
    return { el, canvas, unit, at: [(this.x(cell) + B.cw / 2) * c - x, (this.y(cell) + B.ch / 2) * c - y] };
  }

  /**
   * 用模型演出一場交戰：a 進攻、d 防守，r 為結果。as 指定的棋種優先，其餘只用棋盤上看得到的身分。
   * 點一下就跳過。演不出來時退回只有文字的方式。
   */
  async fight({ a, d, r, cell, text, tone, as = {} }) {
    const cast = (id) => { const t = as[id] ?? this.types[id]; return { name: modelOf(this.G, t, as[id] === undefined ? this.figure(id, t) : 0), side: this.G.sideOf(id) }; };
    const lost = [r === 2 || r === 3 ? a : -1, r === 1 || r === 3 ? d : -1];
    let el;
    try {
      const at = this.scene(cell);
      el = at.el;
      const show = duel(at.canvas, {
        unit: at.unit, a: cast(a), d: cast(d), r, speed: this.speed, loud: this.loud, vague: this.hush(a) || this.hush(d),
        onHit: () => {
          el.append(h('b', { class: tone, text }));
          for (const id of lost) this.pcs[id]?.classList.add('dead');
        },
      });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); show.skip(); });
      await show.done;
      el.remove();
    } catch (e) {
      console.warn('交戰動畫無法播放', e);
      el?.remove();
      this.burst(cell, text, tone);
      if (this.loud) chime('fight');
      await this.pause(300);
    }
  }

  /** 沒有對手的特效：轟炸波及、解毒、洗消。 */
  spark(cell, kind) {
    if (!this.acting) return;
    try {
      const { el, canvas, unit, at } = this.scene(cell);
      el.classList.add('bare');
      flare(canvas, { unit: Math.min(unit, this.c * 1.1), at, kind, speed: this.speed, loud: this.loud }).then(() => el.remove());
    } catch { /* 略過 */ }
  }

  /**
   * 依序播放一次行動產生的公開事件。
   * @param {Array} ev 事件
   * @param {object} V 行動後的視角局面
   */
  async play(ev, V) {
    this.playing = true;
    this.showTag(-1);
    try { await this.perform(ev, V); } finally { this.playing = false; }
  }

  async perform(ev, V) {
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
          const tone = ['', `s${winner(this.G, v)}`, `s${winner(this.G, v)}`, 'both', 'none', 'none'][v.r];
          if (this.acting) { await this.fight({ ...v, text: fightText(this.G, v), tone }); break; }
          const a = this.pcs[v.a];
          if (a && !reduced()) {
            const dx = (this.x(v.cell) - this.x(v.from)) * this.c;
            const dy = (this.y(v.cell) - this.y(v.from)) * this.c;
            const k = Math.min(0.55, (0.6 * this.c) / Math.max(1, Math.hypot(dx, dy)));
            this.body(a)?.animate([{ translate: '0 0' }, { translate: `${dx * k}px ${dy * k}px` }, { translate: '0 0' }], { duration: 300 / this.speed, easing: 'ease-out' });
          }
          await this.pause(140);
          this.burst(v.cell, fightText(this.G, v), tone);
          await this.pause(300);
          break;
        }
        case 'dead':
          if (el) {
            const seen = el.classList.contains('dead'); // 模型的動畫已經演過了
            el.classList.add('dead');
            await this.pause(seen ? 40 : 220);
          }
          break;
        case 'reveal':
        case 'flagshow':
          if (el) {
            const t = v.e === 'reveal' ? v.t : V.T[v.id];
            if (t < this.G.TYPES) this.face(v.id, t, 1);
            if (!reduced()) this.body(el)?.animate([{ transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], { duration: 260 / this.speed });
            await this.pause(240);
          }
          break;
        case 'launch':
          this.shots.append(this.line([v.from, v.to, v.cell], 'shot'));
          await this.pause(320);
          break;
        case 'flak':
        case 'intercept': {
          const both = ev.some((x) => x.e === 'dead' && x.id === v.by); // 戰鬥機互相攔截時兩敗俱傷
          const side = 1 - this.G.sideOf(v.id);
          const text = `${v.e === 'flak' ? '防空擊落' : '攔截成功'}，${both ? this.G.RESULT_NAME[3] : WINS[side]}`;
          const tone = both ? 'both' : `s${side}`;
          if (this.acting) { await this.fight({ a: v.by, d: v.id, r: both ? 3 : 1, cell: v.cell, text, tone, as: { [v.by]: this.G.T[v.e === 'flak' ? 'AA' : 'FTR'] } }); break; }
          this.burst(v.cell, text, tone);
          await this.pause(300);
          break;
        }
        case 'splash':
          this.spark(v.cell, 'blast');
          this.burst(v.cell, v.hit ? '波及' : '未受影響', v.hit ? 'win' : 'none');
          await this.pause(260);
          break;
        case 'neutral':
          this.spark(v.cell, 'gas');
          this.burst(v.cell, '毒氣解除', 'none');
          await this.pause(260);
          break;
        case 'purge':
          this.spark(v.cell, 'wash');
          this.burst(v.cell, '全面洗消', 'win');
          await this.pause(300);
          break;
        case 'take':
          this.sites[v.f].className = `site at s${v.side} k-${this.G.FACILITIES[v.f].kind} pop`;
          await this.pause(160);
          break;
        default:
      }
    }
    if (!this.gone) this.sync(V);
  }
}

/** 「紅藍對調」鍵。圖示就是現在的樣子：上面與下面各是哪一方的顏色，棋盤轉向時跟著變。 */
export function flipButton(board, onclick) {
  board.flipBtn = h('button', { type: 'button', class: 'btn small ghost dark flip', title: '紅藍對調', onclick },
    s('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true' },
      s('rect', { x: 2, y: 3, width: 12, height: 8, rx: 1.5 }), s('rect', { x: 2, y: 13, width: 12, height: 8, rx: 1.5 }),
      s('path', { d: 'M19 4v16M16.500 6.500L19 4l2.500 2.500M16.500 17.500L19 20l2.500-2.500' })),
    h('span', null, h('span', { class: 'flip-w', text: '紅藍' }), '對調'));
  board.flipFace();
  return board.flipBtn;
}
