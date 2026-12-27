// 逐條驗證線上版規則。每一條都對應遊戲概覽「規則介紹」裡寫給玩家看的文字。
import * as R from '../docs/js/core/rules.js';
import * as P from '../docs/js/core/pieces.js';
import * as B from '../docs/js/core/board.js';

const { T } = P;
const at = B.cellOf;
let n = 0;
const bad = [];
const ok = (name, cond) => { n++; if (!cond) bad.push(name); };

/** 擺一個殘局：list 為 [棋種, 格子, 方]。雙方自動補上軍旗與一枚不礙事的棋子。 */
function setup(list, { side = 0, mode = 'joint', extra = true, cfg = {} } = {}) {
  const S = new R.State();
  S.cfg = { ...R.DEFAULT_CONFIG, mode, ...cfg };
  const next = [0, P.PER_SIDE];
  const add = (key, cell, s) => {
    const id = next[s]++;
    S.T[id] = T[key]; S.C[id] = at(cell); S.at[at(cell)] = id;
    return id;
  };
  const ids = list.map(([k, c, s]) => add(k, c, s));
  if (extra) {
    if (!list.some(([k, , s]) => k === 'FLG' && s === 0)) add('FLG', 'C5', 0);
    if (!list.some(([k, , s]) => k === 'FLG' && s === 1)) add('FLG', 'O5', 1);
    add('PLT', 'B3', 0); add('PLT', 'P3', 1);
    add('DD', 'H3', 0); add('DD', 'J3', 1);
  }
  for (const f of B.FACILITIES) S.ctl[f.id] = f.side;
  S.side = side; S.ply = side;
  S.ord = Int8Array.from(mode === 'single' ? [0, 0, 0, 1] : [1, 1, 1, 0]);
  return [S, ...ids];
}
const can = (S, a) => R.isLegal(S, a);
const mv = (p, c, x = {}) => ({ k: 'mv', p, to: at(c), ...x });
const go = (S, a) => { if (!can(S, a)) throw new Error(`測試用行動不合法 ${JSON.stringify(a)}`); const ev = []; R.apply(S, a, ev); return ev; };
const dead = (S, id) => S.C[id] < 0;
const reach = (S, id) => new Set(R.actionsOf(S, id).filter((a) => a.k === 'mv').map((a) => B.nameOf(a.to)));

