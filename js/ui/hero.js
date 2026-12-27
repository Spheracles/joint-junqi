// 首頁主視覺：在真正的棋盤上緩慢重播一局示範棋譜，雙方都保持蓋牌。
import { BIOS } from '../data/bios.js';
import { DEMOS } from '../data/demos.js';
import { BoardView } from './board-view.js';
import { button, h, put, reduced, wait } from './dom.js';
import { Match } from './match.js';
import { quickSetup } from './pve.js';
import { load as stored } from './store.js';

const START = 40; // 從兩軍已經接觸的中盤開始

/** @param {object} app 提供 go、busy、quick、resume */
export function makeHero(app) {
  const board = new BoardView({ controls: false, label: '示範對局的棋盤' });
  board.port.setAttribute('aria-hidden', 'true');
  board.port.removeAttribute('role');
  const row = h('div', { class: 'row' });
  const note = h('p', { class: 'small' });
  const el = h('section', { class: 'hero' },
    h('div', { class: 'wrap hero-in' },
      h('div', { class: 'hero-t' },
        h('h1', { text: '聯合軍棋' }),
        h('p', { text: '你看得見敵軍在哪裡，卻不知道他們是誰。陸、海、空三軍隔著一道海峽對峙，先找到藏在城市裡的軍旗，就贏得這場戰爭。' }),
        row, note)),
    h('div', { class: 'hero-b' }, board.el));

  /** 有一局還沒下完就先請玩家繼續；否則一按就開局。 */
  function refresh() {
    const old = stored('current', null)?.rec;
    const o = quickSetup();
    const main = (name, fn) => button(name, fn, 'main big', 'play');
    put(row, app.busy() ? main('回到對局', () => app.go('match')) : old ? main('繼續上一局', () => app.resume()) : main('立即開局', () => app.quick()),
      button('自選對手', () => app.go('pve'), 'big'), button('與朋友對戰', () => app.go('pvp'), 'big'));
    note.textContent = old ? `${old.seats.map((x) => x.name).join(' 對 ')}，下到第 ${(old.ply >> 1) + 1} 回合。`
      : `${o.mode === 'adviser' ? `${BIOS[o.adviser].name}當你的幕僚，` : ''}對手是${BIOS[o.persona].name}。每回合限時 60 秒，違規兩次即失格。`;
  }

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
  return { el, refresh };
}
