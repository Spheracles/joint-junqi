// 遊戲概覽：主視覺、玩法、棋子圖鑑、規則、交戰查詢。內容隨遊戲模式切換，兩種模式的結構相同。
import { GAMES } from '../core/games.js';
import { COMPARE, GUIDES } from '../data/guides.js';
import { tile } from './cards.js';
import { button, choice, dialog, h, put } from './dom.js';
import { hintFigure, mapFigure } from './figures.js';
import { mode, modeSwitch, onMode } from './mode.js';
import { SKINS } from './skins.js';

// ── 共用：把規則資料轉成元素 ──
const table = (head, rows) => h('div', { class: 'tbl' }, h('table', null,
  h('thead', null, h('tr', null, head.map((x) => h('th', { scope: 'col', text: x })))),
  h('tbody', null, rows.map((r) => h('tr', null, r.map((x, i) => (i ? h('td', { 'data-label': head[i], text: x }) : h('th', { scope: 'row', text: x }))))))));
const block = ([kind, a, b]) => (kind === 'p' ? h('p', { text: a }) : kind === 'list' ? h('ul', { class: 'dots' }, a.map((x) => h('li', { text: x }))) : table(a, b));

const lead = ([title, text]) => h('div', { class: 'lead' }, h('h2', { text: title }), h('p', { text }));

// ── 玩法介紹 ──
function howTo(game, go) {
  const { INTRO, POINTS, STEPS } = GUIDES[game];
  return h('div', { class: 'howto' },
    lead(INTRO.how),
    h('ol', { class: 'steps' }, STEPS.map(([t, d]) => h('li', null, h('h3', { text: t }), h('p', { text: d })))),
    hintFigure(game),
    h('div', { class: 'origins' }, POINTS.map(([t, list]) => h('section', null, h('h3', { text: t }), h('ul', { class: 'dots' }, list.map((x) => h('li', { text: x })))))),
    h('section', { class: 'compare' }, h('h3', { text: '兩種模式怎麼選' }), table(['', GAMES.army.name, GAMES.theater.name], COMPARE)),
    h('section', { class: 'modes' },
      h('h3', { text: '選一種方式開始' }),
      h('div', { class: 'row' },
        button('與 AI 對弈', () => go('pve'), 'main'),
        button('請一位 AI 當幕僚', () => go('pve', { mode: 'adviser' })),
        button('與朋友對戰', () => go('pvp')),
        button('先看 AI 下一局', () => go('watch')))));
}

// ── 棋子圖鑑 ──
function pieceDetail(G, t, side = 0) {
  const p = G.PIECES[t];
  const info = GUIDES[G.key].PIECE_INFO[t];
  const g = G.attackGroups(t);
  const w = G.threatsTo(t);
  const words = (list) => G.groupWords(list, G.nameOfType).join('、');
  const row = (label, list, cls) => list.length > 0 && h('div', { class: cls }, h('dt', { text: label }), h('dd', { text: words(list) }));
  const rank = SKINS[G.key].rankOf(t) || '不比軍階';
  return h('div', { class: 'pd' },
    h('div', { class: 'pd-h' }, tile(G, t, side, 'xl'), h('div', null, h('p', { class: 'muted', text: `${p.group}，每方 ${p.count} 枚，${rank}` }), h('p', { class: 'big', text: info.role }))),
    h('p', null, h('strong', { text: '移動　' }), `${info.move}。`),
    info.skills.map(([n, d]) => h('p', null, h('strong', { text: `${n}　` }), d)),
    h('p', { class: 'note', text: info.tip }),
    h('dl', { class: 'match' },
      row('主動出擊能擊敗', g.win, 'win'), row('主動出擊會同歸', g.both, 'both'), row('主動出擊會輸給', g.lose, 'lose'), row('打了沒有結果', g.none, ''),
      row('誰主動來攻能擊敗它', w.win, 'lose'), row(G.BRANCH[t] === 2 ? '停在自家機場時還怕' : '登陸後還怕', w.special, 'lose')));
}

function codex(game) {
  const G = GAMES[game];
  const { GROUPS, PIECES } = G;
  const { INTRO, PIECE_INFO } = GUIDES[game];
  const grid = h('div', { class: 'codex' });
  const paint = (g) => put(grid, GROUPS.filter((x) => g === 'all' || x === g).map((x) => h('section', null,
    h('h3', null, x, h('span', { class: 'muted small num', text: `　每方 ${PIECES.filter((p) => p.group === x).reduce((n, p) => n + p.count, 0)} 枚` })),
    h('ul', null, PIECES.filter((p) => p.group === x).map((p) => h('li', null, h('button', {
      type: 'button', class: 'pcard', onclick: () => dialog(p.name, pieceDetail(G, p.id), { wide: true }),
    }, tile(G, p.id, 0, 'lg'), h('span', null, h('strong', { text: p.name }), h('span', { class: 'muted small num', text: ` ×${p.count}` }), h('span', { class: 'small', text: PIECE_INFO[p.id].role })))))))));
  paint('all');
  return h('div', null,
    lead(INTRO.pieces),
    choice('棋子類別', [['all', '全部'], ...GROUPS.map((x) => [x, x])], 'all', paint), grid);
}

