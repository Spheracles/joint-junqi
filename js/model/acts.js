// 每個模型在交戰時的動作：用什麼武器、怎麼出手、打出什麼、打中是什麼樣子；以及被吃掉時怎麼倒下。
// 只描述姿勢與時間，畫面與特效由 ui/duel.js 負責。q 都是 0 到 1 的進度。

import { kindOf } from './cast.js';
import { PEOPLE } from './people.js';
import { mul, pose } from './kit.js';

const { atan2, cos, hypot, max, min, PI, sin } = Math;
const ROLL = PI / 180;
const clamp = (v) => max(0, min(1, v));
const ease = (q) => { const t = clamp(q); return t * t * (3 - 2 * t); };
/** 在 a 到 b 之間由 0 升到 1。 */
const ramp = (q, a, b) => ease((q - a) / (b - a));

/**
 * 出手的方式。
 * hold 持武器的姿勢；load 打出去的東西；boom 命中的效果；shots 連發次數；far 往前衝多遠
 */
const MOVES = {
  // 官兵
  order: { hold: 'raise', load: 'fall', boom: 'blast', shots: 4 }, // 舉起命令，全軍齊射
  strike: { hold: 'raise', load: 'fall', boom: 'blast', shots: 2 }, // 呼叫炮擊
  slash: { hold: 'chop', load: 'none', boom: 'slash', far: 1.05 },
  dig: { hold: 'chop', load: 'none', boom: 'dust', far: 1.0 },
  punch: { hold: 'punch', load: 'none', boom: 'punch', far: 1.1 },
  bash: { hold: 'still', load: 'none', boom: 'punch', far: 1.15 },
  charge: { hold: 'raise', load: 'none', boom: 'punch', far: 1.15 },
  shot: { hold: 'aim', load: 'bullet', boom: 'spark', kick: 0.12 },
  snipe: { hold: 'aim', load: 'bullet', boom: 'spark', kick: 0.2 },
  burst: { hold: 'aim', load: 'bullet', boom: 'spark', shots: 7, kick: 0.05 },
  blast: { hold: 'aim', load: 'pellets', boom: 'spark', kick: 0.24 },
  lob: { hold: 'aim', load: 'lob', boom: 'blast', kick: 0.16 },
  toss: { hold: 'throw', load: 'lob', boom: 'blast' },
  torch: { hold: 'throw', load: 'lob', boom: 'fire' },
  chem: { hold: 'throw', load: 'lob', boom: 'gas' },
  gas: { hold: 'aim', load: 'spray', boom: 'gas' },
  flare: { hold: 'aim', load: 'flare', boom: 'fire', kick: 0.16 },
  volley: { hold: 'aim', load: 'rocket', boom: 'blast', shots: 4, kick: 0.05 },
  beam: { hold: 'aim', load: 'beam', boom: 'spark' },
  sun: { hold: 'raise', load: 'beam', boom: 'fire' },
  zap: { hold: 'raise', load: 'bolt', boom: 'zap' },
  wave: { hold: 'aim', load: 'wave', boom: 'punch', shots: 3 },
  bomb: { hold: 'throw', load: 'lob', boom: 'big' },
  // 車輛與火炮
  auto: { load: 'bullet', boom: 'spark', shots: 6, kick: 0.05 },
  gatling: { load: 'bullet', boom: 'spark', shots: 12, kick: 0.025 },
  cannon: { load: 'shell', boom: 'blast', kick: 0.16 },
  howitzer: { load: 'arc', boom: 'big', kick: 0.2 },
  flak: { load: 'bullet', boom: 'flak', shots: 8, kick: 0.06 },
  missiles: { load: 'rocket', boom: 'blast', shots: 4, kick: 0.03 },
  atomic: { load: 'arc', boom: 'nuke', kick: 0.24 },
  mine: { load: 'none', boom: 'mine' },
  snap: { load: 'none', boom: 'snap' },
  wavering: { load: 'none', boom: 'punch', far: 0.3 },
  // 海軍
  broadside: { load: 'shell', boom: 'blast', shots: 4, kick: 0.02 },
  vls: { load: 'rocket', boom: 'big', shots: 3 },
  torpedo: { load: 'torpedo', boom: 'burst' },
  // 空軍
  strafe: { load: 'bullet', boom: 'spark', shots: 10, fly: 1 },
  bombs: { load: 'drop', boom: 'big', shots: 3, fly: 2 },
  gunship: { load: 'rocket', boom: 'blast', shots: 4, fly: 0.6 },
  scan: { load: 'beam', boom: 'zap', fly: 0.5 },
  // 尚未公開的敵棋：不論是誰都一樣
  rush: { load: 'none', boom: 'dust', far: 1.1 },
};

