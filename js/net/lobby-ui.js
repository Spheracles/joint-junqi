// 線上對戰面板與觀戰清單的畫面。
import { LENGTHS, SIDES, TURNS, option, remember, remembered } from '../ui/setup.js';
import { button, h, icon, put } from '../ui/dom.js';
import { cleanName, lobby } from './lobby.js';
import { sideWord } from './online.js';

const valid = { turn: (v) => v in TURNS, length: (v) => v in LENGTHS, side: (v) => v in SIDES, nick: (v) => typeof v === 'string' };
const NO_ROOM = !window.claude?.use ? '線上對戰正在改成不必登入就能玩的版本，很快就會開放。現在可以先玩同機對戰。' : '目前的開啟方式無法連線。線上對戰需要登入 Claude 帳號，並由頁面擁有者用「分享」邀請加入；用公開連結瀏覽、未登入，或把檔案下載到本機開啟時都不能連線，可以改玩同機對戰。';

/** 平台的分享按鈕；不支援時整個標籤會維持隱藏。 */
const shareButton = () => {
  const tag = h('claude-share', { hidden: true }, h('button', { type: 'button', class: 'btn small' }, icon('link'), h('span', { text: '邀請朋友加入這個頁面' })));
  return tag;
};

export function lobbyPanel(app) {
  const o = remembered('online-setup', { nick: '', turn: 'joint', length: 'full', side: 'any' }, valid);
  const body = h('div', { class: 'lobby' });
  const el = h('section', { class: 'panel' }, h('h2', { text: '線上對戰' }), body);
  const { online } = app;
  const nick = h('input', { type: 'text', maxlength: 12, value: o.nick, placeholder: '對手會看到這個名字', autocomplete: 'nickname', oninput: () => { o.nick = nick.value; } });
  const name = () => {
    o.nick = cleanName(nick.value);
    if (!nick.value.trim()) o.nick = `玩家${Math.floor(Math.random() * 90 + 10)}`;
    nick.value = o.nick;
    remember('online-setup', o);
    return o.nick;
  };
  const form = h('div', { class: 'stack' },
    h('label', null, h('span', { class: 'field-l', text: '你的暱稱' }), nick),
    option('你的陣營', SIDES, o.side, (v) => { o.side = v; }), option('回合制度', TURNS, o.turn, (v) => { o.turn = v; }), option('對局長度', LENGTHS, o.length, (v) => { o.length = v; }));
  const list = h('div', { 'aria-live': 'polite' });
  const openBtn = button('開房間', async () => {
    if (!(await app.free())) return;
    online.host({ nick: name(), turn: o.turn, length: o.length, side: o.side });
    el.scrollIntoView({ block: 'start' }); // 表單收起後畫面會變短，把等待訊息帶回視線內
  }, 'main big', 'door');
  let shape = '';

  function rooms() {
    const all = lobby.rooms();
    put(list, h('h3', { text: '等待對手的房間' }),
      all.length ? h('ul', { class: 'list' }, all.map((r) => h('li', null,
        h('div', null, h('strong', { text: `${r.name}的房間${r.mine ? '（你的另一個分頁）' : ''}` }), h('p', { class: 'small muted', text: `${TURNS[r.turn][0]}，${LENGTHS[r.length][0]}，${sideWord(r.side)}` })),
        button('加入', async () => { if (await app.free()) online.join(r, name()); }, 'main small')))) : h('p', { class: 'empty small', text: '目前沒有人在等。開一個房間，對方打開同一個頁面就會在這裡看到你。' }));
  }

  function paint() {
    const { state } = lobby;
    const { phase } = online;
    const saved = online.saved();
    const next = [state, phase === 'host' || phase === 'join' ? phase : 'free', !!saved && !app.busy()].join();
    if (next !== shape) {
      shape = next;
      if (state === 'off') put(body, h('p', { class: 'note', text: NO_ROOM }));
      else if (state !== 'on') put(body, h('p', { class: 'thinking' }, h('i'), '正在連線到大廳'));
      else if (phase === 'host') {
        put(body, h('div', { class: 'waitbox' }, h('p', { class: 'thinking' }, h('i'), '房間已開啟，等待對手加入'),
          h('p', { class: 'small', text: '請對方打開同一個頁面，進入「玩家對戰」，就會看到你的房間。你可以先到別的分頁逛逛，有人加入時會自動開始佈陣。' }), shareButton(), button('取消', () => online.cancel(), 'ghost')));
      } else if (phase === 'join') put(body, h('div', { class: 'waitbox' }, h('p', { class: 'thinking' }, h('i'), '正在入座'), button('取消', () => online.cancel(), 'ghost')));
      else {
        put(body,
          saved && !app.busy() && h('div', { class: 'resume' }, h('p', null, h('strong', { text: '有一局線上對戰還在進行　' }), `${saved.info.names[0]} 對 ${saved.info.names[1]}`), button('回到對局', () => online.resume(), 'main'), button('放棄', () => { online.forfeit(saved); }, 'ghost')),
          h('p', { text: '開一個房間，或加入別人的房間。雙方各有兩分鐘佈陣，接著紅軍先手。' }), list, form, h('div', { class: 'row' }, openBtn, shareButton()),
          h('p', { class: 'small muted', text: '線上對戰沒有伺服器裁判。雙方的棋子資料會傳到同時開著這個頁面的瀏覽器裡，只是畫面不顯示，適合與信任的朋友對弈。' }));
      }
    }
    if (state === 'on' && phase !== 'host' && phase !== 'join') rooms();
  }
  lobby.onChange(paint);
  online.onChange(paint);
  return { el, enter() { lobby.start(); shape = ''; paint(); } };
}

/** 觀戰頁的線上對局清單。 */
export function livePanel(app, box) {
  const paint = () => {
    if (lobby.state === 'off') {
      put(box, h('p', { class: 'empty small', text: NO_ROOM }));
      return;
    }
    if (lobby.state !== 'on') {
      put(box, h('p', { class: 'thinking' }, h('i'), '正在連線到大廳'));
      return;
    }
    const all = lobby.games();
    put(box, all.length ? h('ul', { class: 'list' }, all.map((g) => h('li', null,
      h('div', null, h('strong', { text: `${g.names[0]} 對 ${g.names[1]}` }), h('p', { class: 'small muted', text: `${TURNS[g.turn][0]}，${g.ply ? `第 ${(g.ply >> 1) + 1} 回合` : '佈陣中'}` })),
      button('觀戰', async () => { if (await app.free()) app.online.watch(g); }, 'main small', 'eye')))) : h('p', { class: 'empty small', text: '目前沒有線上對局。有人開始對戰時，會自動出現在這裡。' }));
  };
  lobby.onChange(paint);
  return { enter() { lobby.start(); paint(); } };
}
