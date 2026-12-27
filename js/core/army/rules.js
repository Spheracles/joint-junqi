// 傳統陸軍棋的規則引擎：局面、合法行動、裁判結算、勝負判定。
// 與 ../rules.js（陸海空全域）的介面相同，畫面、AI 與連線可以不分玩法地使用。
// 完全決定性：相同佈陣加上相同行動序列，必得相同局面。
import { CELLS, FRONT, IS_CAMP, IS_HQ, RAIL, RAYS, ROAD, TRACK, depthOf, mirror } from './board.js';
import { BOTH, COUNT, IS_FIXED, LOSE, PER_SIDE, T, TYPES, VALUE, WIN, clash, maskOf } from './pieces.js';
import { MAX_VIOLATIONS } from '../rules.js';

export { MAX_VIOLATIONS, TURN_SECONDS } from '../rules.js';

export const PIECE_MAX = PER_SIDE * 2; // 50
/** mine：地雷炸掉來犯的棋子後留在原地（stay），或一起移除（gone）。 */
export const DEFAULT_CONFIG = { game: 'army', mine: 'stay', rounds: 200, quiet: 40 };
export const sideOf = (id) => (id < PER_SIDE ? 0 : 1);
/** 裁判計分時，差距小於這個點數就判和。 */
export const CLOSE = 12;

// ── 佈陣 ────────────────────────────────────────────────
/** 紅軍半場的 30 個位置，佈陣字串依此順序；藍軍的位置由 mirror 轉半圈而得。 */
export const HOME = Array.from({ length: CELLS / 2 }, (_, i) => i);
export const EMPTY = '.';

/** 某種棋子能否佈在某個位置（以紅軍半場計）。 */
export function canPlace(type, home) {
  if (IS_CAMP[home]) return false;
  if (type === T.FLG) return IS_HQ[home] === 1;
  if (type === T.MIN) return depthOf(home) <= 1;
  if (type === T.BOM) return depthOf(home) !== FRONT;
  return true;
}
export const packDeploy = (list) => {
  const chars = new Array(HOME.length).fill(EMPTY);
  for (const [home, type] of list) chars[home] = type.toString(36);
  return chars.join('');
};
export const unpackDeploy = (str) => {
  const out = [];
  for (let k = 0; k < HOME.length; k++) if (str[k] !== EMPTY) out.push([k, parseInt(str[k], 36)]);
  return out;
};
/** 換到對面坐時，陣形在自己眼前看起來要一樣；轉半圈的棋盤不必更動。 */
export const swapDeploy = (str) => str;

/** 檢查佈陣字串；合法時回傳空字串，否則回傳原因。 */
export function checkDeploy(str) {
  if (typeof str !== 'string' || str.length !== HOME.length) return '佈陣資料長度不符';
  const left = Array.from(COUNT);
  for (const [home, type] of unpackDeploy(str)) {
    if (!(type >= 0 && type < TYPES)) return '佈陣含有無法辨識的棋子';
    if (--left[type] < 0) return '佈陣的棋子枚數超出編制';
    if (!canPlace(type, home)) return '有棋子放在不能佈陣的位置';
  }
  return left.some((n) => n !== 0) ? '還有棋子沒有上場' : '';
}

// ── 局面 ────────────────────────────────────────────────
export class State {
  constructor() {
    this.T = new Uint8Array(PIECE_MAX); // 棋種
    this.C = new Int8Array(PIECE_MAX).fill(-1); // 所在位置，−1 為陣亡
    this.R = new Uint8Array(PIECE_MAX); // 是否已亮明
    this.at = new Int8Array(CELLS).fill(-1); // 每個位置的棋子編號
    this.ply = 0;
    this.side = 0;
    this.viol = new Uint8Array(2);
    this.lastCap = 0; // 最近一次有棋子陣亡是第幾手
    this.over = null; // {w: 0|1|-1, why}
    this.cfg = DEFAULT_CONFIG;
  }

  clone() {
    const s = Object.create(State.prototype);
    s.T = this.T.slice();
    s.C = this.C.slice();
    s.R = this.R.slice();
    s.at = this.at.slice();
    s.ply = this.ply;
    s.side = this.side;
    s.viol = this.viol.slice();
    s.lastCap = this.lastCap;
    s.over = this.over;
    s.cfg = this.cfg;
    return s;
  }
}

export function newGame(deploys, cfg = {}) {
  const S = new State();
  S.cfg = { ...DEFAULT_CONFIG, ...cfg };
  for (const side of [0, 1]) {
    // 編號依位置順序給定，與棋種無關，因此不會洩漏身分
    unpackDeploy(deploys[side]).forEach(([home, type], k) => {
      const id = side * PER_SIDE + k;
      const cell = side ? mirror(home) : home;
      S.T[id] = type;
      S.C[id] = cell;
      S.at[cell] = id;
    });
  }
  return S;
}

