// 大廳：開著同一個頁面的人都在這裡。每個人只公布一份狀態 t，也就是自己所在的棋桌：
// 等待對手、佈陣、行動紀錄或觀戰，以桌號區分。沒有任何地方會保存這些資料；關閉頁面，狀態就會消失。
// 在 Claude 裡由平台負責傳遞；公開網站版則改走公共中繼站（relay.js）。
import { TALK_MAX } from '../ui/chat.js';
import { newId } from '../ui/match.js';
import { cleanCfg } from '../ui/setup.js';
import { VERSION } from './version.js';

export const inClaude = () => !!window.claude?.use;
/** 桌號就是進入房間的鑰匙，因此用安全的亂數產生。 */
export const tableId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => (x % 36).toString(36)).join('');
const str = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim().slice(0, n) : '');
export const isId = (x) => typeof x === 'string' && /^[a-z0-9]{4,12}$/.test(x);

/** 其他人送來的文字一律先清理再使用。 */
export const cleanName = (x) => str(x, 12) || '玩家';
/** 聊天訊息：去掉控制字元與會打亂排版方向的字元，保留組合表情符號用的連接字元。 */
export const cleanTalk = (x) => (typeof x === 'string' ? [...x.slice(0, 400).replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').trim()].slice(0, TALK_MAX).join('') : '');
export const cleanInfo = (x) => {
  if (!x || typeof x !== 'object' || !isId(x.id)) return null;
  const { names, toks } = x;
  if (!Array.isArray(names) || !Array.isArray(toks) || toks.length !== 2 || toks.some((t) => typeof t !== 'string' || !/^[a-z0-9]{6,16}$/.test(t))) return null;
  return {
    id: x.id, toks: [...toks], names: [cleanName(names[0]), cleanName(names[1])],
    cfg: cleanCfg(x.cfg),
    ...(x.priv && { priv: 1 }),
  };
};

/** 房主公布的開局條件。 */
export const describe = (d) => ({
  id: d.id, name: cleanName(d.nick), cfg: cleanCfg(d.cfg), side: [0, 1].includes(d.side) ? d.side : 'any',
});

class Lobby {
  constructor() {
    this.state = 'idle'; // idle｜linking｜slow｜on｜off
    this.peers = [];
    this.subs = new Set();
    this.mine = null; // 自己公布的棋桌狀態
    this.linked = false;
    this.since = 0; // 最近一次連上的時間
  }

  onChange(fn) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  tell() { this.subs.forEach((fn) => fn(this)); }

  /** 首次進入玩家對戰或觀戰頁時才連線。 */
  start() {
    if (this.state !== 'idle') return;
    this.state = 'linking';
    this.tell();
    // 遲遲連不上時先說明狀況；之後若連上，畫面會自動恢復
    setTimeout(() => {
      if (this.state !== 'linking') return;
      this.state = 'slow';
      this.tell();
    }, 12000);
    const room = inClaude() ? window.claude.use('room') : import('./relay.js').then((m) => m.openRelay());
    Promise.resolve(room).then((r) => {
      if (!r) {
        this.fail();
        return;
      }
      this.room = r;
      r.onPeers(({ peers }) => {
        this.peers = peers;
        this.state = 'on';
        this.tell();
      }, () => this.fail());
      r.onConnection((ok) => {
        if (ok && !this.linked) this.since = Date.now();
        this.linked = ok;
        this.tell();
      }, () => this.fail());
    }).catch(() => this.fail());
  }

  fail() {
    this.state = 'off';
    this.linked = false;
    this.room = null;
    this.peers = [];
    this.tell();
  }

  /** 入座前取得座位代號；公開網站版的代號綁著一把金鑰，別人無法冒用。saved 是上次離開時保存的資料。 */
  async seat(saved = null) {
    if (this.room?.seat) return this.room.seat(saved?.key);
    return { tok: saved?.tok || newId(), key: null };
  }

  /** 換到桌號為 id 的棋桌；先前桌上的內容不再公布。 */
  sit(id) {
    this.mine = { id };
    this.room?.sit?.(id);
  }

  /** 更新自己在桌上的狀態；值為 null 的欄位會移除。 */
  post(patch) {
    if (!this.mine) return;
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined) delete this.mine[k];
      else this.mine[k] = v;
    }
    this.room?.presence({ v: VERSION, t: { ...this.mine } }).catch(() => {});
  }

  leave() {
    if (!this.mine) return;
    this.mine = null;
    this.room?.presence({ t: null }).catch(() => {});
  }

  /** 桌邊的每一個人：{sameTab, isMe, d}，d 是對方公布的內容。 */
  desk(id) { return this.all().filter((p) => p.d.id === id); }

  all() {
    return this.peers.filter((p) => p.kind !== 'agent' && p.presence?.v === VERSION && isId(p.presence.t?.id))
      .map((p) => ({ sameTab: p.sameTab, isMe: p.isMe, d: p.presence.t }));
  }

  /** 等待對手的公開房間。 */
  rooms() { return this.all().filter((p) => p.d.role === 'host' && !p.sameTab && !p.d.priv).slice(0, 40).map(({ d, isMe }) => ({ ...describe(d), mine: isMe })); }

  /** 進行中的對局；同一局的兩位玩家都會公布，因此要去除重複。 */
  games() {
    const seen = new Map();
    for (const { d, sameTab } of this.all()) {
      const info = d.role === 'play' && !d.done && !sameTab ? cleanInfo(d.info) : null;
      if (!info || info.priv) continue;
      const ply = Number.isInteger(d.ply) && d.ply >= 0 ? d.ply : 0;
      const old = seen.get(info.id);
      if (!old || old.ply < ply) seen.set(info.id, { id: info.id, names: info.names, ply, cfg: info.cfg });
    }
    return [...seen.values()].slice(0, 40);
  }
}
export const lobby = new Lobby();
