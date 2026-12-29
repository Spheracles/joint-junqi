// 幕僚建議的完整性：跑許多局，確認每一則建議都合法、有路線可畫、說明文字與數字都齊全。
// 用法：node test/advice.mjs [起始編號] [秒數] [army|theater]
import { createHost, LEVELS } from '../js/ai/host.js';
import { PERSONAS } from '../js/ai/personas.js';
import { GAMES } from '../js/core/games.js';
import { Match } from '../js/ui/match.js';

LEVELS.max.ms = 12;
LEVELS.max.rolls = { theater: 8, army: 60 };
const off = Number(process.argv[2] || 0);
const until = Date.now() + Number(process.argv[3] || 30) * 1000;
const game = process.argv[4] || 'theater';
const { CELLS, allActions, anyAction, isLegal, orderPath } = GAMES[game];
const cfgOf = (g) => (game === 'army' ? { game, mine: g % 5 ? 'gone' : 'stay', rounds: 80, quiet: 25 } : { game, mode: g % 4 === 3 ? 'single' : 'joint', rounds: 60, quiet: 25 });
const faults = new Map();
const kinds = {};
let games = 0;
let cards = 0;

function check(m, V, x) {
  cards++;
  kinds[x.a.k] = (kinds[x.a.k] || 0) + 1;
  const path = orderPath(V, x.a);
  const still = x.a.k === 'purge' || x.a.k === 'mark';
  if (path.length < (still ? 1 : 2) || path.some((c) => !(c >= 0 && c < CELLS))) throw new Error(`路線有誤 ${JSON.stringify(x.a)} ${path}`);
  if (![x.title, x.line, x.tail, x.modelName, x.risk].every((v) => typeof v === 'string' && v && !/undefined|NaN|null/.test(v))) throw new Error(`說明缺漏 ${JSON.stringify(x)}`);
  if (/undefined|NaN|null/.test(x.facts.join())) throw new Error(`事實有誤 ${x.facts}`);
  if (!x.minds.every(Number.isFinite)) throw new Error('模型數值有誤');
  if (!isLegal(m.S, x.a)) throw new Error(`建議了不合法的行動 ${JSON.stringify(x.a)}`);
}

for (let g = off; Date.now() < until; g++) {
  const host = createHost();
  const who = PERSONAS[g % 11].id;
  const foe = PERSONAS[(g * 3 + 5) % 11].id;
  const seed = 5900 + g * 31;
  const deploys = [host.deploy({ persona: who, seed, game }), host.deploy({ persona: foe, seed: seed + 1, game })];
  const m = new Match({ kind: 'adviser', deploys, cfg: cfgOf(g), seed, seats: [{ type: 'human', name: '甲' }, { type: 'ai', name: '乙', persona: foe }] });
  host.open({ key: 0, persona: who, seed: seed + 77, level: 'max', game });
  host.open({ key: 1, persona: foe, seed, level: 'easy', game });
  for (let n = 0; !m.over; n++) {
    const side = m.S.side;
    const V = m.view(side);
    const arg = (x) => ({ key: side, V: structuredClone(V), intel: structuredClone(m.its[side].toJSON()), foeP: structuredClone(m.foeGuess(side)), ...x });
    let a = anyAction(m.S);
    try {
      if (side) a = host.think(arg()).a;
      else {
        const r = host.advise(arg());
        if (r.best) {
          check(m, V, r.best);
          a = r.best.a;
        }
        r.branches.forEach((b) => b.list.forEach((x) => check(m, V, x)));
        const all = n % 6 ? [] : allActions(V);
        if (all.length) host.advise(arg({ only: all[(n * 7) % all.length].p })).piece.forEach((x) => check(m, V, x));
      }
      if (!isLegal(m.S, a)) throw new Error(`不合法 ${JSON.stringify(a)}`);
    } catch (e) {
      const key = (e.stack || String(e)).split('\n').slice(0, 4).join('\n');
      faults.set(key, (faults.get(key) || 0) + 1);
      a = anyAction(m.S);
    }
    const ev = m.act(a);
    host.note({ key: side, V, a });
    host.feel({ key: 0, ev, side: 0 });
    host.feel({ key: 1, ev, side: 1 });
  }
  games++;
}
for (const [k, n] of faults) console.log(`${n} 次 ${k}`);
console.log(`${games} 局、${cards} 則建議，${faults.size ? '有錯誤' : '全部正確'}`, JSON.stringify(kinds));
process.exitCode = faults.size ? 1 : 0;
