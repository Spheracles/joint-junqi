// 人物介紹：18 位 AI 的歷史簡介、棋風與五個心智模型。
import { GAMES } from '../core/games.js';
import { BIOS } from '../data/bios.js';
import { bioOf, radarOf, voiceOf } from '../data/words.js';
import { button, dialog, h, put, s } from './dom.js';
import { mode, modeSwitch } from './mode.js';

export const ORDER = ['sunwu', 'zhuge', 'chinggis', 'jeanne', 'takenaka', 'napoleon', 'shidakai', 'kimyusin', 'constantine', 'sennacherib', 'rommel', 'catherine', 'yangming', 'franco', 'aguda', 'alexander', 'sessai', 'garibaldi'];

/** 六項棋風，各以五格表示。格子用 SVG 填色：手機瀏覽器的強制深色模式會把一般底色壓暗，SVG 的填色則會保留。 */
export const traits = (id, game) => h('ul', { class: 'traits' }, radarOf(game, id).map(([name, n]) => h('li', { 'aria-label': `${name} ${n}／5` },
  h('span', { text: name }), h('i', { 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, k) => s('svg', { class: k < n ? 'on' : null }, s('rect', { width: '100%', height: '100%', rx: 3 })))))));

function detail(id, go) {
  const game = mode();
  const b = bioOf(game, id);
  return h('div', { class: 'bio' },
    h('img', { src: `img/people/${id}-l.webp`, alt: `${b.name}畫像`, width: 900, height: 900 }),
    h('div', { class: 'bio-r' },
      h('p', { class: 'bio-t', text: b.title }),
      h('p', { class: 'muted', text: `${b.full}，${b.years}，${b.place}` }),
      h('h3', { text: '歷史簡介' }), b.bio.map((t) => h('p', { text: t })),
      b.quote && h('blockquote', null, h('p', { text: b.quote[0] }), h('footer', { text: b.quote[1] })),
      h('h3', { text: '生平大事' }), h('dl', { class: 'years' }, b.timeline.map(([y, t]) => h('div', null, h('dt', { class: 'num', text: y }), h('dd', { text: t })))),
      h('p', { class: 'note small' }, h('strong', { text: '史料提醒　' }), b.care),
      h('h3', { text: '五個心智模型' }),
      h('ol', { class: 'models' }, b.models.map(([n, gist, board]) => h('li', null, h('strong', { text: n }), h('p', { text: gist }), h('p', { class: 'muted small', text: `在${GAMES[game].name}裡：${board}` })))),
      h('p', { class: 'small muted', text: `對局台詞示例：「${voiceOf(game, id).staff[0]}」台詞與判斷為遊戲模擬，並非歷史人物的言論。` }),
      h('div', { class: 'row' }, button(`與${b.name}對弈`, () => go('pve', { mode: 'duel', persona: id }), 'main'), button(`請${b.name}當幕僚`, () => go('pve', { mode: 'adviser', persona: id })))),
    h('div', { class: 'bio-l' }, h('h3', { text: `${GAMES[game].name}的棋風` }), traits(id, game), h('p', { class: 'small', text: b.play })));
}

export function openPerson(id, go) {
  const d = dialog(BIOS[id].name, detail(id, (page, o) => { d.close(); go(page, o); }), { wide: true });
}

const PER_PAGE = 15;
let leaf = 0; // 人物介紹翻到第幾頁；切換玩法或離開再回來時維持不變

