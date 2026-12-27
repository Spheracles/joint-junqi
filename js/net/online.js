// 線上對局：開房、入座、佈陣、同步行動、逾時判定、斷線重連與觀戰。
import { MAX_VIOLATIONS, TURN_SECONDS } from '../core/rules.js';
import { DeployScreen } from '../ui/deploy.js';
import { button, h, put, toast } from '../ui/dom.js';
import { Match, newId } from '../ui/match.js';
import { LENGTHS } from '../ui/setup.js';
import { SIDE_NAME } from '../ui/tell.js';
import { dropTab, loadTab, saveTab } from '../ui/store.js';
import { cleanInfo, cleanName, lobby } from './lobby.js';
import { Table } from './table.js';

const DEPLOY_SECONDS = 120;
const GRACE = 15000; // 對手仍在線上時，額外等待的網路與動畫時間
const GRACE_GONE = 5000; // 對手已離線時
const KEEP = 3 * 3600 * 1000;
export const QUIPS = ['請多指教', '這一步漂亮', '讓我想一下', '好險', '承讓', '再來一局吧'];
const LINGER = 60000; // 離開後仍保留最後紀錄的時間，讓對手收得到最後一步

export class Online {
  /** @param {object} app 提供 show、exit、begin */
  constructor(app) {
    this.app = app;
    this.phase = 'idle'; // idle｜host｜join｜deploy｜hold｜play｜look｜away
    this.subs = new Set();
    this.id = null; // 目前所在的桌號
    lobby.onChange(() => this.hear());
  }

  onChange(fn) { this.subs.add(fn); }

  set(phase) {
    this.phase = phase;
    this.subs.forEach((fn) => fn());
  }

  saved() {
    const s = loadTab('online');
    return s && Date.now() - s.at < KEEP && cleanInfo(s.info) ? s : null;
  }

  // ── 房間 ──
  enter(id) {
    if (!lobby.room) {
      toast('目前沒有連上大廳，請稍後再試');
      return false;
    }
    clearTimeout(this.fade);
    this.cut = false;
    this.id = id;
    lobby.sit(id);
    return true;
  }

  /** 收起這張桌子。最後的紀錄先留在大廳一會兒，讓對手收得到最後一步。 */
  retire() {
    if (this.id) this.fade = setTimeout(() => lobby.leave(), LINGER);
    this.id = null;
    this.table = null;
    this.match = null;
    this.seat = -1;
    this.screen = null;
    clearTimeout(this.timer);
  }

  /** 大廳有任何變化。 */
  hear() {
    if (!this.id) return;
    if (lobby.state === 'off') {
      if (this.cut) return;
      this.cut = true;
      if (this.table && this.seat >= 0) toast('連線已中斷。重新整理頁面後，可以從「玩家對戰」回到這一局');
      else {
        toast('連線已中斷');
        const watching = this.phase === 'look';
        this.cancel();
        if (watching) this.app.exit('watch');
      }
      return;
    }
    this.read(lobby.desk(this.id));
  }

  // ── 開房與加入 ──
  host({ nick, turn, length, side }) {
    this.retire();
    if (!this.enter(newId().slice(0, 6))) return;
    this.nick = nick;
    this.tok = newId();
    this.want = { turn, length, side };
    lobby.post({ role: 'host', nick, tok: this.tok, turn, length, side: side === 'any' ? 'any' : Number(side) });
    this.set('host');
  }

  join(r, nick) {
    this.retire();
    if (!this.enter(r.id)) return;
    this.nick = nick;
    this.tok = newId();
    lobby.post({ role: 'join', nick, tok: this.tok, at: Date.now() });
    this.set('join');
    this.timer = setTimeout(() => {
      if (this.phase !== 'join') return;
      toast('房主沒有回應，請換一個房間');
      this.cancel();
    }, 14000);
  }

  cancel() {
    this.retire();
    clearTimeout(this.fade);
    lobby.leave();
    this.set('idle');
  }

