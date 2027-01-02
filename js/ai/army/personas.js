// 20 位人物在陸軍棋裡的棋風：佈陣風格與五個心智模型。
// 權重與陸海空全域共用；模型的名稱與要旨相同，只是換成陸軍棋看得到的特徵來判斷。
//
// f：brain.features() 的特徵；c：brain.situation() 的局勢摘要；b：大腦本身。
import { RAIL } from '../../core/army/board.js';
import { T, VALUE } from '../../core/army/pieces.js';
import { PERSONAS } from '../personas.js';

const atk = (f) => (f.kind === 'attack' ? 1 : 0);
const mov = (f) => (f.kind === 'move' ? 1 : 0);
const pos = (x) => (x > 0 ? x : 0);
const neg = (x) => (x < 0 ? -x : 0);
const sure = (f) => Math.max(f.pw, f.pl, f.pb);
const big = (f) => (f.t >= T.COR && f.t <= T.BRG ? 1 : 0); // 軍長、師長、旅長
const small = (f) => (VALUE[f.t] <= 10 ? 1 : 0); // 連長、排長
const tool = (f) => (f.t === T.ENG || f.t === T.BOM ? 1 : 0);

const ARMY = {
  sunwu: {
    style: { guard: 1.2, decoy: 0.6, bold: 0.35, mass: 0.9 },
    models: [
      { when: (c) => (c.known < 0.45 ? 1.3 : 0.6), score: (f) => atk(f) * (small(f) * 1.1 * f.info - (small(f) ? 1 : 5) * pos(0.6 - sure(f))) },
      { score: (f) => atk(f) * (0.12 * f.gain * f.pw - 0.16 * f.v * f.pb) + 0.35 * f.site },
      { when: (c) => (c.threat > 14 || c.siege > 0.3 ? 1.3 : 1), score: (f) => 0.18 * neg(f.dThreat) - 0.1 * pos(f.dThreat) + 0.4 * f.grd + atk(f) * (f.pw > 0.8 ? 2.5 : 0) },
      { score: (f) => atk(f) * f.pw * (2.4 - 0.9 * f.guards) + mov(f) * (f.foes === 0 ? 0.35 : -0.12 * f.foes) * pos(f.adv) },
      { when: (c) => (c.quiet > 3 || c.mood < -0.6 ? 1.2 : 0.4), score: (f) => 1.4 * f.fresh + 0.08 * f.dChance },
    ],
  },
  zhuge: {
    style: { guard: 1.4, decoy: 0.3, bold: 0.35, mass: 0.9 },
    models: [
      { score: (f) => 0.8 * pos(f.site) + mov(f) * (RAIL[f.to] && f.adv > 0 ? 0.5 : 0) },
      { when: (c) => (c.siege > 0.3 || c.lead < -0.05 ? 1.4 : 1), score: (f) => 0.2 * neg(f.dThreat) - 0.12 * pos(f.dThreat) - 0.05 * f.loss + (mov(f) && f.foes > 0 && f.support < 1 ? -1.4 : 0) },
      { score: (f) => 0.55 * Math.min(3, f.support) + 0.3 * f.grd },
      { score: (f) => atk(f) * (f.support >= 1 ? 1.1 * Math.min(3, f.support) * f.pw : -0.8) },
      { when: (c) => (c.late || c.quiet > 3 ? 1.3 : 0.8), score: (f) => 0.35 * pos(f.adv) + 0.9 * f.again * mov(f) * (f.adv > 0 ? 1 : 0) },
    ],
  },
  rommel: {
    style: { mass: 1.5, guard: 0.7, bold: 0.8, noise: 1 },
    models: [
      { when: (c) => (c.mood >= -0.5 ? 1.1 : 0.7), score: (f) => mov(f) * (f.adv > 0 ? 0.35 * f.steps + 1.4 * f.rail : 0) + 0.3 * pos(f.adv) },
      { score: (f) => big(f) * (0.35 * pos(f.adv) + 1.4 * atk(f) * f.pw) + 0.25 * f.info },
      { score: (f) => atk(f) * f.pw * (f.guards <= 1 ? 2.4 : -0.6) + mov(f) * (f.foes === 0 && f.adv > 0 ? 0.8 : 0) },
      { score: (f, c, b) => b.towardAxis(f) * 1.4 + 0.25 * f.support },
      { score: (f) => atk(f) * (f.pl > 0.6 ? -3 : 0) + 0.3 * pos(f.site) },
    ],
  },
  napoleon: {
    style: { mass: 1.5, guard: 0.8, bold: 0.8 },
    models: [
      { score: (f, c, b) => 1.6 * b.center(f) + atk(f) * f.pw * (f.guards <= 1 ? 1.6 : 0) },
      { score: (f) => 0.45 * f.support + atk(f) * f.pw * (f.support >= 2 ? 1.6 : 0) },
      { when: (c) => (c.mood > 0.4 ? 1.3 : 0.5), score: (f) => atk(f) * (0.1 * f.gain * f.pw + 1.4 * big(f) * f.pw) },
      { score: (f) => 0.8 * pos(f.site) + 0.3 * f.grd },
      { score: (f) => atk(f) * 1.8 * f.pw + 0.07 * f.dChance + (f.t === T.BOM || f.t === T.DIV ? 1.2 * atk(f) * (f.pw + f.pb) + 0.25 * pos(f.adv) : 0) },
    ],
  },
  jeanne: {
    style: { mass: 1.6, guard: 0.75, bold: 0.9 },
    models: [
      { score: (f, c, b) => b.towardAxis(f) * 1.5 + small(f) * pos(f.adv) * 0.3 },
      { score: (f, c, b) => 6 * f.flag + 2.5 * b.nearFlag(f) },
      { when: (c) => (c.mood > 0.4 || c.quiet > 3 ? 1.4 : 0.6), score: (f) => atk(f) * 2.4 * f.pw + 0.35 * pos(f.adv) },
      { score: (f) => 0.5 * Math.min(3, f.support) - (f.t === T.BOM && atk(f) ? 2.5 : 0) },
      { score: (f) => atk(f) * (-9 * f.trap * (f.t === T.ENG ? -0.6 : 1) + small(f) * 0.6 * f.info) },
    ],
  },
  shidakai: {
    style: { mass: 0.8, guard: 1, decoy: 0.6, bold: 0.4 },
    models: [
      { when: (c) => (c.siege > 0.3 ? 1.6 : 0.8), score: (f) => 0.5 * f.grd + 0.4 * f.site - 0.05 * f.loss },
      { score: (f) => atk(f) * f.pw * (f.guards === 0 ? 2 : 0) + mov(f) * (RAIL[f.to] || f.site > 0 ? 0.4 : 0) + (f.exposed < 2 ? 0.07 * pos(f.dChance) : 0) },
      { when: (c) => (c.threat > 12 ? 1.3 : 0.7), score: (f) => 0.22 * neg(f.dThreat) - atk(f) * (f.pl > 0.55 ? 3 : 0) },
      { score: (f) => mov(f) * (f.adv > 0 ? 0.35 * f.steps + 1.1 * f.rail + (f.foes === 0 ? 0.7 : 0) : 0) },
      { score: (f) => atk(f) * (f.pw > 0.7 ? 1.8 : -1.2) + 0.25 * f.support },
    ],
  },
  chinggis: {
    style: { mass: 1.1, guard: 0.9, bold: 0.3 },
    models: [
      { score: (f) => Math.min(3, f.wins) * 1.1 + (small(f) && f.wins ? 0.8 : 0) },
      { when: (c) => (c.known < 0.6 ? 1.2 : 0.7), score: (f) => atk(f) * (small(f) * 0.7 * f.info + (f.known >= 0.33 ? 2 * f.pw : small(f) ? 0 : -1.2)) },
      { score: (f) => tool(f) * (0.9 * atk(f) * (f.pw + f.pb) + 0.3 * pos(f.adv)) },
      { score: (f) => 0.45 * Math.min(3, f.support) + atk(f) * f.pw * (f.support >= 1 ? 0.8 : 0) },
      { score: (f, c, b) => (c.opening ? 0.7 * pos(f.site) + 0.6 * b.fromEdge(f) : c.lead > 0 ? 0.45 * pos(f.adv) : 0.15 * neg(f.dThreat)) },
    ],
  },
  takenaka: {
    style: { guard: 1.3, decoy: 0.8, bold: 0.2 },
    models: [
      { score: (f) => atk(f) * (f.pw + 0.8 * f.pb) * Math.min(4.5, (4 * f.gain) / (f.v + 10)) + 0.35 * pos(f.site) },
      { score: (f) => atk(f) * (f.guards >= 3 ? -1.4 : f.guards <= 1 ? (f.known > 0.9 ? 2.4 : 1.2) * f.pw : 0) },
      { when: (c) => (c.threat > 10 ? 1.2 : 0.8), score: (f) => 0.2 * neg(f.dThreat) - 0.12 * f.exposed },
      { score: (f) => (f.t <= T.COR ? -1.4 * atk(f) * (1 - f.pw) - 0.3 * pos(f.adv) : 0) + 0.35 * f.support },
      { score: (f) => atk(f) * (f.gain > 1.5 * f.loss ? 2.2 : -1) + 0.4 * f.grd },
    ],
  },
  sennacherib: {
    style: { mass: 1.2, guard: 1.1, bold: 0.7 },
    models: [
      { score: (f) => 0.7 * pos(f.site) + mov(f) * (f.adv > 0 ? 0.6 * f.rail : 0) + (f.t === T.ENG ? 1.2 * atk(f) * f.pw + 0.25 * pos(f.adv) : 0) },
      { when: (c) => (c.known < 0.5 ? 1.1 : 0.6), score: (f) => atk(f) * (small(f) * f.info - (small(f) ? 1 : 4) * pos(0.55 - sure(f))) },
      { score: (f) => 0.09 * f.dChance + (f.t === T.DIV || f.t === T.BRG ? 0.25 * pos(f.adv) : 0) },
      { score: (f, c, b) => b.nearFlag(f) * 1.5 - 0.07 * f.loss },
      { score: (f) => atk(f) * f.pw * (RAIL[f.to] ? 2 : 0) },
    ],
  },
  constantine: {
    style: { guard: 1.2, bold: 0.5 },
    models: [
      { score: (f, c, b) => small(f) * (0.3 * pos(f.adv) + 0.8 * b.fromEdge(f)) },
      { score: (f, c, b) => 0.9 * pos(f.site) + 0.9 * b.center(f) },
      { score: (f) => 0.45 * f.support + atk(f) * (f.support >= 2 ? 1.5 * f.pw : f.support >= 1 ? 0.4 * f.pw : -0.6) },
      { score: (f) => atk(f) * (f.gain >= 1.2 * f.loss ? 1.6 : -2) },
      { when: (c) => (c.lead > 0.08 ? 1.4 : 0.6), score: (f, c) => (c.lead > 0.08 ? 0.45 * pos(f.adv) + 0.05 * f.dChance : 0.3 * f.grd + 0.1 * neg(f.dThreat)) },
    ],
  },
  kimyusin: {
    style: { mass: 1.3, bold: 0.6 },
    models: [
      { score: (f, c, b) => 1.5 * b.fromEdge(f) + 0.25 * f.support },
      { when: (c) => (c.mood < -0.4 ? 1.6 : 0.5), score: (f) => atk(f) * 2.6 * f.pw + 0.2 * pos(f.adv) },
      { score: (f) => tool(f) * (atk(f) * (f.pw + f.pb) + 0.25 * pos(f.adv)) + 0.15 * neg(f.dThreat) },
      { score: (f) => atk(f) * (f.pw >= 0.6 ? 2 : -0.8) - mov(f) * (f.adv <= 0 && f.dThreat >= 0 ? 1.2 : 0) },
      { score: (f, c, b) => b.nearestFirst(f) * 1.6 + 0.3 * pos(f.site) },
    ],
  },
  catherine: {
    style: { guard: 1.1, mass: 1.2, decoy: 0.4, bold: 0.6 },
    models: [
      { when: (c) => (c.opening || c.known < 0.45 ? 1.2 : 0.6), score: (f) => small(f) * (1.3 * atk(f) * f.info + 0.5 * pos(f.adv)) - atk(f) * (small(f) ? 0.5 : 2) * pos(0.5 - sure(f)) },
      { score: (f) => 0.8 * pos(f.site) + 0.25 * f.grd },
      { score: (f) => 0.35 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.6 * f.pw : -0.5) },
      { when: (c) => (c.mood > 0.2 ? 1.3 : 0.9), score: (f) => big(f) * (atk(f) * (f.pw > 0.7 ? 2.8 * f.pw : -0.6) + 0.35 * pos(f.adv)) },
      { score: (f) => tool(f) * (1.1 * atk(f) * (f.pw + f.pb) + 0.25 * pos(f.adv)) + 0.6 * f.fresh * (f.adv > 0 ? 1 : 0) },
    ],
  },
  yangming: {
    style: { guard: 1.1, mass: 1.1, decoy: 0.6, bold: 0.6 },
    models: [
      { score: (f) => atk(f) * ((sure(f) > 0.7 ? 1.8 * f.pw : 0) - (small(f) ? 0.6 : 3) * pos(0.55 - sure(f))) },
      { when: (c) => (c.opening || c.known < 0.45 ? 1.2 : 0.8), score: (f) => small(f) * (1.2 * atk(f) * f.info + 0.35 * pos(f.adv)) + 0.07 * f.dChance + 0.7 * f.again * mov(f) * (f.adv > 0 ? 1 : 0) },
      { when: (c) => (c.mood < -0.3 || c.siege > 0.3 || c.threat > 14 ? 1.5 : 0.6), score: (f) => atk(f) * 2.2 * f.pw + 0.16 * neg(f.dThreat) + 0.3 * f.grd },
      { score: (f) => atk(f) * f.pw * (2.4 - 0.9 * f.guards) + mov(f) * (f.foes === 0 ? 0.4 : -0.1 * f.foes) * pos(f.adv) },
      { when: (c) => (c.lead > 0.05 ? 1.3 : 0.9), score: (f) => atk(f) * (f.gain >= 1.2 * f.loss ? 1.4 : -2) + 0.5 * pos(f.site) + 0.12 * neg(f.dThreat) },
    ],
  },
  franco: {
    style: { guard: 1.3, mass: 1.2, decoy: 0.5, bold: 0.5 },
    models: [
      { score: (f) => 0.8 * f.fresh * (f.adv > 0 ? 1 : 0) + tool(f) * (0.8 * atk(f) * (f.pw + f.pb) + 0.2 * pos(f.adv)) },
      { when: (c) => (c.opening || c.known < 0.4 ? 1.2 : 0.8), score: (f) => small(f) * 0.9 * atk(f) * f.info + atk(f) * ((sure(f) > 0.75 ? 1.6 * f.pw : 0) - (small(f) ? 0.6 : 3) * pos(0.6 - sure(f))) },
      { score: (f) => 0.35 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.8 * f.pw : -0.6) + 0.12 * pos(f.adv) * Math.min(2, f.support) },
      { when: (c) => (c.quiet > 3 || c.mood < -0.4 ? 1.5 : 0.7), score: (f) => 0.6 * pos(f.site) + 0.08 * f.dChance + atk(f) * f.pw * (1.8 - 0.8 * f.guards) },
      { when: (c) => (c.threat > 12 || c.siege > 0.3 || c.late ? 1.3 : 0.8), score: (f) => 0.18 * neg(f.dThreat) + 0.35 * f.grd + big(f) * (0.25 * Math.min(2, f.support) - 0.06 * f.loss) },
    ],
  },
  aguda: {
    style: { guard: 0.9, mass: 1.3, decoy: 0.4, bold: 0.9 },
    models: [
      { score: (f) => atk(f) * (sure(f) > 0.65 ? 0.3 * f.gain * f.pw : -(small(f) ? 0.5 : 2.5) * pos(0.5 - sure(f))) },
      { when: (c) => (c.mood > 0.2 || c.lead > 0 ? 1.3 : 0.9), score: (f) => atk(f) * f.pw * (2.4 - 0.9 * f.guards) + mov(f) * (f.foes === 0 && f.adv > 0 ? 0.6 : 0) },
      { score: (f) => 0.4 * Math.min(3, f.support) * (f.adv > 0 ? 1 : 0.4) + atk(f) * (f.support >= 1 ? 1.1 * f.pw : 0) },
      { score: (f) => 0.75 * pos(f.site) + 0.2 * f.grd },
      { when: (c) => (c.late || c.lead < -0.05 ? 1.2 : 0.9), score: (f) => atk(f) * (f.gain >= 1.3 * f.loss ? 1.9 : -1.4) },
    ],
  },
  alexander: {
    style: { guard: 0.85, mass: 1.2, decoy: 0.5, bold: 1 },
    models: [
      { when: (c) => (c.mood >= -0.3 ? 1.1 : 0.8), score: (f) => atk(f) * f.pw * (f.guards <= 1 ? 2.3 : -0.4) + 0.25 * Math.min(2, f.support) * f.grd },
      { when: (c) => (c.quiet > 2 || c.siege > 0.3 ? 1.4 : 0.8), score: (f) => tool(f) * (1.1 * atk(f) * (f.pw + f.pb) + 0.35 * pos(f.adv)) + 1.0 * f.fresh * (f.adv > 0 ? 1 : 0) },
      { score: (f) => big(f) * (atk(f) * (f.pw > 0.6 ? 2.1 * f.pw : -0.8) + 0.4 * pos(f.adv)) },
      { score: (f) => 0.4 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.2 * f.pw : 0) },
      { when: (c) => (c.lead > 0.03 || c.opening ? 1.2 : 0.8), score: (f) => 0.8 * pos(f.site) + 0.15 * pos(f.adv) },
    ],
  },
  sessai: {
    style: { guard: 1.3, mass: 1.1, decoy: 0.8, bold: 0.4 },
    models: [
      { score: (f) => 0.35 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.6 * f.pw : -0.2) },
      { when: (c) => (c.threat > 10 || c.siege > 0.3 || c.opening ? 1.3 : 0.8), score: (f) => 0.19 * neg(f.dThreat) + 0.3 * f.grd + atk(f) * (f.pw > 0.8 ? 1.6 : 0) },
      { score: (f) => atk(f) * (f.gain > 1.3 * f.loss ? 2.6 * f.pw : small(f) ? 0 : -0.9) + 0.05 * f.dChance },
      { when: (c) => (c.lead > 0 ? 1.2 : 0.9), score: (f) => 0.8 * pos(f.site) },
      { score: (f) => small(f) * (atk(f) * (1.5 * f.pw + 0.3 * f.info) + 0.3 * pos(f.adv)) + 0.8 * f.fresh * (f.adv > 0 ? 1 : 0) },
    ],
  },
  garibaldi: {
    style: { guard: 0.95, mass: 1.15, decoy: 0.5, bold: 0.8 },
    models: [
      { score: (f) => small(f) * (atk(f) * (2.1 * f.pw + 0.6 * f.info) + 0.45 * pos(f.adv) + 0.25 * Math.min(3, f.support)) },
      { score: (f) => 0.35 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.5 * f.pw : 0) },
      { when: (c) => (c.mood >= -0.5 ? 1.1 : 0.8), score: (f) => atk(f) * f.pw * (f.guards <= 1 ? 2.2 : -0.3) + mov(f) * (f.foes === 0 ? 0.3 : 0) * pos(f.adv) },
      { when: (c) => (c.lead > 0.03 ? 1.4 : 0.8), score: (f) => 0.7 * pos(f.site) + 0.8 * f.fresh * (f.adv > 0 ? 1 : 0) },
      { when: (c) => (c.threat > 12 || c.siege > 0.3 ? 1.4 : 0.9), score: (f) => 0.2 * neg(f.dThreat) + 0.3 * f.grd + atk(f) * (f.pw > 0.75 ? 1.1 : 0) },
    ],
  },
  caocao: {
    style: { guard: 1.05, mass: 1.15, decoy: 0.8, bold: 0.7 },
    models: [
      { when: (c) => (c.opening || c.lead > 0.03 ? 1.2 : 0.9), score: (f) => 0.9 * pos(f.site) + 0.15 * pos(f.adv) },
      { score: (f) => atk(f) * 1.8 * f.pw + 0.9 * f.fresh * (f.adv > 0 ? 1 : 0) },
      { when: (c) => (c.threat > 12 || c.siege > 0.3 ? 1.3 : 0.9), score: (f) => 0.3 * Math.min(3, f.support) + 0.3 * f.grd + 0.12 * neg(f.dThreat) + atk(f) * (f.support >= 1 ? 0.9 * f.pw : 0) },
      { score: (f) => atk(f) * (f.gain >= 1.3 * f.loss ? 2.4 * f.pw : small(f) ? 0 : -1.2) + 0.14 * neg(f.dThreat) },
      { when: (c) => (c.late || c.quiet > 2 ? 1.4 : 0.9), score: (f) => 0.45 * pos(f.adv) + 0.7 * f.again * mov(f) * (f.adv > 0 ? 1 : 0) + atk(f) * 1.1 * f.pw },
    ],
  },
  saladin: {
    style: { guard: 1.15, mass: 1.15, decoy: 0.8, bold: 0.6 },
    models: [
      { when: (c) => (c.opening || c.mood < -0.3 ? 1.3 : 0.9), score: (f) => 0.35 * Math.min(3, f.support) + atk(f) * (f.support >= 1 ? 1.4 * f.pw : -0.1) + 0.6 * f.fresh * (f.adv > 0 ? 1 : 0) },
      { score: (f) => 0.9 * pos(f.site) + 0.06 * f.dChance + 0.15 * pos(f.adv) },
      { score: (f) => atk(f) * (f.pw > 0.6 ? 2.1 * f.pw : small(f) ? 0 : -1) + 0.08 * neg(f.dThreat) },
      { when: (c) => (c.threat > 12 || c.quiet > 2 ? 1.3 : 0.9), score: (f) => small(f) * (1.6 * atk(f) * f.pw + 0.4 * pos(f.adv)) + 0.15 * neg(f.dThreat) + atk(f) * (f.gain > 1.4 * f.loss ? 1.6 * f.pw : 0) },
      { when: (c) => (c.lead > 0.03 || c.siege > 0.3 || c.late ? 1.4 : 0.8), score: (f) => 0.4 * f.grd + 0.15 * neg(f.dThreat) + atk(f) * (f.pw > 0.75 ? 1.6 : 0) },
    ],
  },
};

export const ARMY_PERSONAS = PERSONAS.map(({ id, weights }) => ({ id, weights, ...ARMY[id] }));
export const ARMY_BY_ID = Object.fromEntries(ARMY_PERSONAS.map((p) => [p.id, p]));
export const armyStyles = () => ARMY_PERSONAS.map((p) => p.style);