/** 翻頁按鍵：上一頁、頁碼、下一頁。 */
function pager(total, label, turn) {
  let at = 0;
  const prev = button('上一頁', () => turn(at - 1, bar), 'album-prev', 'back2');
  const next = button('下一頁', () => turn(at + 1, bar), 'album-next', 'next2');
  const nums = Array.from({ length: total }, (_, n) => h('button', { type: 'button', class: 'album-n num', 'aria-label': `第 ${n + 1} 頁`, text: n + 1, onclick: () => turn(n, bar) }));
  const bar = h('nav', { class: 'album-bar', 'aria-label': label }, prev, h('span', { class: 'album-ns' }, nums), next);
  bar.paint = (n) => {
    at = n;
    prev.disabled = at === 0;
    next.disabled = at === total - 1;
    nums.forEach((x, k) => (k === at ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  };
  bar.now = () => nums[at];
  return bar;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FLAT = { transform: 'rotateY(0deg)', opacity: 1 };

/** 翻頁動畫的半程，dir 為 1 往後翻、-1 往前翻。以目前看得到的高度為軸心，長頁面也不會歪斜。 */
async function swing(book, el, dir, part) {
  const r = el.getBoundingClientRect();
  const mid = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2 - r.top;
  book.style.perspectiveOrigin = `50% ${mid}px`;
  el.style.transformOrigin = `${dir > 0 ? 0 : 100}% ${mid}px`;
  const [from, to, easing] = part === 'out'
    ? [FLAT, { transform: `rotateY(${dir * -82}deg)`, opacity: 0 }, 'cubic-bezier(.5, 0, .9, .5)']
    : [{ transform: `rotateY(${dir * 60}deg)`, opacity: 0 }, FLAT, 'cubic-bezier(.1, .6, .3, 1)'];
  if (!calm()) await el.animate([from, to], { duration: 260, easing, fill: 'both' }).finished.catch(() => {});
}

/** 人物介紹：一頁 15 位，其餘翻頁檢視。 */
export function peoplePage(root, go) {
  const total = Math.ceil(ORDER.length / PER_PAGE);
  const sheet = (n, loading = null) => h('ul', { class: 'cast' }, ORDER.slice(n * PER_PAGE, (n + 1) * PER_PAGE).map((id) => {
    const b = BIOS[id];
    return h('li', null, h('button', { type: 'button', class: 'person', onclick: () => openPerson(id, go) },
      h('img', { src: `img/people/${id}.webp`, alt: '', width: 360, height: 360, loading }),
      h('span', { class: 'person-t' }, h('strong', { text: b.name }), h('span', { class: 'small', text: b.title }), h('span', { class: 'person-q', text: b.lead }))));
  }));

  let list = sheet(leaf, 'lazy');
  let busy = false;
  const book = h('div', { class: 'album' }, list);
  const bars = total < 2 ? [] : ['上方', '下方'].map((where) => pager(total, `人物翻頁（${where}）`, turn));
  const paint = () => {
    bars.forEach((b) => b.paint(leaf));
    if (bars[1] && !busy) bars[1].hidden = ORDER.length - leaf * PER_PAGE <= 3; // 這一頁很短時，上方的按鍵就在眼前
  };
  paint();

  /** 像翻書一樣，舊的一頁沿書脊掀走，新的一頁再攤平。 */
  async function turn(n, bar) {
    if (busy || n === leaf || n < 0 || n >= total) return;
    busy = true;
    const dir = n > leaf ? 1 : -1;
    const fresh = sheet(n);
    const ready = Promise.race([Promise.allSettled([...fresh.querySelectorAll('img')].map((x) => x.decode())), new Promise((ok) => { setTimeout(ok, 500); })]);
    leaf = n;
    paint();
    await swing(book, list, dir, 'out');
    await ready;
    const held = bar.contains(document.activeElement) || document.activeElement === document.body;
    list.replaceWith(fresh);
    list = fresh;
    busy = false;
    paint();
    busy = true;
    if (bars[0].getBoundingClientRect().top < 60) bars[0].scrollIntoView({ block: 'start' });
    if (held) (bar.hidden ? bars[0] : bar).now().focus({ preventScroll: true });
    await swing(book, fresh, dir, 'in');
    fresh.getAnimations().forEach((a) => a.cancel());
    busy = false;
  }

  put(root, h('div', { class: 'wrap page-h' }, h('h1', { text: '人物介紹' }), modeSwitch()), h('div', { class: 'wrap page' },
    h('p', { class: 'lead', text: '十八位人物既是對手，也可以當你的幕僚。每一位都有五個心智模型，會真正影響棋子怎麼走。點開人物，可以閱讀歷史簡介，以及這些想法在棋盤上的樣子；兩種模式的下法各不相同。' }),
    bars[0], book, bars[1]));
}

/** 選人用的小格子。paged 為真時一頁 15 位，可以翻頁。 */
export function picker(name, value, onchange, paged = false) {
  const items = ORDER.map((id) => h('button', {
    type: 'button', role: 'radio', class: 'who', data: { id }, onclick: () => { set(id); onchange(id); },
  }, h('img', { src: `img/people/${id}.webp`, alt: '', width: 96, height: 96, loading: 'lazy' }), h('span', { text: BIOS[id].name })));
  const size = paged ? PER_PAGE : items.length;
  const total = Math.ceil(items.length / size);
  const sheets = Array.from({ length: total }, (_, n) => h('div', { class: 'picker', role: 'presentation' }, items.slice(n * size, (n + 1) * size)));
  // 各頁疊在同一格，高度以最長的一頁為準，翻頁時下方的設定不會跳動
  const group = h('div', { class: 'deck', role: 'radiogroup', 'aria-label': name }, sheets);
  const bar = total > 1 && pager(total, `${name}翻頁`, turn);
  const pageOf = (id) => Math.floor(ORDER.indexOf(id) / size);
  let at = pageOf(value);
  let picked = null;
  let run = 0;

  const show = (n) => sheets.forEach((x, k) => { x.style.visibility = k === n ? '' : 'hidden'; });
  function paint() {
    if (bar) bar.paint(at);
    const stop = pageOf(picked) === at ? picked : ORDER[at * size]; // 每一頁都要有一格能用 Tab 鍵進入
    items.forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.id === picked));
      b.tabIndex = b.dataset.id === stop ? 0 : -1;
    });
  }
  async function turn(n) {
    if (n === at || n < 0 || n >= total) return;
    const old = sheets[at];
    const dir = n > at ? 1 : -1;
    const me = ++run; // 連按時以最後一次為準
    at = n;
    paint();
    sheets.forEach((x) => x.getAnimations().forEach((a) => a.cancel()));
    show(sheets.indexOf(old));
    await swing(group, old, dir, 'out');
    if (me !== run) return;
    show(n);
    old.getAnimations().forEach((a) => a.cancel());
    await swing(group, sheets[n], dir, 'in');
    if (me === run) sheets[n].getAnimations().forEach((a) => a.cancel());
  }
  /** 換了人選而對方不在眼前這一頁時，翻到那一頁。 */
  function set(v) {
    if (v === picked) return;
    picked = v;
    if (pageOf(v) === at) paint();
    else turn(pageOf(v));
  }
  group.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const k = (items.indexOf(document.activeElement) + d + items.length) % items.length;
    run++; // 用方向鍵跨頁時直接換頁，焦點才能跟上
    sheets.forEach((x) => x.getAnimations().forEach((a) => a.cancel()));
    at = Math.floor(k / size);
    show(at);
    items[k].focus();
    items[k].click();
  });
  show(at);
  set(value);
  const box = bar ? h('div', { class: 'deck-w' }, bar, group) : group;
  box.setValue = set;
  return box;
}