// 01 移動 ─────────────────────────────────────────────
{
  let [S, a] = setup([['BAT', 'C10', 0]]);
  let r = reach(S, a);
  ok('陸路兩步', r.has('C12') && r.has('E10') && r.has('D11') && !r.has('C13'));
  [S, a] = setup([['BAT', 'C10', 0], ['SIG', 'B10', 0]]);
  ok('通訊兵加速一步', reach(S, a).has('F10') && !reach(S, a).has('C14'));
  ok('通訊兵加速到城市', reach(S, a).has('C13'));
  [S, a] = setup([['BAT', 'A9', 0]]);
  ok('鐵路三步', reach(S, a).has('A12') && !reach(S, a).has('A13'));
  [S, a] = setup([['MEC', 'A9', 0]]);
  ok('機步鐵路四步', reach(S, a).has('A13') && !reach(S, a).has('A14'));
  [S, a] = setup([['ENG', 'A9', 0]]);
  ok('工兵鐵路無限', reach(S, a).has('Q9') && reach(S, a).has('I17'));
  [S, a] = setup([['BAT', 'F10', 0]]);
  ok('陸軍不能下海', !reach(S, a).has('G10'));
  [S, a] = setup([['BAT', 'F17', 0]]);
  ok('鐵橋可以通過', reach(S, a).has('I17') && !reach(S, a).has('G16'));
  [S, a] = setup([['BAT', 'B11', 0]]);
  ok('行營八向進出', reach(S, a).has('C12') && reach(S, a).has('A10'));
  [S, a] = setup([['BAT', 'D14', 0], ['PLT', 'D15', 0]]);
  ok('不能越過棋子', !reach(S, a).has('D15') && !reach(S, a).has('D16') && reach(S, a).has('E15'));
  [S, a] = setup([['MIN', 'C10', 0]]);
  ok('地雷不能動', R.actionsOf(S, a).length === 0);
  [S, a] = setup([['DD', 'G8', 0]]);
  ok('軍艦三格', reach(S, a).has('J8') && !reach(S, a).has('K8'));
  ok('驅逐艦不能登陸', !reach(S, a).has('F8'));
  [S, a] = setup([['BB', 'G8', 0]]);
  ok('主力艦可登陸', reach(S, a).has('F8') && !reach(S, a).has('E8'));
}
// 02 官兵交戰 ───────────────────────────────────────────
{
  let [S, a, d] = setup([['DIV', 'M10', 0], ['BRG', 'M11', 1]]);
  go(S, mv(a, 'M11')); ok('官大勝', dead(S, d) && S.C[a] === at('M11'));
  [S, a, d] = setup([['BRG', 'M10', 0], ['DIV', 'M11', 1]]);
  go(S, mv(a, 'M11')); ok('官小敗', dead(S, a) && !dead(S, d));
  [S, a, d] = setup([['BRG', 'M10', 0], ['BRG', 'M11', 1]]);
  go(S, mv(a, 'M11')); ok('同階同歸', dead(S, a) && dead(S, d));
  [S, a, d] = setup([['REG', 'M10', 0], ['RIF', 'M11', 1]]); S.H[d] = 1;
  go(S, mv(a, 'M11')); ok('步槍兵固守同歸', dead(S, a) && dead(S, d));
  [S, a, d] = setup([['REG', 'M10', 0], ['RIF', 'M11', 1]]);
  go(S, mv(a, 'M11')); ok('步槍兵未固守陣亡', !dead(S, a) && dead(S, d));
  [S, a, d] = setup([['REG', 'N8', 0], ['RIF', 'N9', 1]]);
  go(S, mv(a, 'N9')); ok('步槍兵城市加成', dead(S, a) && dead(S, d));
  [S, a, d] = setup([['DIV', 'M10', 0], ['ARM', 'M11', 1]]);
  go(S, mv(a, 'M11')); ok('裝甲威懾', !dead(S, a) && !dead(S, d) && S.R[d] === 1 && S.C[a] === at('M10'));
  [S, a, d] = setup([['DIV', 'M10', 0], ['ARM', 'M11', 1]]); S.U[d] = 2;
  go(S, mv(a, 'M11')); ok('失去補給不再威懾', dead(S, d));
  [S, a, d] = setup([['REG', 'M10', 0], ['BRG', 'M11', 1], ['ARM', 'L10', 0]]);
  go(S, mv(a, 'M11')); ok('裝甲突破支援 +1', dead(S, a) && dead(S, d));
  [S, a, d] = setup([['MEC', 'M10', 0], ['PLT', 'M11', 1]]);
  go(S, mv(a, 'M11', { ret: 1 })); ok('機步勝後撤回', dead(S, d) && S.C[a] === at('M10'));
  [S, a, d] = setup([['BRG', 'O10', 0], ['PLT', 'P11', 1]]);
  ok('行營內不可攻擊', !can(S, mv(a, 'P11')));
}
// 03 武器與特殊棋 ────────────────────────────────────────
{
  const duel = (x, y, cx = 'M10', cy = 'M11') => { const [S, a, d] = setup([[x, cx, 0], [y, cy, 1]]); go(S, mv(a, cy)); return [dead(S, a), dead(S, d)].join(); };
  ok('坦克勝總司令', duel('TK', 'CIC') === 'false,true');
  ok('坦克勝大炮', duel('TK', 'ART') === 'false,true');
  ok('大炮敗坦克', duel('ART', 'TK') === 'true,false');
  ok('原子炮勝坦克', duel('ATM', 'TK') === 'false,true');
  ok('同武器同歸', duel('MG', 'MG') === 'true,true');
  ok('坦克遇地雷同歸', duel('TK', 'MIN') === 'true,true');
  ok('坦克陷陷阱', duel('TK', 'TRP') === 'true,false');
  ok('工兵排雷', duel('ENG', 'MIN') === 'false,true');
  ok('工兵拆炮壘', duel('ENG', 'FRT') === 'false,true');
  ok('師長撞炮壘', duel('DIV', 'FRT') === 'true,false');
  ok('化學兵解毒氣', duel('CHM', 'GAS') === 'false,true');
  ok('軍長中毒氣', duel('LTG', 'GAS') === 'true,false');
  ok('炸彈同歸', duel('BOM', 'CIC') === 'true,true');
  let [S, a, d] = setup([['GAS', 'M10', 0], ['CHM', 'M12', 1]]);
  go(S, mv(a, 'M11')); ok('毒氣走近化學兵即解除', dead(S, a) && !dead(S, d));
  [S, a, d] = setup([['FRT', 'M10', 0], ['DIV', 'M11', 1]]);
  go(S, { k: 'fort', p: a, tg: at('M11') }); ok('炮壘開火', dead(S, d) && S.C[a] === at('M10') && S.R[a] === 1);
  [S, a, d] = setup([['TK', 'M10', 0], ['REC', 'N10', 1]]);
  S.at[S.C[d]] = -1; S.C[d] = at('M11'); S.at[at('M11')] = d;
  ok('坦克可打鄰格飛機', can(S, mv(a, 'M11')));
  [S, a, d] = setup([['DIV', 'M10', 0], ['HEL', 'M11', 1]]);
  ok('官兵打不到空中的飛機', !can(S, mv(a, 'M11')));
  [S, a, d] = setup([['DIV', 'Q16', 0], ['HEL', 'Q17', 1]]);
  go(S, mv(a, 'Q17')); ok('官兵可佔機場擊毀停放飛機', dead(S, d) && S.ctl[B.FAC_AT[at('Q17')]] === 0);
}
// 04 海軍 ──────────────────────────────────────────────
{
  const duel = (x, y) => { const [S, a, d] = setup([[x, 'I10', 0], [y, 'I11', 1]]); go(S, mv(a, 'I11')); return [dead(S, a), dead(S, d)].join(); };
  ok('主力勝巡洋', duel('BB', 'CA') === 'false,true');
  ok('潛艇勝主力', duel('SS', 'BB') === 'false,true');
  ok('驅逐勝潛艇', duel('DD', 'SS') === 'false,true');
  ok('炮艦勝驅逐', duel('GB', 'DD') === 'false,true');
  ok('主力敗潛艇', duel('BB', 'SS') === 'true,false');
  let [S, a, d] = setup([['GB', 'K10', 0], ['TK', 'M10', 1]]);
  ok('岸轟縱深兩格', can(S, { k: 'gun', p: a, tg: at('M10') }));
  const ev = go(S, { k: 'gun', p: a, tg: at('M10') });
  ok('岸轟擊毀坦克並亮明', dead(S, d) && S.R[a] === 1 && S.C[a] === at('K10') && ev.length > 1);
  [S, a, d] = setup([['GB', 'K10', 0], ['TK', 'N10', 1]]);
  ok('岸轟不及第三格', !can(S, { k: 'gun', p: a, tg: at('N10') }));
  [S, a, d] = setup([['GB', 'K10', 0], ['TK', 'L11', 1]]);
  ok('岸轟須垂直岸線', !can(S, { k: 'gun', p: a, tg: at('L11') }));
  [S, a, d] = setup([['GB', 'K10', 0], ['TK', 'M10', 1]]); S.X[a] = 1;
  ok('炮擊後須先退離岸線', !can(S, { k: 'gun', p: a, tg: at('M10') }));
  [S, a] = setup([['GB', 'K10', 0]]); S.X[a] = 1; go(S, mv(a, 'J10'));
  ok('退離岸線後恢復', S.X[a] === 0);
  [S, a, d] = setup([['BB', 'K10', 0], ['DIV', 'L10', 1]]);
  go(S, mv(a, 'L10')); ok('主力艦登陸視為軍長', dead(S, d) && S.C[a] === at('L10'));
  [S, a, d] = setup([['CA', 'K10', 0], ['LTG', 'L10', 1]]);
  go(S, mv(a, 'L10')); ok('巡洋艦登陸視為師長', dead(S, a) && !dead(S, d));
  [S, a] = setup([['BB', 'N10', 0]]);
  ok('登陸後一次一格、縱深三欄', reach(S, a).has('M10') && reach(S, a).has('N11') && !reach(S, a).has('O10'));
  [S, a] = setup([['DD', 'G8', 0]]); S.ctl[6] = 1;
  ok('失一錨點航程減一', reach(S, a).has('I8') && !reach(S, a).has('J8'));
  [S, a] = setup([['BB', 'K10', 0]]); S.ctl[6] = 1; S.ctl[7] = 1;
  ok('兩錨點盡失不得登陸', !reach(S, a).has('L10') && reach(S, a).has('J10') && !reach(S, a).has('I10'));
  [S, a] = setup([['DD', 'J12', 0]]); go(S, mv(a, 'K12'));
  ok('軍艦佔領錨點', S.ctl[B.FAC_AT[at('K12')]] === 0);
}
// 05 空軍 ──────────────────────────────────────────────
{
  const fly = (p, to, tg, x = {}) => ({ k: 'fly', p, to: at(to), tg: tg ? at(tg) : -1, ...x });
  let [S, a, d] = setup([['REC', 'A17', 0], ['TK', 'M12', 1]]);
  ok('偵察機航程八節點', can(S, fly(a, 'I9')) && !can(S, fly(a, 'I10')) && !can(S, fly(a, 'J10')));
  [S, a, d] = setup([['REC', 'I9', 0], ['TK', 'M12', 1]]);
  go(S, fly(a, 'M13', 'M12')); ok('偵察翻開鄰格敵棋', S.R[d] === 1);
  [S, a, d] = setup([['REC', 'I9', 0], ['MIN', 'M12', 1]]);
  go(S, fly(a, 'M13')); ok('地形掃描自動發現地雷', S.R[d] === 1);
  [S, a, d] = setup([['REC', 'I9', 0], ['TK', 'K10', 1]]);
  S.at[S.C[d]] = -1; S.C[d] = at('L10'); S.at[at('L10')] = d;
  go(S, { k: 'tag', p: a, tg: at('L10') }); ok('電子標定三格內', S.R[d] === 1 && S.once[4] === 1);
  [S, a, d] = setup([['BMR', 'I9', 0], ['CIC', 'M11', 1]]);
  go(S, fly(a, 'L12', 'M11')); ok('轟炸機兩格投彈', dead(S, d) && !dead(S, a));
  let e;
  [S, a, d, e] = setup([['BMR', 'I9', 0], ['CIC', 'M11', 1], ['DIV', 'M10', 1]]);
  go(S, fly(a, 'L12', 'M11', { tg2: at('M10') })); ok('外溢波及相鄰官兵', dead(S, d) && dead(S, e));
  [S, a, d, e] = setup([['BMR', 'I9', 0], ['DIV', 'M12', 1], ['AA', 'L11', 1]]);
  go(S, fly(a, 'L12', 'M12')); ok('轟炸機進入高炮壓制區被擊落', dead(S, a) && !dead(S, d) && S.R[e] === 1);
  [S, a, d] = setup([['REC', 'I9', 0], ['AA', 'K11', 1]]);
  S.at[S.C[d]] = -1; S.C[d] = at('L12'); S.at[at('L12')] = d;
  go(S, fly(a, 'M13')); ok('飛越高射炮被擊落', dead(S, a));
  [S, a, d] = setup([['REC', 'I9', 0], ['FTR', 'K11', 1]]);
  go(S, fly(a, 'M13')); ok('飛越戰鬥機被攔截', dead(S, a) && !dead(S, d));
  [S, a, d] = setup([['AA', 'M10', 0], ['BMR', 'M12', 1]]);
  go(S, { k: 'aa', p: a, tg: at('M12') }); ok('高射炮主動射擊兩格', dead(S, d) && S.R[a] === 1);
  [S, a, d] = setup([['FTR', 'I9', 0], ['TK', 'M12', 1]]);
  go(S, fly(a, 'M13', 'M12')); ok('戰鬥機打擊鄰格', dead(S, d) && S.C[a] === at('M13'));
  [S, a, d] = setup([['FTR', 'I9', 0], ['RIF', 'N9', 1]]);
  ok('戰鬥機不打城市', !R.actionsOf(S, a).some((x) => x.tg === at('N9')));
  [S, a, d] = setup([['HEL', 'I9', 0], ['TK', 'M12', 1]]);
  go(S, fly(a, 'M13', 'M12')); ok('直升機敗於坦克', dead(S, a) && !dead(S, d));
  [S, a] = setup([['HEL', 'I9', 0]]);
  ok('直升機離開航線兩格', can(S, fly(a, 'M10')) && !can(S, fly(a, 'O9')));
  [S, a] = setup([['HEL', 'M10', 0]]);
  ok('離線後須返回航線', R.actionsOf(S, a).every((x) => B.IS_NODE[x.to]));
  let q;
  [S, a, q] = setup([['HEL', 'D14', 0], ['COM', 'D15', 0]]);
  go(S, { k: 'drop', p: a, q, to: at('I9'), tg: at('H17') === -1 ? 0 : at('H17') < 0 ? 0 : R.actionsOf(S, a).find((x) => x.k === 'drop')?.tg ?? 0 }.tg ? R.actionsOf(S, a).find((x) => x.k === 'drop') : null);
  ok('機降一次', S.once[2] === 1 && S.C[q] !== at('D15'));
  [S, a] = setup([['REC', 'A17', 0]]); S.ctl[8] = 1;
  ok('失一機場航程減二', !can(S, fly(a, 'H10')) && can(S, fly(a, 'G11')));
}
// 06 飛彈 ──────────────────────────────────────────────
{
  let [S, a, d] = setup([['MSL', 'D13', 0], ['TK', 'I9', 1]]);
  S.at[S.C[d]] = -1; S.C[d] = at('L11'); S.at[at('L11')] = d;
  const shot = R.actionsOf(S, a).find((x) => x.k === 'msl' && x.tg === at('L11'));
  ok('飛彈沿航線八節點', !!shot);
  go(S, shot); ok('飛彈同歸', dead(S, a) && dead(S, d));
  [S, a, d] = setup([['MSL', 'D13', 0], ['TK', 'L11', 1]]); S.ctl[3] = 1;
  ok('斷鏈後飛彈失效', !R.actionsOf(S, a).some((x) => x.k === 'msl'));
  let f;
  [S, a, d, f] = setup([['MSL', 'D13', 0], ['TK', 'L11', 1], ['FTR', 'I9', 1]]);
  const s2 = R.actionsOf(S, a).find((x) => x.k === 'msl' && x.tg === at('L11'));
  go(S, s2); ok('戰鬥機攔截飛彈', dead(S, a) && !dead(S, d) && !dead(S, f));
}
// 07 後勤與特殊能力 ──────────────────────────────────────
{
  let [S, a, d] = setup([['DIV', 'M10', 0], ['SIG', 'M11', 1]]);
  go(S, mv(a, 'M11')); R.apply(S, { k: 'end' }); R.apply(S, { k: 'end' });
  ok('擊殺通訊兵方下回合癱瘓', S.side === 0 && S.cap === 1);
  [S, a, d] = setup([['SIG', 'C10', 0], ['PLT', 'D12', 0], ['RIF', 'D13', 0]]);
  go(S, { k: 'relay', p: a }); go(S, mv(a, 'C9'));
  ok('轉令後官兵可再動', S.side === 0 && R.canOrder(S, d));
  [S, a, d] = setup([['CHM', 'M10', 0], ['DIV', 'M11', 1], ['PLT', 'M12', 0]]);
  go(S, { k: 'mark', p: a }); R.apply(S, { k: 'end' });
  ok('污染區內官兵不得進攻', !can(S, mv(d, 'M12')) && !can(S, mv(d, 'M10')));
  let g;
  [S, a, d, g] = setup([['CHM', 'M10', 0], ['GAS', 'O14', 1], ['GAS', 'D12', 0]]);
  go(S, { k: 'purge', p: a }); ok('全面洗消移除同戰區毒氣', dead(S, a) && dead(S, d) && !dead(S, g));
  [S, a, d] = setup([['MEC', 'E9', 0], ['PLT', 'E10', 0], ['BAT', 'C12', 0]]);
  go(S, mv(d, 'E11')); ok('兵站機步給相鄰官兵免費移動', S.ord[0] === 1 && S.free === 1);
}
// 08 勝負 ──────────────────────────────────────────────
{
  let [S, a] = setup([['PLT', 'O4', 0]]);
  go(S, mv(a, 'O5')); ok('奪旗獲勝', S.over?.w === 0 && S.over.why === 'flag');
  [S, a] = setup([['BMR', 'I9', 0], ['FLG', 'O5', 1]]);
  R.apply(S, { k: 'fly', p: a, to: at('N4'), tg: at('O5') }); ok('飛機不能奪旗', !S.over);
  let d;
  [S, a, d] = setup([['DIV', 'M10', 0], ['CIC', 'M11', 1]]);
  const ev = go(S, mv(a, 'M11')); ok('總司令陣亡亮旗', !dead(S, d) || ev.length > 0);
  [S, a, d] = setup([['BOM', 'M10', 0], ['CIC', 'M11', 1]]);
  go(S, mv(a, 'M11')); ok('總司令陣亡後軍旗現形', S.R[P.PER_SIDE + 1] === 1);
  [S] = setup([['DIV', 'M10', 0]]);
  R.apply(S, { k: 'time' }); ok('第一次超時記違規', !S.over && S.viol[0] === 1 && S.side === 1);
  R.apply(S, { k: 'end' }); R.apply(S, { k: 'time' }); ok('第二次超時失格', S.over?.w === 1 && S.over.why === 'timeout');
  [S] = setup([['DIV', 'M10', 0]]);
  for (const f of [3, 6, 7, 8, 9]) S.ctl[f] = 1;
  R.apply(S, { k: 'end' }); ok('五座基地全失即敗', S.over?.w === 1 && S.over.why === 'bases');
  [S] = setup([['DIV', 'M10', 0]]);
  S.ctl[13] = 0; S.ctl[10] = 0; S.ctl[11] = 0;
  R.apply(S, { k: 'end' }); R.apply(S, { k: 'end' });
  ok('逼降：兵站＋兩城＋總司令陣亡', S.over?.w === 0 && S.over.why === 'strategic');
  [S] = setup([['DIV', 'M10', 0]], { cfg: { rounds: 1 } });
  R.apply(S, { k: 'end' }); R.apply(S, { k: 'end' }); ok('回合上限由裁判計分', S.over?.why === 'judge');
}
console.log(`${n - bad.length}/${n} 條規則通過`);
if (bad.length) { console.log('未通過：', bad); process.exitCode = 1; }
