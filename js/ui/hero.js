// 首頁主視覺：在真正的棋盤上緩慢重播一局示範棋譜，雙方都保持蓋牌。切換模式時換成另一種棋盤。
import { BIOS } from '../data/bios.js';
import { GUIDES } from '../data/guides.js';
import { SHOWS } from '../data/shows.js';
import { BoardView } from './board-view.js';
import { button, h, put, reduced, wait } from './dom.js';
import { Match } from './match.js';
import { mode, modeSwitch, onMode } from './mode.js';
import { quickSetup } from './pve.js';
import { load as stored } from './store.js';

const START = { army: 14, theater: 40 }; // 從兩軍已經接觸的中盤開始

/** 一種模式的示範對局。看得見時才播放，看不見時停在原地。 */
class Show {
  constructor(game) {
    this.game = game;
    this.board = new BoardView({ game, controls: false, label: '示範對局的棋盤' });
    this.board.port.setAttribute('aria-hidden', 'true');
    this.board.port.removeAttribute('role');
    this.k = 0;
    this.on = false;
    this.running = false;
    this.next();
  }

  next() {
    const { demos } = SHOWS[this.game];
    this.m = Match.fromRecord(demos[this.k++ % demos.length], 'replay');
    this.m.seek(START[this.game]);
    this.board.sync(this.m.view('none'));
  }

  async run() {
    if (this.running || reduced()) return;
    this.running = true;
    while (this.on && !document.hidden) {
      const { m, board } = this;
      const a = m.script[m.log.length];
      if (!a || m.over) {
        await wait(2600);
        this.next();
        continue;
      }
      const ev = m.act(a);
      if (!ev) { this.next(); continue; }
      await board.play(ev, m.view('none'));
      await wait(a.k === 'end' ? 120 : 520);
    }
    this.running = false;
  }
}

/** @param {object} app 提供 go、busy、quick、resume */
export function makeHero(app) {
  const words = h('p');
  const row = h('div', { class: 'row' });
  const note = h('p', { class: 'small' });
  const slot = h('div', { class: 'hero-b' });
  const el = h('section', { class: 'hero' },
    h('div', { class: 'wrap hero-in' },
      h('div', { class: 'hero-t' }, h('h1', { text: '聯合軍棋' }), modeSwitch(), words, row, note)),
    slot);
  const shows = {};
  let show = null;
  let seen = false;
  const play = () => {
    for (const x of Object.values(shows)) x.on = seen && x === show;
    show.run();
  };

  /** 有一局還沒下完就先請玩家繼續；否則一按就開局。 */
  function refresh() {
    const game = mode();
    if (show?.game !== game) {
      show = shows[game] ||= new Show(game);
      put(slot, show.board.el);
      play();
    }
    const old = stored('current', null)?.rec;
    const o = quickSetup();
    words.textContent = GUIDES[game].INTRO.hero;
    const main = (name, fn) => button(name, fn, 'main big', 'play');
    put(row, app.busy() ? main('回到對局', () => app.go('match')) : old ? main('繼續上一局', () => app.resume()) : main('立即開局', () => app.quick()),
      button('自選對手', () => app.go('pve'), 'big'), button('與朋友對戰', () => app.go('pvp'), 'big'));
    note.textContent = old ? `${old.seats.map((x) => x.name).join(' 對 ')}，下到第 ${(old.ply >> 1) + 1} 回合。`
      : `${o.mode === 'adviser' ? `${BIOS[o.adviser].name}當你的幕僚，` : ''}對手是${BIOS[o.persona].name}。每回合限時 60 秒，違規兩次即失格。`;
  }
  onMode(refresh);
  refresh();
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; play(); }, { threshold: 0.05 }).observe(el);
  document.addEventListener('visibilitychange', play);
  return { el, refresh };
}