  /** 房間內任何人的狀態有變化。 */
  read(people) {
    if (this.phase === 'host') {
      const guest = people.filter((p) => p.d.role === 'join' && !p.sameTab && typeof p.d.tok === 'string' && /^[a-z0-9]{6,16}$/.test(p.d.tok)).sort((x, y) => (x.d.at || 0) - (y.d.at || 0))[0];
      if (guest) this.seatGuest(guest.d);
      return;
    }
    if (this.phase === 'join') {
      const info = people.map((p) => cleanInfo(p.d.info)).find((x) => x?.id === this.id);
      if (!info) return;
      const k = info.toks.indexOf(this.tok);
      if (k < 0) {
        toast('這個房間已經有人先入座，可以到觀戰模式觀看');
        this.cancel();
      } else this.sit(info, k);
      return;
    }
    if (!this.table) {
      if (this.phase !== 'look') return;
      const info = people.map((p) => cleanInfo(p.d.info)).find((x) => x?.id === this.id);
      if (!info) return;
      this.table = new Table(info);
    }
    const { table } = this;
    const here = [false, false];
    let changed = false;
    let fans = 0;
    for (const { d, sameTab } of people) {
      const k = table.info.toks.indexOf(d.tok);
      if (k < 0) {
        if (d.role === 'watch') fans++;
        continue;
      }
      here[k] = true;
      if (k !== this.seat || !sameTab) changed = table.read(k, d) || changed;
      if (d.quip && Number.isInteger(d.quip.i) && QUIPS[d.quip.i] && d.quip.t !== table.seats[k].quip) {
        table.seats[k].quip = d.quip.t;
        if (k !== this.seat) this.speak(k, QUIPS[d.quip.i]);
      }
    }
    this.fans = fans;
    table.seats.forEach((s, k) => {
      if (here[k]) s.seen = Date.now();
      s.here = here[k];
    });
    this.paintPeers();
    if ((this.phase === 'deploy' || this.phase === 'hold') && table.seats[1 - this.seat].resign) {
      toast(`${table.info.names[1 - this.seat]}離開了房間`);
      this.quit(true);
      this.app.exit('pvp');
      return;
    }
    if (!changed) return;
    this.keep();
    if (this.phase === 'hold' || this.phase === 'look') this.tryStart();
    else if (this.phase === 'play') this.drain();
  }

  seatGuest(g) {
    const { side } = this.want;
    const me = side === 'any' ? (Math.random() < 0.5 ? 0 : 1) : Number(side);
    const pair = (a, b) => (me ? [b, a] : [a, b]);
    const cfg = { mode: this.want.turn, ...LENGTHS[this.want.length][2] };
    this.sit(cleanInfo({ id: this.id, cfg, names: pair(this.nick, cleanName(g.nick)), toks: pair(this.tok, g.tok) }), me);
  }

  // ── 佈陣 ──
  sit(info, seat) {
    clearTimeout(this.timer);
    this.table = new Table(info);
    this.seat = seat;
    this.table.seats[seat].here = true;
    this.publish();
    this.set('deploy');
    this.app.show((root) => new DeployScreen(root, {
      side: seat, title: `對上${info.names[1 - seat]}`, limit: DEPLOY_SECONDS, ready: '完成佈陣',
      onBack: () => { this.quit(); this.app.exit('pvp'); },
      onReady: (d) => this.deployed(d),
    }), 'pvp');
  }

  async deployed(d) {
    this.table.seats[this.seat].dep = d;
    this.set('hold');
    this.publish();
    this.keep();
    const foe = this.table.info.names[1 - this.seat];
    this.app.show((root) => this.holdScreen(root, `等待${foe}完成佈陣`, `佈陣最多 ${DEPLOY_SECONDS} 秒，對手完成後會自動開始。`), 'pvp');
    this.tryStart();
    // 對手中途關掉頁面時，讓玩家知道可以離開
    const { id } = this.table.info;
    this.timer = setTimeout(() => {
      if (this.phase === 'hold' && this.table?.info.id === id) toast(`${foe}還沒有回應，你可以繼續等，或按「離開」回到大廳`);
    }, (DEPLOY_SECONDS + 20) * 1000);
  }

  holdScreen(root, title, text) {
    const el = h('div', { class: 'veil', style: { position: 'relative', 'min-height': '70dvh', 'border-radius': 0 } },
      h('h2', { text: title }), h('p', { text }), button('離開', () => { this.quit(); this.app.exit(); }, 'main'));
    put(root, el);
    return { destroy: () => el.remove() };
  }

