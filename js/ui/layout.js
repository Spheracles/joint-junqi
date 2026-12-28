// 對戰畫面的版面：紅藍誰在上、誰在下，以及手機直向時棋盤與指揮欄的高度比例。
// 兩者都只改變畫面，不影響棋局。
import { h } from './dom.js';
import { setSetting, settings } from './store.js';

let turned = false; // 玩家按過「紅藍對調」。從佈陣沿用到對局；換一局、換人或換視角就恢復成自己在下

/** 棋盤方向：指定的一方在下（沒有指定時是紅軍），除非玩家對調過。 */
export const wayOf = (side) => ((side === 1) !== turned ? 'blue' : 'red');
export const turnView = () => { turned = !turned; };
export const resetView = () => { turned = false; };

const LARGE = 0.7; // 點一下分隔桿時，棋盤佔視窗高度的比例
const RANGE = [0.3, 0.8];

/**
 * 棋盤與指揮欄之間的分隔桿，只在上下排列的版面出現（見 match.css）。
 * 拖曳調整兩邊的高度；點一下在預設大小與大棋盤之間切換。兩種模式的棋盤形狀不同，各自記住調整過的大小。
 * @param {HTMLElement} el 整個對戰畫面
 * @param {BoardView} board
 */
export function splitBar(el, board) {
  const { B } = board;
  const key = B.game.key === 'theater' ? 'split' : `split-${B.game.key}`;
  el.style.setProperty('--fit', `min(${(100 * B.tall).toFixed(1)}vw, ${B.share}svh)`); // 預設高度：棋盤剛好佔滿寬度，但要留位置給指揮欄
  const bar = h('div', { class: 'split', role: 'separator', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-label': '調整棋盤大小', 'aria-valuemin': RANGE[0] * 100, 'aria-valuemax': RANGE[1] * 100 }, h('i'));
  // 以網址列展開時的視窗高度（svh）為準，捲動時棋盤才不會跟著網址列伸縮
  const height = () => document.documentElement.clientHeight;
  const share = () => board.el.parentNode.offsetHeight / height();
  /** 最多能拉到多高：標題列與人物之外，還要看得到指揮欄的開頭。 */
  const most = () => Math.max(RANGE[0], Math.min(RANGE[1], 1 - (bar.parentNode.offsetHeight - board.el.parentNode.offsetHeight + 86) / height()));
  /** v 是棋盤佔視窗高度的比例；null 為預設大小。 */
  const set = (v) => {
    const whole = board.whole();
    if (v) el.style.setProperty('--board', `${(Math.max(RANGE[0], Math.min(bar.offsetParent ? most() : RANGE[1], v)) * 100).toFixed(2)}svh`);
    else el.style.removeProperty('--board');
    if (!bar.offsetParent) return; // 左右排列的版面用不到
    board.layout();
    if (whole) board.fill(); // 看著全圖時棋盤跟著變大；已經放大到某處時只是看到更多
    bar.setAttribute('aria-valuenow', Math.round(share() * 100));
  };
  const keep = (v) => {
    set(v);
    setSetting(key, v && share());
  };
  const flip = () => keep(settings[key] ? null : LARGE);
  let from = null;
  bar.addEventListener('pointerdown', (e) => {
    bar.setPointerCapture(e.pointerId);
    from = { y: e.clientY, v: share(), moved: false };
  });
  bar.addEventListener('pointermove', (e) => {
    if (!from) return;
    const d = e.clientY - from.y;
    from.moved ||= Math.abs(d) > 6;
    if (from.moved) set(from.v + d / height());
  });
  const end = (e) => {
    if (!from) return;
    const { moved } = from;
    from = null;
    if (moved) keep(share());
    else if (e.type === 'pointerup') flip();
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  bar.addEventListener('keydown', (e) => {
    const d = { ArrowUp: -0.05, ArrowDown: 0.05 }[e.key];
    if (d) keep(share() + d);
    else if (e.key === 'Enter' || e.key === ' ') flip();
    else return;
    e.preventDefault();
  });
  bar.start = () => set(settings[key]);
  return bar;
}
