// 公開網站版的連線。網站沒有自己的伺服器，因此瀏覽器同時連上幾個公共中繼站，
// 把每個人公布的狀態轉給同一個頻道的人。對外的用法與 Claude 頁面的 room 相同，大廳不必區分。
//
// 頻道有兩種：大廳只放公開房間的清單；每張棋桌各有自己的頻道，知道桌號的人才解得開內容。
// 訊息以桌號推導的金鑰加密，並由發送者簽章。座位代號 tok 就是公鑰的指紋，別人無法冒名下棋。
import { Mqtt } from './mqtt.js';
import { RELAYS } from './relays.js';
import { VERSION } from './version.js';

const BEAT = 8000; // 多久報一次平安
const GONE = 26000; // 多久沒有消息就視為離線
const LIMIT = 16000; // 單則訊息的上限；正常的一局不到 3 KB
const CROWD = 300; // 一個頻道最多記住多少人
const LAST = 9e15; // 關閉頁面時道別用的序號，之後不會再有更新的內容
const EC = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const hash = async (x) => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof x === 'string' ? enc.encode(x) : x));
const word = (bytes) => Array.from(bytes, (x) => (x % 36).toString(36)).join('');
const fingerprint = async (raw) => word((await hash(raw)).subarray(0, 16));

/** 身分：一對金鑰，加上這個分頁專用的代號。傳入保存過的金鑰可以回到原來的座位。 */
async function makeMe(saved = null) {
  let key = saved;
  let secret;
  if (key) secret = await crypto.subtle.importKey('jwk', key, EC, false, ['sign']);
  else {
    const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    secret = pair.privateKey;
    key = await crypto.subtle.exportKey('jwk', secret);
  }
  const raw = new Uint8Array([4, ...un64(key.x), ...un64(key.y)]);
  const tok = await fingerprint(raw);
  return { key, secret, pub: b64(raw), tok, label: `${tok}.${word(crypto.getRandomValues(new Uint8Array(6)))}` };
}

/** 大廳看得到的內容：只有公開房間的基本資料，不含佈陣與棋譜。 */
function listing(t) {
  if (t.priv || t.info?.priv) return null;
  if (t.role === 'host') return { id: t.id, role: t.role, nick: t.nick, cfg: t.cfg, side: t.side };
  return t.role === 'play' && !t.done ? { id: t.id, role: t.role, info: t.info, ply: t.ply } : null;
}

class Channel {
  constructor(name) {
    this.name = name;
    this.out = null; // 自己公布的狀態
    this.v = 0; // 狀態的版本，等於公布當時的序號
    this.sent = 0;
    this.peers = new Map(); // 代號 → {n, v, t, seen, asked}
    this.left = new Map(); // 已經道別的代號 → 序號
    this.ready = (async () => {
      this.key = await crypto.subtle.importKey('raw', await hash(`joint-junqi/${VERSION}/key/${name}`), 'AES-GCM', false, ['encrypt', 'decrypt']);
      const id = (await hash(`joint-junqi/${VERSION}/topic/${name}`)).subarray(0, 12);
      this.topic = `jq/${Array.from(id, (x) => x.toString(16).padStart(2, '0')).join('')}`;
    })();
  }
}

class Relay {
  constructor(list, me) {
    this.me = me;
    this.spare = makeMe(); // 預先備好下一個身分，入座時不必等
    this.n = 0;
    this.up = 0; // 目前連著幾個中繼站
    this.once = false;
    this.peerSubs = new Set();
    this.lineSubs = new Set();
    this.recent = new Set(); // 同一則訊息會從好幾個中繼站各來一次
    this.keys = new Map(); // 公鑰 → {tok, key}
    this.lobby = new Channel('lobby');
    this.table = null;
    this.links = list.map((conf) => ({ conf, m: null, tries: 0, timer: 0 }));
    this.links.forEach((l) => this.dial(l));
    this.pulse();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
    addEventListener('online', () => this.wake());
    addEventListener('pagehide', () => this.farewell());
    addEventListener('pageshow', (e) => { if (e.persisted) this.wake(); });
  }

  // ── 給大廳用的介面 ──
  onPeers(fn) {
    this.peerSubs.add(fn);
    if (this.once) this.tell();
  }

  onConnection(fn) {
    this.lineSubs.add(fn);
    queueMicrotask(() => fn(this.up > 0));
  }

  async presence({ t }) {
    if (!t) {
      this.leave();
      return;
    }
    this.sit(t.id);
    this.set(this.table, t);
    this.set(this.lobby, listing(t));
    this.tell();
  }

  /** 入座前換上新的身分，或用保存的金鑰回到原來的座位。 */
  async seat(key = null) {
    const next = key ? makeMe(key) : this.spare;
    if (!key) this.spare = makeMe();
    const me = await next;
    if (this.table?.out) this.leave();
    this.me = me;
    return { tok: me.tok, key: me.key };
  }