  // ── 對局 ──
  tryStart() {
    if (!this.table?.ready) return;
    const { info, seats } = this.table;
    const watch = this.seat < 0;
    const m = new Match({
      id: info.id, kind: watch ? 'watch' : 'online', deploys: seats.map((s) => s.dep), cfg: info.cfg,
      seats: info.names.map((name, k) => ({ type: k === this.seat ? 'human' : 'remote', name })),
    });
    const seq = this.table.derive();
    if (seq.length) m.seek(seq.length, seq);
    this.match = m;
    this.set('play');
    this.app.begin(m, { side: watch ? -1 : this.seat, view: watch ? 'none' : undefined, link: this, onExit: () => this.app.exit(watch ? 'watch' : 'pvp') }, watch ? 'watch' : 'pvp');
    this.paintPeers();
  }

  /** 對局畫面建立後由 PlayScreen 呼叫。 */
  attach(screen) {
    this.screen = screen;
    this.drain();
  }

  /** 己方剛執行了一道行動，公布出去。 */
  sent(a, side) {
    if (this.feeding || side !== this.seat || a.k === 'resign') return;
    const { m } = this.screen;
    const { ply } = m.log.at(-1);
    this.table.add(side, ply, a, m.S.ply !== ply || !!m.over);
    this.publish();
    this.keep();
  }

  resign() {
    this.table.seats[this.seat].resign = true;
    this.publish();
    this.keep();
  }

  /** 分出勝負：大廳不再列出這一局，本機也不必再保留續局資料。 */
  ended() {
    this.publish();
    this.keep();
  }

  /** 把還沒播放的行動依序播放；若推導結果與畫面不同（例如被判定逾時），直接重建局面。 */
  async drain() {
    const sc = this.screen;
    if (this.draining || !sc || sc.busy) {
      this.again = true; // tick 會在動畫結束後再試
      return;
    }
    if (sc.dead || sc.m.over) return;
    this.draining = true;
    const { m } = sc;
    const key = (a) => JSON.stringify([a.k, a.p, a.to, a.tg, a.tg2, a.q, a.ret, a.side]);
    let moved = false;
    do {
      this.again = false;
      const seq = this.table.derive();
      const same = m.log.every((e, i) => seq[i] && key(seq[i]) === key(e.a));
      if (!same && seq.length < m.log.length && m.log.slice(0, seq.length).every((e, i) => key(seq[i]) === key(e.a))) break; // 只是對手的資料還沒追上
      if (!same) {
        m.seek(seq.length, seq);
        sc.trail = [];
        sc.refresh();
        toast('網路延遲，已依雙方紀錄重新整理局面');
        moved = true;
        break;
      }
      while (m.log.length < seq.length && !sc.dead && !sc.busy) {
        this.feeding = true;
        const ok = await sc.enact(seq[m.log.length]);
        this.feeding = false;
        if (!ok) break;
        moved = true;
        if (this.again) break;
      }
    } while (this.again && !sc.dead && !sc.busy);
    this.draining = false;
    if (sc.dead) return;
    if (moved) {
      this.publish();
      this.keep();
      sc.loop();
    }
  }

  /** 每 0.2 秒檢查一次：對手是否逾時、是否離線。 */
  tick() {
    const { screen: sc, table } = this;
    if (!sc || !table || this.seat < 0) return;
    if (this.again && !this.draining && !sc.busy) this.drain();
    const { m } = sc;
    const foe = 1 - this.seat;
    // 自己斷線時不判定對手逾時；重新連上後也先給對手補送行動的時間
    if (!lobby.linked || m.over || m.S.side !== foe || m.clockAt === null || sc.busy || this.draining) return;
    const over = Date.now() - Math.max(m.clockAt + TURN_SECONDS * 1000, lobby.since);
    if (over > (table.seats[foe].here ? GRACE : GRACE_GONE)) {
      const { ply } = m.S;
      table.seats[this.seat].claims[ply] = m.log.filter((e) => e.ply === ply).length;
      toast(`${table.info.names[foe]}逾時，由系統判定（兩次違規即失格）`);
      this.publish();
      this.keep();
      this.drain();
    }
  }

  // ── 公布、保存 ──
  publish(extra = {}) {
    if (!this.id || !this.table || this.seat < 0) return;
    const m = this.match;
    lobby.post({
      role: 'play', nick: null, at: null, turn: null, length: null, side: null, tok: this.tok, info: this.table.info,
      ply: m ? m.S.ply : 0, done: m?.over ? 1 : null, ...this.table.write(this.seat), ...extra,
    });
  }