const PLAIN = { MEC: 'auto', ARM: 'auto', MG: 'gatling', TK: 'cannon', ART: 'howitzer', AA: 'flak', MSL: 'missiles', ATM: 'atomic', MIN: 'mine', TRP: 'snap', FRT: 'cannon', FLG: 'wavering', BB: 'broadside', GB: 'cannon', DD: 'cannon', SS: 'torpedo', FTR: 'strafe', BMR: 'bombs', HEL: 'gunship', REC: 'scan', BOM: 'bomb', GAS: 'gas', ENG: 'dig', SIG: 'zap', CHM: 'chem', CIC: 'order', LTG: 'slash', U0: 'rush', U1: 'rush', U2: 'rush' };
// 依手上的道具決定：[動作, 用哪一件道具]
const HANDS = [
  { CIC: ['order', 'scroll'], COR: ['strike', 'tablet'], LTG: ['slash', 'sword'], DIV: ['strike', 'radio'], DIV1: ['charge', 'pennant'], BRG: ['volley', 'launcher'], BRG1: ['flare', 'baton'], REG: ['snipe', 'sniper'], REG1: ['lob', 'grenadier'], BAT: ['wave', 'bugle'], BAT1: ['strike', 'watch'], COM: ['torch', 'lantern'], COM1: ['sun', 'lens'], PLT: ['burst', 'lmg'], PLT1: ['bash', 'roundShield'], PLT2: ['snipe', 'sniper'], RIF: ['punch', 'fist'], RIF1: ['strike', 'radio'], RIF2: ['shot', 'rifle'], RIF3: ['shot', 'rifle'], CHM: ['chem', 'canister'], SIG: ['zap', 'handset'], ENG: ['dig', 'pick'], BOM: ['bomb', 'dynamite'], GAS: ['gas', 'sprayer'], CA: ['broadside'] },
  { CIC: ['order', 'scroll'], COR: ['strike', 'tablet'], LTG: ['slash', 'sword'], DIV: ['flare', 'flare'], DIV1: ['burst', 'smg'], BRG: ['zap', 'baton2'], BRG1: ['beam', 'laser'], REG: ['blast', 'shotgun'], REG1: ['burst', 'lmg'], BAT: ['burst', 'smg'], BAT1: ['strike', 'folder'], COM: ['flare', 'flare'], COM1: ['wave', 'megaphone'], PLT: ['blast', 'shotgun'], PLT1: ['burst', 'lmg'], PLT2: ['snipe', 'rifle'], RIF: ['shot', 'rifle'], RIF1: ['shot', 'rifle'], RIF2: ['toss', 'stickGrenade'], RIF3: ['shot', 'rifle'], CHM: ['chem', 'vial'], SIG: ['zap', 'radio'], ENG: ['dig', 'drill'], BOM: ['bomb', 'bomb'], GAS: ['gas', 'sprayer'], CA: ['vls'] },
];

const FLYERS = new Set(['FTR', 'BMR', 'HEL', 'REC', 'U2']);
const SHIPS = new Set(['BB', 'CA', 'GB', 'DD', 'SS', 'U1']);
const FIXED = new Set(['MIN', 'TRP', 'FLG', 'U0']);

