// 入口：分頁路由與對局流程。
import { ai } from './ai/client.js';
import { gameOf } from './core/games.js';
import { BIOS } from './data/bios.js';
import { $, ask, button, h, icon, put, toast } from './ui/dom.js';
import { DeployScreen } from './ui/deploy.js';
import { galleryPage } from './ui/gallery.js';
import { makeHero } from './ui/hero.js';
import { resetView } from './ui/layout.js';
import { Match } from './ui/match.js';
import { mode, setMode } from './ui/mode.js';
import { overviewPage } from './ui/overview.js';
import { ORDER, openPerson, peoplePage } from './ui/people.js';
import { rewind, score, soundButton } from './ui/music.js';
import { PlayScreen } from './ui/play.js';
import { ReplayScreen } from './ui/replay.js';
import { lastGame, renew, unfinished } from './ui/saved.js';
import { cfgOf, drawSide, newSeed, retired } from './ui/setup.js';
import { SKINS } from './ui/skins.js';
import { SIDE_NAME } from './ui/tell.js';
import { setTitle } from './ui/title.js';
import { pvePage, quickSetup } from './ui/pve.js';
import { pvpPage } from './ui/pvp.js';
import { resultOf, watchPage } from './ui/watch.js';
import { isId } from './net/lobby.js';
import { Online } from './net/online.js';

const NAV = [['overview', '遊戲概覽', 'book'], ['pve', '人機對戰', 'target'], ['pvp', '玩家對戰', 'users'], ['watch', '觀戰模式', 'eye'], ['people', '人物介紹', 'flag'], ['gallery', '美術圖鑑', 'frame']];
const stage = $('#v-match');
const liveLink = $('.live-link');
const pages = {};
let screen = null; // 目前的佈陣、對局或重播畫面
let home = 'pve'; // 對局結束後回到哪一頁
let pending = null; // 前往分頁時附帶的選項

function go(page, opts = null) {
  pending = opts;
  if (location.hash === `#${page}`) route();
  else location.hash = page;
}

/** 換上新的對局畫面；舊的會先收掉。 */
function show(make, back) {
  if (!screen) rewind();
  screen?.destroy();
  if (back) home = back;
  put(stage);
  screen = { destroy() {} }; // 先佔位，讓路由知道對局分頁有內容
  go('match');
  screen = make(stage);
}
function exit(page) {
  screen?.destroy();
  screen = null;
  resetView();
  put(stage);
  go(page || home);
}

