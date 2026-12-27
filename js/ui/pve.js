// 人機對戰：親自對弈，或帶一位幕僚出戰。
import { bioOf } from '../data/words.js';
import { button, h, put } from './dom.js';
import { mode, modeSwitch, onMode } from './mode.js';
import { ORDER, openPerson, picker, traits } from './people.js';
import { LEVEL_TEXT, RULE_DEFAULTS, RULE_VALID, SIDES, cfgText, option, remember, remembered, ruleOptions } from './setup.js';
import { dropGame, unfinished } from './saved.js';
import { load } from './store.js';

const STYLES = {
  duel: ['親自對弈', '你獨自判斷局勢，與一位 AI 人物正面交手。'],
  adviser: ['帶幕僚出戰', '挑一位 AI 當你的幕僚。每回合它會依自己的心智模型判斷棋局，建議你該怎麼下，要不要採納由你決定。'],
};
const valid = {
  mode: (v) => v in STYLES, persona: (v) => ORDER.includes(v), adviser: (v) => ORDER.includes(v), side: (v) => v in SIDES, level: (v) => v in LEVEL_TEXT, ...RULE_VALID,
};

const FIRST = { mode: 'duel', persona: 'sunwu', adviser: 'zhuge', side: '0', level: 'max', ...RULE_DEFAULTS };
const lastSetup = () => remembered('pve', FIRST, valid);
/** 「立即開局」的設定：沿用上次的選擇；第一次來的人先帶一位幕僚，比較容易上手。 */
export const quickSetup = () => (load('pve', null) ? lastSetup() : { ...FIRST, mode: 'adviser' });

/** 還沒下完的那一局，寫成一句話。 */
export const leftover = (rec) => [h('strong', { text: `有一局${cfgText(rec.cfg).split('，')[0]}還沒下完　` }), `${rec.seats.map((x) => x.name).join(' 對 ')}，第 ${(rec.ply >> 1) + 1} 回合。`];

/**
 * @param {HTMLElement} root
 * @param {object} app 提供 go、playPve、resume
 */
export function pvePage(root, app) {
  const o = lastSetup();
  const keep = () => remember('pve', o); // 選過或開過局才記住，只是逛過這一頁不算
  const choose = (k, v) => { o[k] = v; keep(); paint(); };
  const start = () => { keep(); app.playPve({ ...o, game: mode() }); };
  const cards = h('div', { class: 'mode2', role: 'radiogroup', 'aria-label': '對戰方式' });
  const modeBtn = Object.entries(STYLES).map(([k, [name, note]]) => h('button', {
    type: 'button', role: 'radio', class: 'modecard', data: { k }, onclick: () => choose('mode', k),
  }, h('strong', { text: name }), h('span', { text: note })));
  modeBtn.forEach((b) => cards.append(b));
  const foe = picker('對手', o.persona, (id) => choose('persona', id));
  const staff = picker('幕僚', o.adviser, (id) => choose('adviser', id));
  const staffBox = h('section', null, h('h2', { text: '選擇幕僚' }), h('p', { class: 'muted', text: '不同人物看同一個局面，會給出不同的建議。' }), staff);
  const brief = h('aside', { class: 'brief' });
  const quick = h('span');
  const resume = h('div');

  const bio = (id) => bioOf(mode(), id);
  const who = (id, role) => h('div', null,
    h('div', { class: 'brief-p' }, h('img', { src: `img/people/${id}.webp`, alt: '', width: 96, height: 96 }),
      h('div', null, h('p', { class: 'small muted', text: role }), h('h3', { text: bio(id).name }), h('p', { class: 'small', text: bio(id).lead }))),
    h('p', { class: 'small', style: { 'margin-top': '10px' }, text: bio(id).play }));

  function paint() {
    modeBtn.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.k === o.mode)));
    staffBox.hidden = o.mode !== 'adviser';
    foe.setValue(o.persona);
    staff.setValue(o.adviser);
    quick.textContent = o.mode === 'adviser' ? `${bio(o.adviser).name}輔佐，對上${bio(o.persona).name}` : `對手：${bio(o.persona).name}`;
    const focus = o.mode === 'adviser' ? o.adviser : o.persona;
    put(brief,
      o.mode === 'adviser' && who(o.adviser, '你的幕僚'),
      who(o.persona, '你的對手'),
      traits(focus, mode()),
      button(`閱讀${bio(focus).name}的介紹`, () => openPerson(focus, app.go), 'ghost small'),
      button('前往佈陣', start, 'main big'),
      h('p', { class: 'small muted', text: '每回合 60 秒。時間到還沒走棋就記違規一次，兩次即失格。' }));
  }

  function paintResume() {
    const cur = unfinished(mode());
    const ok = cur && cur.rec.kind !== 'hotseat' && !app.busy();
    put(resume, ok && h('div', { class: 'resume' },
      h('p', null, leftover(cur.rec)),
      button('繼續對局', () => app.resume(), 'main'), button('放棄這一局', () => { dropGame(mode()); paintResume(); }, 'ghost')));
  }

  put(root,
    h('div', { class: 'wrap page-h' }, h('h1', null, '人機對戰', h('span', { lang: 'en', text: 'PvE' })), modeSwitch()),
    h('div', { class: 'wrap setup' },
      h('div', { class: 'setup-l' }, resume, cards,
        h('section', null, h('h2', { text: '選擇對手' }), foe), staffBox,
        h('section', null, h('h2', { text: '對局設定' }),
          h('div', { class: 'opts' },
            option('你的陣營', SIDES, o.side, (v) => choose('side', v)),
            option('對手棋力', LEVEL_TEXT, o.level, (v) => choose('level', v)),
            ruleOptions(o, keep)))),
      brief, h('div', { class: 'quickgo' }, quick, button('前往佈陣', start, 'main'))));
  const all = () => { paint(); paintResume(); };
  all();
  onMode(all);
  return {
    enter(opts) {
      if (opts?.mode) o.mode = opts.mode;
      if (opts?.persona) {
        if (opts.mode === 'adviser') {
          o.adviser = opts.persona;
          if (o.persona === o.adviser) o.persona = ORDER.find((id) => id !== o.adviser);
        } else o.persona = opts.persona;
        keep();
      }
      all();
    },
  };
}