  /** 開始收聽某張棋桌，還不公布任何內容。 */
  sit(id) {
    if (this.table?.name === id) return;
    this.leave();
    this.table = new Channel(id);
    this.listen(this.table);
  }

  leave() {
    this.set(this.lobby, null);
    const old = this.table;
    if (!old) return;
    this.set(old, null);
    this.table = null;
    old.ready.then(() => { if (this.table?.name !== old.name) this.links.forEach((l) => l.m?.unsubscribe(old.topic)); });
    this.tell();
  }

  // ── 中繼站 ──
  dial(l) {
    clearTimeout(l.timer);
    l.timer = 0;
    let open = false;
    const again = () => {
      l.m = null;
      if (open) this.up--;
      if (open && !this.up) this.line();
      clearTimeout(l.timer);
      l.timer = setTimeout(() => this.dial(l), Math.min(30000, 1000 * 2 ** l.tries) * (0.7 + Math.random() * 0.6));
      l.tries++;
    };
    try {
      l.m = new Mqtt(l.conf, {
        open: () => {
          open = true;
          l.tries = 0;
          this.up++;
          this.channels().forEach((ch) => this.listen(ch, l));
          if (this.up === 1) this.line();
          else this.tell();
        },
        message: (topic, bytes) => this.take(topic, bytes),
        close: again,
      });
    } catch { again(); } // 網址被瀏覽器擋下
  }

  line() {
    this.once ||= this.up > 0;
    this.lineSubs.forEach((fn) => fn(this.up > 0));
    this.tell();
  }

  channels() { return this.table ? [this.lobby, this.table] : [this.lobby]; }

  /** 分頁在背景時，瀏覽器會把計時器放慢到一分鐘一次，對手就會以為你離線；背景執行緒的計時器不受影響。 */
  pulse() {
    const slow = () => { this.timer ||= setInterval(() => this.beat(), 2000); };
    try {
      const w = new Worker(new URL('./pulse.js', import.meta.url));
      w.onmessage = () => this.beat();
      w.onerror = slow;
    } catch { slow(); }
  }

  /** 訂閱頻道並打招呼，請裡面的人再說一次自己的狀態。 */
  async listen(ch, link = null) {
    await ch.ready;
    for (const l of link ? [link] : this.links) l.m?.subscribe(ch.topic);
    this.say(ch, { q: 'hi', ...(ch.out && { t: ch.out }) });
  }

  /** 從背景回到前景，或網路剛恢復：立刻確認連線還活著。 */
  wake() {
    const now = Date.now();
    if (this.parted) {
      this.parted = false;
      this.me.label = `${this.me.tok}.${word(crypto.getRandomValues(new Uint8Array(6)))}`;
    }
    for (const l of this.links) {
      const { m } = l;
      if (!m) {
        l.tries = 0;
        this.dial(l);
      } else if (m.ready) {
        m.check(now, true);
        setTimeout(() => {
          if (m.over || m.heard >= now) return;
          l.tries = 0;
          m.end();
        }, 4000);
      }
    }
    this.channels().forEach((ch) => this.say(ch, { q: 'hi', ...(ch.out && { t: ch.out }) }));
  }

  beat() {
    const now = Date.now();
    let changed = false;
    this.links.forEach((l) => l.m?.check(now));
    for (const ch of this.channels()) {
      if (ch.out && now - ch.sent > BEAT) this.say(ch);
      for (const [label, p] of ch.peers) if (now - p.seen > GONE) changed = ch.peers.delete(label);
    }
    if (changed) this.tell();
  }

  // ── 送出 ──
  set(ch, t) {
    const text = t && JSON.stringify(t);
    if (text === (ch.text || null)) return;
    ch.text = text;
    ch.out = t && JSON.parse(text);
    clearTimeout(ch.push);
    if (!t) {
      ch.bye = null;
      this.say(ch, { q: 'bye' });
      return;
    }
    ch.v = ++this.n;
    ch.push = setTimeout(() => { if (ch.out) this.say(ch, { t: ch.out }); }, 20);
    this.seal(ch, { q: 'bye' }, LAST).then((b) => { if (ch.text === text) ch.bye = b; });
  }

