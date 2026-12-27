// 線上對戰面板與觀戰清單的畫面。
import { LENGTHS, SIDES, TURNS, option, remember, remembered } from '../ui/setup.js';
import { button, h, icon, put } from '../ui/dom.js';
import { cleanName, inClaude, lobby } from './lobby.js';
import { copyInvite, inviteUrl, sideWord } from './online.js';

const DOORS = {
  open: ['任何人', '房間會出現在大廳，誰都可以加入；你也可以把連結傳給朋友。'],
  link: ['有連結的人', '不會出現在大廳，只有拿到連結的人能加入或觀戰。'],
};
const valid = { turn: (v) => v in TURNS, length: (v) => v in LENGTHS, side: (v) => v in SIDES, nick: (v) => typeof v === 'string', door: (v) => v in DOORS };
const NO_CLAUDE = '目前的開啟方式無法連線。線上對戰需要登入 Claude 帳號，並由頁面擁有者用「分享」邀請加入；用公開連結瀏覽、未登入，或把檔案下載到本機開啟時都不能連線，可以改玩同機對戰。';
const NO_CRYPTO = '目前的開啟方式無法連線。線上對戰需要用 https 開頭的網址打開，可以改玩同機對戰。';
const SLOW = '還沒連上線，正在繼續嘗試。公司、學校或公共 Wi-Fi 有時會擋住這類連線，可以改用手機網路，或先玩同機對戰。';

/** 還不能進大廳時的說明；已經連上時回傳 null。 */
function notice() {
  const { state } = lobby;
  if (state === 'on') return null;
  if (state === 'off' || (state === 'slow' && inClaude())) return h('p', { class: 'note', text: inClaude() ? NO_CLAUDE : NO_CRYPTO });
  if (state === 'slow') return h('p', { class: 'note', text: SLOW });
  return h('p', { class: 'thinking' }, h('i'), '正在連線到大廳');
}
const terms = (r) => `${TURNS[r.turn][0]}，${LENGTHS[r.length][0]}，${sideWord(r.side)}`;
const waiting = (text) => h('p', { class: 'thinking' }, h('i'), text);

/** 平台的分享按鈕；不支援時整個標籤會維持隱藏。 */
const shareButton = () => inClaude() && h('claude-share', { hidden: true }, h('button', { type: 'button', class: 'btn small' }, icon('link'), h('span', { text: '邀請朋友加入這個頁面' })));

/** 邀請連結：手機可以直接叫出分享選單，電腦則複製。 */
function inviteBox(id) {
  const url = inviteUrl(id);
  const field = h('input', { type: 'text', readonly: true, value: url, 'aria-label': '邀請連結', onfocus: () => field.select() });
  return h('div', { class: 'invite' }, field, h('div', { class: 'row tight' },
    button('複製連結', async () => { if (!(await copyInvite(id))) field.focus(); }, 'main', 'copy'),
    navigator.share && button('分享給朋友', () => navigator.share({ title: '聯合軍棋', text: '來下一局聯合軍棋，點開連結就能入座。', url }).catch(() => {}), '', 'send')));
}

