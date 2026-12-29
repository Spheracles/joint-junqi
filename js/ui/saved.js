// 還沒下完的本機對局。兩種模式各留一局，換到另一種模式開局時不會蓋掉原來的。
import { GAMES } from '../core/games.js';
import { Match } from './match.js';
import { drop, load, save } from './store.js';

const slot = (game) => (game === 'theater' ? 'current' : `current-${game}`);

/** 某種模式還沒下完的那一局：{rec, side, adviser}；沒有時為 null。 */
export function unfinished(game) {
  const x = load(slot(game), null);
  return x?.rec?.log ? x : null;
}
/**
 * 陸軍棋的地雷改成炸過就移除之前，存下的那一局可能還記著「留在原地」。
 * 只要還沒有地雷炸過，兩種規則下到這裡的局面完全相同，就直接改用現在的規則；已經炸過的只能照原來的規則下完。
 */
export function renew(rec) {
  if (rec.cfg?.mine !== 'stay') return rec;
  const now = { ...rec, cfg: { ...rec.cfg, mine: 'gone' } };
  const [a, b] = [rec, now].map((r) => {
    const m = Match.fromRecord(r);
    m.seek(m.script.length);
    return m;
  });
  return a.log.length === b.log.length && a.S.C.join() === b.S.C.join() ? now : rec;
}
export const keepGame = (game, x) => save(slot(game), x);
export const dropGame = (game) => drop(slot(game));
/** 兩種模式裡最近下的那一局。 */
export const lastGame = () => Object.keys(GAMES).map(unfinished).filter(Boolean).sort((a, b) => b.rec.at - a.rec.at)[0] || null;
