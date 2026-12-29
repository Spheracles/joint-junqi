// 可以轉動的 3D 模型：會自己慢慢轉，也能用手指、滑鼠或方向鍵轉到想看的角度。
import { idle, styleOf } from '../model/acts.js';
import { meshOf, turnOf } from '../model/cast.js';
import { TALL, WIDE, painter } from '../model/gl.js';
import { RIVAL } from '../data/art.js';
import { h, reduced } from './dom.js';
import { SPAN, duel } from './duel.js';

const ROOMS = [1.5, 1.22, 0.95, 0.72]; // 畫面涵蓋的範圍，越小看得越近
const FLAT = 27; // 平常的俯角
const SPEED = 24; // 自己轉動時，每秒幾度
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Viewer {
  constructor({ onTurn = () => {}, onFight = () => {} } = {}) {
    this.onTurn = onTurn;
    this.onFight = onFight;
    this.canvas = h('canvas', {
      class: 'vw-turn', tabindex: 0, role: 'slider', 'aria-label': '轉動 3D 模型', 'aria-valuemin': 0, 'aria-valuemax': 359,
      onpointerdown: (e) => this.grab(e), onpointermove: (e) => this.drag(e), onpointerup: () => this.drop(), onpointercancel: () => this.drop(), onkeydown: (e) => this.key(e),
    });
    this.stage = h('canvas', { class: 'vw-spar', 'aria-hidden': 'true', hidden: true });
    this.el = h('div', { class: 'viewer' }, this.canvas, this.stage);
    this.spin = !reduced();
    this.zoom = 1;
    this.up = FLAT;
    this.held = null;
    this.slow = 0;
  }

  /** 換一個模型；角度回到正面。 */
  show(name, kind, side) {
    this.halt?.();
    Object.assign(this, { name, kind, side, yaw: turnOf(name, side), up: FLAT, zoom: 1, wait: 0.9 });
    this.canvas.setAttribute('aria-valuetext', '正面');
    this.dirty = true;
    if (!this.on) { this.on = true; this.was = 0; requestAnimationFrame((t) => this.frame(t)); }
  }

  setSpin(on) {
    this.spin = on;
    this.wait = 0;
    this.onTurn(on);
  }

  setZoom(step) {
    this.zoom = clamp(this.zoom + step, 0, ROOMS.length - 1);
    this.dirty = true;
    return [this.zoom > 0, this.zoom < ROOMS.length - 1];
  }

  grab(e) {
    if (e.button) return;
    this.held = [e.clientX, e.clientY, this.yaw, this.up];
    this.canvas.setPointerCapture?.(e.pointerId);
    this.el.classList.add('held');
  }

  drag(e) {
    if (!this.held) return;
    const [x, y, yaw, up] = this.held;
    const w = this.canvas.clientWidth || 300;
    this.yaw = yaw + ((e.clientX - x) / w) * 260;
    this.up = clamp(up + ((e.clientY - y) / w) * 120, 4, 74);
    this.dirty = true;
  }

  drop() {
    this.held = null;
    this.wait = 2.2; // 放手後停一下再繼續轉
    this.el.classList.remove('held');
    this.tell();
  }

  key(e) {
    const d = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
    if (!d) return;
    e.preventDefault();
    this.yaw += d[0];
    this.up = clamp(this.up + d[1], 4, 74);
    this.wait = 2.2;
    this.dirty = true;
    this.tell();
  }

  tell() {
    const deg = Math.round(((this.yaw % 360) + 360) % 360);
    this.canvas.setAttribute('aria-valuenow', deg);
    this.canvas.setAttribute('aria-valuetext', `轉到 ${deg} 度`);
  }

  frame(now) {
    if (!this.on) return;
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - (this.was || now)) / 1000);
    this.slow = dt > 0.05 ? this.slow + 1 : 0;
    this.was = now;
    if (this.fighting || !this.canvas.clientWidth) return;
    this.wait = Math.max(0, this.wait - dt);
    const go = this.spin && !this.held && !this.wait;
    if (go) this.yaw += SPEED * dt;
    const st = this.st?.name === this.name && this.st.side === this.side ? this.st : (this.st = styleOf(this.name, this.side));
    const live = !reduced() && (st.air || st.sea); // 旋翼與船身平常就在動
    if (!go && !live && !this.dirty) return;
    this.dirty = false;
    this.paint(st, reduced() ? 0 : now / 1000);
  }

  paint(st, t) {
    const g = painter();
    if (!g) { this.on = false; return; }
    const dpr = Math.min(2, devicePixelRatio || 1, 1200 / this.canvas.clientWidth);
    const [w, tall] = [this.canvas.clientWidth, this.canvas.clientHeight].map((v) => Math.max(16, Math.round(v * dpr)));
    if (this.canvas.width !== w || this.canvas.height !== tall) { this.canvas.width = w; this.canvas.height = tall; }
    // 外框比模型的畫面寬或窄時，多畫一點再置中，邊緣才不會被切掉
    const ratio = WIDE / TALL;
    const wide = Math.max(1, w / tall / ratio);
    const pw = Math.max(w, Math.round(tall * ratio));
    const ph = Math.round(pw / ratio);
    const m = meshOf(this.name, this.side);
    const { act } = idle(m, st, t);
    act.root = [0, 0, 0, 0, this.yaw, 0];
    const pic = g.draw(m, pw, { act, room: ROOMS[this.zoom] * wide, up: this.up, line: 0.009, quick: this.slow > 6 });
    const c = this.canvas.getContext('2d');
    c.clearRect(0, 0, w, tall);
    c.drawImage(pic, Math.round((w - pw) / 2), Math.round((tall - ph) / 2));
  }

  /** 交戰示範：和棋盤上吃子時同一套動畫、特效與音效。 */
  async fight() {
    if (this.fighting) return;
    const me = { name: this.name, side: this.side };
    const [rival, r] = RIVAL[this.kind] || ['RIF', 1];
    const foe = { name: rival, side: 1 - this.side };
    const guard = ['MIN', 'TRP', 'FLG'].includes(this.kind); // 不會動的棋子只能等人來攻
    this.stage.hidden = false;
    this.el.classList.add('fight');
    const show = duel(this.stage, { unit: this.el.clientWidth / 4.9, a: guard ? foe : me, d: guard ? me : foe, r, speed: 0.72, veil: false });
    this.stage.style.setProperty('width', `${(this.el.clientWidth / 4.9) * SPAN[0]}px`);
    this.fighting = true;
    this.halt = show.skip;
    this.onFight(true);
    await show.done;
    this.fighting = false;
    this.halt = null;
    this.stage.hidden = true;
    this.el.classList.remove('fight');
    this.dirty = true;
    this.onFight(false);
  }

  stop() {
    this.on = false;
    this.halt?.();
  }
}
