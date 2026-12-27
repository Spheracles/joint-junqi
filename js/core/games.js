// 兩種玩法的登錄表。每個玩法都提供同名的常數與函式：棋盤、棋子、規則、交戰查詢與情報推理。
// 對局、連線、畫面與 AI 依對局設定裡的 game 取用同一套介面，不必各寫一份流程。
import * as theaterBoard from './board.js';
import * as theaterPieces from './pieces.js';
import * as theaterRules from './rules.js';
import * as theaterMatchup from './matchup.js';
import { Intel as TheaterIntel } from './intel.js';
import * as armyBoard from './army/board.js';
import * as armyPieces from './army/pieces.js';
import * as armyRules from './army/rules.js';
import * as armyMatchup from './army/matchup.js';
import { Intel as ArmyIntel } from './army/intel.js';

const army = { key: 'army', name: '陸軍棋', ...armyBoard, ...armyPieces, ...armyRules, ...armyMatchup, Intel: ArmyIntel };

const { SIZE, colOf, idx, rowOf } = theaterBoard;
const { BRANCH, T } = theaterPieces;
const { packDeploy, unpackDeploy } = theaterRules;
const theater = {
  key: 'theater', name: '陸海空全域', ...theaterBoard, ...theaterPieces, ...theaterRules, ...theaterMatchup, Intel: TheaterIntel,
  COLS: SIZE,
  ROWS: SIZE,
  /** 對手看不見身分時，這枚棋子的代碼：仍看得出是哪個軍種。 */
  maskOf: (t) => T.U_ARMY + BRANCH[t],
  /** 換到對岸時，陣形在自己眼前看起來要一樣：前後不動、左右翻面。 */
  swapDeploy: (str) => packDeploy(unpackDeploy(str).map(([w, t]) => [idx(colOf(w), SIZE - 1 - rowOf(w)), t])),
  /** 沒有主意時的保底行動：結束回合。 */
  anyAction: () => ({ k: 'end' }),
};

export const GAMES = { army, theater };
/** 依對局設定取得玩法。較早的紀錄沒有註明，一律是陸海空全域。 */
export const gameOf = (cfg) => GAMES[cfg?.game] || theater;
