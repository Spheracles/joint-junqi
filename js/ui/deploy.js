// 佈陣畫面：系統先給一份合法陣形，玩家可以換位、換陣形、存取自訂陣形。
import { GAMES } from '../core/games.js';
import { ai } from '../ai/client.js';
import { BIOS } from '../data/bios.js';
import { GUIDES } from '../data/guides.js';
import { BoardView, flipButton } from './board-view.js';
import { button, h, put, toast } from './dom.js';
import { head } from './cards.js';
import { lookButton } from './look.js';
import { resetView, splitBar, turnView, wayOf } from './layout.js';
import { SKINS } from './skins.js';
import { SIDE_NAME } from './tell.js';
import { load, save } from './store.js';
import { soundButton } from './music.js';
import * as sound from './sound.js';

const seed = () => (Math.random() * 4294967296) >>> 0;

export class DeployScreen {
  /**
   * @param {HTMLElement} root
   * @param {object} o
   * @param {'army'|'theater'} o.game 玩法
   * @param {0|1} o.side
   * @param {string} [o.adviser] 幕僚人物，會多一個「採用幕僚陣形」
   * @param {string} o.title
   * @param {number} [o.limit] 佈陣秒數；0 表示不限時
   * @param {(deploy:string) => void} o.onReady
   * @param {() => void} o.onBack
   * @param {(deploy:string) => void} [o.onSwap] 改執另一方，並把目前的陣形帶過去
   */
  constructor(root, o) {
    this.o = o;
    this.G = GAMES[o.game];
    this.skin = SKINS[o.game];
    this.side = o.side;
    this.sel = -1;
    resetView();
    const presets = this.skin.presets(o.side);
    this.board = new BoardView({ game: o.game, onTap: (c, small) => this.tap(c, small), way: wayOf(o.side), label: '佈陣棋盤。用方向鍵移動游標，Enter 選取。' });
    this.info = h('div', { class: 'ctx' });
    this.left = h('p', { class: 'note num', hidden: !o.limit });
    this.go = button(o.ready || '完成佈陣，開始對局', () => this.finish(), 'main big');
    this.slots = h('div', { class: 'row tight' });
    this.el = h('div', { class: `play k-deploy g-${o.game}` });
    const split = splitBar(this.el, this.board);
    put(this.el,
      h('div', { class: 'play-l' },
        h('div', { class: 'play-h' }, button('返回', () => o.onBack(), 'ghost small dark', 'back'), h('span', { class: 'round', text: o.title }), h('span', { class: 'grow' }),
          flipButton(this.board, () => { turnView(); this.board.orient(wayOf(o.side)); }), lookButton(), this.board.toggleButton(), soundButton()),
        h('div', { class: 'play-board' }, this.board.el), split),
      h('aside', { class: 'play-side' },
        h('div', { class: 'dep-h' }, h('h2', { text: '佈陣' }), h('span', { class: `tag s${o.side}`, text: `${SIDE_NAME[o.side]}・${o.side ? '後手' : '先手'}` }),
          o.onSwap && button(`改執${SIDE_NAME[1 - o.side]}`, () => { if (this.deploy) o.onSwap(this.G.swapDeploy(this.deploy)); }, 'small', 'swap')),
        h('p', { class: 'small', text: '這已經是一份合法陣形，可以直接開始。想調整時，先點一枚棋子，再點要交換的位置；黃框是可以放的地方。' }),
        this.left, this.go, this.info,
        h('h4', { text: '更換陣形' }),
        h('div', { class: 'presets' },
          o.adviser && this.preset(`採用${BIOS[o.adviser].name}的陣形`, null, '依這位人物的棋風重新排列。', o.adviser),
          presets.map(([n, st, d]) => this.preset(n, st, d))),
        h('h4', { text: '自訂陣形' }), this.slots));
    put(root, this.el);
    split.start();
    this.deploy = null;
    const ready = o.deploy && !this.G.checkDeploy(o.deploy) ? Promise.resolve(o.deploy) : this.draft(o.adviser ? undefined : presets[0][1], o.adviser);
    ready.then((d) => { if (!this.dead) { this.use(d); this.near(); } });
    this.paintSlots();
    if (o.limit) {
      const end = Date.now() + o.limit * 1000;
      this.timer = setInterval(() => {
        const s = Math.ceil((end - Date.now()) / 1000);
        this.left.textContent = `佈陣時間剩下 ${Math.max(0, s)} 秒，時間到會直接使用目前的陣形。`;
        if (s <= 0) this.finish();
      }, 250);
    }
  }

  /** 請 AI 依風格或人物排出一份陣形。 */
  draft(style, persona) { return ai.deploy({ game: this.o.game, style, persona, seed: seed() }); }

  preset(name, style, note, persona) {
    return h('button', { type: 'button', class: 'preset', onclick: () => this.draft(style || undefined, persona).then((d) => { this.use(d); sound.play('move'); }) },
      h('strong', { text: name }), h('span', { class: 'small muted', text: note }));
  }

