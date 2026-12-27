// 遊戲概覽：主視覺、玩法、棋子圖鑑、規則、交戰查詢。
import { GROUPS, PIECES, RANK, T, nameOfType } from '../core/pieces.js';
import { attackGroups, groupWords, matchup, threatsTo, verdict } from '../core/matchup.js';
import { ORIGINS, PIECE_INFO, RULES, RULINGS, STEPS } from '../data/guide.js';
import { RANK_NAME, tile } from './cards.js';
import { button, choice, dialog, h, put } from './dom.js';
import { hintFigure, mapFigure } from './figures.js';

// ── 共用：把規則資料轉成元素 ──
const table = (head, rows) => h('div', { class: 'tbl' }, h('table', null,
  h('thead', null, h('tr', null, head.map((x) => h('th', { scope: 'col', text: x })))),
  h('tbody', null, rows.map((r) => h('tr', null, r.map((x, i) => (i ? h('td', { 'data-label': head[i], text: x }) : h('th', { scope: 'row', text: x }))))))));
const block = ([kind, a, b]) => (kind === 'p' ? h('p', { text: a }) : kind === 'list' ? h('ul', { class: 'dots' }, a.map((x) => h('li', { text: x }))) : table(a, b));

// ── 玩法介紹 ──
function howTo(go) {
  return h('div', { class: 'howto' },
    h('div', { class: 'lead' },
      h('h2', { text: '一片海峽，兩支軍隊，126 枚暗棋' }),
      h('p', { text: '《聯合軍棋》以傳統陸軍棋的暗棋與推理為底，加上海軍、空軍與五種戰略設施。你看得見對手的棋子在哪裡，卻不知道它是誰。每一次試探都在換取情報，而最後的目標始終只有一個：找到並奪下敵方的軍旗。' })),
    h('ol', { class: 'steps' }, STEPS.map(([t, d]) => h('li', null, h('h3', { text: t }), h('p', { text: d })))),
    hintFigure(),
    h('div', { class: 'origins' }, ORIGINS.map(([t, list]) => h('section', null, h('h3', { text: t }), h('ul', { class: 'dots' }, list.map((x) => h('li', { text: x })))))),
    h('section', { class: 'modes' },
      h('h3', { text: '選一種方式開始' }),
      h('div', { class: 'row' },
        button('與 AI 對弈', () => go('pve'), 'main'),
        button('請一位 AI 當幕僚', () => go('pve', { mode: 'adviser' })),
        button('與朋友對戰', () => go('pvp')),
        button('先看 AI 下一局', () => go('watch')))));
}

// ── 棋子圖鑑 ──
function pieceDetail(t, side = 0) {
  const p = PIECES[t];
  const info = PIECE_INFO[t];
  const g = attackGroups(t);
  const w = threatsTo(t);
  const words = (list) => groupWords(list, nameOfType).join('、');
  const row = (label, list, cls) => list.length > 0 && h('div', { class: cls }, h('dt', { text: label }), h('dd', { text: words(list) }));
  const rank = RANK[t] >= 0 && t !== T.FLG ? `${t >= T.BB ? '登陸後視為' : ''}${RANK_NAME[RANK[t]]}` : '不比軍階';
  return h('div', { class: 'pd' },
    h('div', { class: 'pd-h' }, tile(t, side, 'xl'), h('div', null, h('p', { class: 'muted', text: `${p.group}，每方 ${p.count} 枚，${rank}` }), h('p', { class: 'big', text: info.role }))),
    h('p', null, h('strong', { text: '移動　' }), `${info.move}。`),
    info.skills.map(([n, d]) => h('p', null, h('strong', { text: `${n}　` }), d)),
    h('p', { class: 'note', text: info.tip }),
    h('dl', { class: 'match' },
      row('主動出擊能擊敗', g.win, 'win'), row('主動出擊會同歸', g.both, 'both'), row('主動出擊會輸給', g.lose, 'lose'), row('打了沒有結果', g.none, ''),
      row('誰主動來攻能擊敗它', w.win, 'lose'), row(t >= T.FTR ? '停在自家機場時還怕' : '登陸後還怕', w.special, 'lose')));
}

