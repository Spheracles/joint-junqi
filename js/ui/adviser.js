// 幕僚面板：依所選人物的五個心智模型評估局面，提出建議；陸海空全域會分軍種各提幾個。
import { ai } from '../ai/client.js';
import { bioOf, voiceOf } from '../data/words.js';
import { button, emblem, h, icon, put } from './dom.js';
import { percent } from './cards.js';
import { canConsult, consult } from './consult.js';

const RISK = { low: '風險低', mid: '風險中等', high: '風險高' };
const any = (list) => list[Math.floor(Math.random() * list.length)];

export class Adviser {
  /** @param {PlayScreen} screen @param {{persona:string, level:string}} who */
  constructor(screen, who) {
    this.sc = screen;
    this.id = who.persona;
    this.key = `adv-${screen.m.id}`;
    this.G = screen.m.game;
    this.bio = bioOf(this.G.key, this.id);
    this.voice = voiceOf(this.G.key, this.id);
    this.data = null;
    this.line = screen.m.seats[screen.side].say; // 幕僚代表玩家這一方，說的話顯示在棋盤旁的人物卡上
    this.say('staff');
    this.body = h('div', { class: 'adv-body' });
    this.el = h('div', { class: 'adv' }, this.body);
    ai.open({ key: this.key, game: this.G.key, persona: this.id, seed: screen.m.seed + 77, level: who.level || 'max' }).catch(() => {});
  }

  say(kind) { this.line.textContent = any(this.voice[kind]); }

  /** 重新評估目前局面。 */
  async refresh() {
    const { sc } = this;
    if (!sc.commanding()) return;
    const n = sc.m.log.length;
    const stamp = `${n}`;
    this.stamp = stamp;
    this.data = null;
    this.paint(true);
    try {
      const side = sc.side;
      const r = await ai.advise({ key: this.key, V: sc.m.view(side), intel: sc.m.its[side].toJSON(), foeP: sc.m.foeGuess(side) });
      // 玩家可能不等建議就先走了；那時棋局已經不同，稍後會重新評估
      if (this.stamp !== stamp || sc.m.log.length !== n || sc.dead) return;
      this.data = r;
      this.paint();
      if (r.best) {
        sc.board.suggest([sc.pad.pathOf(r.best.a)]);
        sc.pods.mind(side, r.best.model);
      }
    } catch (e) {
      console.error('幕僚推算沒有完成', e);
      if (this.stamp !== stamp) return;
      this.hold(false);
      put(this.body, h('p', { class: 'note', text: '這次推算沒有完成，可以先自行下令，下一道命令後會重新評估。' }));
    }
  }

  /** 輪到對手時收起舊建議，避免照著過期的局面下令。 */
  rest() {
    this.stamp = '';
    this.data = null;
    this.hold(!this.sc.m.over);
    put(this.body, h('p', { class: 'small muted', text: this.sc.m.over ? '對局已結束。' : `等對手下完，${this.bio.name}會依新的局面重新評估。` }));
  }

  /** 等待期間先保留面板高度，避免捲動位置跟著跳動。 */
  hold(on) { this.body.style.minHeight = on ? `${this.body.offsetHeight}px` : ''; }

  /** 只問一枚棋子。 */
  async ask(id) {
    const { sc } = this;
    const side = sc.side;
    put(sc.ctx, h('p', { class: 'note', text: `${this.bio.name}正在衡量這枚棋子的走法。` }));
    const n = sc.m.log.length;
    const r = await ai.advise({ key: this.key, V: sc.m.view(side), intel: sc.m.its[side].toJSON(), foeP: sc.m.foeGuess(side), only: id }).catch(() => null);
    if (!r || sc.m.log.length !== n || sc.dead) return;
    put(sc.ctx, h('div', { class: 'ctx-in' },
      h('h3', { text: r.piece.length ? `${this.bio.name}的看法` : '這枚棋子暫時不必動' }),
      !r.piece.length && h('p', { class: 'small', text: any(this.voice.quiet) }),
      r.piece.map((x) => this.card(x, true)),
      button('返回', () => sc.pad.draw(), 'ghost small')));
    if (r.piece[0]) sc.board.suggest([sc.pad.pathOf(r.piece[0].a)]);
  }

