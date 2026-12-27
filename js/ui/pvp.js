// 玩家對戰：線上大廳與同機對戰。
import { button, h, put } from './dom.js';
import { LENGTHS, TURNS, option, remember, remembered } from './setup.js';
import { load } from './store.js';
import { lobbyPanel } from '../net/lobby-ui.js';

const valid = { turn: (v) => v in TURNS, length: (v) => v in LENGTHS };
const tidy = (s, fallback) => s.replace(/\s+/g, ' ').trim().slice(0, 12) || fallback;

export function pvpPage(root, app) {
  const o = remembered('hot', { red: '紅軍玩家', blue: '藍軍玩家', turn: 'joint', length: 'full' }, valid);
  const field = (key, label) => h('label', null, h('span', { class: 'field-l', text: label }),
    h('input', { type: 'text', maxlength: 12, value: o[key], autocomplete: 'off', oninput: (e) => { o[key] = e.target.value; } }));
  const resume = h('div');
  const paint = () => {
    const cur = load('current', null);
    put(resume, cur?.rec?.log && cur.rec.kind === 'hotseat' && !app.busy() && h('div', { class: 'resume' },
      h('p', null, h('strong', { text: '有一局還沒下完　' }), `${cur.rec.seats.map((x) => x.name).join(' 對 ')}，第 ${(cur.rec.ply >> 1) + 1} 回合。`), button('繼續對局', () => app.resume(), 'main')));
  };
  const online = lobbyPanel(app);
  put(root,
    h('div', { class: 'wrap page-h' }, h('h1', null, '玩家對戰', h('span', { lang: 'en', text: 'PvP' }))),
    h('div', { class: 'wrap cols' },
      online.el,
      h('section', { class: 'panel' }, resume,
        h('h2', { text: '同機對戰' }),
        h('p', { text: '兩個人共用一台裝置，輪流下令。換手時棋盤會遮起來，按下按鈕才顯示自己的棋子並開始計時。' }),
        h('div', { class: 'pair' }, field('red', '紅軍（先手）'), field('blue', '藍軍（後手）')),
        option('回合制度', TURNS, o.turn, (v) => { o.turn = v; }), option('對局長度', LENGTHS, o.length, (v) => { o.length = v; }),
        button('開始同機對戰', () => {
          o.red = tidy(o.red, '紅軍玩家');
          o.blue = tidy(o.blue, '藍軍玩家');
          remember('hot', o);
          app.playHotseat({ ...o });
        }, 'main big', 'users'))));
  paint();
  return { enter(opts) { paint(); online.enter(opts?.invite); } };
}
