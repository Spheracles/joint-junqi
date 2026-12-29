// 對局畫面：同一個畫面服務人機、幕僚、同機、連線、觀戰與示範對局。
// 陸軍棋與陸海空全域也共用這一個畫面：規則取自 match.game，畫面上不同的地方取自 skins.js。

import { ai } from '../ai/client.js';
import { voiceOf } from '../data/words.js';
import { BoardView, flipButton } from './board-view.js';
import { lookButton } from './look.js';
import { resetView, splitBar, turnView, wayOf } from './layout.js';
import { OrderPad } from './orders.js';
import { Odds, warm } from './odds.js';
import { Adviser } from './adviser.js';
import { SIDE_NAME, tell, verdictText } from './tell.js';
import { ask, button, choice, dialog, h, icon, put, s, toast, wait } from './dom.js';
import { roundsOf } from './match.js';
import { Pods } from './pods.js';
import { Desk } from './desk.js';
import { honorCard, partingCard } from './honor.js';
import { skinOf } from './skins.js';
import { dropGame, keepGame } from './saved.js';
import { addRecord } from './store.js';
import { soundButton } from './music.js';
import * as sound from './sound.js';

const any = (list) => list[Math.floor(Math.random() * list.length)];

export class PlayScreen {
  /**
   * @param {HTMLElement} root
   * @param {Match} match
   * @param {object} o
   * @param {0|1|-1} o.side 玩家所在的一方；−1 為旁觀
   * @param {object} [o.adviser] {persona, level}
   * @param {'all'|'none'|0|1} [o.view] 旁觀時的視角
   * @param {object} [o.link] 連線對局的通道
   * @param {(next?:string) => void} o.onExit
   * @param {() => void} [o.onAgain]
   */
  constructor(root, match, o) {
    this.root = root;
    this.m = match;
    this.skin = skinOf(match.cfg);
    this.o = o;
    this.kind = match.kind;
    this.local = ['pve', 'adviser', 'hotseat'].includes(match.kind); // 中途離開後可以接著下的對局
    this.hot = match.kind === 'hotseat';
    this.exhibit = match.kind === 'exhibit' || match.kind === 'replay'; // 全程旁觀，附播放控制
    this.side = this.hot ? 0 : o.side;
    this.eye = o.view ?? (this.side >= 0 ? this.side : 'none');
    this.odds = new Odds(match.cfg);
    this.busy = false;
    this.paused = false;
    this.speed = 1;
    this.trail = [];
    this.lines = [];
    this.dead = false;
    this.vv = match.view(this.hot ? this.side : this.eye);
    warm(match.cfg);
    this.build();
    this.pad = new OrderPad(this);
    this.pad.acts = [];
    if (o.adviser) {
      this.adviser = new Adviser(this, o.adviser);
      match.staff = o.adviser.persona;
    }
    match.seats.forEach((seat, k) => {
      if (seat.type !== 'ai') return;
      seat.key = `ai-${match.id}-${k}`;
      ai.open({ key: seat.key, game: match.game.key, persona: seat.persona, seed: match.seed + k * 13 + 1, level: seat.level || 'max' }).catch(() => {});
    });
    this.tabs();
    this.refresh();
    this.timer = setInterval(() => this.tick(), 200);
  }

