// 兩種棋盤的版面：每一格畫在哪裡、多大、用哪張底圖。
// 長度都以棋盤的基準單位 --c 計算（陸海空全域是一格的邊長，陸軍棋是一列的高度），縮放時整體等比。
import { GAMES } from '../core/games.js';

/**
 * @param {object} o
 * @param {number} o.w 棋盤寬
 * @param {number} o.h 棋盤高
 * @param {number} o.cw 每格寬
 * @param {number} o.ch 每格高
 * @param {number[]} o.rim 棋盤外圍佔的寬度：左、上、右、下，含座標
 * @param {(c:number, r:number) => number[]} o.at 紅軍在下時，格子左上角的位置；藍軍在下就是整張轉半圈
 */
function layout(game, { w, h, cw, ch, at, ...rest }) {
  const { CELLS, colOf, rowOf } = game;
  const way = (turned) => {
    const x = new Float64Array(CELLS);
    const y = new Float64Array(CELLS);
    for (let i = 0; i < CELLS; i++) {
      const [u, v] = at(colOf(i), rowOf(i));
      x[i] = turned ? w - cw - u : u;
      y[i] = turned ? h - ch - v : v;
    }
    // 畫面上的第幾欄、第幾列，供點選、方向鍵與座標條使用
    const xs = [...new Set(x)].sort((a, b) => a - b);
    const ys = [...new Set(y)].sort((a, b) => a - b);
    const gx = Array.from(x, (v) => xs.indexOf(v));
    const gy = Array.from(y, (v) => ys.indexOf(v));
    const cell = new Uint16Array(CELLS);
    for (let i = 0; i < CELLS; i++) cell[gy[i] * xs.length + gx[i]] = i;
    return { x, y, xs, ys, gx, gy, cell };
  };
  const [left, top, right, bottom] = rest.rim;
  const tall = (h + top + bottom) / (w + left + right); // 連同外框，高是寬的幾倍
  return { game, w, h, cw, ch, tall, ways: { red: way(false), blue: way(true) }, ...rest };
}

const BAND = 1; // 陸軍棋兩軍前線之間的山界

export const BOARDS = {
  theater: layout(GAMES.theater, {
    w: 17, h: 17, cw: 1, ch: 1,
    at: (c, r) => [16 - r, 16 - c],
    edges: (name) => [name[0], name.slice(1)], // 左緣標欄名 A–Q，下緣標列號 1–17
    maps: [['img/theater-1190.webp', 1190], ['img/theater-2040.webp', 2040]],
    rim: [0.68, 0.68, 0.68, 0.98], // 四邊都有木框與座標，下緣另有木框的厚度
    framed: true,
    gap: [40, 40], // 箭頭離棋子中心多遠才開始畫，避免蓋住字
    fig: 1.2, // 立體模型的寬度
    head: 0, // 用模型時，最上面一排要多留多少高度；木框已經夠高
    start: 'E5', // 鍵盤游標一開始在哪裡
    fine: 27, // 一格小於這個像素數，手指就按不準
    share: 54, // 手機直向時，棋盤預設佔視窗高度的百分比
  }),
  army: layout(GAMES.army, {
    w: 9.5, h: 12 + BAND, cw: 1.9, ch: 1,
    at: (c, r) => [c * 1.9, 11 - r + (r < 6 ? BAND : 0)],
    edges: (name) => [name.slice(1), name[0]], // 左緣標列號 1–12，下緣標欄名 A–E
    maps: [['img/army-741.webp', 741], ['img/army-1235.webp', 1235]],
    rim: [0.56, 0, 0.06, 0.62],
    gap: [74, 42],
    fig: 1.34,
    head: 0.42,
    start: 'C3',
    fine: 20,
    share: 56,
  }),
};
