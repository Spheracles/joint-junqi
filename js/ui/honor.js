// 結算時的兩段話：獲勝方的勝利感言，以及落敗方認輸的一句話。
import { bioOf } from '../data/words.js';
import { speechOf } from '../data/speeches.js';
import { h } from './dom.js';
import { SIDE_NAME } from './tell.js';

/**
 * 獲勝方由誰發言：電腦人物，或玩家的幕僚。平手、或獲勝的一方沒有人物代表時為 null。
 * 內容只取決於棋譜，所以結算時與日後重播看到的是同一段。
 * @param {Match} m
 */
export function honorOf(m) {
  const { over } = m;
  if (!over || over.w < 0) return null;
  const seat = m.seats[over.w];
  const id = seat.persona || m.staff;
  const speech = id && speechOf(id, { why: over.why, used: m.used[over.w], key: m.id });
  if (!speech) return null;
  const bio = bioOf(m.game.key, id);
  return { id, side: over.w, staff: !seat.persona, name: bio.name, text: speech.text, model: bio.models[speech.mind], aside: bio.aside };
}

/** 勝利感言的卡片。 */
export function honorCard(m) {
  const x = honorOf(m);
  if (!x) return null;
  return h('figure', { class: `honor s${x.side}` }, h('div', { class: 'honor-in' },
    h('img', { src: `img/people/${x.id}.webp`, alt: '', width: 96, height: 96 }),
    h('figcaption', null, h('b', { text: x.aside ? '對局總評' : '勝利感言' }), h('strong', { text: x.name }), h('span', { class: `tag s${x.side}`, text: x.staff ? `${SIDE_NAME[x.side]}幕僚` : SIDE_NAME[x.side] })),
    h('blockquote', { text: x.aside ? x.text : `「${x.text}」` }),
    x.model && h('p', { class: 'small' }, '心智模型　', h('strong', { text: x.model[0] }), h('span', { class: 'muted', text: `　${x.model[1]}` }))));
}

/** 電腦人物在對局結束時說的一句話。 */
export function partingCard(seat, side, text) {
  return h('div', { class: 'parting' },
    h('img', { src: `img/people/${seat.persona}.webp`, alt: '', width: 72, height: 72 }),
    h('div', null, h('p', { class: 'small' }, h('strong', { text: `${seat.name}　` }), h('span', { class: `tag s${side}`, text: SIDE_NAME[side] })), h('p', { class: 'say', text })));
}
