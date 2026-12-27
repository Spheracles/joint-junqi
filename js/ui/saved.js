// 還沒下完的本機對局。兩種模式各留一局，換到另一種模式開局時不會蓋掉原來的。
import { GAMES } from '../core/games.js';
import { drop, load, save } from './store.js';

const slot = (game) => (game === 'theater' ? 'current' : `current-${game}`);

/** 某種模式還沒下完的那一局：{rec, side, adviser}；沒有時為 null。 */
export function unfinished(game) {
  const x = load(slot(game), null);
  return x?.rec?.log ? x : null;
}
export const keepGame = (game, x) => save(slot(game), x);
export const dropGame = (game) => drop(slot(game));
/** 兩種模式裡最近下的那一局。 */
export const lastGame = () => Object.keys(GAMES).map(unfinished).filter(Boolean).sort((a, b) => b.rec.at - a.rec.at)[0] || null;