  async seal(ch, extra, n = ++this.n) {
    const { me } = this;
    const b = JSON.stringify({ p: me.label, n, v: ch.v, ...extra });
    const s = b64(await crypto.subtle.sign(SIGN, me.secret, enc.encode(b)));
    await ch.ready;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, ch.key, enc.encode(JSON.stringify({ k: me.pub, b, s }))));
    const out = new Uint8Array(12 + body.length);
    out.set(iv);
    out.set(body, 12);
    return out;
  }

  async say(ch, extra = null) {
    ch.sent = Date.now();
    const bytes = await this.seal(ch, extra);
    this.links.forEach((l) => l.m?.publish(ch.topic, bytes));
  }

  /** 頁面即將關閉，來不及再加密，因此送出事先備好的道別。 */
  farewell() {
    this.parted = true;
    for (const ch of this.channels()) if (ch.bye) this.links.forEach((l) => l.m?.publish(ch.topic, ch.bye));
  }

  /** 有人打招呼或沒收到：稍微錯開時間再說一次，避免大家同時開口。 */
  answer(ch) {
    if (!ch.out || ch.turn) return;
    ch.turn = setTimeout(() => {
      ch.turn = 0;
      if (ch.out) this.say(ch, { t: ch.out });
    }, 20 + Math.random() * 250);
  }

  // ── 收到 ──
  async take(topic, bytes) {
    const ch = this.channels().find((c) => c.topic === topic);
    if (!ch || bytes.length < 40 || bytes.length > LIMIT) return;
    const iv = bytes.subarray(0, 12);
    const mark = b64(iv);
    if (this.recent.has(mark)) return;
    this.recent.add(mark);
    if (this.recent.size > 600) this.recent.delete(this.recent.values().next().value);
    try {
      const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, ch.key, bytes.subarray(12))));
      const who = await this.known(m.k);
      if (!(await crypto.subtle.verify(SIGN, who.key, un64(m.s), enc.encode(m.b)))) return;
      const b = JSON.parse(m.b);
      if (typeof b.p === 'string' && b.p.startsWith(`${who.tok}.`) && b.p.length < 40 && Number.isSafeInteger(b.n)) this.hear(ch, who.tok, b);
    } catch { /* 看不懂或被竄改的內容直接略過 */ }
  }

  async known(pub) {
    let who = this.keys.get(pub);
    if (!who) {
      const raw = un64(pub);
      who = { tok: await fingerprint(raw), key: await crypto.subtle.importKey('raw', raw, EC, false, ['verify']) };
      if (this.keys.size > CROWD * 2) this.keys.clear();
      this.keys.set(pub, who);
    }
    return who;
  }

  hear(ch, tok, { p, n, v, t, q, to }) {
    if (p === this.me.label || n <= (ch.left.get(p) || 0)) return;
    if (q === 'bye') {
      if (ch.left.size > CROWD) ch.left.clear();
      ch.left.set(p, n);
      if (ch.peers.delete(p)) this.tell();
      return;
    }
    let peer = ch.peers.get(p);
    if (!peer && Number.isSafeInteger(v) && v > 0 && ch.peers.size < CROWD) {
      peer = { n: 0, v: 0, t: null, seen: 0, asked: 0 };
      ch.peers.set(p, peer);
    }
    if (q === 'hi' || (q === 'ask' && to === this.me.label)) this.answer(ch);
    if (!peer) return;
    peer.n = Math.max(peer.n, n);
    peer.seen = Date.now();
    if (!(v > peer.v)) return;
    if (t && typeof t === 'object') {
      // 座位代號必須是發送者自己的；自稱在對局中的人，也必須真的坐在那張桌子
      if ((t.tok && t.tok !== tok) || (t.role === 'play' && !t.info?.toks?.includes?.(tok)) || (ch.name !== 'lobby' && t.id !== ch.name)) return;
      peer.v = v;
      peer.t = t;
      this.tell();
    } else if (peer.seen - peer.asked > 1500) { // 漏掉了一次更新，請對方重說
      peer.asked = peer.seen;
      this.say(ch, { q: 'ask', to: p });
    }
  }

  /** 把最新名單告訴大廳；同一瞬間的多次變化合併成一次。 */
  tell() {
    if (this.telling || !this.once) return;
    this.telling = true;
    setTimeout(() => {
      this.telling = false;
      const all = new Map();
      for (const ch of this.channels()) for (const [label, x] of ch.peers) if (x.t) all.set(label, x.t);
      const peers = [...all].map(([peer, t]) => ({ peer, kind: 'viewer', isMe: false, sameTab: false, presence: { v: VERSION, t } }));
      if (this.table?.out) peers.push({ peer: this.me.label, kind: 'viewer', isMe: true, sameTab: true, presence: { v: VERSION, t: this.table.out } });
      this.peerSubs.forEach((fn) => fn({ peers }));
    }, 10);
  }
}

/** 建立連線；瀏覽器不支援加密功能（例如不是 https）時回傳 null。 */
export async function openRelay(list = RELAYS) {
  if (!globalThis.crypto?.subtle || !globalThis.WebSocket) return null;
  return new Relay(list, await makeMe());
}
