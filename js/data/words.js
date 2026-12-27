// 依玩法取用人物的介紹與台詞：歷史簡介兩種玩法共用，棋盤上的說明與部分台詞各自不同。
import { PERSONA_BY_ID } from '../ai/personas.js';
import { BIOS, RADAR_AXES } from './bios.js';
import { VOICES } from './voices.js';
import { ARMY_MINDS } from './army/minds.js';

const army = Object.fromEntries(Object.entries(ARMY_MINDS).map(([id, m]) => {
  const { tail = {}, model = {}, ...rest } = m.lines;
  return [id, {
    bio: { ...BIOS[id], play: m.play, models: BIOS[id].models.map(([name, gist], i) => [name, gist, m.models[i]]) },
    voice: { ...VOICES[id], ...rest, tail: { ...VOICES[id].tail, ...tail }, model: VOICES[id].model.map((x, i) => model[i] || x) },
  }];
}));

/** @param {string} game 玩法代號：army 或 theater */
export const bioOf = (game, id) => (game === 'army' ? army[id].bio : BIOS[id]);
export const voiceOf = (game, id) => (game === 'army' ? army[id].voice : VOICES[id]);
/** 六項棋風：[名稱, 1 到 5]。陸軍棋沒有海空軍，那一項改列「爆破」，也就是運用炸彈與工兵的積極程度。 */
export const radarOf = (game, id) => RADAR_AXES.map((name, i) => (game === 'army' && name === '海空' ? ['爆破', ARMY_MINDS[id].blast] : [name, PERSONA_BY_ID[id].radar[i]]));