/** 這個模型的打法與特性。 */
export function styleOf(name, side) {
  const kind = kindOf(name);
  const [move, tool] = HANDS[side][name] || [PLAIN[kind]];
  const man = kind in PEOPLE[0];
  return {
    name, side, kind, move, tool, man,
    sea: SHIPS.has(kind), air: FLYERS.has(kind), hid: name[0] === 'U',
    ...{ shots: 1, kick: 0, far: 0, fly: 0, hold: 'still' }, ...MOVES[move],
    yaw: (man ? 44 : FIXED.has(kind) ? 26 : 60) * (side ? 1 : -1),
  };
}

// ── 向量 ──
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** 繞著某個方向轉。 */
function about([x, y, z], ang) {
  const c = cos(ang);
  const s = sin(ang);
  const t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0];
}
/** 把 from 轉向 to，只完成 k 的比例。 */
function toward(from, to, k) {
  const l = hypot(...to);
  const b = to.map((v) => v / l);
  let c = cross(from, b);
  let n = hypot(...c);
  const ang = atan2(n, dot(from, b));
  if (n < 1e-4) { c = [0, 1, 0]; n = 1; }
  return about(c.map((v) => v / n), ang * k);
}

/** 找出武器前端；沒有的話就用胸口的高度。 */
export function tipsOf(m, st) {
  const all = m.marks.filter((x) => (st.tool ? x.name === st.tool : x.name === 'tip'));
  // 只用朝著敵人的那幾門砲
  const y = st.yaw * ROLL;
  const f = st.side ? 1 : -1;
  const front = all.filter(({ dir }) => f * (dir[0] * cos(y) + dir[2] * sin(y)) > -0.2);
  if (front.length) return front;
  return all.length ? all : [{ part: 0, at: [0, st.kind === 'MIN' || st.kind === 'TRP' ? 0.7 : 1, 0.3], dir: [0, 0, 1] }];
}

/** 整枚棋子的位置：先轉向，再前後左右傾倒。edge 為傾倒時著地的那一側。 */
function root({ yaw, roll = 0, tilt = 0, x = 0, y = 0, z = 0, s = 1, edge = 0 }) {
  const spin = mul(mul(pose(0, 0, 0, 0, 0, roll), pose(0, 0, 0, tilt, 0, 0)), pose(0, 0, 0, 0, yaw, 0, s));
  const out = [x + edge * (1 - cos(roll * ROLL)), y - edge * sin(roll * ROLL), z];
  out.spin = spin;
  return out;
}

/** 平時就在動的部位：旋翼、螺旋槳、浮沉。 */
function alive(act, m, st, t) {
  for (const { name } of m.parts) {
    if (name.startsWith('rotor')) act[name] = [0, 0, 0, 0, t * 1500];
    else if (name === 'tail') act[name] = [0, 0, 0, t * 1700];
    else if (name.startsWith('prop')) act[name] = [0, 0, 0, 0, 0, t * 1500];
  }
  if (st.air) act.body = [0, sin(t * 6) * 0.03, 0, 0, 0, sin(t * 4.500) * 3];
  if (st.sea) act.body = [0, sin(t * 5) * 0.015, 0, sin(t * 4) * 2, 0, sin(t * 5) * 3];
}

/**
 * 出手時的姿勢。
 * @param {number} q 進度：0.45 出手，之後收回
 * @param {number} kick 剛開火的後座力，0 到 1
 * @param {number} t 秒，供旋翼這類一直在動的部位使用
 * @returns {{act:object, x:number}} x 為整枚棋子往敵人移動多遠
 */
