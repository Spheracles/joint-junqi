// 棋盤兩旁的代表人物：上方那一軍的人物在左上，下方那一軍的人物在右下，跟著「紅藍對調」互換。
// 每張人物卡列出戰術思維（五個心智模型，標出目前採用的那一個）、人物說的話與陣亡棋子；
// 畫面窄的時候縮成一條，點開就能看到全部。
import { LEVELS } from '../ai/host.js';
import { bioOf } from '../data/words.js';
import { tile } from './cards.js';
import { dialog, h, icon, put } from './dom.js';
import { SIDE_NAME } from './tell.js';

/** 人物卡的樣子：依視窗大小取第一個符合的；都不符合就是 slim。寬度與 match.css 的版面一致。 */
const SHAPES = [
  ['mini', matchMedia('(max-width: 960px) and (max-height: 520px) and (orientation: landscape)')], // 橫放的手機：棋盤兩旁各一小塊
  ['stack', matchMedia('(max-width: 860px)')], // 直向：一條在棋盤上方，一條在棋盤下方
  ['full', matchMedia('(min-width: 1180px) and (min-aspect-ratio: 7/5)')], // 電腦：棋盤兩旁的完整人物卡
];
/** 沒有右側欄的版面（見 desk.js）：只要畫面是橫的，兩旁就放得下人物卡。 */
const ROOMY = SHAPES.map(([name, q]) => (name === 'full' ? [name, matchMedia('(min-width: 861px) and (min-aspect-ratio: 11/10)')] : [name, q]));

export class Pods {
  /** @param {PlayScreen} screen */
  constructor(screen) {
    this.sc = screen;
    this.up = h('div', { class: 'pod-slot up' });
    this.low = h('div', { class: 'pod-slot low' });
    this.list = screen.m.seats.map((seat, k) => this.make(seat, k));
    this.shapes = screen.skin.ROOMY ? ROOMY : SHAPES;
    this.onShape = () => this.reshape();
    this.shapes.forEach(([, q]) => q.addEventListener('change', this.onShape));
    this.onSize = () => this.fit(true);
    addEventListener('resize', this.onSize);
  }

  destroy() {
    this.shapes.forEach(([, q]) => q.removeEventListener('change', this.onShape));
    removeEventListener('resize', this.onSize);
  }

  /** 這個座位由誰代表：電腦人物、玩家的幕僚，或玩家自己。 */
  who(seat, k) {
    const { sc } = this;
    if (seat.persona) return { id: seat.persona, name: seat.name, note: seat.type === 'past' ? '' : `棋力：${LEVELS[seat.level || 'max'].name}` };
    const staff = k === sc.side && sc.o.adviser?.persona;
    if (staff) return { id: staff, name: bioOf(sc.m.game.key, staff).name, note: '你的幕僚' };
    return { id: null, name: seat.name, note: k === sc.o.side && !sc.hot ? '親自指揮' : '玩家' };
  }

  make(seat, k) {
    const { m } = this.sc;
    const who = this.who(seat, k);
    const bio = who.id && bioOf(m.game.key, who.id);
    const pod = { who, bio, k, on: -1, gone: [] };
    pod.say = seat.say = h('p', { class: 'say', text: bio && seat.type === 'past' ? bio.play : '' });
    pod.now = h('span', { class: 'pod-now', hidden: true });
    pod.minds = bio && h('ul', { class: 'pod-m' }, bio.models.map(([name, gist]) => h('li', { text: name, title: gist })));
    pod.step = !bio && h('p', { class: 'pod-s', text: '還沒有行動。' });
    pod.count = h('b', { class: 'num' });
    pod.lost = h('div', { class: 'lost' });
    if (this.sc.skin.ROOMY) { // 頭像旁邊的空位：輪到誰，以及三軍還有沒有命令
      pod.wait = h('p', { class: 'pod-w', 'aria-live': 'polite' });
      pod.arms = h('div', { class: 'pod-a' }, pod.wait);
    }
    pod.el = h('section', { class: `pod s${k}`, 'aria-label': `${SIDE_NAME[k]}代表 ${who.name}` },
      bio ? h('img', { class: 'pod-i', src: `img/people/${who.id}.webp`, alt: '', width: 360, height: 360 }) : h('span', { class: 'pod-i' }, icon('users', 40)),
      pod.arms,
      h('div', { class: 'pod-h' },
        h('h3', null, h('span', { text: who.name }), h('span', { class: `tag s${k}`, text: SIDE_NAME[k] }), pod.now),
        who.note && h('p', { class: 'pod-n', text: who.note })),
      pod.say,
      h('div', { class: 'pod-t' }, h('h4', { text: bio ? '戰術思維' : '最近一步' }), pod.minds || pod.step),
      h('div', { class: 'pod-d' }, h('h4', null, '陣亡 ', pod.count, h('span', { class: 'num pod-all', text: `／${m.game.PER_SIDE}` })), pod.lost),
      h('button', { type: 'button', class: 'pod-b', 'aria-label': `${who.name}的戰術思維與陣亡棋子`, onclick: () => this.open(pod) }));
    return pod;
  }

