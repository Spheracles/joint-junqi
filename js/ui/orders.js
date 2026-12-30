// 玩家下令的流程：選棋、看提示、選目的地或目標、確認攻擊。
// 兩種玩法共用同一套流程；海空軍與特殊能力的部分，只有陸海空全域的棋子才會用到。
import { button, h, icon, put } from './dom.js';
import { oddsBar, percent, suspectCard } from './cards.js';
import * as sound from './sound.js';

// 同一目標有多種打法時的優先順序
const ORDER = ['gun', 'aa', 'fort', 'msl', 'fly', 'mv', 'tag'];
const VERB = { gun: '岸轟', aa: '對空射擊', fort: '開火', msl: '發射飛彈', mv: '攻擊', tag: '電子標定' };

export class OrderPad {
  /** @param {PlayScreen} screen 提供 match、board、ctx、odds 與 command() */
  constructor(screen) {
    this.sc = screen;
    this.G = screen.m.game;
    this.sel = -1;
    this.stop = -1; // 飛機選定的停留點
    this.pend = null; // 待確認的攻擊：{cell, options}
    this.drop = null; // 機降流程：{q}
  }

  get V() { return this.sc.V; }

  reset(quiet = false) {
    this.sel = -1;
    this.stop = -1;
    this.pend = null;
    this.drop = null;
    this.acts = [];
    if (!quiet) this.draw();
  }

  /** small：棋盤縮得很小時的第一下，按不準，因此只選棋子或查看，不會下令。 */
  tap(cell, small = false) {
    const { V } = this;
    const { orderPath, sideOf } = this.G;
    const id = V.at[cell];
    const live = this.sc.commanding();
    if (small) {
      const own = id >= 0 && sideOf(id) === this.sc.side && live;
      if (this.sel < 0 || (own && id !== this.sel)) this.pick(cell);
      return;
    }
    if (this.pend && this.pend.cell === cell) {
      this.commit(this.pend.options[0].a);
      return;
    }
    if (live && this.sel >= 0) {
      if (this.drop) {
        const a = this.acts.filter((x) => x.k === 'drop' && x.q === this.drop.q && x.tg === cell)
          .sort((x, y) => orderPath(V, x).length - orderPath(V, y).length)[0];
        if (a) {
          this.commit(a);
          return;
        }
        this.drop = null;
      }
      if (id >= 0 && sideOf(id) !== this.sc.side) {
        const opts = this.optionsFor(cell);
        if (opts.length) {
          this.pend = { cell, options: opts };
          sound.play('pick');
          this.draw();
          return;
        }
      }
      if (id < 0 || (id === this.sel && this.stop < 0 && this.isFlyer())) {
        if (this.stop === cell) {
          const a = this.acts.find((x) => x.to === cell && x.k === 'fly' && x.tg < 0);
          if (a) this.commit(a);
          return;
        }
        const a = this.acts.find((x) => x.to === cell && (x.k === 'mv' || (x.k === 'fly' && x.tg < 0)));
        if (a) {
          // 飛機到了那裡還有目標可打時，先停下來讓玩家選
          if (a.k === 'fly' && this.acts.some((x) => x.k === 'fly' && x.to === cell && x.tg >= 0)) {
            this.stop = cell;
            this.pend = null;
            sound.play('pick');
            this.draw();
          } else this.commit(a);
          return;
        }
      }
    }
    this.pick(cell);
  }

  isFlyer() { return this.G.BRANCH[this.V.T[this.sel]] === 2; }

  /** 選取或查看某一格。 */
  pick(cell) {
    const { V } = this;
    const { actionsOf, sideOf } = this.G;
    const id = V.at[cell];
    this.stop = -1;
    this.pend = null;
    this.drop = null;
    const again = this.sc.desk && this.sel < 0 && this.look === cell; // 再點一次同一格就收起資料
    this.look = cell;
    if (again) this.look = -1;
    if (id === this.sel && id >= 0) {
      this.look = -1;
      this.sel = -1;
    } else if (id >= 0 && sideOf(id) === this.sc.side && this.sc.commanding()) {
      this.sel = id;
      this.acts = actionsOf(V, id);
      sound.play('pick');
    } else {
      this.sel = -1;
    }
    this.draw();
  }

