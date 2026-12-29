// 一張線上棋桌：把雙方各自公布的行動，還原成唯一的對局順序。
// 沒有伺服器裁判，因此每一台裝置都用同一套規則從頭重算，結果必然一致。
import { gameOf } from '../core/games.js';
import { cleanTalk } from './lobby.js';
import { decodeLog, encodeLog } from './codec.js';

const TALK_KEEP = 20; // 每人公布最近幾則訊息，斷線重連或晚一點收到也不會漏掉
const TALK_SIZE = 1400; // 這些訊息合計最多幾個位元組；連同整局棋譜要在平台的 4096 以內
const TALK_ALL = 200;
const bytes = new TextEncoder();
/** 要公布的聊天訊息：從最新的往前取，直到用完額度。 */
function recent(talk) {
  let room = TALK_SIZE;
  let i = talk.length;
  while (i > 0 && talk.length - i < TALK_KEEP && (room -= bytes.encode(JSON.stringify(talk[i - 1])).length + 1) >= 0) i--;
  return i < talk.length ? talk.slice(i) : null;
}

const orders = (acts) => acts.filter((a) => a.k !== 'relay').length;

export class Table {
  /** @param {{id:string, cfg:object, names:string[], toks:string[]}} info */
  constructor(info) {
    this.info = info;
    this.game = gameOf(info.cfg);
    this.seats = [0, 1].map(() => ({ dep: null, segs: [], claims: {}, resign: false, here: false, seen: 0, talk: [] }));
  }

  get ready() { return !!(this.seats[0].dep && this.seats[1].dep); }

  /**
   * 讀入某一方公布的狀態。只接受比手上更新的內容，避免舊訊息倒退。
   * @returns {boolean} 是否有變化
   */
  read(side, p) {
    const s = this.seats[side];
    let changed = false;
    if (!s.dep && typeof p.dep === 'string' && !this.game.checkDeploy(p.dep)) {
      s.dep = p.dep;
      changed = true;
    }
    if (typeof p.log === 'string' && p.log !== s.raw) {
      const segs = decodeLog(p.log, side, this.game);
      const size = (g) => g.reduce((n, x) => n + x.acts.length + (x.close ? 1 : 0), 0);
      if (size(segs) >= size(s.segs)) {
        s.segs = segs;
        s.raw = p.log;
        changed = true;
      }
    }
    for (const [ply, k] of Object.entries(p.claims && typeof p.claims === 'object' ? p.claims : {})) {
      const n = /^p\d{1,3}$/.test(ply) ? Number(ply.slice(1)) : -1;
      if (n >= 0 && Number.isInteger(k) && k >= 0 && k < 9 && !(n in s.claims)) {
        s.claims[n] = k;
        changed = true;
      }
    }
    if (p.resign === true && !s.resign) {
      s.resign = true;
      changed = true;
    }
    return changed;
  }

  /**
   * 讀入某一方的聊天訊息。每則為 {n, x}：n 是接在看過的訊息之後的編號，兩台裝置的時鐘不同也能排出同樣的先後。
   * @returns {string[]} 新的訊息
   */
  hear(side, list) {
    const { talk } = this.seats[side];
    const news = [];
    if (!Array.isArray(list)) return news;
    for (const m of list.slice(-TALK_KEEP)) {
      const x = cleanTalk(m?.x);
      if (!x || !Number.isSafeInteger(m.n) || m.n <= (talk.at(-1)?.n || 0) || m.n > 1e9) continue;
      talk.push({ n: m.n, x });
      news.push(x);
    }
    talk.splice(0, talk.length - TALK_ALL);
    return news;
  }

  /** 自己說一句話；沒有內容時回傳 false。 */
  tell(side, text) {
    const x = cleanTalk(text);
    const { talk } = this.seats[side];
    talk.splice(0, talk.length + 1 - TALK_ALL);
    if (x) talk.push({ n: 1 + Math.max(...this.seats.map((s) => s.talk.at(-1)?.n || 0)), x });
    return !!x;
  }

  /** 雙方的訊息，依先後排列。 */
  get talk() { return this.seats.flatMap((s, k) => s.talk.map((m) => ({ ...m, k }))).sort((a, b) => a.n - b.n || a.k - b.k); }

  /** 要公布的己方狀態。 */
  write(side) {
    const s = this.seats[side];
    return {
      dep: s.dep, log: encodeLog(s.segs, side, this.game), resign: s.resign || null, talk: recent(s.talk),
      claims: Object.keys(s.claims).length ? Object.fromEntries(Object.entries(s.claims).map(([n, k]) => [`p${n}`, k])) : null,
    };
  }

  /** 記下自己的一道行動。turned 表示這道行動後換手。 */
  add(side, ply, a, turned) {
    const s = this.seats[side];
    const i = ply >> 1;
    // 被判定逾時而跳過的回合補上空段，讓段落順序與回合對齊
    while (s.segs.length <= i) s.segs.push({ acts: [], close: null });
    for (let n = 0; n < i; n++) s.segs[n].close ||= s.segs[n].acts.length ? 'end' : 'time';
    const g = s.segs[i];
    const stop = a.k === 'end' || a.k === 'time';
    if (!stop) g.acts.push(a);
    if (turned || stop) g.close = a.k === 'time' ? 'time' : 'end';
  }

  /** 由雙方紀錄推導出目前為止的完整行動順序。 */
  derive() {
    if (!this.ready) return [];
    const { apply, isLegal, newGame } = this.game;
    const out = [];
    const S = newGame([this.seats[0].dep, this.seats[1].dep], this.info.cfg);
    const step = (a) => {
      out.push(a);
      apply(S, a);
    };
    while (!S.over) {
      const { side, ply } = S;
      const g = this.seats[side].segs[ply >> 1];
      const claim = this.seats[1 - side].claims[ply];
      let acts = g ? g.acts : [];
      let close = g ? g.close : null;
      if (claim !== undefined) {
        // 對手判定逾時：只承認當時已經收到的命令；還沒收齊就先等
        close = acts.length < claim ? null : orders(acts.slice(0, claim)) ? 'end' : 'time';
        acts = acts.slice(0, claim);
      }
      let bad = false;
      for (const a of acts) {
        if (S.over || S.ply !== ply) break;
        if (!isLegal(S, a)) {
          bad = true;
          break;
        }
        step(a);
      }
      if (S.over || S.ply !== ply) continue;
      if (bad || !close) break;
      // 陸軍棋不能不走棋就結束回合；真的沒走，只能算逾時
      step({ k: isLegal(S, { k: close }) ? close : 'time' });
    }
    if (!S.over) {
      const k = this.seats.findIndex((s) => s.resign);
      if (k >= 0) step({ k: 'resign', side: k });
    }
    return out;
  }
}
