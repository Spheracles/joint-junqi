// 棋子的表現方式：「文字」或「模型」。隨時可以切換，所有棋盤一起改變，並記在這台裝置。
import { able } from '../model/cast.js';
import { h, toast } from './dom.js';
import { setSetting, settings } from './store.js';

const subs = new Set();

/** 目前的方式。裝置畫不出立體模型時，一律用文字。 */
export const look = () => (settings.look === 'text' || !able() ? 'text' : 'model');

export function setLook(v) {
  if (v === 'model' && !able()) {
    toast('這台裝置的瀏覽器無法顯示立體模型，棋子維持文字');
    return;
  }
  setSetting('look', v);
  subs.forEach((fn) => fn());
}

/** 切換時呼叫 fn；回傳取消用的函式。 */
export function onLook(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** 標題列的切換鍵：左邊是文字、右邊是模型，亮著的就是現在的方式。 */
export function lookButton() {
  const el = h('button', { type: 'button', class: 'look', title: '切換棋子的表現方式：文字或模型', onclick: () => setLook(look() === 'text' ? 'model' : 'text') },
    h('span', { data: { v: 'text' }, text: '文字' }), h('span', { data: { v: 'model' }, text: '模型' }));
  const face = () => {
    if (el.seen && !el.isConnected) { off(); return; } // 畫面已經收掉
    el.seen = el.isConnected;
    const now = look();
    el.dataset.now = now;
    el.setAttribute('aria-label', `棋子以${now === 'text' ? '文字' : '模型'}顯示，按一下改用${now === 'text' ? '模型' : '文字'}`);
  };
  const off = onLook(face);
  face();
  return el;
}
