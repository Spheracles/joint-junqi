// 首頁主視覺：在真正的棋盤上緩慢重播一局示範棋譜，雙方都保持蓋牌。
import { DEMOS } from '../data/demos.js';
import { BoardView } from './board-view.js';
import { button, h, reduced, wait } from './dom.js';
import { Match } from './match.js';

const START = 40; // 從兩軍已經接觸的中盤開始

export function makeHero(go) {
  const board = new BoardView({ controls: false, label: '示範對局的棋盤' });
  board.port.setAttribute('aria-hidden', 'true');
  board.port.removeAttribute('role');
  const el = h('section', { class: 'hero' },
    h('div', { class: 'wrap hero-in' },
      h('div', { class: 'hero-t' },
        h('h1', { text: '聯合軍棋' }),
        h('p', { text: '你看得見敵軍在哪裡，卻不知道他們是誰。陸、海、空三軍隔著一道海峽對峙，先找到藏在城市裡的軍旗，就贏得這場戰爭。' }),
        h('div', { class: 'row' }, button('開始對弈', () => go('pve'), 'main big'), button('與朋友對戰', () => go('pvp'), 'big')),
        h('p', { class: 'small', text: '每回合限時 60 秒，違規兩次即失格。' }))),
    h('div', { class: 'hero-b' }, board.el));

  let k = 0;
  let m = null;
  let seen = false;
  let running = false;
  const load = () => {
    m = Match.fromRecord(DEMOS[k++ % DEMOS.length], 'replay');
    m.seek(START);
    board.sync(m.view('none'));
  };
  load();
  async function run() {
    if (running || reduced()) return;
    running = true;
    while (seen && !document.hidden) {
      const a = m.script[m.log.length];
      if (!a || m.over) {
        await wait(2600);
        load();
        continue;
      }
      const ev = m.act(a);
      if (!ev) { load(); continue; }
      await board.play(ev, m.view('none'));
      await wait(a.k === 'end' ? 120 : 520);
    }
    running = false;
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) run(); }, { threshold: 0.05 }).observe(el);
  document.addEventListener('visibilitychange', () => { if (seen && !document.hidden) run(); });
  return el;
}