  /** 依版面與棋盤方向擺放：棋盤上方的一軍在左上，下方的一軍在右下。 */
  place(way) {
    const top = way === 'red' ? 1 : 0;
    if (this.top === top) return;
    this.top = top;
    put(this.up, this.list[top].el);
    put(this.low, this.list[1 - top].el);
  }

  /** @param {HTMLElement} arena 棋盤所在的區域 @param {HTMLElement} side 右側（或下方）的指揮欄 */
  mount(arena, side) {
    this.arena = arena;
    this.side = side;
    this.reshape();
  }

  reshape() {
    const shape = this.shapes.find(([, q]) => q.matches)?.[0] || 'slim';
    this.sc.el.dataset.pods = shape;
    if (this.sc.desk) {
      this.sc.desk.arrange(shape);
      return;
    }
    const home = shape === 'stack' ? this.side : this.arena;
    if (this.low.parentNode === home) return;
    if (shape === 'stack') home.prepend(this.low);
    else home.append(this.low);
  }

  /** 標出某一方目前採用的心智模型。 */
  mind(k, i) {
    const pod = this.list[k];
    if (!pod.bio || !(i >= 0)) return;
    pod.on = i;
    [...pod.minds.children].forEach((li, n) => li.classList.toggle('on', n === i));
    pod.now.textContent = pod.bio.models[i][0];
    pod.now.hidden = false;
  }

  /** 沒有人物代表的一方，改列最近一步。 */
  step(k, text) { if (this.list[k].step) this.list[k].step.textContent = text; }

  /** 更新陣亡棋子；gone 是該方陣亡棋子的種類，看不到身分的仍以蓋牌表示。 */
  losses(k, gone) {
    const pod = this.list[k];
    pod.count.textContent = gone.length;
    const key = gone.join();
    if (pod.key === key) return;
    pod.key = key;
    if (gone.length < pod.gone.length) pod.el.classList.remove('beside'); // 重播往回跳
    const at = pod.lost.scrollTop;
    pod.gone = gone;
    put(pod.lost, gone.length ? gone.map((t) => tile(this.sc.m.game, t, k, 'mini')) : h('p', { class: 'pod-0', text: '尚無損失' }));
    pod.lost.scrollTop = at; // 正在往下看時不要跳回最上面
  }

  /** 人物卡隨陣亡棋子往下延伸，肖像大小不變；延伸到畫面盡頭還放不下時，先把姓名移到肖像旁邊的空位，再不夠就捲動陣亡棋子；棋子的大小不變。
   *  姓名移過去就留在那裡，免得點選棋子時跳來跳去；fresh 為重新決定。
   *  很矮的視窗連兩排棋子都放不下，才只列目前的戰術思維（lean），或捲動整張卡（roll）。 */
  fit(fresh = false) {
    if (this.sc.el.dataset.pods !== 'full') return;
    for (const { el, lost } of this.list) {
      el.classList.remove('lean', 'roll', ...(fresh ? ['beside'] : []));
      const cut = () => el.scrollHeight > el.clientHeight + 1;
      if (lost.scrollHeight > lost.clientHeight + 1 || cut()) el.classList.add('beside');
      if (cut()) el.classList.add('lean');
      if (cut()) el.classList.add('roll');
    }
  }

  /** 完整內容的視窗。 */
  open(pod) {
    const { game } = this.sc.m;
    const { bio, who, k, gone } = pod;
    dialog(who.name, [
      h('div', { class: 'parting' },
        bio ? h('img', { src: `img/people/${who.id}.webp`, alt: '', width: 72, height: 72 }) : h('span', { class: 'seat-i' }, icon('users', 30)),
        h('div', null, h('p', null, h('span', { class: `tag s${k}`, text: SIDE_NAME[k] }), who.note && h('span', { class: 'muted small', text: `　${who.note}` })), pod.say.textContent && h('p', { class: 'say', text: pod.say.textContent }))),
      bio ? h('section', { class: 'pod-x' }, h('h4', { text: '戰術思維' }),
        h('ul', null, bio.models.map(([name, gist, act], i) => h('li', { class: i === pod.on ? 'on' : null }, h('strong', { text: name }), i === pod.on && h('span', { class: 'tag', text: '目前採用' }), h('p', { class: 'small', text: `${gist}${act}` })))))
        : h('section', { class: 'pod-x' }, h('h4', { text: '最近一步' }), h('p', { class: 'small', text: pod.step.textContent })),
      h('section', { class: 'pod-x' }, h('h4', { text: `陣亡棋子　${gone.length}／${game.PER_SIDE}` }),
        gone.length ? h('div', { class: 'lost' }, gone.map((t) => tile(game, t, k, 'mini'))) : h('p', { class: 'small muted', text: '尚無損失。' })),
    ]);
  }
}
