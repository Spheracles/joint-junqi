// 觀戰模式：線上實況、AI 示範對局、對局重播。
import { BIOS } from '../data/bios.js';
import { DEMOS } from '../data/demos.js';
import { button, h, icon, put, toast } from './dom.js';
import { roundsOf } from './match.js';
import { ORDER, picker } from './people.js';
import { LENGTHS, TURNS, option, remember, remembered } from './setup.js';
import { SIDE_NAME, verdictText } from './tell.js';
import { records, removeRecord } from './store.js';
import { livePanel } from '../net/lobby-ui.js';

const valid = { a: (v) => ORDER.includes(v), b: (v) => ORDER.includes(v), turn: (v) => v in TURNS, length: (v) => v in LENGTHS };
export const resultOf = (r) => {
  if (!r.over) return '未下完';
  const who = (k) => `${r.seats[k].name}（${SIDE_NAME[k]}）`;
  return `${r.over.w < 0 ? '平手' : `${who(r.over.w)}獲勝`}。${verdictText(r.over, who)}`;
};
const KIND = { pve: '人機對戰', adviser: '帶幕僚出戰', hotseat: '同機對戰', online: '線上對戰', watch: '線上觀戰', exhibit: 'AI 示範' };

export function watchPage(root, app) {
  const o = remembered('watch', { a: 'napoleon', b: 'sunwu', turn: 'joint', length: 'full' }, valid);
  const live = h('div');
  const list = h('div');
  // 先點左右兩格決定要換哪一方，再從下面選人
  let slot = 'a';
  const slots = [['a', 0], ['b', 1]].map(([key, k]) => h('button', { type: 'button', role: 'radio', class: 'slot', data: { key }, onclick: () => { slot = key; paint(); } },
    h('img', { alt: '', width: 84, height: 84 }), h('span', null, h('span', { class: `tag s${k}`, text: SIDE_NAME[k] }), h('strong'))));
  const cast = picker('出戰人物', o.a, (id) => { o[slot] = id; paint(); });
  function paint() {
    remember('watch', o);
    slots.forEach((b) => {
      const { key } = b.dataset;
      b.setAttribute('aria-checked', String(key === slot));
      b.querySelector('img').src = `img/people/${o[key]}.webp`;
      b.querySelector('strong').textContent = BIOS[o[key]].name;
    });
    cast.setValue(o[slot]);
  }
  function paintList() {
    const mine = records();
    const row = (r, own) => h('li', null,
      h('div', null, h('strong', { text: `${r.seats[0].name} 對 ${r.seats[1].name}` }),
        h('p', { class: 'small muted', text: `${own ? `${KIND[r.kind] || ''}，${new Date(r.at).toLocaleDateString('zh-TW', { month: 'long', day: 'numeric' })}，` : `${r.note}`}${own ? `共 ${roundsOf(r.ply, r.over)} 回合，${resultOf(r)}` : ''}` })),
      button('重播', () => app.playRecord(r), 'small', 'play'),
      own && h('button', { type: 'button', class: 'iconbtn', 'aria-label': '刪除這筆紀錄', onclick: () => { removeRecord(r.id); paintList(); toast('已刪除這筆紀錄'); } }, icon('close')));
    put(list, h('ul', { class: 'list' }, mine.map((r) => row(r, true)), DEMOS.map((r) => row(r, false))));
  }
  put(root,
    h('div', { class: 'wrap page-h' }, h('h1', null, '觀戰模式', h('span', { lang: 'en', text: 'Spectator Mode' }))),
    h('div', { class: 'wrap cols' },
      h('section', { class: 'panel' }, h('h2', { text: 'AI 示範對局' }),
        h('p', { text: '挑兩位人物對打。每一步都會說明是哪個心智模型做的決定，可以暫停、逐步播放，也能切換成只看一方的視角。' }),
        h('div', { class: 'slots', role: 'radiogroup', 'aria-label': '要更換哪一方' }, slots), cast,
        h('div', { class: 'opts' }, option('回合制度', TURNS, o.turn, (v) => { o.turn = v; remember('watch', o); }), option('對局長度', LENGTHS, o.length, (v) => { o.length = v; remember('watch', o); })),
        button('開始示範對局', () => app.playExhibit({ ...o }), 'main big', 'play')),
      h('div', { style: { display: 'grid', gap: '24px' } },
        h('section', { class: 'panel' }, h('h2', { text: '正在進行的線上對局' }), h('p', { class: 'small muted', text: '觀戰時雙方棋子都維持蓋牌，對局結束後才會亮明。' }), live),
        h('section', { class: 'panel' }, h('h2', { text: '對局重播' }), h('p', { class: 'small muted', text: '你在這台裝置下過的最近 12 局會自動保留，另外附上示範棋譜。' }), list))));
  paint();
  paintList();
  const feed = livePanel(app, live);
  return { enter() { paintList(); feed.enter(); } };
}
