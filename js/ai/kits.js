// 兩種玩法各自的 AI 組件：大腦、佈陣、人物棋風與說明。主機與介面依對局設定取用。
import { GAMES, gameOf } from '../core/games.js';
import { AIR, ARMY, NAVY } from '../core/pieces.js';
import * as theater from './brain.js';
import { makeFormation } from './formation.js';
import { PERSONA_BY_ID, personaStyles } from './personas.js';
import { advice, overview } from './explain.js';
import * as army from './army/brain.js';
import { makeFormation as armyFormation } from './army/formation.js';
import { ARMY_BY_ID, armyStyles } from './army/personas.js';
import { advice as armyAdvice, overview as armyOverview } from './army/explain.js';

const kit = (game, brain, rest) => ({
  game,
  Brain: brain.Brain,
  prior: () => brain.openingPrior(rest.styles()),
  usePrior: brain.usePrior,
  ...rest,
});

export const KITS = {
  theater: kit(GAMES.theater, theater, {
    people: PERSONA_BY_ID, styles: personaStyles, makeFormation, advice, overview, branches: [ARMY, NAVY, AIR],
  }),
  army: kit(GAMES.army, army, {
    people: ARMY_BY_ID, styles: armyStyles, makeFormation: armyFormation, advice: armyAdvice, overview: armyOverview, branches: [ARMY],
  }),
};
/** 依對局設定取得 AI 組件。 */
export const kitOf = (cfg) => KITS[gameOf(cfg).key];
