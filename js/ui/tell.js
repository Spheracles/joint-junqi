// 把公開事件寫成文字紀錄。只使用觀看者當下看得到的身分，不會洩漏暗棋。
import { LOSE, NONE, WIN } from '../core/pieces.js';

export const SIDE_NAME = ['紅軍', '藍軍'];
export const WINS = ['紅方勝', '藍方勝'];

/** 一次交戰由哪一方得勝；同歸於盡或沒有結果時為 −1。 */
export const winner = (G, { a, d, r }) => (r === WIN ? G.sideOf(a) : r === LOSE ? G.sideOf(d) : -1);
/** 交戰結果的說法：分得出勝負時直接寫哪一方勝。 */
export const fightText = (G, v) => WINS[winner(G, v)] || G.RESULT_NAME[v.r];

const REVEAL = {
  recon: '偵察機翻開', scan: '地形掃描發現', tag: '電子標定', deter: '裝甲威懾現形', shot: '開火暴露身分', flak: '防空火力現形',
  intercept: '攔截現形', chem: '化學偵防發現', drop: '機降暴露身分', mark: '佈污暴露身分', purge: '洗消暴露身分',
};

/** 對局結束的一句話說明；name(side) 回傳該方的稱呼。 */
export function verdictText(over, name = (k) => SIDE_NAME[k]) {
  if (over.w < 0) return over.why === 'stuck' ? '雙方都沒有棋子可以行動，判為平手。' : '由裁判計分，雙方實力相當，判為平手。';
  const win = name(over.w);
  const lose = name(1 - over.w);
  return {
    flag: `${win}奪下敵方軍旗。`,
    bases: `${lose}的兵站、機場與錨點全部失守。`,
    strategic: `${lose}的總司令陣亡、要衝盡失，被迫投降。`,
    stuck: `${lose}已經沒有棋子可以行動。`,
    timeout: `${lose}累計違規兩次，失格判負。`,
    resign: `${lose}認輸。`,
    judge: `由裁判計分，${win}得分較高，判定獲勝。`,
  }[over.why] || `${win}獲勝。`;
}
/** 單獨列出結果時用的說法：一定看得出是誰贏。 */
export function resultText(over, name = (k) => SIDE_NAME[k]) {
  const text = verdictText(over, name);
  return over.w < 0 || text.includes(name(over.w)) ? text : `${name(over.w)}獲勝，${text}`;
}

/**
 * @param {object} G 玩法
 * @param {{a:object, ev:Array, side:number}} act
 * @param {object} V0 行動前、觀看者視角的局面
 * @returns {{text:string, tone:string, cells:number[]}}
 */
export function tell(G, { ev, side }, V0) {
  const { FACILITIES, FACILITY_NAME, nameOf, nameOfType } = G;
  const who = (id) => nameOfType(V0.T[id]);
  const parts = [];
  let tone = '';
  const cells = [];
  let fought = false;
  for (const v of ev) {
    switch (v.e) {
      case 'move':
        cells.push(v.from, v.to);
        if (v.won) parts.push(`進駐 ${nameOf(v.to)}`);
        else if (!fought) parts.push(`${who(v.id)} ${nameOf(v.from)} → ${nameOf(v.to)}${v.how === 'drop' ? '（空降）' : ''}`);
        break;
      case 'fight':
        fought = true;
        cells.push(v.from, v.cell);
        parts.push(`${who(v.a)}攻擊 ${nameOf(v.cell)} 的${who(v.d)}，${fightText(G, v)}`);
        tone = v.r === WIN ? 'win' : v.r === LOSE ? 'lose' : v.r >= NONE ? '' : 'both';
        break;
      case 'reveal':
        parts.push(`${REVEAL[v.by] || '現形'}：${nameOfType(v.t)}`);
        break;
      case 'flagshow':
        parts.push(`${nameOfType(G.T.CIC)}陣亡，軍旗位置公開在 ${nameOf(v.cell)}`);
        tone = 'big';
        break;
      case 'para':
        parts.push(`通聯癱瘓，${SIDE_NAME[v.side]}下一回合只剩一道命令`);
        break;
      case 'retreat': parts.push('得手後撤回原位'); break;
      case 'splash': parts.push(v.hit ? `波及 ${nameOf(v.cell)}，官兵陣亡` : `波及 ${nameOf(v.cell)}，未受影響`); break;
      case 'flak': parts.push(`${who(v.id)}在 ${nameOf(v.cell)} 遭高射炮擊落`); tone = 'lose'; break;
      case 'intercept': parts.push(`${who(v.id)}在 ${nameOf(v.cell)} 遭戰鬥機攔截`); tone = 'lose'; break;
      case 'launch': parts.push(`飛彈由 ${nameOf(v.from)} 升空`); break;
      case 'neutral': parts.push(`${nameOf(v.cell)} 的毒氣遭化學兵解除`); break;
      case 'mark': parts.push(`化學兵在 ${nameOf(v.cell)} 佈下污染標記`); break;
      case 'purge': parts.push('化學兵執行全面洗消'); break;
      case 'relay': parts.push('通訊兵發出戰場轉令，官兵多一道命令'); break;
      case 'cut': parts.push(`${SIDE_NAME[v.side]}兵站斷鏈一回合`); break;
      case 'take': {
        const f = FACILITIES[v.f];
        parts.push(`${f.side === v.side ? '奪回' : '佔領'}${f.name} ${FACILITY_NAME[f.kind]}`);
        tone ||= 'big';
        break;
      }
      case 'viol': parts.push(`逾時未下命令，違規 ${v.n} 次`); tone = 'lose'; break;
      case 'over':
        parts.push(resultText(v));
        tone = 'big';
        break;
      default:
    }
  }
  return { text: parts.join('；'), tone, cells };
}