  keep() {
    if (this.seat < 0 || !this.table) return;
    if (this.match?.over) {
      dropTab('online');
      return;
    }
    saveTab('online', { at: Date.now(), info: this.table.info, seat: this.seat, tok: this.tok, nick: this.nick, both: [this.table.write(0), this.table.write(1)] });
  }

  /** 重新整理頁面或離開後，回到同一局。 */
  resume() {
    const s = this.saved();
    if (!s || !lobby.room) return;
    if (this.table?.info.id !== s.info.id) {
      this.retire();
      if (!this.enter(s.info.id)) return;
      this.nick = cleanName(s.nick);
      this.tok = s.tok;
      this.table = new Table(cleanInfo(s.info));
      this.seat = s.seat;
      s.both.forEach((w, k) => this.table.read(k, w));
    }
    this.publish();
    this.hear();
    if (!this.table.seats[this.seat].dep) this.sit(this.table.info, this.seat);
    else if (this.table.ready) this.tryStart();
    else this.deployed(this.table.seats[this.seat].dep);
  }

  /** 在大廳直接放棄上一局：先回到房間公布認輸，再離開。 */
  forfeit(s) {
    if (this.table?.info.id !== s.info.id) {
      this.retire();
      if (this.enter(s.info.id)) {
        this.nick = cleanName(s.nick);
        this.tok = s.tok;
        this.table = new Table(cleanInfo(s.info));
        this.seat = s.seat;
        s.both.forEach((w, k) => this.table.read(k, w));
      }
    }
    this.quit();
  }

  watch(g) {
    this.retire();
    if (!this.enter(g.id)) return;
    this.set('look');
    lobby.post({ role: 'watch' });
    this.app.show((root) => this.holdScreen(root, `${g.names[0]} 對 ${g.names[1]}`, '正在取得棋局。雙方佈陣完成後就會開始轉播。'), 'watch');
    this.hear();
  }

  /** 對局畫面收掉時呼叫；未下完的對局保留在房間裡，可以再回來。 */
  close() {
    this.keep();
    this.screen = null;
    if (this.seat < 0 || this.match?.over) this.quit(true);
    else this.set('away');
  }

  /** 徹底離開這張桌子。 */
  quit(quiet = false) {
    if (this.seat >= 0) {
      if (!quiet && this.table && !this.match?.over) {
        this.table.seats[this.seat].resign = true;
        this.publish();
      }
      dropTab('online');
    }
    this.retire();
    this.set('idle');
  }

  // ── 對手狀態與短語 ──
  speak(k, text) { const seat = this.match?.seats[k]; if (seat?.say) seat.say.textContent = `「${text}」`; }

  quip(i) { this.publish({ quip: { i, t: Date.now() } }); }

  paintPeers() {
    const { box, table } = this;
    if (!box || !table) return;
    const rows = this.seat < 0 ? [0, 1] : [1 - this.seat];
    put(box, !lobby.linked && h('p', { class: 'net off', text: '你目前離線，正在重新連線' }), rows.map((k) => h('p', { class: `net${table.seats[k].here ? '' : ' off'}`, text: `${table.info.names[k]}${table.seats[k].here ? '在線上' : '離線中，逾時會照常判定'}` })), this.fans > 0 && h('p', { class: 'small muted', text: `${this.fans} 人正在觀戰` }));
  }

  /** 對局側欄裡的連線資訊。 */
  panel() {
    this.box = h('div', { 'aria-live': 'polite' });
    const el = h('div', { class: 'state' }, this.box,
      this.seat >= 0 && h('div', { class: 'quips', role: 'group', 'aria-label': '向對手說' }, QUIPS.map((q, i) => button(q, () => { this.quip(i); toast(`已送出「${q}」`); }, 'small'))),
      h('p', { class: 'small muted', text: this.seat < 0 ? '觀戰期間雙方都是蓋牌，對局結束後亮明。' : `對手逾時 ${GRACE / 1000} 秒仍沒有動作，系統會自動判定；違規 ${MAX_VIOLATIONS} 次即失格。` }));
    this.paintPeers();
    return el;
  }
}
export const sideWord = (s) => (s === 'any' ? '先後手抽籤' : `房主執${SIDE_NAME[s]}`);