  /** 判斷玩家的行動是否與建議一致，並作出回應。 */
  react(a) {
    if (!this.data || a.k === 'end' || a.k === 'time' || a.k === 'relay') return;
    const same = (x) => x && x.a.k === a.k && x.a.p === a.p && x.a.to === a.to && (x.a.tg ?? -1) === (a.tg ?? -1);
    const { best, branches } = this.data;
    const hit = [best, ...branches.flatMap((b) => b.list)].find(same);
    const lead = hit || best; // 沒有採納時，仍算幕僚當時主張的那個心智模型
    if (lead) this.sc.m.credit(this.sc.side, lead.model);
    this.say(hit ? 'follow' : 'ignore');
  }

  accept(x) {
    if (!this.sc.commanding() || !this.sc.m.isLegal(x.a)) return;
    this.sc.pad.commit(x.a);
  }

  card(x, open, badge = null) {
    const { sc } = this;
    return h('article', { class: `sug ${x.risk}` },
      h('header', null, emblem(x.b, 18), h('h4', { text: x.title }), badge && h('span', { class: 'tag best', text: badge })),
      open && [
        h('p', { class: 'say', text: x.line }),
        h('p', { class: 'small' }, h('strong', { text: `${x.modelName}　` }), x.facts.join('')),
        h('p', { class: 'small tail' }, h('span', { class: `tag ${x.risk}`, text: RISK[x.risk] }), ` ${x.tail}`),
      ],
      h('div', { class: 'row tight' },
        button('採納', () => this.accept(x), open ? 'main small' : 'small', 'check'),
        button('標示', () => this.point(x), 'ghost small', 'target')));
  }

  /** 在棋盤上畫出這一步。 */
  point(x) {
    const { sc } = this;
    if (!sc.m.isLegal(x.a)) return;
    const path = sc.pad.pathOf(x.a);
    sc.board.suggest([path]);
    sc.board.reveal(path);
  }

  paint(busy = false) {
    this.hold(busy);
    if (busy) {
      put(this.body, h('p', { class: 'thinking' }, h('i'), `${this.bio.name}正在推演局面`));
      return;
    }
    const r = this.data;
    const best = r.best;
    const kids = [h('p', { class: 'small', text: r.say })];
    if (r.relay) kids.push(h('p', { class: 'note small', text: '有兩名官兵同時出現好機會，可以選取通訊兵，動用戰場轉令。' }));
    if (best) kids.push(this.card(best, true, '首選'));
    else kids.push(h('p', { class: 'note', text: `${any(this.voice.quiet)}（建議結束回合）` }));
    const { BRANCH_NAME } = this.G;
    const arm = (b) => (BRANCH_NAME.length > 1 ? BRANCH_NAME[b] : '其他');
    for (const b of r.branches) {
      const list = b.list.filter((x) => !best || x.id !== best.id || x.title !== best.title);
      if (!b.open) continue;
      if (!list.length && best?.b === b.b) continue;
      kids.push(h('details', { class: 'more branch' },
        h('summary', null, h('span', { text: `${arm(b.b)}${best?.b === b.b ? '備案' : '建議'}` }), h('span', { class: 'muted small', text: list[0]?.title || '按兵不動' })),
        list.length ? list.map((x) => this.card(x, true)) : h('p', { class: 'small', text: any(this.voice.quiet) })));
    }
    if (best) kids.push(this.mindBars(best));
    if (r.rolls) kids.push(h('p', { class: 'small muted', text: `首選經過 ${r.rolls} 次往後推演比較；推演時的敵棋身分依公開情報隨機假設。` }));
    const deep = h('div', { class: 'deep' });
    kids.push(deep);
    put(this.body, kids);
    canConsult().then((ok) => {
      if (!ok || this.data !== r) return;
      put(deep, button('深度問策（使用你的 Claude 額度）', () => consult(this, deep), 'small', 'spark'));
    });
  }

  /** 五個心智模型對首選的貢獻。 */
  mindBars(x) {
    const top = Math.max(1, ...x.minds.map(Math.abs));
    return h('details', { class: 'more' },
      h('summary', { text: '五個心智模型怎麼看這一步' }),
      h('ul', { class: 'bars minds' }, this.bio.models.map(([name, gist], i) => h('li', { title: gist, class: i === x.model ? 'on' : null },
        h('span', { text: name }),
        h('i', { class: x.minds[i] < 0 ? 'neg' : null, style: { '--p': Math.max(0.02, Math.abs(x.minds[i] || 0) / top) } }),
        h('b', { class: 'num', text: x.minds[i] > 0 ? `+${x.minds[i]}` : `${x.minds[i] || 0}` })))),
      x.odds && h('p', { class: 'small muted', text: `推算勝率 ${percent(x.odds[0])}。` }));
  }

  destroy() { ai.close(this.key).catch(() => {}); }
}