  /** 對某格敵棋的所有打法。 */
  optionsFor(cell) {
    const { V } = this;
    const from = V.C[this.sel];
    let list = this.acts.filter((x) => (x.k === 'mv' ? x.to === cell : x.tg === cell && x.k !== 'drop'));
    if (this.stop >= 0) {
      const near = list.filter((x) => x.k === 'fly' && x.to === this.stop);
      if (near.length) list = near;
    }
    // 飛機可從多個位置出手：選航程最短、風險最低的停留點
    const flights = list.filter((x) => x.k === 'fly');
    if (flights.length) {
      const cost = (x) => {
        const o = this.sc.odds.attack(V, this.sc.intel(), { ...x, tg2: undefined });
        return o.shot * 100 + this.G.flightPath(V, from, x.to).length;
      };
      const stops = [...new Set(flights.map((x) => x.to))].map((to) => flights.find((x) => x.to === to));
      const best = stops.map((x) => [cost(x), x.to]).sort((a, b) => a[0] - b[0])[0][1];
      list = list.filter((x) => x.k !== 'fly' || x.to === best);
    }
    return list
      .sort((x, y) => ORDER.indexOf(x.k) - ORDER.indexOf(y.k) || (x.tg2 ?? -1) - (y.tg2 ?? -1) || (x.ret || 0) - (y.ret || 0))
      .map((a) => ({ a, label: this.labelOf(a) }));
  }

  labelOf(a) {
    const { V } = this;
    const { T, nameOf } = this.G;
    if (a.k === 'fly') {
      if (V.T[a.p] === T.REC) return `飛往 ${nameOf(a.to)} 偵察`;
      const go = a.to === V.C[a.p] ? '原地攻擊' : `飛往 ${nameOf(a.to)} 攻擊`;
      return a.tg2 >= 0 ? `攻擊並波及 ${nameOf(a.tg2)}` : go;
    }
    if (a.ret) return '攻擊，得手後撤回';
    return VERB[a.k];
  }

  commit(a) {
    this.reset(true);
    this.look = -1;
    this.sc.command(a);
  }

  /** 依目前狀態更新棋盤提示與資訊卡。 */
  draw() {
    const { V } = this;
    if (this.sel >= 0 && V.T[this.sel] >= this.G.TYPES) this.reset(true); // 換手後看不到原本選的那一枚
    const { sel } = this;
    const board = this.sc.board;
    if (sel < 0) {
      board.hint({ sel: this.look >= 0 && this.V.at[this.look] >= 0 ? this.look : -1 });
      this.info();
      return;
    }
    const from = V.C[sel];
    const flyer = this.isFlyer();
    if (this.drop) {
      board.hint({ sel: from, picks: [...new Set(this.acts.filter((x) => x.k === 'drop' && x.q === this.drop.q).map((x) => x.tg))], air: true });
    } else if (this.stop >= 0) {
      const hits = this.acts.filter((x) => x.k === 'fly' && x.to === this.stop && x.tg >= 0).map((x) => x.tg);
      board.hint({ sel: from, picks: [this.stop], hits: [...new Set(hits)], air: true });
    } else {
      const moves = this.acts.filter((x) => (x.k === 'mv' && V.at[x.to] < 0) || (x.k === 'fly' && x.tg < 0)).map((x) => x.to);
      const hits = this.acts.filter((x) => (x.k === 'mv' && V.at[x.to] >= 0) || (x.tg >= 0 && x.k !== 'drop')).map((x) => (x.k === 'mv' ? x.to : x.tg));
      board.hint({ sel: from, moves: [...new Set(moves)], hits: this.pend ? [this.pend.cell] : [...new Set(hits)], air: flyer || V.T[sel] === this.G.T.MSL });
    }
    const line = this.pend ? this.pathOf(this.pend.options[0].a) : null;
    board.suggest(line ? [line] : []);
    this.info();
  }

  pathOf(a) { return this.G.orderPath(this.V, a); }

  info() {
    const { V, sel, sc } = this;
    const y = scrollY; // 卡片換位置時瀏覽器會自動調整捲動位置，因此先記下來
    const card = this.pend ? this.attackCard() : sel >= 0 ? [sc.skin.pieceCard(V, sel, true), this.abilities()] : this.lookCard();
    const end = !card && sc.endCard?.();
    sc.ctx.classList.toggle('idle', !card && !end);
    sc.ctx.classList.toggle('ask', !!this.pend);
    // 陸海空全域平常不佔位置，點了棋子才出現，看完可以關掉
    if (sc.desk) put(sc.ctx, card && !this.pend && h('button', { type: 'button', class: 'iconbtn ctx-x', 'aria-label': '關閉棋子資料', onclick: () => { this.look = -1; this.reset(); } }, icon('close')), card || end);
    else put(sc.ctx, card || sc.idleCard());
    sc.pods.fit(); // 棋子資料會佔用人物卡下方的位置
    this.bring(y);
  }

  /** 等待確認的攻擊若在畫面外（例如玩家正往下讀幕僚的建議），先捲到看得見的地方，決定之後再捲回去。 */
  bring(y) {
    if (this.pend) {
      this.sc.ctx.scrollIntoView({ block: 'nearest' });
      if (scrollY !== y) this.back ??= y;
    } else if (this.back !== undefined) {
      scrollTo(0, this.back);
      this.back = undefined;
    }
  }