/** 某方視角的局面：未亮明的敵棋只看得到位置。 */
export function viewFor(S, side) {
  const V = S.clone();
  const base = (1 - side) * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) if (!V.R[id]) V.T[id] = maskOf(V.T[id]);
  return V;
}

export const isAlive = (S, side, type) => {
  const base = side * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) if (S.T[id] === type && S.C[id] >= 0) return true;
  return false;
};

// ── 合法行動 ────────────────────────────────────────────
const stamp = new Int32Array(CELLS);
let now = 0;
const queue = new Int8Array(CELLS);

/**
 * 列出一枚棋子走得到與打得到的位置：visit(位置)。
 * 一般棋子走一步，或沿鐵路直行到任何距離；工兵在鐵路上可以轉彎。都不能越過其他棋子。
 */
export function reach(S, id, visit) {
  const from = S.C[id];
  const t = S.T[id];
  if (from < 0 || IS_FIXED[t] || IS_HQ[from]) return;
  const foe = 1 - sideOf(id);
  const mark = ++now;
  stamp[from] = mark;
  const { at } = S;
  const go = (j) => {
    const q = at[j];
    if (stamp[j] !== mark) {
      stamp[j] = mark;
      if (q < 0 || (sideOf(q) === foe && !IS_CAMP[j])) visit(j);
    }
    return q < 0;
  };
  for (const j of ROAD[from]) go(j);
  if (!RAIL[from]) return;
  if (t !== T.ENG) {
    for (const ray of RAYS[from]) for (const j of ray) if (!go(j)) break;
    return;
  }
  // 走一步的位置剛才已經記過，鐵路搜尋要另外標記，才能繼續往前
  const rail = ++now;
  let head = 0;
  let tail = 0;
  queue[tail++] = from;
  stamp[from] = rail;
  while (head < tail) {
    for (const j of TRACK[queue[head++]]) {
      if (stamp[j] === rail) continue;
      const fresh = stamp[j] !== mark;
      stamp[j] = rail;
      const q = at[j];
      if (fresh && (q < 0 || sideOf(q) === foe)) visit(j);
      if (q < 0) queue[tail++] = j;
    }
  }
}

/** 單一棋子的所有合法行動。 */
export function actionsOf(S, id) {
  const out = [];
  if (S.over || sideOf(id) !== S.side) return out;
  reach(S, id, (to) => out.push({ k: 'mv', p: id, to }));
  return out;
}
/** 輪到行動的一方目前所有合法行動。 */
export function allActions(S) {
  const out = [];
  if (S.over) return out;
  const base = S.side * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) reach(S, id, (to) => out.push({ k: 'mv', p: id, to }));
  return out;
}
/** 每回合只走一枚棋子，走完就換手，因此輪到自己時一定還有命令可下。 */
export const canOrder = (S, id) => !S.over && sideOf(id) === S.side;

export function isLegal(S, a) {
  if (S.over) return false;
  if (a.k === 'time' || a.k === 'resign') return true;
  return a.k === 'mv' && a.p >= 0 && a.p < PIECE_MAX && actionsOf(S, a.p).some((b) => b.to === a.to);
}

/** 沒有主意時的保底行動：這個玩法不能停著不走，因此隨便走一步。 */
export const anyAction = (S) => allActions(S)[0] || { k: 'time' };

/** 直接走得到嗎：相鄰一步，或沿鐵路直行而中途沒有棋子。走不到卻到了的，只可能是工兵。 */
export const isStraight = (S, from, to) => ROAD[from].includes(to) || RAYS[from].some((ray) => {
  for (const j of ray) {
    if (j === to) return true;
    if (S.at[j] >= 0) return false;
  }
  return false;
});

/** 一步棋在棋盤上的路線：起點、鐵路轉彎時途經的兵站、終點。 */
export function orderPath(S, a) {
  const from = S.C[a.p];
  if (isStraight(S, from, a.to)) return [from, a.to];
  const back = new Map([[from, -1]]);
  const list = [from];
  for (const c of list) {
    if (c === a.to) break;
    for (const j of TRACK[c]) {
      if (back.has(j) || (S.at[j] >= 0 && j !== a.to)) continue;
      back.set(j, c);
      list.push(j);
    }
  }
  const out = [];
  for (let c = a.to; c >= 0 && back.has(c); c = back.get(c)) out.unshift(c);
  return out[0] === from ? out : [from, a.to];
}

// ── 結算 ────────────────────────────────────────────────
function finish(S, w, why, ev) {
  if (S.over) return;
  S.over = { w, why };
  ev?.push({ e: 'over', w, why });
}

