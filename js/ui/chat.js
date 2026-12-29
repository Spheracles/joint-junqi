// 線上對局的聊天：兩位玩家打字交談，也可以按現成的短語。
// 對方送來的內容一律當成純文字；觀戰的人可能看得出暗棋的線索，因此不參與聊天。
import { h, icon } from './dom.js';

export const TALK_MAX = 60; // 一則訊息最多幾個字
const QUIPS = ['請多指教', '這一步漂亮', '讓我想一下', '好險', '承讓', '再來一局吧'];

export class Chat {
  /** @param {string} foe 對手的名字 @param {(text: string) => void} send */
  constructor(foe, send) {
    this.foe = foe;
    this.list = h('ol', { class: 'chat-l', role: 'log', 'aria-label': '聊天內容', tabindex: 0 });
    this.input = h('input', { type: 'text', maxlength: TALK_MAX, placeholder: '輸入訊息', 'aria-label': `傳訊息給${foe}`, autocomplete: 'off', enterkeyhint: 'send' });
    // 用注音等輸入法選字時按下的 Enter 不算送出，Esc 也不關閉視窗
    this.input.addEventListener('keydown', (e) => {
      if (!e.isComposing && e.keyCode !== 229) return;
      e.stopPropagation();
      if (e.key === 'Enter') e.preventDefault();
    });
    const form = h('form', { class: 'chat-f' }, this.input, h('button', { type: 'submit', class: 'btn main', 'aria-label': '送出' }, icon('send')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.input.value.trim()) return;
      send(this.input.value);
      this.input.value = '';
    });
    this.el = h('section', { class: 'chat', 'aria-label': `和${foe}聊天` }, this.list,
      h('div', { class: 'quips', role: 'group', 'aria-label': '現成的短語' }, QUIPS.map((q) => h('button', { type: 'button', class: 'btn small', text: q, onclick: () => send(q) }))), form);
    this.paint([], -1);
  }

  /** @param {{k: number, x: string}[]} talk 依先後排列的訊息 @param {number} me 自己的座位 */
  paint(talk, me) {
    const { list } = this;
    const low = list.scrollHeight - list.scrollTop - list.clientHeight < 40; // 正往上翻看舊訊息時不要跳走
    list.replaceChildren(...(talk.length ? talk.map(({ k, x }) => h('li', { class: k === me ? 'me' : null }, h('span', { class: 'sr', text: `${k === me ? '你' : this.foe}：` }), x))
      : [h('li', { class: 'none', text: `和${this.foe}說說話吧。` })]));
    if (low || talk.at(-1)?.k === me) this.end();
  }

  /** 捲到最新的一則；換了位置之後也要重新捲一次。 */
  end() { this.list.scrollTop = this.list.scrollHeight; }
}