  west(cell) { return this.side ? this.G.mirror(cell) : cell; }

  /** 自訂陣形一律以紅軍的方向儲存，之後執哪一方載入，看起來都一樣。 */
  asRed(d) { return this.side ? this.G.swapDeploy(d) : d; }

  /** 套用佈陣字串。 */
  use(d) {
    if (this.dead) return;
    this.deploy = d;
    const { FACILITIES = [], PER_SIDE, State, unpackDeploy } = this.G;
    const S = new State();
    unpackDeploy(d).forEach(([w, t], k) => {
      const id = this.side * PER_SIDE + k;
      const c = this.west(w);
      S.T[id] = t;
      S.C[id] = c;
      S.at[c] = id;
    });
    for (const f of FACILITIES) S.ctl[f.id] = f.side;
    S.side = this.side;
    this.S = S;
    this.sel = -1;
    this.board.sync(S);
    this.draw();
  }

  /** 小螢幕先放大到己方半場。 */
  near() {
    if (this.board.tooSmall) this.board.zoomTo(36 / this.board.base, this.skin.homeCell(this.side));
  }

  /** 能與選取棋子交換的格子。 */
  spots(id) {
    const { S } = this;
    const { HOME, canPlace } = this.G;
    const from = this.west(S.C[id]);
    const t = S.T[id];
    return HOME.filter((w) => {
      if (w === from || !canPlace(t, w)) return false;
      const q = S.at[this.west(w)];
      return q < 0 || canPlace(S.T[q], from);
    }).map((w) => this.west(w));
  }

  /** small：棋盤縮得很小時的第一下，按不準，只用來選棋子。 */
  tap(cell, small = false) {
    const { S } = this;
    if (!S) return;
    const { nameOf, nameOfType, packDeploy, unpackDeploy } = this.G;
    const id = S.at[cell];
    if (small && (this.sel >= 0 || id < 0)) return;
    if (this.sel >= 0 && cell !== S.C[this.sel] && this.spots(this.sel).includes(cell)) {
      const a = this.west(S.C[this.sel]);
      const b = this.west(cell);
      const list = unpackDeploy(this.deploy).map(([w, t]) => [w === a ? b : w === b ? a : w, t]);
      this.use(packDeploy(list));
      sound.play('move');
      return;
    }
    if (this.sel >= 0 && id >= 0 && id !== this.sel) toast(`${nameOfType(S.T[this.sel])}不能放在 ${nameOf(cell)}，已改選該處的棋子`);
    this.sel = id === this.sel ? -1 : id;
    if (this.sel >= 0) sound.play('pick');
    this.draw();
  }

  draw() {
    const { S, sel } = this;
    this.board.hint(sel >= 0 ? { sel: S.C[sel], picks: this.spots(sel) } : {});
    if (sel < 0) {
      put(this.info, h('p', { class: 'muted small', text: this.skin.DEPLOY_HINT }));
      return;
    }
    const t = S.T[sel];
    const info = GUIDES[this.o.game].PIECE_INFO[t];
    put(this.info, h('div', { class: 'ctx-in' },
      head(this.G, t, this.side, this.G.nameOfType(t), `${this.G.nameOf(S.C[sel])}，${info.role}`), h('p', { class: 'small', text: info.tip })));
  }

  paintSlots() {
    // 兩種玩法的自訂陣形分開存放
    const [shelf, turn] = this.o.game === 'theater' ? ['formations', 'formationNext'] : ['army-formations', 'army-formationNext'];
    const mine = load(shelf, []);
    put(this.slots,
      [0, 1, 2].map((k) => button(mine[k] ? `載入陣形 ${k + 1}` : `空位 ${k + 1}`, () => {
        if (mine[k]) this.use(this.asRed(mine[k]));
      }, 'small')),
      button('儲存目前陣形', () => {
        const list = load(shelf, []);
        const k = [0, 1, 2].find((i) => !list[i]) ?? (load(turn, 0) % 3);
        list[k] = this.asRed(this.deploy);
        save(shelf, list);
        save(turn, k + 1);
        this.paintSlots();
        toast(`已存到陣形 ${k + 1}`);
      }, 'small', 'save'));
    [...this.slots.children].slice(0, 3).forEach((b, k) => { b.disabled = !mine[k]; });
  }

  finish() {
    if (this.dead || !this.deploy) return;
    const why = this.G.checkDeploy(this.deploy);
    if (why) {
      toast(why);
      return;
    }
    const d = this.deploy;
    this.destroy(true);
    this.o.onReady(d);
  }

  /** @param {boolean} [ready] 佈陣完成；這時「紅藍對調」的結果沿用到對局 */
  destroy(ready = false) {
    if (this.dead) return;
    this.dead = true;
    if (!ready) resetView();
    clearInterval(this.timer);
    this.board.destroy();
    this.el.remove();
  }
}
