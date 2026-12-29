// 美術圖鑑：每個棋子的平面美術圖與 3D 模型並排欣賞。
import { GAMES } from '../core/games.js';
import { GROUPS, PIECES } from '../core/pieces.js';
import { PIECE_INFO as ARMY_INFO } from '../data/army/guide.js';
import { CRESTS, ORIGIN, PEOPLE_OF, artOf, sheetOf, thumbOf } from '../data/art.js';
import { PIECE_INFO } from '../data/guide.js';
import { able, still } from '../model/cast.js';
import { button, choice, dialog, h, icon, put } from './dom.js';
import { load, save } from './store.js';
import { Viewer } from './viewer.js';

const SIDES = ['紅方', '藍方'];
const NTH = ['第一位', '第二位', '第三位', '第四位'];
const NO_FLAG = '軍旗沒有單獨的美術圖；模型是依照陣營徽章另外設計的。';
const NO_3D = '這台裝置無法顯示 3D 模型。';

/** 圖鑑裡的每一格：同一種棋子有好幾位人物時各占一格。 */
const ITEMS = PIECES.flatMap((p) => Array.from({ length: PEOPLE_OF[p.key] || 1 }, (_, i) => ({
  id: i ? p.key + i : p.key, kind: p.key, piece: p, title: p.name, nth: PEOPLE_OF[p.key] ? NTH[i] : '',
})));
const byId = (id) => ITEMS.findIndex((x) => x.id === id);

/** 陸軍棋裡對應的棋子；沒有就回傳 undefined。陸軍棋的「軍長」用的是軍長的圖。 */
const armyOf = (kind) => (kind === 'COR' ? undefined : GAMES.army.PIECES.find((p) => p.key === (kind === 'LTG' ? 'COR' : kind)));

function facts(it, side) {
  const { piece: p, kind } = it;
  const a = armyOf(kind);
  const row = (k, v) => h('div', null, h('dt', { text: k }), h('dd', { text: v }));
  return h('dl', { class: 'origin' },
    ORIGIN[kind] && row('設定原型', ORIGIN[kind][side]),
    row('陸海空全域', `${p.name}，${PIECE_INFO[p.id].role}，每方 ${p.count} 枚`),
    row('陸軍棋', a ? `${a.name}，${ARMY_INFO[a.id].role}，每方 ${a.count} 枚` : '沒有這種棋子'),
    kind === 'FLG' && row('圖的來源', NO_FLAG));
}

/** 圖和外框的比例不同時會留白；取圖片上下緣的顏色填滿，看起來才像同一個背景。 */
function backdrop({ target }) {
  const c = document.createElement('canvas');
  [c.width, c.height] = [16, 16];
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(target, 0, 0, 16, 16);
  for (const [name, y] of [['--top', 1], ['--low', 14]]) {
    const d = x.getImageData(0, y, 1, 1).data;
    target.parentNode.style.setProperty(name, `rgb(${d[0]} ${d[1]} ${d[2]})`);
  }
}

/** 把一張圖放到最大。 */
function enlarge(src, title) {
  const box = h('dialog', { class: 'bigpic', 'aria-label': title, onclick: () => box.close(), onclose: () => box.remove() },
    h('img', { src, alt: title }), h('button', { type: 'button', class: 'iconbtn', 'aria-label': '關閉' }, icon('close')));
  document.body.append(box);
  box.showModal();
}

/** 單一棋子的展示：左邊平面圖，右邊可以轉動的模型。 */
function openPiece(at, side, onSide) {
  const solid = able();
  let shown = 0;
  const main = h('img', { alt: '', width: 864, height: 1080, onload: backdrop });
  const label = h('span');
  const strip = h('div', { class: 'strip' });
  const more = h('div');
  const spin = h('button', { type: 'button', class: 'iconbtn', 'aria-label': '自動旋轉', onclick: () => viewer.setSpin(!viewer.spin) }, icon('spin'));
  const inn = h('button', { type: 'button', class: 'iconbtn', 'aria-label': '拉近', onclick: () => zoom(1) }, icon('zoomin'));
  const out = h('button', { type: 'button', class: 'iconbtn', 'aria-label': '拉遠', onclick: () => zoom(-1) }, icon('zoomout'));
  const spar = button('看交戰動畫', () => viewer.fight(), 'main', 'target');
  const viewer = solid && new Viewer({
    onTurn: (on) => spin.setAttribute('aria-pressed', String(on)),
    onFight: (on) => { [spar, spin, inn, out].forEach((b) => { b.disabled = on; }); if (!on) zoom(0); },
  });
  const zoom = (k) => { const [less, plus] = viewer.setZoom(k); out.disabled = !less; inn.disabled = !plus; };
  const team = choice('陣營', SIDES.map((t, i) => [i, t]), side, (v) => { side = Number(v); onSide(side); paint(); });
  const step = (k) => { at = (at + k + ITEMS.length) % ITEMS.length; shown = 0; paint(); };

  function picture(list, k) {
    shown = Math.min(k, list.length - 1);
    const { src, label: text } = list[shown];
    main.src = src;
    main.alt = `${SIDES[side]}${ITEMS[at].title}${ITEMS[at].nth}的${text}`;
    label.textContent = ITEMS[at].kind === 'FLG' ? `${text}：${CRESTS[side][0]}` : text;
    [...strip.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === shown)));
  }
  function paint() {
    const it = ITEMS[at];
    const list = artOf(it.kind, it.id, side);
    d.el.className = `dlg show s${side}`;
    d.el.querySelector('h2').textContent = it.title + (it.nth && `　${it.nth}`);
    d.el.setAttribute('aria-label', `${SIDES[side]}${it.title}${it.nth}`);
    put(strip, list.length > 1 && list.map((x, i) => h('button', { type: 'button', 'aria-label': x.label, onclick: () => picture(list, i) }, h('img', { src: x.src, alt: '', loading: 'lazy' }))));
    picture(list, shown);
    put(more, facts(it, side));
    if (viewer) { viewer.show(it.id, it.kind, side); viewer.canvas.setAttribute('aria-label', `轉動${SIDES[side]}${it.title}的 3D 模型`); zoom(0); }
  }
  const d = dialog('', [
    h('div', { class: 'show-top' }, team, h('div', { class: 'row' },
      h('button', { type: 'button', class: 'iconbtn', 'aria-label': '上一個棋子', onclick: () => step(-1) }, icon('prev')),
      h('button', { type: 'button', class: 'iconbtn', 'aria-label': '下一個棋子', onclick: () => step(1) }, icon('next')))),
    h('div', { class: 'show-in' },
      h('figure', { class: 'flat' },
        h('button', { type: 'button', class: 'pic', 'aria-label': '放大美術圖', onclick: () => enlarge(main.src, main.alt) }, main),
        h('figcaption', null, h('strong', { text: '平面美術圖' }), label), strip),
      h('figure', { class: 'solid' },
        viewer ? viewer.el : h('p', { class: 'viewer none', text: NO_3D }),
        h('figcaption', null, h('strong', { text: '3D 模型' }), viewer && h('span', { text: '拖曳可以轉動' })),
        viewer && h('div', { class: 'tools' }, spar, spin, out, inn))),
    more,
  ], { onclose: () => { if (viewer) viewer.stop(); } });
  spin.setAttribute('aria-pressed', String(!!viewer && viewer.spin));
  paint();
}