function remove(S, id, ev) {
  const cell = S.C[id];
  const t = S.T[id];
  const side = sideOf(id);
  S.at[cell] = -1;
  S.C[id] = -1;
  S.lastCap = S.ply;
  ev?.push({ e: 'dead', id, cell });
  if (t === T.FLG) finish(S, 1 - side, 'flag', ev);
  if (t !== T.CIC) return;
  // 司令陣亡就要亮出軍旗
  const base = side * PER_SIDE;
  for (let q = base; q < base + PER_SIDE; q++) {
    if (S.T[q] === T.FLG && !S.R[q]) {
      S.R[q] = 1;
      ev?.push({ e: 'flagshow', id: q, cell: S.C[q], by: id });
    }
  }
}

function place(S, id, to) {
  S.at[S.C[id]] = -1;
  S.C[id] = to;
  S.at[to] = id;
}

/**
 * 執行一個行動。呼叫端須先確認合法。
 * @param {State} S 會被直接修改
 * @param {object} a 行動
 * @param {Array|null} ev 事件收集陣列；AI 模擬時傳 null
 */
export function apply(S, a, ev = null) {
  if (S.over) return S;
  const { side } = S;
  if (a.k === 'resign') {
    finish(S, 1 - (a.side ?? side), 'resign', ev);
    return S;
  }
  if (a.k !== 'mv') { // 逾時沒有走棋
    S.viol[side]++;
    ev?.push({ e: 'viol', side, n: S.viol[side] });
    if (S.viol[side] >= MAX_VIOLATIONS) finish(S, 1 - side, 'timeout', ev);
    else endTurn(S, ev);
    return S;
  }
  const { p, to } = a;
  const from = S.C[p];
  const q = S.at[to];
  const turned = ev && !isStraight(S, from, to) ? 1 : 0; // 鐵路上轉了彎，對手看得出這是工兵
  if (q < 0) {
    place(S, p, to);
    ev?.push({ e: 'move', id: p, from, to, turned });
  } else {
    const r = clash(S.T[p], S.T[q], S.cfg.mine === 'gone');
    ev?.push({ e: 'fight', a: p, d: q, r, from, cell: to, turned });
    if (r === WIN || r === BOTH) remove(S, q, ev);
    if (r === LOSE || r === BOTH) remove(S, p, ev);
    else {
      place(S, p, to);
      ev?.push({ e: 'move', id: p, from, to, won: 1 });
    }
  }
  if (!S.over) endTurn(S, ev);
  return S;
}

function endTurn(S, ev) {
  S.ply++;
  S.side = 1 - S.side;
  ev?.push({ e: 'turn', ply: S.ply, side: S.side });
  if (S.ply >= S.cfg.rounds * 2 || S.ply - S.lastCap >= S.cfg.quiet * 2) {
    const [a, b] = scores(S);
    finish(S, Math.abs(a - b) < CLOSE ? -1 : a > b ? 0 : 1, 'judge', ev);
    return;
  }
  // 雙方同時失去最後一枚能動的棋子時判和
  if (!hasMove(S, S.side)) finish(S, hasMove(S, 1 - S.side) ? 1 - S.side : -1, 'stuck', ev);
}

function hasMove(S, side) {
  const base = side * PER_SIDE;
  let found = false;
  for (let id = base; id < base + PER_SIDE && !found; id++) reach(S, id, () => { found = true; });
  return found;
}

/** 回合上限或久無交戰時的裁判計分：剩下棋子的子力總和，軍旗不計。 */
export function scores(S) {
  const out = [0, 0];
  for (let id = 0; id < PIECE_MAX; id++) if (S.C[id] >= 0 && S.T[id] !== T.FLG) out[sideOf(id)] += VALUE[S.T[id]];
  return out;
}

export const WHY_NAME = {
  flag: '奪取軍旗',
  stuck: '無子可動',
  timeout: '違規兩次，失格判負',
  resign: '認輸',
  judge: '裁判依戰果計分',
};

// ── 行動編碼（重播與存檔用的精簡文字）──────────────────
const two = (n) => n.toString(36).padStart(2, '0');
/** 走棋為棋子與目的地各兩個字；逾時為 t；認輸為 r 加上是誰。 */
export function encodeAction(a) {
  if (a.k === 'mv') return two(a.p) + two(a.to);
  return a.k === 'resign' ? `r${a.side ?? ''}` : 't';
}
export function decodeAction(str) {
  if (str[0] === 'r') return str[1] ? { k: 'resign', side: Number(str[1]) } : { k: 'resign' };
  if (str === 't') return { k: 'time' };
  return { k: 'mv', p: parseInt(str.slice(0, 2), 36), to: parseInt(str.slice(2, 4), 36) };
}
