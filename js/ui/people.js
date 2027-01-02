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
  const bars = total < 2 ? [] : ['上方', '下方'].map((where) => {
    const prev = button('上一頁', () => turn(leaf - 1, bar), 'album-prev', 'back2');
    const next = button('下一頁', () => turn(leaf + 1, bar), 'album-next', 'next2');
    const nums = Array.from({ length: total }, (_, n) => h('button', { type: 'button', class: 'album-n num', 'aria-label': `第 ${n + 1} 頁`, text: n + 1, onclick: () => turn(n, bar) }));
    const bar = h('nav', { class: 'album-bar', 'aria-label': `人物翻頁（${where}）` }, prev, h('span', { class: 'album-ns' }, nums), next);
    bar.paint = () => {
      prev.disabled = leaf === 0;
      next.disabled = leaf === total - 1;
      if (bar.foot && !busy) bar.hidden = ORDER.length - leaf * PER_PAGE <= 3; // 這一頁很短時，上方的按鍵就在眼前
      nums.forEach((x, n) => (n === leaf ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
    };
    bar.now = () => nums[leaf];
    bar.foot = where === '下方';
    bar.paint();
    return bar;
  });

  /** 像翻書一樣，舊的一頁沿書脊掀走，新的一頁再攤平。 */
  async function turn(n, bar) {
    if (busy || n === leaf || n < 0 || n >= total) return;
    busy = true;
    const dir = n > leaf ? 1 : -1;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fresh = sheet(n);
    const ready = Promise.race([Promise.allSettled([...fresh.querySelectorAll('img')].map((x) => x.decode())), new Promise((ok) => { setTimeout(ok, 500); })]);
    leaf = n;
    bars.forEach((b) => b.paint());
    // 螢幕外的卡片不必跟著轉：以目前看得到的高度為軸心，長頁面也不會歪斜
    const swing = async (el, from, to, easing) => {
      const r = el.getBoundingClientRect();
      const mid = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2 - r.top;
      book.style.perspectiveOrigin = `50% ${mid}px`;
      el.style.transformOrigin = `${dir > 0 ? 0 : 100}% ${mid}px`;
      if (!still) await el.animate([from, to], { duration: 260, easing, fill: 'both' }).finished.catch(() => {});
    };
    const flat = { transform: 'rotateY(0deg)', opacity: 1 };
    const up = { transform: `rotateY(${dir * -82}deg)`, opacity: 0 };
    await swing(list, flat, up, 'cubic-bezier(.5, 0, .9, .5)');
    await ready;
    const held = bar.contains(document.activeElement) || document.activeElement === document.body;
    list.replaceWith(fresh);
    list = fresh;
    busy = false;
    bars.forEach((b) => b.paint());
    busy = true;
    if (bars[0].getBoundingClientRect().top < 60) bars[0].scrollIntoView({ block: 'start' });
    if (held) (bar.hidden ? bars[0] : bar).now().focus({ preventScroll: true });
    await swing(fresh, { transform: `rotateY(${dir * 60}deg)`, opacity: 0 }, flat, 'cubic-bezier(.1, .6, .3, 1)');
    fresh.getAnimations().forEach((a) => a.cancel());
    busy = false;
  }

  put(root, h('div', { class: 'wrap page-h' }, h('h1', { text: '人物介紹' }), modeSwitch()), h('div', { class: 'wrap page' },
    h('p', { class: 'lead', text: '十八位人物既是對手，也可以當你的幕僚。每一位都有五個心智模型，會真正影響棋子怎麼走。點開人物，可以閱讀歷史簡介，以及這些想法在棋盤上的樣子；兩種模式的下法各不相同。' }),
    bars[0], book, bars[1]));
}

/** 選人用的小格子。 */
export function picker(name, value, onchange, exclude = []) {
  const box = h('div', { class: 'picker', role: 'radiogroup', 'aria-label': name });
  const items = ORDER.filter((id) => !exclude.includes(id)).map((id) => h('button', {
    type: 'button', role: 'radio', class: 'who', data: { id }, onclick: () => { set(id); onchange(id); },
  }, h('img', { src: `img/people/${id}.webp`, alt: '', width: 96, height: 96, loading: 'lazy' }), h('span', { text: BIOS[id].name })));
  const set = (v) => items.forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.id === v));
    b.tabIndex = b.dataset.id === v ? 0 : -1;
  });
  box.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const nx = items[(items.indexOf(document.activeElement) + d + items.length) % items.length];
    nx.focus();
    nx.click();
  });
  set(value);
  items.forEach((x) => box.append(x));
  box.setValue = set;
  return box;
}
