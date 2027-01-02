// 20 位 AI 的棋風：權重、佈陣風格、五個心智模型。
// 每個模型有 when（何時啟動、強度）與 score（替一個候選行動加減分）。
// 加分真的會改變選擇，也會被幕僚拿來說明「這一步是哪個模型想出來的」。
//
// f：brain.features() 的特徵；c：brain.situation() 的局勢摘要。
// 這些是依使用者提供的人物認知資料所做的遊戲化轉譯，不是歷史人物本人的演算法。

import { ARMY, NAVY, IS_INF, IS_WEAPON, RANK, T } from '../core/pieces.js';

const atk = (f) => (f.kind === 'attack' ? 1 : 0);
const mov = (f) => (f.kind === 'move' ? 1 : 0);
const rec = (f) => (f.kind === 'recon' ? 1 : 0);
const pos = (x) => (x > 0 ? x : 0);
const neg = (x) => (x < 0 ? -x : 0);
const sure = (f) => Math.max(f.pw, f.pl, f.pb, f.pn);
const officer = (f) => (IS_INF[f.t] && RANK[f.t] >= 5 ? 1 : 0);
const junior = (f) => (IS_INF[f.t] && RANK[f.t] <= 2 ? 1 : 0);

export const PERSONAS = [
  {
    id: 'sunwu',
    weights: { info: 1.35, loss: 1.12, risk: 0.95, chance: 0.5, adv: 0.95, noise: 0.25 },
    style: { flag: [1, 1.6, 1], guard: 1.2, decoy: 0.8 },
    radar: [3, 4, 5, 3, 3, 4],
    models: [
      { when: (c) => (c.known < 0.45 ? 1.1 : 0.5), score: (f) => 0.8 * rec(f) * f.info - atk(f) * 5 * pos(0.6 - sure(f)) },
      { score: (f) => atk(f) * (0.12 * f.gain * f.pw - 0.16 * f.v * f.pb) + 0.35 * f.site },
      { when: (c) => (c.threat > 40 || c.siege > 0.3 ? 1.3 : 1), score: (f) => 0.18 * neg(f.dThreat) - 0.1 * pos(f.dThreat) + 0.4 * f.grd + atk(f) * (f.pw > 0.8 ? 2.5 : 0) },
      { score: (f) => atk(f) * f.pw * (2.4 - 1.1 * f.guards) + mov(f) * (f.foes === 0 ? 0.35 : -0.12 * f.foes) * pos(f.adv) },
      { when: (c) => (c.quiet > 3 || c.mood < -0.6 ? 1.2 : 0.4), score: (f) => 1.4 * f.fresh + 0.08 * f.dChance },
    ],
  },
  {
    id: 'zhuge',
    weights: { loss: 1.08, risk: 0.95, guard: 1.2, site: 1.25, support: 0.9, adv: 1.02, chance: 0.55, noise: 0.2, high: 1.1 },
    style: { flag: [0.8, 2, 0.8], guard: 1.4, coast: 1.2 },
    radar: [2, 5, 4, 2, 3, 5],
    models: [
      { score: (f) => 0.55 * f.site + 1.1 * f.hub * mov(f) },
      { when: (c) => (c.cutMe || c.lead < -0.05 ? 1.4 : 1), score: (f) => 0.2 * neg(f.dThreat) - 0.12 * pos(f.dThreat) - 0.05 * f.loss + (f.foes > 0 && f.support < 1 ? -1.4 : 0) },
      { score: (f) => 0.55 * Math.min(3, f.support) + 0.3 * f.grd },
      { score: (f) => 0.95 * f.joint * (atk(f) ? f.pw : 0.6) },
      { when: (c) => (c.late || c.quiet > 3 ? 1.3 : 0.8), score: (f) => 0.35 * pos(f.adv) + 0.9 * f.again * mov(f) * (f.adv > 0 ? 1 : 0) },
    ],
  },
  {
    id: 'rommel',
    weights: { adv: 1.4, risk: 0.78, chance: 0.6, loss: 0.92, focus: 0.9, noise: 0.35, guard: 0.85 },
    style: { axis: 0, mass: 1.3, guard: 0.7, coast: 0.8, noise: 1.1 },
    radar: [5, 2, 3, 5, 3, 1],
    models: [
      { when: (c) => (c.mood >= -0.5 ? 1.1 : 0.7), score: (f) => mov(f) * (f.adv > 0 ? 0.35 * f.steps + 1.4 * f.rail : 0) + 0.3 * pos(f.adv) },
      { score: (f) => officer(f) * pos(f.adv) * 0.35 + 0.35 * f.info + officer(f) * atk(f) * 1.4 * f.pw },
      { score: (f) => atk(f) * f.pw * (f.guards <= 1 ? 2.4 : -0.6) + mov(f) * (f.foes === 0 && f.adv > 0 ? 0.8 : 0) },
      { score: (f, c, b) => b.towardAxis(f) * 1.4 + 0.5 * f.joint * f.pw + 0.25 * f.support },
      { when: () => 1, score: (f) => (f.t === T.GAS && atk(f) ? -3.5 : 0) + (f.pl > 0.6 && atk(f) ? -3 : 0) + 0.3 * f.site },
    ],
  },
  {
    id: 'napoleon',
    weights: { gain: 1.1, adv: 1.2, risk: 0.8, chance: 0.62, focus: 1, noise: 0.3, loss: 0.95, support: 0.7 },
    style: { axis: 0, mass: 1.5, guard: 0.8, coast: 0.8 },
    radar: [5, 3, 3, 4, 2, 2],
    models: [
      { score: (f) => 1.3 * f.hub * mov(f) + atk(f) * f.pw * (f.guards <= 1 ? 2 : 0) },
      { score: (f) => 0.45 * f.support + 0.7 * f.joint * (atk(f) ? f.pw : 0.5) },
      { when: (c) => (c.mood > 0.4 ? 1.3 : 0.5), score: (f) => atk(f) * (0.1 * f.gain * f.pw + 1.4 * officer(f) * f.pw) },
      { score: (f) => 0.5 * f.site + 0.3 * f.grd },
      {
        score: (f) => atk(f) * 1.8 * f.pw + 0.07 * f.dChance
          + (f.t === T.ART || f.t === T.ATM || f.t === T.BMR || f.t === T.GB ? 1.6 * atk(f) * f.pw + 0.25 * pos(f.adv) : 0),
      },
    ],
  },
  {
    id: 'jeanne',
    weights: { adv: 1.38, risk: 0.82, loss: 0.97, focus: 1.3, chance: 0.6, noise: 0.35, info: 0.95, high: 1 },
    style: { axis: 0, mass: 1.6, guard: 0.75, coast: 0.8 },
    radar: [5, 2, 2, 4, 2, 1],
    models: [
      { score: (f, c, b) => b.towardAxis(f) * 1.5 + junior(f) * pos(f.adv) * 0.3 },
      { score: (f) => (f.site > 10 ? 3.5 : 0) + 6 * f.flag + 0.25 * f.site },
      { when: (c) => (c.mood > 0.4 || c.quiet > 3 ? 1.4 : 0.6), score: (f) => atk(f) * 2.4 * f.pw + 0.35 * pos(f.adv) },
      { score: (f) => 0.5 * Math.min(3, f.support) - (f.t === T.GAS && atk(f) ? 3 : 0) },
      { score: (f) => (atk(f) ? -9 * f.trap * (f.t === T.ENG ? -0.6 : 1) : 0) + rec(f) * 0.25 * f.info },
    ],
  },
  {
    id: 'shidakai',
    weights: { adv: 1.15, risk: 0.98, loss: 1.05, chance: 0.6, navy: 1.15, noise: 0.3, focus: 0.4 },
    style: { flag: [1.2, 1.2, 1.2], coast: 1.3, guard: 1 },
    radar: [3, 3, 3, 5, 4, 3],
    models: [
      { when: (c) => (c.cutMe ? 1.6 : 0.8), score: (f) => 0.45 * f.grd + 0.4 * f.site - 0.05 * f.loss },
      { score: (f) => (f.b === NAVY ? 0.9 * atk(f) * f.pw + 1.2 * f.hub * mov(f) : 0) + (f.exposed < 2 ? 0.07 * pos(f.dChance) : 0) },
      { when: (c) => (c.threat > 25 ? 1.3 : 0.7), score: (f) => 0.22 * neg(f.dThreat) - (f.pl > 0.55 ? 3 : 0) * atk(f) },
      { score: (f) => mov(f) * (f.adv > 0 ? 0.35 * f.steps + 1.1 * f.rail + (f.foes === 0 ? 0.7 : 0) : 0) },
      { score: (f) => atk(f) * (f.pw > 0.7 ? 1.8 : -1.2) + 0.25 * f.support },
    ],
  },
  {
    id: 'chinggis',
    weights: { info: 1.5, adv: 1.15, risk: 0.85, chance: 0.6, focus: 0.5, noise: 0.25, air: 1.15 },
    style: { axis: 0, mass: 1.1, guard: 0.9 },
    radar: [4, 3, 5, 5, 3, 4],
    models: [
      { score: (f) => Math.min(3, f.wins) * 1.1 + (junior(f) && f.wins ? 0.8 : 0) },
      { when: (c) => (c.known < 0.6 ? 1.2 : 0.7), score: (f) => 0.7 * rec(f) * f.info + atk(f) * (f.known >= 0.33 ? 2 * f.pw : -1.2) },
      { score: (f) => (IS_WEAPON[f.t] || f.t === T.ENG ? 0.9 * atk(f) * f.pw + 0.25 * pos(f.adv) : 0) + 0.3 * f.site },
      { score: (f) => 0.45 * Math.min(3, f.support) + 0.6 * f.joint * (atk(f) ? f.pw : 0.5) },
      { score: (f, c) => (c.opening ? 0.35 * f.site + 0.9 * f.hub * mov(f) : c.lead > 0 ? 0.45 * pos(f.adv) : 0.15 * neg(f.dThreat)) },
    ],
  },
  {
    id: 'takenaka',
    weights: { loss: 1.1, risk: 0.95, high: 1.25, chance: 0.58, adv: 1.08, noise: 0.2, guard: 1.1 },
    style: { flag: [1, 1.4, 1], guard: 1.3, decoy: 1 },
    radar: [2, 4, 4, 3, 2, 5],
    models: [
      { score: (f) => atk(f) * f.pw * Math.min(4.5, (4 * f.gain) / (f.v + 10)) + (f.site > 0 ? 0.35 * f.site : 0) },
      { score: (f) => atk(f) * (f.guards >= 3 ? -1.4 : 0) + (atk(f) && f.known > 0.9 && f.guards <= 1 ? 1.8 * f.pw : 0) },
      { when: (c) => (c.threat > 20 ? 1.2 : 0.8), score: (f) => 0.2 * neg(f.dThreat) - 0.12 * f.exposed },
      { score: (f) => (RANK[f.t] >= 7 && IS_INF[f.t] ? -1.4 * atk(f) * (1 - f.pw) : 0) + 0.35 * f.support },
      { score: (f) => atk(f) * (f.gain > 1.5 * f.loss ? 2.2 : -1) + 0.4 * f.grd },
    ],
  },
  {
    id: 'sennacherib',
    weights: { site: 1.4, adv: 1.15, navy: 1.2, loss: 1.02, chance: 0.6, focus: 0.8, noise: 0.25, guard: 1 },
    style: { axis: 0, coast: 1.2, mass: 1.2 },
    radar: [4, 3, 3, 2, 5, 3],
    models: [
      { score: (f) => 0.6 * f.site + (f.t === T.ENG || f.t === T.FRT ? 1.2 * (atk(f) * f.pw + 0.2 * pos(f.adv)) : 0) + 1 * f.hub * mov(f) },
      { when: (c) => (c.known < 0.5 ? 1.1 : 0.6), score: (f) => 0.55 * rec(f) * f.info - atk(f) * 4 * pos(0.55 - sure(f)) },
      { score: (f) => 0.09 * f.dChance + (IS_WEAPON[f.t] ? 0.25 * pos(f.adv) : 0) },
      { score: (f, c, b) => b.nearSite(f) * 1.5 - 0.07 * f.loss },
      { score: (f, c, b) => (f.site > 0 ? 1.8 : 0) + (b.hitsDepot(f) ? 4 : 0) + (f.b === NAVY && atk(f) ? 1.2 * f.pw : 0) },
    ],
  },
  {
    id: 'constantine',
    weights: { site: 1.45, support: 0.9, risk: 0.95, chance: 0.52, adv: 1.05, noise: 0.2, guard: 1.1 },
    style: { flag: [1, 1.4, 1], guard: 1.1, coast: 1.1 },
    radar: [3, 4, 3, 3, 4, 4],
    models: [
      { score: (f) => junior(f) * 0.3 * pos(f.adv) + 0.35 * f.site },
      { score: (f) => 1.9 * f.hub * mov(f) + (f.site > 0 ? 1.5 : 0) },
      { score: (f) => 0.45 * f.support + 0.65 * f.joint * (atk(f) ? f.pw : 0.5) },
      { score: (f) => atk(f) * (f.gain >= 1.2 * f.loss ? 1.6 : -2) },
      { when: (c) => (c.lead > 0.08 ? 1.4 : 0.6), score: (f, c) => (c.lead > 0.08 ? 0.45 * pos(f.adv) + 0.05 * f.dChance : 0.3 * f.grd + 0.1 * neg(f.dThreat)) },
    ],
  },
  {
    id: 'kimyusin',
    weights: { adv: 1.25, support: 0.9, risk: 0.85, chance: 0.58, focus: 0.9, noise: 0.25, guard: 1 },
    style: { axis: 0, mass: 1.3, guard: 1 },
    radar: [4, 4, 3, 3, 3, 4],
    models: [
      { score: (f, c, b) => b.fromEdge(f) * 1.2 + 0.5 * f.joint * (atk(f) ? f.pw : 0.5) },
      { when: (c) => (c.mood < -0.4 ? 1.6 : 0.5), score: (f) => atk(f) * 2.6 * f.pw + 0.2 * pos(f.adv) },
      { score: (f) => (f.b !== ARMY ? 0.9 * f.joint * (atk(f) ? f.pw : 0.4) : 0) + 0.15 * neg(f.dThreat) },
      { score: (f) => atk(f) * (f.pw >= 0.6 ? 2 : -0.8) - mov(f) * (f.adv <= 0 && f.dThreat >= 0 ? 1.2 : 0) },
      { score: (f, c, b) => b.nearestFirst(f) * 1.6 + 0.35 * f.site },
    ],
  },
  {
    id: 'catherine',
    weights: { info: 1.1, site: 1.3, support: 0.85, risk: 0.93, chance: 0.55, adv: 1.12, navy: 1.2, noise: 0.22, guard: 1.05 },
    style: { flag: [1, 1.4, 1], guard: 1.1, coast: 1.3, mass: 1.1 },
    radar: [3, 3, 4, 2, 5, 5],
    models: [
      { when: (c) => (c.opening || c.known < 0.5 ? 1.2 : 0.6), score: (f) => 0.6 * rec(f) * f.info + junior(f) * (0.25 * pos(f.adv) + 0.9 * atk(f) * f.pw) - atk(f) * 2.5 * pos(0.5 - sure(f)) },
      { score: (f) => 0.55 * f.site + 0.3 * f.grd + (f.site > 0 ? 1.3 : 0) },
      { score: (f) => 0.4 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.4 * f.pw : -0.8) },
      { when: (c) => (c.mood > 0.2 ? 1.3 : 0.9), score: (f) => officer(f) * (atk(f) * (f.pw > 0.75 ? 2.6 * f.pw : -1.2) + 0.2 * pos(f.adv)) },
      { score: (f) => 0.8 * f.joint * (atk(f) ? f.pw : 0.5) + (f.b === NAVY ? 1.1 * atk(f) * f.pw : 0) + 0.5 * f.fresh * (f.adv > 0 ? 1 : 0) },
    ],
  },
  {
    id: 'yangming',
    weights: { info: 1.15, risk: 0.9, chance: 0.58, adv: 1.15, support: 0.8, site: 1.1, noise: 0.22, guard: 1.05 },
    style: { flag: [1, 1.4, 1], guard: 1.1, mass: 1.1, decoy: 0.7 },
    radar: [4, 4, 4, 4, 3, 3],
    models: [
      { score: (f) => atk(f) * ((sure(f) > 0.7 ? 1.8 * f.pw : 0) - 3 * pos(0.55 - sure(f))) },
      { when: (c) => (c.opening || c.known < 0.5 ? 1.2 : 0.8), score: (f) => 0.6 * rec(f) * f.info + junior(f) * (0.2 * pos(f.adv) + 0.8 * atk(f) * f.pw) + 0.07 * f.dChance + 0.7 * f.again * mov(f) * (f.adv > 0 ? 1 : 0) },
      { when: (c) => (c.mood < -0.3 || c.siege > 0.3 || c.threat > 40 ? 1.5 : 0.6), score: (f) => atk(f) * 2.2 * f.pw + 0.16 * neg(f.dThreat) + 0.3 * f.grd },
      { score: (f) => atk(f) * f.pw * (2.4 - 1.1 * f.guards) + mov(f) * (f.foes === 0 ? 0.4 : -0.1 * f.foes) * pos(f.adv) },
      { when: (c) => (c.lead > 0.05 ? 1.3 : 0.9), score: (f) => atk(f) * (f.gain >= 1.2 * f.loss ? 1.4 : -2) + 0.35 * f.site + 0.12 * neg(f.dThreat) },
    ],
  },
  {
    id: 'franco',
    weights: { loss: 1.1, risk: 0.95, support: 1.0, guard: 1.15, adv: 1.12, chance: 0.6, noise: 0.2, high: 1.15 },
    style: { flag: [1, 1.6, 1], guard: 1.3, mass: 1.2, decoy: 0.6 },
    radar: [3, 5, 3, 2, 3, 5],
    models: [
      { score: (f) => 0.7 * f.fresh * (f.adv > 0 ? 1 : 0) + 0.6 * f.joint * (atk(f) ? f.pw : 0.5) },
      { when: (c) => (c.opening || c.known < 0.4 ? 1.2 : 0.8), score: (f) => 0.6 * rec(f) * f.info + atk(f) * ((sure(f) > 0.75 ? 1.6 * f.pw : 0) - 3 * pos(0.6 - sure(f))) },
      { score: (f) => 0.35 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.8 * f.pw : -0.6) + 0.12 * pos(f.adv) * Math.min(2, f.support) },
      { when: (c) => (c.quiet > 3 || c.mood < -0.4 ? 1.5 : 0.7), score: (f) => 0.5 * f.site + 0.08 * f.dChance + atk(f) * f.pw * (1.8 - 0.8 * f.guards) },
      { when: (c) => (c.threat > 30 || c.siege > 0.3 || c.late ? 1.3 : 0.8), score: (f) => 0.18 * neg(f.dThreat) + 0.35 * f.grd + (officer(f) ? 0.25 * Math.min(2, f.support) - 0.06 * f.loss : 0) },
    ],
  },
  {
    id: 'aguda',
    weights: { adv: 1.3, risk: 0.82, chance: 0.6, support: 0.9, focus: 0.7, noise: 0.28, guard: 0.95, navy: 0.95 },
    style: { axis: 0, mass: 1.3, guard: 0.9, coast: 0.9 },
    radar: [5, 2, 3, 5, 2, 2],
    models: [
      { score: (f) => atk(f) * (sure(f) > 0.65 ? 0.12 * f.gain * f.pw : -2.5 * pos(0.5 - sure(f))) },
      { when: (c) => (c.mood > 0.2 || c.lead > 0 ? 1.3 : 0.9), score: (f) => atk(f) * f.pw * (2.4 - 1.0 * f.guards) + mov(f) * (f.foes === 0 && f.adv > 0 ? 0.6 : 0) },
      { score: (f) => 0.4 * Math.min(3, f.support) * (f.adv > 0 ? 1 : 0.4) + atk(f) * (f.support >= 1 ? 1.1 * f.pw : 0) },
      { score: (f) => 0.55 * f.site + 0.7 * f.hub * mov(f) + 0.2 * f.grd },
      { when: (c) => (c.late || c.lead < -0.05 ? 1.2 : 0.9), score: (f) => atk(f) * (f.gain >= 1.3 * f.loss ? 1.9 : -1.4) },
    ],
  },
  {
    id: 'alexander',
    weights: { adv: 1.3, risk: 0.8, chance: 0.6, loss: 0.97, support: 0.95, focus: 0.8, guard: 0.9, noise: 0.28 },
    style: { axis: 0, mass: 1.2, guard: 0.85, coast: 1.1 },
    radar: [5, 2, 3, 5, 4, 1],
    models: [
      { when: (c) => (c.mood >= -0.3 ? 1.1 : 0.8), score: (f) => atk(f) * f.pw * (f.guards <= 1 ? 2.3 : -0.4) + 0.25 * Math.min(2, f.support) * f.grd },
      { when: (c) => (c.quiet > 2 || c.siege > 0.3 ? 1.4 : 0.8), score: (f) => (IS_WEAPON[f.t] || f.t === T.ENG ? 1.1 * atk(f) * f.pw + 0.35 * pos(f.adv) : 0) + 1.0 * f.fresh * (f.adv > 0 ? 1 : 0) },
      { score: (f) => officer(f) * (atk(f) * (f.pw > 0.6 ? 1.9 * f.pw : -0.8) + 0.35 * pos(f.adv)) + 0.25 * f.info },
      { score: (f) => 0.95 * f.joint * (atk(f) ? f.pw : 0.55) + 0.2 * Math.min(3, f.support) },
      { when: (c) => (c.lead > 0.03 || c.opening ? 1.2 : 0.8), score: (f) => 0.5 * f.site + 1.0 * f.hub * mov(f) },
    ],
  },
  {
    id: 'sessai',
    weights: { loss: 1.08, risk: 0.93, support: 1.05, guard: 1.15, site: 1.2, adv: 1.1, chance: 0.57, noise: 0.2, high: 1.12 },
    style: { flag: [1, 1.6, 1], guard: 1.3, coast: 1.1, mass: 1.1 },
    radar: [2, 5, 4, 2, 4, 5],
    models: [
      { score: (f) => 0.14 * Math.min(3, f.support) + 0.45 * f.joint * (atk(f) ? f.pw : 0.3) },
      { when: (c) => (c.threat > 25 || c.siege > 0.3 || c.opening ? 1.3 : 0.8), score: (f) => 0.19 * neg(f.dThreat) - 0.08 * pos(f.dThreat) + 0.4 * f.grd },
      { score: (f) => atk(f) * (f.gain > 1.5 * f.loss ? 2.4 * f.pw : -1.1) + 0.05 * f.dChance },
      { when: (c) => (c.lead > 0 ? 1.2 : 0.9), score: (f) => 0.6 * f.site + 0.9 * f.hub * mov(f) },
      { score: (f) => junior(f) * (1.3 * atk(f) * f.pw + 0.4 * pos(f.adv)) + 1.0 * f.fresh * (f.adv > 0 ? 1 : 0) + 0.3 * rec(f) * f.info },
    ],
  },
  {
    id: 'garibaldi',
    weights: { adv: 1.3, risk: 0.82, chance: 0.6, loss: 0.97, support: 1, guard: 0.92, site: 1.05, noise: 0.28 },
    style: { axis: 1, mass: 1.15, guard: 0.9, coast: 1.2 },
    radar: [4, 2, 3, 5, 4, 2],
    models: [
      { score: (f) => junior(f) * (1.6 * atk(f) * f.pw + 0.4 * pos(f.adv) + 0.15 * Math.min(3, f.support)) },
      { score: (f) => 0.6 * f.joint * (atk(f) ? f.pw : 0.45) + 0.15 * Math.min(3, f.support) },
      { when: (c) => (c.mood >= -0.5 ? 1.1 : 0.8), score: (f) => atk(f) * f.pw * (f.guards <= 1 ? 2.1 : -0.3) + mov(f) * (f.foes === 0 ? 0.3 : 0) * pos(f.adv) + 0.8 * f.rail * mov(f) * (f.adv > 0 ? 1 : 0) },
      { when: (c) => (c.lead > 0.03 ? 1.4 : 0.8), score: (f) => 0.5 * f.site + 0.9 * f.hub * mov(f) + 1.0 * f.fresh * (f.adv > 0 ? 1 : 0) },
      { when: (c) => (c.threat > 30 || c.siege > 0.3 ? 1.4 : 0.9), score: (f) => 0.2 * neg(f.dThreat) + 0.3 * f.grd + atk(f) * (f.pw > 0.75 ? 1.2 : 0) },
    ],
  },
  {
    id: 'caocao',
    weights: { adv: 1.2, risk: 0.88, chance: 0.58, support: 1.05, site: 1.15, guard: 1, info: 1.05, noise: 0.22 },
    style: { axis: 0, mass: 1.15, guard: 1.05, coast: 1 },
    radar: [4, 3, 4, 4, 2, 3],
    models: [
      { when: (c) => (c.opening || c.lead > 0.03 ? 1.2 : 0.9), score: (f) => 0.55 * f.site + 1.0 * f.hub * mov(f) },
      { score: (f) => atk(f) * 1.7 * f.pw + 0.9 * f.fresh * (f.adv > 0 ? 1 : 0) + 0.3 * rec(f) * f.info },
      { when: (c) => (c.threat > 30 || c.siege > 0.3 ? 1.3 : 0.9), score: (f) => 0.3 * Math.min(3, f.support) + 0.35 * f.grd + 0.12 * neg(f.dThreat) },
      { score: (f) => atk(f) * (f.gain >= 1.3 * f.loss ? 2.3 * f.pw : -1.4) + 0.14 * neg(f.dThreat) },
      { when: (c) => (c.late || c.quiet > 2 ? 1.4 : 0.9), score: (f) => mov(f) * (f.adv > 0 ? 0.25 * f.steps + 0.9 * f.rail : 0) + 0.35 * pos(f.adv) + atk(f) * 0.9 * f.pw },
    ],
  },
  {
    id: 'saladin',
    weights: { adv: 1.15, risk: 0.9, chance: 0.58, loss: 1.03, support: 1.1, site: 1.15, guard: 1.08, noise: 0.22 },
    style: { flag: [1, 1.4, 1], mass: 1.15, guard: 1.15, coast: 0.95 },
    radar: [3, 4, 3, 3, 3, 5],
    models: [
      { when: (c) => (c.opening || c.mood < -0.3 ? 1.3 : 0.9), score: (f) => 0.22 * Math.min(3, f.support) + 0.4 * f.joint * (atk(f) ? f.pw : 0.35) + 0.6 * f.fresh * (f.adv > 0 ? 1 : 0) },
      { score: (f) => 0.55 * f.site + 1.0 * f.hub * mov(f) + 0.06 * f.dChance },
      { score: (f) => atk(f) * (f.pw > 0.65 ? 1.9 * f.pw : -1.3) + 0.08 * neg(f.dThreat) },
      { when: (c) => (c.threat > 30 || c.quiet > 2 ? 1.3 : 0.9), score: (f) => junior(f) * (1.3 * atk(f) * f.pw + 0.4 * pos(f.adv)) + 0.15 * neg(f.dThreat) + atk(f) * (f.gain > 1.4 * f.loss ? 1.6 * f.pw : 0) },
      { when: (c) => (c.lead > 0.03 || c.siege > 0.3 || c.late ? 1.4 : 0.8), score: (f) => 0.45 * f.grd + 0.14 * neg(f.dThreat) + atk(f) * (f.pw > 0.75 ? 1.5 : 0) },
    ],
  },
];

export const PERSONA_BY_ID = Object.fromEntries(PERSONAS.map((p) => [p.id, p]));
export const personaStyles = () => PERSONAS.map((p) => p.style);
