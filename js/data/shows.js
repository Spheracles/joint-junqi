// 示範棋譜，以及「看懂棋盤上的提示」用哪一局的哪一刻：兩種玩法各一份。
// 由 tools/make_demos.mjs 與 tools/make_hint.mjs 產生。
import { DEMOS as ARMY_DEMOS } from './army/demos.js';
import { HINT as ARMY_HINT } from './army/hint.js';
import { DEMOS } from './demos.js';
import { HINT } from './hint.js';

export const SHOWS = {
  army: { demos: ARMY_DEMOS, hint: ARMY_HINT },
  theater: { demos: DEMOS, hint: HINT },
};