export function galleryPage(root) {
  let side = load('artside', 0) ? 1 : 0;
  let group = '';
  const solid = able();
  const box = h('div', { class: 'halls' });
  // 看得到的時候才畫模型，畫好就留在頁面上
  const eye = new IntersectionObserver((list) => list.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    eye.unobserve(target);
    const w = Math.round(target.clientWidth * Math.min(2, devicePixelRatio || 1));
    still(target, target.dataset.id, side, Math.max(80, w), () => target.classList.add('in'));
  }), { rootMargin: '300px' });

  const setSide = (s) => { if (s === side) return; side = s; save('artside', s); paint(); };
  const card = (it) => h('li', null, h('button', { type: 'button', class: 'plate', onclick: () => openPiece(byId(it.id), side, setSide) },
    h('span', { class: 'plate-in' },
      h('span', { class: 'plate-2d' }, h('img', { src: thumbOf(it.id, side), alt: '', loading: 'lazy', onload: backdrop })),
      solid && h('span', { class: 'plate-3d' }, h('canvas', { data: { id: it.id }, 'aria-hidden': 'true' }))),
    h('span', { class: 'plate-t' }, h('strong', { text: it.title }), it.nth && h('span', { text: it.nth }),
      it.kind === 'FLG' && h('span', { class: 'tag', text: '沒有原圖' }),
      ORIGIN[it.kind] && h('span', { class: 'plate-o', text: ORIGIN[it.kind][side] }))));

  function paint() {
    eye.disconnect();
    root.dataset.side = side;
    crests.forEach((b, i) => b.setAttribute('aria-checked', String(i === side)));
    crests.forEach((b, i) => { b.tabIndex = i === side ? 0 : -1; });
    put(box, GROUPS.filter((g) => !group || g === group).map((g) => {
      const sheet = g === '陸軍武器' && sheetOf(side);
      return h('section', null, h('h2', { text: g }),
        g === '軍旗' && h('p', { class: 'muted', text: NO_FLAG }),
        h('ul', { class: 'plates' }, ITEMS.filter((x) => x.piece.group === g).map(card)),
        sheet && h('button', { type: 'button', class: 'sheet', onclick: () => enlarge(sheet.src, `${SIDES[side]}${sheet.label}設定圖`) },
          h('img', { src: sheet.src, alt: '', loading: 'lazy', width: 1080, height: 720 }), h('span', null, h('strong', { text: sheet.label }), '六種武器的設定總圖，點一下放大')));
    }));
    box.querySelectorAll('canvas').forEach((c) => eye.observe(c));
  }

  const crests = CRESTS.map(([name, en], i) => h('button', { type: 'button', role: 'radio', class: `crest s${i}`, onclick: () => setSide(i) },
    h('img', { src: thumbOf('FLG', i), alt: '', width: 360, height: 360 }), h('span', null, h('strong', { text: SIDES[i] }), h('span', { text: name }), h('span', { class: 'en', lang: 'en', text: en }))));
  const sides = h('div', { class: 'crests', role: 'radiogroup', 'aria-label': '陣營', onkeydown: (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setSide(1 - side);
    crests[side].focus();
  } }, crests);
  const filter = choice('棋子分類', [['', '全部'], ...GROUPS.map((g) => [g, g])], '', (v) => { group = v; paint(); });
  filter.classList.add('sorts');

  put(root, h('div', { class: 'wrap page-h' }, h('h1', { text: '美術圖鑑' })), h('div', { class: 'wrap page' },
    h('p', { class: 'lead', text: '紅藍雙方每個棋子的平面美術圖，和棋盤上使用的 3D 模型。點開任何一格，可以放大原圖、從各個角度轉動模型，也能看它交戰時的動作。' }),
    !solid && h('p', { class: 'note', text: `${NO_3D}平面美術圖仍然可以欣賞。` }),
    sides, filter, box));
  paint();
  return {
    /** 直接打開某個棋子，例如 #gallery-TK。 */
    show: (id) => { const k = byId(id); if (k >= 0) openPiece(k, side, setSide); },
  };
}
