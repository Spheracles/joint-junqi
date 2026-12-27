// 大廳：開著同一個頁面的人都在這裡。每個人只公布一份狀態 t，也就是自己所在的棋桌：
// 等待對手、佈陣、行動紀錄或觀戰。平台不一定提供分組房間，因此全部放在大廳，以桌號區分。
// 平台不保存任何資料；關閉頁面，狀態就會消失。
const VERSION = 1;
const str = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim().slice(0, n) : '');
const isId = (x) => typeof x === 'string' && /^[a-z0-9]{4,12}$/.test(x);

/** 其他人送來的文字一律先清理再使用。 */
export const cleanName = (x) => str(x, 12) || '玩家';
export const cleanInfo = (x) => {
  if (!x || typeof x !== 'object' || !isId(x.id)) return null;
  const { cfg, names, toks } = x;
  if (!Array.isArray(names) || !Array.isArray(toks) || toks.length !== 2 || toks.some((t) => typeof t !== 'string' || !/^[a-z0-9]{6,16}$/.test(t))) return null;
  const n = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  return {
    id: x.id, toks: [...toks], names: [cleanName(names[0]), cleanName(names[1])],
    cfg: { mode: cfg?.mode === 'single' ? 'single' : 'joint', rounds: n(cfg?.rounds, 20, 150, 150), quiet: n(cfg?.quiet, 10, 40, 40) },
  };
};

class Lobby {
  constructor() {
    this.state = 'idle'; // idle｜linking｜on｜off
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
    const use = window.claude?.use;
    if (!use) {
      this.fail();
      return;
    }
    // 平台遲遲沒有回應時先說明狀況；之後若連上，畫面會自動恢復
    const slow = setTimeout(() => { if (this.state === 'linking') this.fail(); }, 12000);
    Promise.resolve(use.call(window.claude, 'room')).then((room) => {
      clearTimeout(slow);
      if (!room) {
        this.fail();
        return;
      }
      this.room = room;
      room.onPeers(({ peers }) => {
        this.peers = peers;
        this.state = 'on';
        this.tell();
      }, () => this.fail());
      room.onConnection((ok) => {
        if (ok && !this.linked) this.since = Date.now();
        this.linked = ok;
        this.tell();
      }, () => this.fail());
    }, () => this.fail());
  }

  fail() {
    this.state = 'off';
    this.linked = false;
    this.room = null;
    this.peers = [];
    this.tell();
  }

  /** 換到桌號為 id 的棋桌；先前桌上的內容不再公布。 */
  sit(id) { this.mine = { id }; }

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

  /** 等待對手的房間。 */
  rooms() {
    return this.all().filter((p) => p.d.role === 'host' && !p.sameTab).map(({ d, isMe }) => ({
      id: d.id, name: cleanName(d.nick), turn: d.turn === 'single' ? 'single' : 'joint', length: d.length === 'fast' ? 'fast' : 'full',
      side: [0, 1].includes(d.side) ? d.side : 'any', mine: isMe,
    }));
  }

  /** 進行中的對局；同一局的兩位玩家都會公布，因此要去除重複。 */
  games() {
    const seen = new Map();
    for (const { d, sameTab } of this.all()) {
      const info = d.role === 'play' && !d.done && !sameTab ? cleanInfo(d.info) : null;
      if (!info) continue;
      const ply = Number.isInteger(d.ply) && d.ply >= 0 ? d.ply : 0;
      const old = seen.get(info.id);
      if (!old || old.ply < ply) seen.set(info.id, { id: info.id, names: info.names, ply, turn: info.cfg.mode });
    }
    return [...seen.values()];
  }
}
export const lobby = new Lobby();