  /** 查看某一格：棋子、推測的身分，或空著的設施。沒有東西可看時回傳 null。 */
  lookCard() {
    const { V, sc } = this;
    const { TYPES, sideOf } = this.G;
    const cell = this.look ?? -1;
    if (cell < 0) return null;
    const id = V.at[cell];
    if (id < 0) return sc.skin.siteCard(V, cell);
    if (V.T[id] < TYPES) return sc.skin.pieceCard(V, id, sideOf(id) === sc.side);
    const it = sc.intel(sideOf(id));
    return it && suspectCard(this.G, V, id, sc.odds.guess(it, id), it.moves[id - it.base]);
  }

  attackCard() {
    const { V, pend } = this;
    const { T, TYPES, nameOf, nameOfType } = this.G;
    const { a } = pend.options[0];
    const target = V.at[pend.cell];
    const me = nameOfType(V.T[a.p]);
    const recon = V.T[a.p] === T.REC;
    const it = this.sc.intel();
    const known = V.T[target] < TYPES;
    const main = pend.options.slice(0, 1);
    const rest = pend.options.slice(1);
    const o = recon ? null : this.sc.odds.attack(V, it, a);
    const g = known ? null : this.sc.odds.guess(it, target, 3);
    return h('div', { class: 'ctx-in attack' },
      h('h3', { text: recon ? `偵察 ${nameOf(pend.cell)}` : `${me}對 ${nameOf(pend.cell)} 的${nameOfType(V.T[target])}` }),
      o && oddsBar(o),
      o?.shot > 0.02 && h('p', { class: 'small red', text: `飛行途中有 ${percent(o.shot)} 的機率被擊落。` }),
      g && h('p', { class: 'small guess', text: `可能是${g.list.map(([t, p]) => `${nameOfType(t)} ${percent(p)}`).join('、')}${g.total > g.list.length ? ` 等 ${g.total} 種` : ''}` }),
      h('div', { class: 'row tight' },
        main.map((x) => button(x.label, () => this.commit(x.a), 'red')),
        rest.map((x) => button(x.label, () => this.commit(x.a), 'small')),
        button('取消', () => { this.pend = null; this.draw(); }, 'ghost small')));
  }

  /** 選取的棋子有主動能力時，附上按鈕。 */
  abilities() {
    const { V, sel, acts } = this;
    const { IS_INF, RANK, T, canOrder, nameOf, nameOfType } = this.G;
    const t = V.T[sel];
    const out = [];
    if (!canOrder(V, sel) && !canOrder(V, sel, true)) return h('p', { class: 'note small', text: this.sc.skin.spent(V, t) });
    if (acts.some((x) => x.k === 'mark')) out.push(button('佈下污染標記', () => this.commit({ k: 'mark', p: sel }), 'small'));
    if (acts.some((x) => x.k === 'purge')) {
      out.push(button('全面洗消（犧牲）', () => {
        this.pend = { cell: V.C[sel], options: [{ a: { k: 'purge', p: sel }, label: '確認洗消' }] };
        put(this.sc.ctx, h('div', { class: 'ctx-in' }, h('h3', { text: '犧牲化學兵？' }), h('p', { class: 'small', text: '同一戰區內雙方所有毒氣都會移除，化學兵也會離場。' }),
          h('div', { class: 'row tight' }, button('確認洗消', () => this.commit({ k: 'purge', p: sel }), 'red'), button('取消', () => { this.pend = null; this.draw(); }, 'ghost small'))));
      }, 'small'));
    }
    if (acts.some((x) => x.k === 'relay')) out.push(button('戰場轉令（每局一次）', () => this.commit({ k: 'relay', p: sel }), 'small'));
    const riders = [...new Set(acts.filter((x) => x.k === 'drop').map((x) => x.q))];
    for (const q of riders.sort((x, y) => RANK[V.T[y]] - RANK[V.T[x]]).slice(0, 3)) {
      if (IS_INF[V.T[q]]) out.push(button(`機降${nameOfType(V.T[q])}（每局一次）`, () => { this.drop = { q }; this.draw(); }, 'small'));
    }
    if (acts.some((x) => x.k === 'tag') && t === T.REC) out.push(h('p', { class: 'small muted', text: '紅框內的敵棋可以偵察；三格內也能改用電子標定。' }));
    if (this.drop) out.push(h('p', { class: 'note small', text: '請在棋盤上選擇空降位置。' }));
    if (this.stop >= 0) {
      const a = acts.find((x) => x.k === 'fly' && x.to === this.stop && x.tg < 0);
      out.unshift(h('p', { class: 'small', text: `停在 ${nameOf(this.stop)}，可以點選紅框目標。` }), a && button(`只飛到 ${nameOf(this.stop)}`, () => this.commit(a), 'main small'));
    }
    const ask = this.sc.askAdviser(sel);
    if (ask) out.push(ask);
    if (!acts.length) out.push(h('p', { class: 'small muted', text: '目前沒有可以執行的行動。' }));
    return out.length ? h('div', { class: 'row tight abil' }, out) : null;
  }
}