export function attack(m, st, q, kick, t) {
  const f = st.side ? 1 : -1; // 敵人在畫面的右邊或左邊
  const act = {};
  alive(act, m, st, t);
  const y = st.yaw * ROLL;
  const e = [f * cos(y), 0, f * sin(y)]; // 敵人的方向，以模型自己的座標表示
  const up = ramp(q, 0, 0.36);
  const back = ramp(q, 0.72, 1);
  const k = up * (1 - back);
  let lean = 0;
  let x = 0;
  let hop = 0;
  if (st.far) {
    // 先往後縮，再衝上前
    x = f * (-0.16 * ramp(q, 0, 0.22) + (st.far + 0.16) * ramp(q, 0.24, 0.46) - st.far * ramp(q, 0.62, 1));
    hop = 0.26 * sin(PI * clamp((q - 0.22) / 0.26)) + 0.12 * sin(PI * clamp((q - 0.64) / 0.34));
    lean = -f * 14 * sin(PI * clamp((q - 0.2) / 0.5));
  }
  if (st.fly) {
    const go = ramp(q, 0.05, 0.45) - ramp(q, 0.66, 1);
    act.body = [e[0] * 0.55 * min(1, st.fly) * go, (st.fly > 1 ? 0.5 : 0.24) * go, e[2] * 0.55 * min(1, st.fly) * go, 9 * go, 0, 0];
    x = f * (st.fly > 1 ? 1.5 : 0.35 * st.fly) * go;
  }
  const [tip] = tipsOf(m, st);
  const { name, at } = m.parts[tip.part];
  if (st.man && st.hold !== 'still') {
    const arm = [tip.at[0] - at[0], tip.at[1] - at[1], tip.at[2] - at[2]];
    const l = hypot(...arm) || 1;
    const reach = arm.map((v) => v / l);
    /** 舉起的角度：0 為平指敵人，90 為朝上。 */
    const high = (deg) => { const a = deg * ROLL; return [e[0] * cos(a), sin(a), e[2] * cos(a)]; };
    let spin;
    let push = [0, 0, 0];
    if (st.hold === 'aim') {
      spin = toward(tip.dir, high(st.load === 'lob' || st.load === 'flare' ? 22 : 4), k);
      push = e.map((v) => v * (0.06 * k - st.kick * kick));
      lean = f * 5 * kick;
    } else if (st.hold === 'chop') {
      const a = 125 * ramp(q, 0, 0.3) - 150 * ramp(q, 0.36, 0.47);
      spin = toward(tip.dir, high(a), k);
    } else if (st.hold === 'raise') {
      spin = toward(reach, high(72 + 8 * sin(q * 30)), k);
    } else if (st.hold === 'throw') {
      const a = 130 * ramp(q, 0, 0.28) - 120 * ramp(q, 0.34, 0.46);
      spin = toward(reach, high(a), k);
      lean = -f * 10 * (ramp(q, 0.34, 0.46) - ramp(q, 0.6, 0.9)) + f * 6 * ramp(q, 0, 0.28) * (1 - ramp(q, 0.34, 0.46));
    } else {
      spin = toward(reach, high(4), k);
      push = e.map((v) => v * 0.22 * (ramp(q, 0.38, 0.46) - ramp(q, 0.55, 0.8)));
    }
    if (name !== 'root' && name !== 'body') { act[name] = push; act[name].spin = spin; }
  } else if (!st.man) {
    if (m.parts.some((p) => p.name === 'turret')) act.turret = [0, 0, 0, 0, f * 22 * k];
    if (st.kick && name !== 'root') act[name] = tip.dir.map((v) => -v * st.kick * kick);
    if (st.move === 'gatling' && name === 'spin') { act.spin = [0, 0, 0]; act.spin.spin = about(tip.dir, t * 40); }
    if (st.move === 'mine') { const h = clamp((q - 0.4) / 0.56); act.lid = [0, 3.6 * h * (1 - h), 0, 720 * h, 0, 0]; }
    if (st.move === 'snap') {
      const shut = ramp(q, 0.34, 0.45) - 0.9 * ramp(q, 0.74, 1);
      const open = 24 * ramp(q, 0, 0.3) * (1 - ramp(q, 0.34, 0.44));
      act.jawF = [0, 0, 0, -78 * shut + open]; act.jawB = [0, 0, 0, 12 * shut - open];
    }
    if (st.kick) lean = f * 5 * kick;
  }
  act.root = root({ yaw: st.yaw, y: hop, roll: lean });
  return { act, x };
}