const app = {
  go,
  exit,
  show,
  busy: () => !!screen && !screen.done && !!screen.m,

  /** 正在對局時，開新局前先確認。 */
  async free() {
    if (['host', 'join', 'invite'].includes(app.online.phase)) app.online.cancel();
    if (!screen?.m || screen.m.over || screen.side < 0 || screen.dead) return true;
    return ask('放下目前的對局？', '目前這一局還沒結束，開新局會取代它。', '開新局', true);
  },

  /** o.game 是遊戲模式；其餘欄位見 pve.js。 */
  async playPve(o) {
    if (!(await app.free())) return;
    const adviser = o.mode === 'adviser' ? o.adviser : null;
    const foe = BIOS[o.persona].name;
    const prepare = (side, deploy = null, next = o) => show((root) => new DeployScreen(root, {
      game: o.game, side, deploy, adviser, title: adviser ? `與${BIOS[adviser].name}並肩，對上${foe}` : `對上${foe}`,
      onBack: () => exit('pve'),
      onSwap: (mine) => prepare(1 - side, mine, { ...o, side: String(1 - side) }),
      onReady: (mine) => app.fight(o, side, mine, () => app.playPve(next)),
    }), 'pve');
    prepare(drawSide(o.side));
  },

  /** 跳過所有設定與佈陣，用現成的陣形直接開始。 */
  async quick() {
    const o = { ...quickSetup(), game: mode() };
    if (!(await app.free())) return;
    const side = drawSide(o.side);
    const mine = await ai.deploy({ game: o.game, ...(o.mode === 'adviser' ? { persona: o.adviser } : { style: SKINS[o.game].presets(side)[0][1] }), seed: newSeed() });
    await app.fight(o, side, mine, () => app.quick());
    toast(`已用現成的陣形開局。想自己佈陣或改執${SIDE_NAME[1 - side]}，請從「人機對戰」開始`);
  },

  /** 佈陣完成，與 AI 開戰。 */
  async fight(o, side, mine, onAgain) {
    const adviser = o.mode === 'adviser' ? o.adviser : null;
    const seed = newSeed();
    const theirs = await ai.deploy({ game: o.game, persona: o.persona, seed });
    const me = { type: 'human', name: '你' };
    const it = { type: 'ai', name: BIOS[o.persona].name, persona: o.persona, level: o.level };
    app.begin(new Match({
      kind: adviser ? 'adviser' : 'pve', deploys: side ? [theirs, mine] : [mine, theirs], cfg: cfgOf(o.game, o), seats: side ? [it, me] : [me, it], seed,
    }), { side, adviser: adviser && { persona: adviser, level: 'max' }, onAgain }, 'pve');
  },

  /** 開始（或繼續）一場本機對局。 */
  begin(match, o, back) {
    show((root) => new PlayScreen(root, match, { onExit: () => exit(), ...o }), back);
    screen.start();
  },

  async resume() {
    const cur = unfinished(mode());
    if (!cur || !(await app.free())) return;
    try {
      const rec = renew(cur.rec);
      const m = Match.fromRecord(rec);
      m.seek(m.script.length);
      app.begin(m, { side: cur.side, adviser: cur.adviser }, cur.rec.kind === 'hotseat' ? 'pvp' : 'pve');
      const old = retired(rec.cfg);
      if (old.length) toast(`這一局會照開局時的規則下完：${old.join('、')}`);
    } catch (e) {
      console.error(e);
      toast('這份存檔無法讀取');
    }
  },

  async playHotseat(o) {
    if (!(await app.free())) return;
    const step = (side, first) => show((root) => new DeployScreen(root, {
      game: o.game, side, title: `${side ? o.blue : o.red}佈陣`, ready: side ? '完成佈陣，開始對局' : '完成佈陣，交給藍軍',
      onBack: () => exit('pvp'),
      onReady: (d) => {
        if (!side) { app.handover(o.blue, () => step(1, d)); return; }
        app.begin(new Match({ kind: 'hotseat', deploys: [first, d], cfg: cfgOf(o.game, o), seats: [{ type: 'human', name: o.red }, { type: 'human', name: o.blue }] }), { side: 0, onAgain: () => app.playHotseat(o) }, 'pvp');
      },
    }), 'pvp');
    step(0);
  },

  /** 佈陣交接時遮住畫面。 */
  handover(name, next) {
    show((root) => {
      const el = h('div', { class: 'veil s1', style: { position: 'relative', 'min-height': '70dvh', 'border-radius': 0 } },
        h('h2', { text: `請把裝置交給${name}` }), h('p', { text: '紅軍已經佈陣完成。按下按鈕後，畫面會顯示藍軍的陣形。' }), button(`我是${name}，開始佈陣`, next, 'main big'));
      put(root, el);
      return { destroy: () => el.remove() };
    });
  },

  async playExhibit(o) {
    if (!(await app.free())) return;
    const seed = newSeed();
    const deploys = await Promise.all([o.a, o.b].map((persona, k) => ai.deploy({ game: o.game, persona, seed: seed + k })));
    app.begin(new Match({
      kind: 'exhibit', deploys, cfg: cfgOf(o.game, o), seed, seats: [o.a, o.b].map((id) => ({ type: 'ai', name: BIOS[id].name, persona: id, level: 'max' })),
    }), { side: -1, view: 'all', onAgain: () => app.playExhibit(o) }, 'watch');
  },

  async playRecord(r) {
    if (!(await app.free())) return;
    try {
      const m = Match.fromRecord(r, 'replay');
      show((root) => new ReplayScreen(root, m, { onExit: () => exit(), result: resultOf(r) }), 'watch');
      screen.start();
    } catch (e) {
      console.error(e);
      toast('這份棋譜無法讀取');
      exit('watch');
    }
  },
};
app.online = new Online(app);

const make = {
  overview: (root) => overviewPage(root, go, makeHero(app)),
  pve: (root) => pvePage(root, app),
  pvp: (root) => pvpPage(root, app),
  watch: (root) => watchPage(root, app),
  people: (root) => peoplePage(root, go),
  gallery: (root) => galleryPage(root),
  match: () => null,
};

function route() {
  const [key, sub] = location.hash.slice(1).split('-');
  const page = key in make ? key : 'overview';
  if (page === 'match' && !screen) {
    // 對局中重新整理：回到能夠繼續那一局的分頁
    const cur = lastGame();
    app.online.back = true;
    if (app.online.saved()) location.replace('#pvp');
    else if (cur) {
      setMode(gameOf(cur.rec.cfg).key);
      location.replace(cur.rec.kind === 'hotseat' ? '#pvp' : '#pve');
    } else location.replace('#overview');
    return;
  }
  const root = $(`#v-${page}`);
  if (!(page in pages)) pages[page] = make[page](root) || {};
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v === root));
  document.querySelectorAll('.nav a').forEach((a) => (a.hash === `#${page}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.body.classList.toggle('playing', page === 'match');
  const tab = $('.nav [aria-current]');
  if (tab) tab.parentNode.scrollLeft = tab.offsetLeft - 60; // 分頁列放不下時，讓目前這一頁露出來
  score({ match: 'battle', gallery: 'gallery', people: 'people' }[page] || 'home');
  liveLink.hidden = page === 'match' || !screen;
  const opts = pending;
  pending = null;
  pages[page].enter?.(page === 'pvp' && isId(sub) ? { invite: sub } : opts);
  if (page === 'overview' && sub) pages.overview.show?.(sub, true);
  else scrollTo(0, 0);
  if (page === 'people' && ORDER.includes(sub)) openPerson(sub, go);
  if (page === 'gallery' && sub) pages.gallery.show(sub);
  setTitle(page === 'overview' || page === 'match' ? '聯合軍棋' : `${NAV.find((x) => x[0] === page)[1]}｜聯合軍棋`);
}

liveLink.after(soundButton());
put($('.nav'), NAV.map(([k, name, ic]) => h('a', { href: `#${k}` }, icon(ic, 22), name)));
addEventListener('hashchange', route);
route();
document.body.dataset.up = ''; // 告訴 index.html：已經順利啟動
