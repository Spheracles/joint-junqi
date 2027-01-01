// 極小的 DOM 工具。所有文字都走 textContent，外來字串不會被當成標記。

const SVG = 'http://www.w3.org/2000/svg';

function fill(el, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, x] of Object.entries(v)) if (x !== null && x !== undefined) el.style.setProperty(p, x);
    } else if (k === 'data') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}

/** 附加子節點；陣列會攤平，null／false 會略過。 */
export function add(el, kids) {
  for (const k of [kids].flat(4)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : String(k));
  }
  return el;
}

export const h = (tag, props, ...kids) => fill(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => fill(document.createElementNS(SVG, tag), props, kids);

/** 清空後換上新內容。 */
export function put(el, ...kids) {
  el.replaceChildren();
  return add(el, kids);
}

export const $ = (sel, root = document) => root.querySelector(sel);

// ── 線條圖示（24×24）────────────────────────────────────
const PATHS = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 5v14M17 5v14',
  step: 'M6 5v14l9-7zM18 5v14',
  back: 'M18 5v14l-9-7zM6 5v14',
  first: 'M19 5l-8 7 8 7zM10 5l-6 7 6 7z',
  zoomin: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3L20 20M10.5 7.5v6M7.5 10.5h6',
  zoomout: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3L20 20M7.5 10.5h6',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11',
  mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  flag: 'M6 21V4M6 4.5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  send: 'M4 12l16-7-6 15-3-6.5z',
  link: 'M9.5 14.5l5-5M8 11l-2.5 2.5a3.5 3.5 0 0 0 5 5L13 16M16 13l2.5-2.5a3.5 3.5 0 0 0-5-5L11 8',
  swap: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
  dice: 'M5 5h14v14H5zM9 9h.01M15 15h.01M15 9h.01M9 15h.01M12 12h.01',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  users: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5a3 3 0 0 1 0 5.8M17.5 14.3c2.1.7 3.5 2.6 3.5 5.2',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back2: 'M14.5 6l-6 6 6 6',
  next2: 'M9.5 6l6 6-6 6',
  down: 'M6 9.5l6 6 6-6',
  book: 'M4 5.5C7 4 10 4.5 12 6c2-1.5 5-2 8-.5v13c-3-1.5-6-1-8 .5-2-1.5-5-2-8-.5zM12 6v13',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  spark: 'M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8z',
  frame: 'M4 4h16v16H4zM4 16l4.500-4.500 3.500 3.500 3-3 5 5M9 8.500h.01',
  music: 'M9 18V6l10-2v12M9 18a2.600 2.600 0 1 1-5.200 0A2.600 2.600 0 0 1 9 18zM19 16a2.600 2.600 0 1 1-5.200 0 2.600 2.600 0 0 1 5.200 0z',
  spin: 'M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 3.500v4h-4',
  prev: 'M14.500 6l-6 6 6 6',
  next: 'M9.500 6l6 6-6 6',
  door: 'M13 4H5v16h8M10 12h11M17.5 8.5L21 12l-3.5 3.5',
  sliders: 'M4 7h9M17 7h3M15 4.500v5M4 17h3M11 17h9M9 14.500v5',
  bars: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
  lines: 'M5 6h14M5 11h14M5 16h9',
  site: 'M4 20h16M6 20V9l6-4 6 4v11M10 20v-5h4v5',
  talk: 'M4 5h16v11H11l-4.500 4V16H4zM8 9h8M8 12h5',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v4M12 18v4M2 12h4M18 12h4',
};
/** 單色線條圖示；純裝飾，因此對輔助技術隱藏。 */
export const icon = (name, size = 20) =>
  s('svg', { class: 'ico', viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' }, s('path', { d: PATHS[name] }));

// ── 軍種標誌（實心，供暗棋背面與標籤使用）────────────────
const EMBLEM = [
  // 陸軍：星
  'M12 2.6l2.7 6 6.5.7-4.9 4.4 1.4 6.4L12 16.8l-5.7 3.3 1.4-6.4L2.8 9.3l6.5-.7z',
  // 海軍：錨
  'M12 2a2.8 2.8 0 0 0-1.3 5.3v1.2H7.6v2.2h3.1v7.8c-2.7-.4-4.7-1.9-5.4-4l1.5.4-2.5-4.3-2.3 4.4 1.6-.3c.8 3.9 4.3 6.6 8.4 6.8 4.100-.2 7.600-2.900 8.400-6.800l1.600.3-2.300-4.400-2.500 4.300 1.500-.4c-.7 2.100-2.700 3.600-5.400 4v-7.800h3.100V8.500h-3.100V7.300A2.800 2.800 0 0 0 12 2zm0 1.900a.95.95 0 1 1 0 1.900.95.95 0 0 1 0-1.900z',
  // 空軍：機翼
  'M12 2.200c.9 0 1.400 1.500 1.400 3.200v3.500l8.400 4.900v2.100l-8.400-2.400v4.200l2.400 1.800v1.500L12 20.100l-3.800.9v-1.500l2.400-1.800v-4.200l-8.400 2.400v-2.100l8.400-4.900V5.400c0-1.700.5-3.200 1.400-3.200z',
];
export const emblem = (branch, size = 20) =>
  s('svg', { class: 'emb', viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' }, s('path', { d: EMBLEM[branch] }));

// ── 小元件 ──────────────────────────────────────────────
export const button = (label, onclick, cls = '', ic = null) =>
  h('button', { type: 'button', class: `btn ${cls}`.trim(), onclick }, ic && icon(ic), h('span', { text: label }));

/** 一組單選按鈕（外觀為分段控制）。 */
export function choice(name, options, value, onchange) {
  const group = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
  const items = options.map(([v, label, note]) => {
    const b = h('button', {
      type: 'button', role: 'radio', class: 'seg-i', title: note || null,
      onclick: () => { set(v); onchange(v); },
    }, label);
    b.dataset.v = v;
    return b;
  });
  const set = (v) => items.forEach((b) => {
    const on = b.dataset.v === String(v);
    b.setAttribute('aria-checked', on);
    b.tabIndex = on ? 0 : -1;
  });
  group.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement);
    const nx = items[(i + d + items.length) % items.length];
    nx.focus();
    nx.click();
  });
  set(value);
  add(group, items);
  group.setValue = set;
  return group;
}

/** 對話框：Esc 或點背景可關閉。回傳 {el, close}。 */
export function dialog(title, body, { wide = false, onclose } = {}) {
  const box = h('dialog', { class: `dlg${wide ? ' wide' : ''}`, 'aria-label': title });
  const close = () => { if (box.open) box.close(); };
  add(box, [
    h('header', { class: 'dlg-h' }, h('h2', { text: title }), h('button', { type: 'button', class: 'iconbtn', 'aria-label': '關閉', onclick: close }, icon('close'))),
    h('div', { class: 'dlg-b' }, body),
  ]);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  box.addEventListener('close', () => { box.remove(); onclose?.(); });
  document.body.append(box);
  box.showModal();
  return { el: box, close };
}

/** 確認視窗（取代瀏覽器內建的 confirm）。 */
export function ask(title, text, yes, danger = false) {
  return new Promise((done) => {
    let ok = false;
    const d = dialog(title, [
      h('p', { text }),
      h('div', { class: 'row end' }, button('取消', () => d.close(), 'ghost'), button(yes, () => { ok = true; d.close(); }, danger ? 'red' : 'main')),
    ], { onclose: () => done(ok) });
  });
}

let toastTimer = 0;
export function toast(text) {
  let el = $('#toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2200 + text.length * 50); // 字多就停久一點
}

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