export function lobbyPanel(app) {
  const o = remembered('online-setup', { nick: '', turn: 'joint', length: 'full', side: 'any', door: 'open' }, valid);
  const body = h('div', { class: 'lobby' });
  const el = h('section', { class: 'panel' }, h('h2', { text: '線上對戰' }), body);
  const { online } = app;
  const nick = h('input', { type: 'text', maxlength: 12, value: o.nick, placeholder: '對手會看到這個名字', autocomplete: 'nickname', oninput: () => { o.nick = nick.value; } });
  const nickField = h('label', null, h('span', { class: 'field-l', text: '你的暱稱' }), nick);
  const name = () => {
    o.nick = cleanName(nick.value);
    if (!nick.value.trim()) o.nick = `玩家${Math.floor(Math.random() * 90 + 10)}`;
    nick.value = o.nick;
    remember('online-setup', o);
    return o.nick;
  };
  // 房間設定平常收起來，只顯示目前的選擇，「開房間」才不會被擠到畫面外
  const chosen = h('span', { class: 'muted' });
  const pick = (label, table, key) => option(label, table, o[key], (v) => { o[key] = v; sum(); });
  const sum = () => { chosen.textContent = [!inClaude() && `${DOORS[o.door][0]}可加入`, SIDES[o.side][0], TURNS[o.turn][0], LENGTHS[o.length][0]].filter(Boolean).join('、'); };
  const setup = h('details', { class: 'more' }, h('summary', null, h('span', { text: '房間設定' }), chosen),
    h('div', { class: 'stack' }, !inClaude() && pick('誰可以加入', DOORS, 'door'), pick('你的陣營', SIDES, 'side'), pick('回合制度', TURNS, 'turn'), pick('對局長度', LENGTHS, 'length')));
  sum();
  const list = h('div', { 'aria-live': 'polite' });
  const signal = h('span');
  const openBtn = button('開房間', async () => {
    if (!(await app.free())) return;
    await online.host({ nick: name(), turn: o.turn, length: o.length, side: o.side, priv: !inClaude() && o.door === 'link' });
    el.scrollIntoView({ block: 'start' }); // 表單收起後畫面會變短，把等待訊息帶回視線內
  }, 'main big', 'door');
  let shape = '';
  let invite = null; // 網址帶來的邀請
  let since = 0;

  function rooms() {
    const all = lobby.rooms();
    put(list, h('h3', { text: '等待對手的房間' }),
      all.length ? h('ul', { class: 'list' }, all.map((r) => h('li', null,
        h('div', null, h('strong', { text: `${r.name}的房間${r.mine ? '（你的另一個分頁）' : ''}` }), h('p', { class: 'small muted', text: terms(r) })),
        button('加入', async () => { if (await app.free()) online.join(r, name()); }, 'main small')))) : h('p', { class: 'empty small', text: '目前沒有人在等。開一個房間，對方打開同一個頁面就會在這裡看到你。' }));
  }

  const hostView = () => (inClaude()
    ? [waiting('房間已開啟，等待對手加入'),
      h('p', { class: 'small', text: '請對方打開同一個頁面，進入「玩家對戰」，就會看到你的房間。你可以先到別的分頁逛逛，有人加入時會自動開始佈陣。' }), shareButton()]
    : [waiting('房間已開啟，等待對手加入'), h('p', { text: '把連結傳給朋友，對方點開就能入座。' }), inviteBox(online.id),
      h('p', { class: 'small', text: `${online.want.priv ? '這個房間不會出現在大廳。' : '大廳裡的其他人也看得到這個房間。'}傳完連結後請回到這個頁面，有人入座就會自動開始佈陣。` })]);

  /** 從邀請連結進來的人先看到房主是誰、怎麼下，再決定入座或觀戰。 */
  function inviteView() {
    const { host, info } = online.peek();
    if (info) return [h('h3', { text: `${info.names[0]} 對 ${info.names[1]}` }), h('p', { text: '這個房間已經坐滿，對局正在進行。' }), button('觀戰', () => online.watch(info), 'main big', 'eye')];
    const sitBtn = button('入座', () => online.join({ id: online.id }, name()), 'main big', 'door');
    if (host) return [h('h3', { text: `${host.name}邀請你對戰` }), h('p', { text: terms(host) }), nickField, sitBtn];
    return Date.now() - since < 6000
      ? [waiting('正在尋找房間')]
      : [h('h3', { text: '房主現在不在線上' }), h('p', { text: '對方可能切換到別的畫面了。你可以先入座等候，房主回到遊戲頁面就會自動開始。' }), nickField, sitBtn];
  }

  function joinView() {
    const here = !online.invited || online.peek().host;
    return [waiting(here ? '正在入座' : '已經入座，等待房主回來'), !here && h('p', { class: 'small', text: '請房主回到遊戲頁面，雙方都在線上就會自動開始。' })];
  }

  const home = (saved) => [
    saved && h('div', { class: 'resume' }, h('p', null, h('strong', { text: '有一局線上對戰還在進行　' }), `${saved.info.names[0]} 對 ${saved.info.names[1]}`), button('回到對局', () => online.resume(), 'main'), button('放棄', () => { online.forfeit(saved); }, 'ghost')),
    h('p', { text: '開一個房間，或加入別人的房間。雙方各有兩分鐘佈陣，接著紅軍先手。' }), list, nickField, setup, h('div', { class: 'row' }, openBtn, shareButton()),
    h('p', { class: 'small muted' }, inClaude()
      ? '線上對戰沒有伺服器裁判。雙方的棋子資料會傳到同時開著這個頁面的瀏覽器裡，只是畫面不顯示，適合與信任的朋友對弈。'
      : ['不需要帳號。連線由免費的公共中繼站轉送，內容都經過加密', signal, '這裡沒有伺服器裁判，雙方的棋子資料會傳到同桌與觀戰者的瀏覽器裡，只是畫面不顯示，適合與信任的朋友對弈。'])];

  function paint() {
    if (invite && lobby.state === 'on' && !online.seating) {
      const id = invite;
      invite = null;
      since = Date.now();
      setTimeout(paint, 6100);
      online.invite(id);
      return; // invite() 會再通知一次
    }
    const { phase } = online;
    const box = { host: hostView, join: joinView, invite: inviteView }[phase];
    const saved = !box && !app.busy() ? online.saved() : null;
    let next = [lobby.state, box ? phase : 'free', !!saved].join();
    if (phase === 'invite' || phase === 'join') next += JSON.stringify([online.peek(), Date.now() - since < 6000]);
    if (next !== shape) {
      shape = next;
      const wait = notice();
      if (wait) put(body, wait);
      else if (box) put(body, h('div', { class: 'waitbox' }, box(), button(phase === 'invite' ? '不用了' : '取消', leave, 'ghost')));
      else put(body, home(saved));
    }
    if (lobby.state !== 'on' || box) return;
    rooms();
    if (!inClaude()) signal.textContent = lobby.room?.up ? `，目前連上 ${lobby.room.up} 個。` : '，目前斷線，正在重新連線。';
  }
  function leave() {
    if (location.hash.startsWith('#pvp-')) history.replaceState(null, '', '#pvp');
    online.cancel();
  }
  lobby.onChange(paint);
  online.onChange(paint);
  return {
    el,
    async enter(id = null) {
      lobby.start();
      shape = '';
      if (id && id !== online.id && await app.free()) invite = id;
      paint();
      if (id) el.scrollIntoView({ block: 'start' });
    },
  };
}

/** 觀戰頁的線上對局清單。 */
export function livePanel(app, box) {
  const paint = () => {
    const wait = notice();
    if (wait) {
      put(box, wait);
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