  // ── 版面 ──
  build() {
    const { m, skin } = this;
    this.board = new BoardView({ game: m.game.key, onTap: (c, small) => this.pad.tap(c, small), way: this.way, label: '棋盤。用方向鍵移動游標，Enter 選取。' });
    this.ctx = h('div', { class: 'ctx' });
    this.roundText = h('span', { class: 'round num' });
    this.arc = s('circle', { class: 'arc', cx: 32, cy: 32, r: 28, pathLength: 100 });
    this.secs = h('b', { class: 'num' });
    this.clock = h('div', { class: 'clock', role: 'timer', 'aria-label': '本回合剩餘時間' },
      s('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, s('circle', { cx: 32, cy: 32, r: 28 }), this.arc), this.secs);
    this.turnText = h('h3', { class: 'turn-t', 'aria-live': 'polite' });
    this.chips = h('div', { class: 'chips' });
    this.pips = h('p', { class: 'pips' });
    this.endBtn = skin.passes && button('結束回合', () => this.endTurn(), 'main');
    // 沒有「結束回合」按鈕時，違規次數就放在同一排，省下一列高度
    this.turnCard = h('div', { class: 'turn' }, this.clock,
      h('div', { class: 'turn-m' }, this.turnText, this.chips, !this.endBtn && this.pips), this.endBtn, this.endBtn && this.pips);
    this.tabBar = h('div', { class: 'tabs', role: 'tablist' });
    this.tabBody = h('div', { class: 'tab-b' });
    const quit = h('button', { type: 'button', class: 'iconbtn', 'aria-label': '離開對局', onclick: () => this.leave() }, icon('door'));
    const help = h('button', { type: 'button', class: 'iconbtn', 'aria-label': '規則速查', onclick: () => this.help() }, icon('book'));
    this.flagBtn = this.side >= 0 && h('button', { type: 'button', class: 'iconbtn', 'aria-label': '認輸', onclick: () => this.resign() }, icon('flag'));
    this.bar = h('div', { class: 'play-h' }, quit, this.roundText, h('span', { class: 'grow' }),
      flipButton(this.board, () => { turnView(); this.face(); }), lookButton(), this.board.toggleButton(), help, soundButton(), this.flagBtn);
    this.el = h('div', { class: `play k-${this.kind} g-${m.game.key}${skin.ROOMY ? ' roomy' : ''}`, style: { '--wide': 1 / this.board.B.tall } });
    this.pods = new Pods(this);
    const arena = h('div', { class: 'arena' }, this.pods.up, h('div', { class: 'play-board' }, this.board.el));
    const side = h('aside', { class: 'play-side' }, !skin.ROOMY && [this.exhibit && this.controls(), this.turnCard, this.ctx, this.tabBar, this.tabBody]);
    const split = splitBar(this.el, this.board);
    put(this.el, h('div', { class: 'play-l' }, this.bar, arena, split), side);
    this.talk = this.o.link?.chat();
    if (skin.ROOMY) this.desk = new Desk(this, arena, side);
    this.pods.mount(arena, side);
    this.pods.place(this.way);
    put(this.root, this.el);
    split.start();
  }

  /** 棋盤方向：自己在下；旁觀時跟著視角，沒有指定就由紅軍在下。玩家隨時可以對調。 */
  get way() { return wayOf(this.side >= 0 ? this.side : this.eye); }

  /** 讓棋盤與兩旁的人物轉到目前的方向。 */
  face() {
    this.board.orient(this.way);
    this.pods.place(this.way);
  }

  /** 示範對局的播放控制。 */
  controls() {
    this.playBtn = button('暫停', () => this.toggle(), 'small', 'pause');
    return h('div', { class: 'ctl' },
      h('div', { class: 'row tight' }, this.playBtn,
        button('走一步', () => { this.paused = true; this.once = true; this.paintPlay(); }, 'small', 'step'),
        choice('播放速度', [['1', '1×'], ['2', '2×'], ['5', '5×']], '1', (v) => { this.speed = Number(v); this.board.speed = this.speed; })),
      choice('視角', [['all', '全知'], ['none', '雙方蓋牌'], ['0', '紅軍視角'], ['1', '藍軍視角']], String(this.eye), (v) => {
        this.look(v);
      }));
  }

  /** 旁觀時換視角；選了某一軍，就由那一軍在下。 */
  look(v) {
    this.eye = v === '0' || v === '1' ? Number(v) : v;
    resetView();
    this.refresh();
  }

  toggle() {
    this.paused = !this.paused;
    this.paintPlay();
  }

  paintPlay() { put(this.playBtn, icon(this.paused ? 'play' : 'pause'), h('span', { text: this.paused ? '播放' : '暫停' })); }

  tabs() {
    if (this.desk) { // 沒有分頁：幕僚的建議直接列出，其餘在彈出視窗裡
      if (this.adviser) put(this.tabBody, this.adviser.el);
      return;
    }
    const list = [];
    if (this.adviser) list.push(['adv', '幕僚']);
    if (this.o.link) list.push(['net', this.talk ? '聊天' : '連線']);
    list.push(['state', '戰況'], ['log', '解說']);
    this.tab ||= list[0][0];
    put(this.tabBar, list.map(([k, name]) => h('button', {
      type: 'button', role: 'tab', class: `tab${k === 'net' && this.unread ? ' new' : ''}`, 'aria-selected': String(this.tab === k), onclick: () => { this.tab = k; if (k === 'net') this.unread = false; this.tabs(); },
    }, name)));
    this.paintTab();
  }

  paintTab() {
    if (this.tab === 'adv') put(this.tabBody, this.adviser.el);
    else if (this.tab === 'net') {
      put(this.tabBody, this.talk?.el, this.netPanel ||= this.o.link.panel());
      this.talk?.end();
    }
    else if (this.tab === 'state') put(this.tabBody, this.statePanel());
    else put(this.tabBody, this.logPanel());
  }

  /** 對手傳來訊息：聊天不在眼前時，在按鈕或分頁上標出來。 */
  rung() {
    if (this.desk) this.desk.rung();
    else if (this.tab !== 'net') {
      this.unread = true;
      this.tabs();
    }
  }

  // ── 狀態查詢 ──
  get V() { return this.vv; }

  commanding() {
    const { m } = this;
    return !this.busy && !this.dead && !m.over && !this.veil && this.side >= 0 && m.S.side === this.side && m.seats[this.side].type === 'human';
  }

  /** 觀看者對某方棋子的情報；省略 side 時為對手。 */
  intel(side = 1 - this.side) {
    if (this.eye === 'all' || side === this.side) return null;
    if (this.side >= 0) return this.m.its[this.side];
    if (this.eye === 0 || this.eye === 1) return side === this.eye ? null : this.m.its[this.eye];
    return this.m.pub[1 - side];
  }

  refresh() {
    this.vv = this.m.view(this.hot ? (this.veil ? 'none' : this.side) : this.eye);
    this.face(); // 同機對戰換手、旁觀換視角時，下方的陣營也跟著換
    this.paintLosses();
    if (!this.busy) this.board.sync(this.vv);
    this.board.showTrace(this.trail);
    this.paintTurn();
    if (this.desk) this.desk.refresh();
    else if (this.tab !== 'adv' && this.tab !== 'net') this.paintTab();
    this.pad.draw();
  }

  // ── 流程 ──
  start() {
    sound.unlock();
    this.m.seats.forEach((seat) => { if (seat.persona && seat.type === 'ai') this.voice(seat, 'hello'); });
    this.loop();
    this.o.link?.attach(this);
  }

  async loop() {
    if (this.running) return;
    this.running = true;
    while (!this.dead && !this.m.over && this.m.seats[this.m.S.side].type === 'ai') await this.aiTurn();
    this.running = false;
    if (this.dead) return;
    if (this.m.over) this.finish();
    else this.humanTurn();
  }

  async aiTurn() {
    const { m } = this;
    const side = m.S.side;
    const seat = m.seats[side];
    while (!this.dead && !m.over && m.S.side === side) {
      while (this.paused && !this.once && !this.dead) await wait(120);
      if (this.dead) return;
      const t0 = performance.now();
      this.paintTurn();
      let r;
      try {
        r = await ai.think({ key: seat.key, V: m.view(side), intel: m.its[side].toJSON(), foeP: m.foeGuess(side), why: this.exhibit || 'mind', ms: this.speed > 1 ? 700 / this.speed : undefined });
      } catch {
        r = { a: m.game.anyAction(m.S) };
      }
      const least = (this.exhibit ? 900 : 380) / this.speed;
      await wait(Math.max(0, least - (performance.now() - t0)));
      while (this.paused && !this.once && !this.dead) await wait(120);
      if (this.dead || m.over || m.S.side !== side) return;
      this.once = false;
      await this.enact(m.isLegal(r.a) ? r.a : m.game.anyAction(m.S), r.why);
    }
  }

  humanTurn() {
    const { m } = this;
    if (this.hot) {
      this.side = m.S.side;
      this.curtain();
      return;
    }
    if (m.S.side === this.side) {
      m.startClock();
      sound.play('turn');
      this.refresh();
      this.adviser?.refresh();
    } else {
      m.startClock();
      this.refresh();
    }
  }

  /** 同機對戰：交接裝置時先遮住棋盤。 */
  curtain() {
    this.veil = true;
    resetView();
    this.trailSide = null;
    this.refresh();
    const k = this.side;
    const box = h('div', { class: `veil s${k}` },
      h('h2', { text: `請把裝置交給${this.m.seats[k].name}` }),
      h('p', { text: `${SIDE_NAME[k]}的回合。按下按鈕後才會顯示棋子，並開始 ${this.m.game.TURN_SECONDS} 秒倒數。` }),
      button('我是' + this.m.seats[k].name + '，開始', () => {
        box.remove();
        this.veil = false;
        this.m.startClock();
        sound.play('turn');
        this.refresh();
      }, 'main big'));
    this.board.el.append(box);
    box.querySelector('button').focus();
  }

  /** 玩家下令。 */
  async command(a) {
    if (!this.commanding() || !this.m.isLegal(a)) return;
    this.adviser?.react(a);
    const side = this.m.S.side;
    const t0 = Date.now();
    await this.enact(a);
    if (this.dead) return;
    if (this.m.over || this.m.S.side !== side) {
      this.adviser?.rest();
      this.loop();
    } else {
      // 動畫播放的時間不算在玩家頭上
      if (this.m.clockAt !== null) this.m.clockAt += Math.min(2500, Date.now() - t0);
      this.adviser?.refresh();
    }
  }

  endTurn() {
    if (!this.commanding()) return;
    if (this.m.acts || this.sureEnd) {
      this.sureEnd = false;
      this.pad.reset(true);
      this.command({ k: 'end' });
      return;
    }
    this.sureEnd = true;
    this.endBtn.lastChild.textContent = '確定不動？';
    setTimeout(() => { this.sureEnd = false; if (!this.dead) this.paintTurn(); }, 2600);
  }

  /** 執行一道命令並播放動畫；玩家、電腦與遠端對手共用。 */
  async enact(a, why = null) {
    const { m, board } = this;
    const before = this.vv;
    const side = m.S.side;
    const V = m.view(side);
    const told = this.hot ? m.view('none') : before; // 同機對戰時雙方都看得到解說，只能寫公開的身分
    const ev = m.act(a);
    if (!ev) return false;
    if (why) m.credit(side, why.model);
    this.keep(); // 先存檔再播動畫，中途離開也不會漏掉這一步
    this.o.link?.sent(a, side);
    this.busy = true;
    board.hint();
    board.suggest([]);
    for (const key of this.keys()) {
      if (key.side === side) ai.note(key.key, V, a).catch(() => {});
      ai.feel(key.key, ev, key.side).catch(() => {});
    }
    const act = { a, ev, side };
    const line = tell(m.game, act, told);
    if (line.text) {
      this.lines.unshift({ ...line, side, round: (V.ply >> 1) + 1, why: this.exhibit ? why : null });
      if (a.k !== 'end') this.pods.step(side, line.text);
    }
    this.mark(a, before, side);
    this.noise(ev);
    this.vv = m.view(this.hot ? side : this.eye);
    board.showTrace(this.trail);
    this.paintTurn();
    const mine = this.side === side;
    if (!mine && line.cells.length) board.reveal(line.cells);
    if (why) this.sayWhy(side, why);
    await board.play(ev, this.vv);
    this.busy = false;
    if (this.dead) return true;
    this.chat(ev, side);
    this.refresh();
    return true;
  }

  keys() {
    const out = this.m.seats.map((x, k) => ({ key: x.key, side: k })).filter((x) => x.key);
    if (this.adviser) out.push({ key: this.adviser.key, side: this.side });
    return out;
  }

  /** 記錄這一回合的行動軌跡，換手後仍保留到對方下完。 */
  mark(a, before, side) {
    if (a.k === 'end' || a.k === 'time' || !(a.p >= 0)) return;
    if (this.trailPly !== this.m.log.at(-1).ply) {
      this.trail = this.trail.filter((t) => t.side !== side);
      this.trailPly = this.m.log.at(-1).ply;
    }
    const path = this.m.game.orderPath(before, a);
    if (path.length > 1) this.trail.push({ path, side });
  }

  noise(ev) {
    const { board } = this;
    board.loud = true;
    if (this.hot) {
      // 同一台裝置輪流下時對手也聽得到，沒公開的棋種不能從聲音聽出來
      const { T } = this.m.view('none');
      board.hush = (id) => !(T[id] < this.m.game.TYPES);
    }
    const hit = ev.findIndex((v) => v.e === 'fight' || v.e === 'flak' || v.e === 'intercept');
    if (hit >= 0 && board.acting) { // 交戰的聲音跟著模型的動作，這裡只管走過去的那一步
      if (ev.slice(0, hit).some((v) => v.e === 'move')) sound.play('move');
    } else if (hit >= 0) sound.play('fight');
    else if (ev.some((v) => v.e === 'reveal')) sound.play('reveal');
    else if (ev.some((v) => v.e === 'viol')) sound.play('warn');
    else if (ev.some((v) => v.e === 'move')) sound.play('move');
  }

  // ── 人物的話 ──
  voice(seat, kind) { if (seat.persona && seat.say) seat.say.textContent = any(voiceOf(this.m.game.key, seat.persona)[kind]); }

  /** 剛才這一步由哪個心智模型主導。對局中只有模型與台詞，不含盤面理由，不會洩漏暗棋。 */
  sayWhy(side, why) {
    this.pods.mind(side, why.model);
    this.m.seats[side].say.textContent = why.line;
  }

  chat(ev, side) {
    const { VALUE, sideOf } = this.m.game;
    const lost = [0, 0];
    for (const v of ev) if (v.e === 'dead') lost[sideOf(v.id)] = Math.max(lost[sideOf(v.id)], VALUE[this.m.S.T[v.id]]);
    this.m.seats.forEach((seat, k) => {
      if (seat.type !== 'ai' || this.exhibit) return;
      // 對手的反應不分輕重，避免從語氣洩漏陣亡的是誰
      if (lost[k] && Math.random() < 0.6) this.voice(seat, 'lost');
      else if (lost[1 - k] && side === k && Math.random() < 0.7) this.voice(seat, 'capture');
    });
    if (this.adviser && side !== this.side) {
      if (lost[this.side] >= this.skin.HEAVY) this.adviser.say('big');
      else if (lost[this.side]) this.adviser.say('lost');
    }
  }

  // ── 計時 ──
  tick() {
    const { m } = this;
    if (this.dead || m.over) return;
    const { MAX_VIOLATIONS, TURN_SECONDS } = m.game;
    const live = m.clockAt !== null;
    const left = m.left();
    const sec = Math.ceil(left / 1000);
    this.arc.style.strokeDashoffset = live ? 100 - (left / m.limit) * 100 : 0;
    this.secs.textContent = live ? sec : TURN_SECONDS;
    this.clock.classList.toggle('low', live && sec <= 10);
    if (live && this.commanding()) {
      if (sec <= 10 && sec > 0 && sec !== this.lastSec) sound.play('tick');
      if (sec === 15 && this.lastSec !== 15) this.adviser?.say('hurry');
      this.lastSec = sec;
      if (left <= 0) {
        const a = m.timeoutAction();
        this.pad.reset(true);
        if (a.k === 'time') toast(`時間到，記違規一次（${m.S.viol[m.S.side] + 1}／${MAX_VIOLATIONS}）`);
        else toast('時間到，回合結束');
        this.command(a);
      }
    }
    this.o.link?.tick?.();
  }

  /** 對局結束後，回合卡改為結果與下一步。 */
  paintEnd() {
    if (this.ended) return;
    this.ended = true;
    const { over } = this.m;
    const mine = this.side >= 0 && this.kind !== 'hotseat';
    this.turnCard.className = 'turn end';
    if (this.flagBtn) this.flagBtn.hidden = true;
    put(this.turnCard, h('h3', { class: 'turn-t', text: over.w < 0 ? '平手' : mine ? (over.w === this.side ? '你贏了' : '你輸了') : `${SIDE_NAME[over.w]}獲勝` }),
      h('p', { class: 'small', text: verdictText(over, (k) => this.m.seats[k].name) }),
      h('div', { class: 'row tight' }, this.o.onAgain && button('再來一局', () => this.o.onAgain(), 'main small'), button('回到選單', () => this.o.onExit(), 'small')));
  }

  paintTurn() {
    const { m } = this;
    const { S } = m;
    const { MAX_VIOLATIONS } = m.game;
    this.desk?.turn();
    if (m.over && !m.script) {
      this.roundText.textContent = `第 ${roundsOf(S.ply, S.over)} 回合`;
      this.paintEnd();
      return;
    }
    const seat = m.seats[S.side];
    const mine = S.side === this.side && seat.type === 'human';
    this.roundText.textContent = `第 ${(S.ply >> 1) + 1} 回合`;
    this.turnCard.className = `turn s${S.side}${mine ? ' mine' : ''}`;
    this.turnText.textContent = m.over ? '對局結束' : mine && !this.hot ? '輪到你' : seat.type === 'ai' ? `${seat.name}${this.desk ? '的回合' : '思考中'}` : `輪到${seat.name}`;
    put(this.chips, this.skin.chips(S));
    put(this.pips, [0, 1].map((k) => h('span', { class: S.viol[k] ? 'red' : null, text: `${SIDE_NAME[k]}違規 ${S.viol[k]}／${MAX_VIOLATIONS}　` })));
    if (!this.endBtn) return;
    this.endBtn.hidden = this.side < 0;
    this.endBtn.disabled = !this.commanding();
    this.endBtn.lastChild.textContent = '結束回合';
  }

  idleCard() {
    const { m } = this;
    if (this.veil) return h('p', { class: 'muted small', text: '換手中。' });
    if (this.commanding()) {
      return h('p', { class: 'muted small', text: this.adviser ? '點選自己的棋子下令，或直接採納幕僚的建議。' : this.skin.IDLE });
    }
    if (this.exhibit) return h('p', { class: 'muted small', text: '點棋盤上的任何棋子，可以查看它的資料或推測。' });
    return h('p', { class: 'muted small', text: m.over ? '對局已結束，全部棋子都已亮明。' : '等待對手行動。你可以先點選敵棋，查看推測的身分。' });
  }

  askAdviser(id) { return this.adviser ? button(`問${this.adviser.bio.name}怎麼走`, () => this.adviser.ask(id), 'small', 'spark') : null; }

  // ── 分頁內容 ──
  /** 雙方陣亡的棋子，列在兩旁的人物卡上。看不到身分的一方仍以蓋牌表示。 */
  paintLosses() {
    const { m, vv } = this;
    const { PER_SIDE, TYPES } = m.game;
    for (const k of [0, 1]) {
      const T0 = this.eye === 'all' || m.over || (this.side === k && !this.veil) ? m.S.T : vv.T;
      const gone = [];
      for (let id = k * PER_SIDE; id < (k + 1) * PER_SIDE; id++) if (m.S.C[id] < 0) gone.push(T0[id]);
      this.pods.losses(k, gone.sort((a, b) => (a >= TYPES) - (b >= TYPES) || a - b));
    }
  }

  statePanel() {
    const { m } = this;
    const { BRANCH, BRANCH_NAME, PIECE_MAX, sideOf } = m.game;
    const { S } = m;
    // 各軍種還剩幾枚：軍種從蓋牌上就看得出來，不必知道身分
    const arms = BRANCH_NAME.map(() => ({ left: [0, 0], all: 0 }));
    for (let id = 0; id < PIECE_MAX; id++) {
      const arm = arms[BRANCH[S.T[id]]];
      if (sideOf(id) === 0) arm.all++;
      if (S.C[id] >= 0) arm.left[sideOf(id)]++;
    }
    const sum = (k) => arms.reduce((n, x) => n + x.left[k], 0);
    const duel = (name, left, all) => h('div', { class: 'duel', role: 'img', 'aria-label': `${name}：紅軍剩 ${left[0]} 枚，藍軍剩 ${left[1]} 枚` },
      h('span', { text: name }), h('b', { class: 'num', text: left[0] }), h('i', { style: { '--a': left[0] / all, '--b': left[1] / all } }), h('b', { class: 'num', text: left[1] }));
    return h('div', { class: 'state' },
      h('section', { class: 'st' }, h('h4', null, h('span', { class: 'tag s0', text: SIDE_NAME[0] }), h('span', { text: '剩餘兵力' }), h('span', { class: 'tag s1', text: SIDE_NAME[1] })),
        duel('全軍', [sum(0), sum(1)], arms.reduce((n, x) => n + x.all, 0)), arms.length > 1 && arms.map((x, b) => duel(BRANCH_NAME[b], x.left, x.all))),
      this.skin.extra(S, this.side));
  }

  logPanel() {
    if (!this.lines.length) return h('p', { class: 'small muted', text: '對局開始後，每一步的公開結果會記在這裡。' });
    return h('ol', { class: 'log' }, this.lines.slice(0, 120).map((x) => h('li', { class: `s${x.side} ${x.tone}` },
      h('span', { class: 'num r', text: x.round }), h('div', null, h('p', { text: x.text }),
        x.why && this.exhibit && h('p', { class: 'small muted' }, h('strong', { text: `${x.why.modelName}　` }), x.why.line, x.why.facts.join(''))))));
  }

  // ── 結束與離開 ──
  /** 還沒下完就記住進度；下完了就改存成棋譜。 */
  keep() {
    const { m } = this;
    const rec = m.toRecord();
    if (this.local) {
      if (m.over) dropGame(m.game.key);
      else keepGame(m.game.key, { rec, side: this.side, adviser: this.o.adviser || null });
    }
    if (m.over && this.kind !== 'replay') addRecord(rec);
  }

  finish() {
    if (this.done) return;
    this.done = true;
    const { m } = this;
    const { over } = m;
    this.keep();
    this.o.link?.ended();
    this.pad.reset(true); // 對手認輸時玩家可能正在確認攻擊
    this.eye = 'all';
    this.hot = false;
    this.refresh();
    const win = this.side >= 0 && this.kind !== 'hotseat' ? over.w === this.side : null;
    sound.play(win === false && over.w >= 0 ? 'lose' : 'win');
    m.seats.forEach((seat, k) => { if (seat.type === 'ai') this.voice(seat, over.w === k ? 'win' : 'lose'); });
    if (this.adviser) {
      this.adviser.rest();
      this.adviser.say(over.w === this.side ? 'win' : 'lost');
    }
    const sc = m.game.scores(m.S);
    const title = over.w < 0 ? '平手' : win === null ? `${SIDE_NAME[over.w]}獲勝` : win ? '你贏了' : '你輸了';
    // 落敗的電腦人物也說一句；平手時由對手發言
    const last = over.w < 0 ? m.seats.findIndex((seat, k) => seat.type === 'ai' && k !== this.side) : 1 - over.w;
    const rival = m.seats[last]?.type === 'ai' && m.seats[last];
    const d = dialog(title, [
      h('p', { class: 'big', text: verdictText(over, (k) => `${m.seats[k].name}（${SIDE_NAME[k]}）`) }),
      h('dl', { class: 'facts' },
        h('div', null, h('dt', { text: '回合數' }), h('dd', { class: 'num', text: roundsOf(m.S.ply, over) })),
        h('div', null, h('dt', { text: `紅軍${this.skin.SCORE}` }), h('dd', { class: 'num', text: Math.round(sc[0]) })),
        h('div', null, h('dt', { text: `藍軍${this.skin.SCORE}` }), h('dd', { class: 'num', text: Math.round(sc[1]) }))),
      honorCard(m),
      rival && partingCard(rival, last, rival.say.textContent),
      h('p', { class: 'small muted', text: '棋盤上的暗棋已全部亮明，可以關閉這個視窗慢慢看。這局已存入本機，可在「觀戰模式」重播。' }),
      h('div', { class: 'row end done' }, button('看棋盤', () => d.close(), 'ghost'), button('回到選單', () => { d.close(); this.o.onExit(); }),
        this.o.onAgain && button('再來一局', () => { d.close(); this.o.onAgain(); }, 'main')),
    ]);
  }

  async resign() {
    if (this.m.over || this.side < 0) return;
    if (!(await ask('確定認輸？', '認輸後這一局立即結束，無法反悔。', '認輸', true)) || this.dead || this.m.over) return;
    this.pad.reset(true);
    const a = { k: 'resign', side: this.side };
    if (this.o.link) this.o.link.resign();
    await this.enact(a);
    this.finish();
  }

  async leave() {
    if (!this.m.over && this.side >= 0) {
      const online = !!this.o.link;
      const ok = await ask('離開這一局？', online ? '離開後你的時間仍會繼續計算，連續逾時兩次會被判失格。' : '進度會存在這台裝置，之後可以從「人機對戰」或「玩家對戰」繼續。', '離開', online);
      if (!ok || this.dead) return;
    }
    this.o.onExit();
  }

  async help() {
    const { quickRef } = await import('./overview.js');
    dialog(`${this.m.game.name}規則速查`, quickRef(this.m.game.key), { wide: true });
  }

  destroy() {
    this.dead = true;
    resetView();
    clearInterval(this.timer);
    this.board.destroy();
    this.adviser?.destroy();
    this.pods.destroy();
    this.desk?.destroy();
    this.m.seats.forEach((x) => { if (x.key) ai.close(x.key).catch(() => {}); });
    this.o.link?.close?.();
    this.el.remove();
  }
}