function codex() {
  const grid = h('div', { class: 'codex' });
  const paint = (g) => put(grid, GROUPS.filter((x) => g === 'all' || x === g).map((x) => h('section', null,
    h('h3', null, x, h('span', { class: 'muted small num', text: `　每方 ${PIECES.filter((p) => p.group === x).reduce((n, p) => n + p.count, 0)} 枚` })),
    h('ul', null, PIECES.filter((p) => p.group === x).map((p) => h('li', null, h('button', {
      type: 'button', class: 'pcard', onclick: () => dialog(p.name, pieceDetail(p.id), { wide: true }),
    }, tile(p.id, 0, 'lg'), h('span', null, h('strong', { text: p.name }), h('span', { class: 'muted small num', text: ` ×${p.count}` }), h('span', { class: 'small', text: PIECE_INFO[p.id].role })))))))));
  paint('all');
  return h('div', null,
    h('div', { class: 'lead' }, h('h2', { text: '36 種棋子，每方 63 枚' }), h('p', { text: '點任何一枚棋子，可以看到它的走法、能力，以及遇上每一種對手的結果。這些結果直接取自遊戲的判定表。' })),
    choice('棋子類別', [['all', '全部'], ...GROUPS.map((x) => [x, x])], 'all', paint), grid);
}

// ── 交戰查詢 ──
export function lookup() {
  const pick = (label, value) => {
    const sel = h('select', { 'aria-label': label }, GROUPS.map((g) => h('optgroup', { label: g }, PIECES.filter((p) => p.group === g).map((p) => h('option', { value: p.id, text: p.name, selected: p.id === value })))));
    sel.addEventListener('change', show);
    return sel;
  };
  const out = h('div', { class: 'vs-out', 'aria-live': 'polite' });
  const a = pick('進攻方', T.TK);
  const d = pick('防守方', T.ART);
  const ta = h('div');
  const td = h('div');
  function show() {
    const x = Number(a.value);
    const y = Number(d.value);
    const r = matchup(x, y);
    put(ta, tile(x, 0, 'xl'));
    put(td, tile(y, 1, 'xl'));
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
function rules() {
  return h('div', { class: 'rules' },
    h('nav', { class: 'toc', 'aria-label': '規則目錄' }, [...RULES.map((r) => [r.id, r.title]), ['rulings', '線上版裁定']].map(([id, t]) => h('button', {
      type: 'button', onclick: () => document.getElementById(`rule-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    }, t))),
    h('div', { class: 'rules-b' },
      RULES.map((r) => h('section', { id: `rule-${r.id}` }, h('h2', { text: r.title }), r.id === 'board' && mapFigure(), r.body.map(block))),
      h('section', { id: 'rule-rulings' }, h('h2', { text: '線上版裁定' }),
        h('p', { text: '《陸海空聯合全域軍棋》規則書 v0.9 列出 22 項尚待決定的規則。為了讓電腦能夠判定，線上版逐項選定了一種做法，之後都可以調整。' }),
        h('ol', { class: 'rulings' }, RULINGS.map(([t, d]) => h('li', null, h('strong', { text: t }), h('p', { text: d })))))));
}

/** 對局中的規則速查。 */
export function quickRef() {
  const find = (id) => RULES.find((r) => r.id === id);
  return h('div', { class: 'quick' }, h('h3', { text: '交戰查詢' }), lookup(),
    ['fight', 'move', 'hidden', 'win'].map((id) => h('details', { class: 'more' }, h('summary', { text: find(id).title }), find(id).body.map(block))),
    h('p', { class: 'small muted', text: '查閱期間，對局的倒數不會停止。' }));
}

const TABS = [['how', '玩法介紹', howTo], ['pieces', '棋子功能', codex], ['rules', '規則介紹', rules], ['clash', '交戰查詢', null]];

export function overviewPage(root, go, hero) {
  const body = h('div', { class: 'wrap ov-b' });
  const bar = h('div', { class: 'wrap sub', role: 'tablist', 'aria-label': '遊戲概覽' });
  const made = {};
  const show = (key, jump = true) => {
    const tab = TABS.find((x) => x[0] === key);
    made[key] ||= tab[2] ? tab[2](go) : h('div', null, h('div', { class: 'lead' }, h('h2', { text: '誰打得過誰' }), h('p', { text: '選擇進攻方與防守方，立刻知道結果與例外情況。' })), lookup());
    put(body, made[key]);
    [...bar.children].forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === key)));
    if (jump) bar.scrollIntoView({ block: 'start' });
  };
  TABS.forEach(([k, name]) => bar.append(h('button', { type: 'button', role: 'tab', class: 'tab', data: { k }, onclick: () => show(k) }, name)));
  put(root, hero.el, h('div', { class: 'sub-w' }, bar), body);
  show('how', false);
  return { show, enter: hero.refresh };
}