// ── 交戰查詢 ──
export function lookup(game) {
  const G = GAMES[game];
  const { GROUPS, PIECES, T, matchup, nameOfType, verdict } = G;
  const pick = (label, value) => {
    const sel = h('select', { 'aria-label': label }, GROUPS.map((g) => h('optgroup', { label: g }, PIECES.filter((p) => p.group === g).map((p) => h('option', { value: p.id, text: p.name, selected: p.id === value })))));
    sel.addEventListener('change', show);
    return sel;
  };
  const out = h('div', { class: 'vs-out', 'aria-live': 'polite' });
  const a = pick('進攻方', game === 'army' ? T.DIV : T.TK);
  const d = pick('防守方', game === 'army' ? T.BRG : T.ART);
  const ta = h('div');
  const td = h('div');
  function show() {
    const x = Number(a.value);
    const y = Number(d.value);
    const r = matchup(x, y);
    put(ta, tile(G, x, 0, 'xl'));
    put(td, tile(G, y, 1, 'xl'));
    const cls = { 1: 'win', 2: 'lose', 3: 'both' }[r.r] || '';
    put(out, h('p', { class: `verdict ${cls}`, text: verdict(r.r) }), h('p', { text: r.r ? `${nameOfType(x)}攻擊${nameOfType(y)}，方式：${r.how}。` : r.how }), r.notes.map((n) => h('p', { class: 'small', text: n })));
  }
  const el = h('div', { class: 'vs' },
    h('div', { class: 'vs-s' }, ta, h('label', null, h('span', { class: 'field-l', text: '進攻方' }), a)),
    button('對調', () => { [a.value, d.value] = [d.value, a.value]; show(); }, 'small', 'swap'),
    h('div', { class: 'vs-s' }, td, h('label', null, h('span', { class: 'field-l', text: '防守方' }), d)), out);
  show();
  return el;
}

// ── 規則介紹 ──
function rules(game) {
  const { RULES, RULINGS, RULINGS_NOTE } = GUIDES[game];
  return h('div', { class: 'rules' },
    h('nav', { class: 'toc', 'aria-label': '規則目錄' }, [...RULES.map((r) => [r.id, r.title]), ['rulings', '線上版裁定']].map(([id, t]) => h('button', {
      type: 'button', onclick: () => document.getElementById(`rule-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    }, t))),
    h('div', { class: 'rules-b' },
      RULES.map((r) => h('section', { id: `rule-${r.id}` }, h('h2', { text: r.title }), r.id === 'board' && mapFigure(game), r.body.map(block))),
      h('section', { id: 'rule-rulings' }, h('h2', { text: '線上版裁定' }),
        h('p', { text: RULINGS_NOTE }),
        h('ol', { class: 'rulings' }, RULINGS.map(([t, d]) => h('li', null, h('strong', { text: t }), h('p', { text: d })))))));
}

/** 對局中的規則速查。 */
export function quickRef(game) {
  const find = (id) => GUIDES[game].RULES.find((r) => r.id === id);
  return h('div', { class: 'quick' }, h('h3', { text: '交戰查詢' }), lookup(game),
    ['fight', 'move', 'hidden', 'win'].map((id) => h('details', { class: 'more' }, h('summary', { text: find(id).title }), find(id).body.map(block))),
    h('p', { class: 'small muted', text: '查閱期間，對局的倒數不會停止。' }));
}

const clash = (game) => h('div', null, lead(['誰打得過誰', '選擇進攻方與防守方，立刻知道結果與例外情況。']), lookup(game));

const TABS = [['how', '玩法介紹', howTo], ['pieces', '棋子功能', codex], ['rules', '規則介紹', rules], ['clash', '交戰查詢', clash]];

export function overviewPage(root, go, hero) {
  const content = h('div');
  // 模式切換鍵：電腦放在分頁列右側，手機的分頁列放不下，改放在內文開頭
  const body = h('div', { class: 'wrap ov-b' }, modeSwitch(), content);
  const bar = h('div', { class: 'sub', role: 'tablist', 'aria-label': '遊戲概覽' });
  const made = {}; // 看過的內容留著，切換模式或分頁時不必重做
  let now = 'how';
  const show = (key, jump = true) => {
    now = key;
    const game = mode();
    put(content, made[`${game}-${key}`] ||= TABS.find((x) => x[0] === key)[2](game, go));
    [...bar.children].forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === key)));
    if (jump) bar.scrollIntoView({ block: 'start' });
  };
  TABS.forEach(([k, name]) => bar.append(h('button', { type: 'button', role: 'tab', class: 'tab', data: { k }, onclick: () => show(k) }, name)));
  put(root, hero.el, h('div', { class: 'sub-w' }, h('div', { class: 'wrap sub-in' }, bar, modeSwitch())), body);
  onMode(() => show(now, false));
  show('how', false);
  return { show, enter: hero.refresh };
}
