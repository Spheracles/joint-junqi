// 連線用的精簡棋譜，兩種玩法共用；G 是玩法（見 core/games.js）。每位玩家只公布自己的行動，依自己的回合分段；
// 「|」表示該回合正常結束，「!」表示逾時且沒有下過命令。
// 一整局通常不到 2 KB，因此可以整份放在即時狀態裡：晚到的觀眾與斷線重連的玩家都能從頭重建。

const P64 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_';
const cc = (n) => n.toString(36).padStart(2, '0');
// 種類代號 → [行動種類, 欄位…]；p、q 為己方棋子序號（1 字），其餘為格子（2 字）
const FORM = {
  m: ['mv', 'p', 'to'], M: ['mv', 'p', 'to', { ret: 1 }], f: ['fly', 'p', 'to', { tg: -1 }], F: ['fly', 'p', 'to', 'tg'], G: ['fly', 'p', 'to', 'tg', 'tg2'],
  d: ['drop', 'p', 'to', 'tg', 'q'], a: ['aa', 'p', 'tg'], s: ['msl', 'p', 'to', 'tg'], g: ['gun', 'p', 'tg'], o: ['fort', 'p', 'tg'],
  k: ['mark', 'p'], u: ['purge', 'p'], t: ['tag', 'p', 'tg'], y: ['relay', 'p'],
};
const LETTER = Object.fromEntries(Object.entries(FORM).map(([c, [k]]) => [k, c]));

function letterOf(a) {
  if (a.k === 'mv') return a.ret ? 'M' : 'm';
  if (a.k === 'fly') return a.tg < 0 ? 'f' : a.tg2 >= 0 ? 'G' : 'F';
  return LETTER[a.k];
}

export function encodeOrder(a, side, G) {
  const c = letterOf(a);
  let out = c;
  for (const f of FORM[c].slice(1)) {
    if (typeof f === 'object') continue;
    out += f === 'p' || f === 'q' ? P64[a[f] - side * G.PER_SIDE] : cc(a[f]);
  }
  return out;
}

const MARK = { end: '|', time: '!' };
/** 段落陣列 → 文字。段落為 {acts, close}，close 是 null、'end' 或 'time'。 */
export const encodeLog = (segs, side, G) => segs.map((g) => g.acts.map((a) => encodeOrder(a, side, G)).join('') + (MARK[g.close] || '')).join('');

/** 文字 → 段落陣列；看不懂的內容會停在該處，不會丟出例外。 */
export function decodeLog(text, side, G) {
  const segs = [];
  let cur = null;
  let i = 0;
  const str = String(text || '');
  while (i < str.length) {
    cur ||= { acts: [], close: null };
    const c = str[i++];
    if (c === '|' || c === '!') {
      cur.close = c === '|' ? 'end' : 'time';
      segs.push(cur);
      cur = null;
      continue;
    }
    const form = FORM[c];
    if (!form) break;
    const a = { k: form[0] };
    let bad = false;
    for (const f of form.slice(1)) {
      if (typeof f === 'object') Object.assign(a, f);
      else if (f === 'p' || f === 'q') {
        const n = P64.indexOf(str[i++] ?? '?');
        bad ||= !(n >= 0 && n < G.PER_SIDE);
        a[f] = n + side * G.PER_SIDE;
      } else {
        const n = parseInt(str.slice(i, i + 2), 36);
        i += 2;
        bad ||= !(n >= 0 && n < G.CELLS);
        a[f] = n;
      }
    }
    if (bad) break;
    cur.acts.push(a);
  }
  if (cur?.acts.length) segs.push(cur);
  return segs;
}