/** 等著接招：輕輕晃動。 */
export function idle(m, st, t, hurt = 0) {
  const act = {};
  alive(act, m, st, t);
  const f = st.side ? 1 : -1;
  act.root = root({ yaw: st.yaw, roll: f * 9 * hurt + sin(t * 7) * 0.8, x: -f * 0.12 * hurt });
  return { act };
}

/** 還沒靠近就被擋下：往前一跳又退回來。 */
export function feint(m, st, q, t) {
  const { act } = idle(m, st, t);
  const f = st.side ? 1 : -1;
  const go = sin(PI * clamp(q));
  act.root = root({ yaw: st.yaw, y: 0.2 * sin(PI * clamp(q * 2)) + 0.1 * sin(PI * clamp(q * 2 - 1)), roll: -f * 12 * go });
  return { act, x: f * 0.62 * go };
}

/**
 * 被吃掉的樣子。軍艦沉沒、飛機墜落、人被炸飛或整座翻倒，其餘炸毀。
 * @returns {{act:object, alpha:number, hurt:number, x:number, y:number, turn:number, size:number, sink:number}} x、y 為整張圖的位移，以模型的長度為單位
 */
export function fall(m, st, boom, q, t) {
  const f = st.side ? 1 : -1; // 敵人的方向；往反方向倒
  const act = {};
  alive(act, m, st, t * (1 - q));
  const out = { act, alpha: 1 - ramp(q, 0.78, 1), hurt: 0.75 * (1 - ramp(q, 0, 0.35)), x: 0, y: 0, turn: 0, size: 1, sink: st.sea || st.air ? 0.11 : -9 };
  const shake = (1 - ramp(q, 0, 0.5)) * sin(q * 70) * 0.05;
  if (st.sea) {
    act.body = [0, -0.62 * ramp(q, 0.12, 0.95), 0, -26 * ramp(q, 0.05, 0.7), 0, -f * 24 * ramp(q, 0.05, 0.8)];
    act.root = root({ yaw: st.yaw, x: shake });
  } else if (st.air) {
    const d = ramp(q, 0.05, 0.62);
    act.body = [-f * 0.1 * d, -0.62 * d * d, 0, 34 * sin(PI * min(1, d)) + 14 * d, 420 * d, -f * 26 * d];
    act.root = root({ yaw: st.yaw, x: shake });
  } else if (st.man && ['big', 'nuke', 'mine', 'burst'].includes(boom)) {
    // 整枚被炸飛
    act.root = root({ yaw: st.yaw });
    out.x = -f * 1.05 * q;
    out.y = 1.5 * sin(PI * 0.62 * q);
    out.turn = -f * 620 * q;
    out.size = 1 - 0.62 * ramp(q, 0.05, 0.9);
  } else if (FIXED.has(st.kind) && !st.hid && st.kind !== 'FLG') {
    act.root = root({ yaw: st.yaw + 30 * ramp(q, 0, 0.6), x: shake * 2, y: 0.5 * sin(PI * clamp(q / 0.4)), roll: -f * 50 * ramp(q, 0.05, 0.6), edge: -f * 0.6, s: 1 - 0.35 * ramp(q, 0.4, 1) });
  } else {
    // 像玩具一樣翻倒，落地時彈一下
    const d = clamp(q / 0.42);
    const lie = q < 0.42 ? d * d : 1 - 0.09 * sin(PI * clamp((q - 0.42) / 0.2));
    const big = st.man || st.hid || st.kind === 'FLG' ? 92 : 38;
    // 撲倒時底座往前滑，整個人才留得在畫面裡
    const slide = big > 90 ? 1.3 * d * d : 0.12 * d;
    act.root = root({ yaw: st.yaw, x: f * slide + shake, y: 0.14 * sin(PI * clamp(q / 0.3)), roll: f * big * lie, edge: -f * (big > 90 ? 0.62 : 0.4) });
  }
  return out;
}
