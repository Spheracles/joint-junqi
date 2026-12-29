// 官兵：同一副身架，換上不同的帽子、頭髮、五官、服裝與手上的道具。每個人物都照美術圖調整。
// 描述裡的 a 是畫面左邊的手，b 是畫面右邊的手；座標以腳底為 0，肩高約 1，連帽高約 1.9。
import { curve } from './kit.js';
import { PROPS, emblem } from './parts.js';

const { cos, hypot, max, min, sin, sqrt } = Math;

function legs(k, o) {
  const { wide = 0.17, pants = 'pants', boot = 'boot', knee, puff = 1, stripe } = o;
  k.pair((s) => k.at([s * wide, 0, 0, 0, s * 12], () => {
    k.at([0, 0.03, 0.05], () => k.box([0.23, 0.06, 0.42], 'sole', { b: 0.028 }));
    k.at([0, 0.075, 0.1], () => k.ball([0.118, 0.105, 0.17], boot, { n: 12, k: 6, from: -20 }));
    k.at([0, 0.07, -0.05], () => k.ball([0.112, 0.1, 0.13], boot, { n: 10, k: 5, from: -20 }));
    k.at([0, 0.2, -0.02], () => k.cyl(0.112, 0.128, 0.24, boot, { n: 12, b: 0.015 }));
    for (const y of o.laces ? [0.31] : [0.15, 0.26]) k.at([0, y, -0.02], () => { k.cyl(0.128, 0.13, 0.036, 'strap', { n: 12 }); k.at([s * 0.05, 0, 0.125], () => k.box([0.07, 0.056, 0.02], 'trim', { b: 0.006 })); });
    if (o.laces) for (let i = 0; i < 3; i++) k.at([0, 0.14 + i * 0.055, 0.105 - i * 0.004], () => k.box([0.1, 0.014, 0.02], 'khaki', { b: 0.004 }));
  }));
  k.pair((s) => {
    k.tube(curve([[s * wide * 1.02, 0.3, -0.02], [s * wide, 0.42, 0.01], [s * wide * 0.92, 0.55, 0], [s * 0.1, 0.68, 0]], 3), (t) => (0.128 + 0.05 * sin(min(1, t * 1.5) * 2.6)) * puff, pants, { n: 12 });
    if (stripe) k.tube(curve([[s * (wide + 0.13), 0.33, 0.02], [s * (wide + 0.168 * puff), 0.44, 0.03], [s * (wide + 0.14 * puff), 0.6, 0.02]]), 0.016, stripe, { n: 5 });
    if (knee) k.at([s * wide, 0.42, 0.155 * puff], () => k.ball([0.085, 0.09, 0.045], knee, { n: 8, k: 5 }));
  });
}

/** 身體：r 是胸寬，skirt 是下襬的高度，trim 是滾邊的顏色。 */
function coat(k, o) {
  const { r = 0.27, belly = 0.92, skirt = 0.5, flare = 0.31, cloth = 'main', trim = 'trim', belt = 'leather', buttons = 2, buckle = 'trim' } = o;
  const w = r * belly;
  const deep = 0.78;
  const prof = [[flare * 0.8, skirt + 0.03], [flare, skirt], [flare + 0.004, skirt + 0.035], [w * 1.03, 0.68], [w, 0.74], [r * 1.02, 0.88], [r * 1.0, 0.97], [r * 0.72, 1.05], [0.13, 1.085]];
  k.lathe(prof, ['deep', trim || cloth, cloth], { n: 20, sz: deep });
  const front = (y) => { let i = 1; while (i < prof.length - 2 && prof[i + 1][1] < y) i++; const [[a, u], [b, v]] = [prof[i], prof[i + 1]]; return (a + ((b - a) * (y - u)) / (v - u)) * deep; };
  const strip = (x, c, t = 0.011) => k.tube([1.04, 0.97, 0.88, 0.8, 0.74, 0.66, 0.58, skirt + 0.01].map((y) => [x, y, front(y) * sqrt(max(0, 1 - (x / (front(y) / deep)) ** 2)) + 0.004]), t, c, { n: 5 });
  if (trim) strip(0.012, trim);
  for (let i = 0; i < 4; i++) for (const x of buttons === 2 ? [-0.075, 0.085] : [-0.03]) k.at([x, 0.98 - i * 0.075, front(0.98 - i * 0.075) * 0.965 + 0.008], () => k.ball([0.017, 0.017, 0.012], 'trim', { n: 6, k: 4 }));
  if (belt) {
    k.at([0, 0.715, 0], () => k.lathe([[w * 1.05, -0.036], [w * 1.08, -0.02], [w * 1.08, 0.02], [w * 1.05, 0.036]], belt, { n: 18, sz: deep }));
    k.at([0, 0.715, w * 1.08 * deep], () => { k.box([0.11, 0.09, 0.03], buckle, { b: 0.01 }); k.at([0, 0, 0.018], () => k.ball([0.022, 0.022, 0.012], 'gem', { n: 6, k: 4 })); });
  }
  if (o.pouches) for (const x of o.pouches === 4 ? [-0.2, -0.115, 0.115, 0.2] : [-0.17, 0.17]) k.at([x, 0.665, sqrt(max(0.004, 1 - (x / (w * 1.12)) ** 2)) * w * deep * 1.12 + 0.012, 0, (x / w) * 42], () => { k.box([0.095, 0.11, 0.06], o.pouch || 'leather', { b: 0.015 }); k.at([0, 0.02, 0.033], () => k.box([0.1, 0.035, 0.01], o.pouch || 'leather', { b: 0.004 })); k.at([0, 0.005, 0.04], () => k.ball(0.012, 'trim', { n: 5, k: 3 })); });
  // 領子
  k.at([0, 1.08, 0.0], () => k.lathe([[0.15, -0.03], [0.165, 0.04], [0.15, 0.04]], [cloth, trim || cloth], { n: 14, sz: 0.95 }));
  if (o.lapel !== 0) k.pair((s) => k.at([s * 0.085, 1.045, r * deep * 0.72, -28, s * 22, s * -26], () => k.box([0.085, 0.1, 0.022], o.lapel || 'deep', { b: 0.006 })));
}

function cape(k, o = {}) {
  const { low = 0.2, wide = 0.56, c = 'main' } = o;
  const n = 13;
  const rows = [[1.06, 0.27, 0.62], [0.97, 0.35, 0.8], [0.78, 0.42, 0.92], [0.5, wide * 0.92, 1], [low + 0.05, wide, 1.02], [low, wide + 0.015, 1.02]];
  const rings = rows.map(([y, r, arc], row) => {
    const pt = (i, d) => {
      const t = (i / (n - 1)) * 2 - 1; // −1 … 1，背後為 0
      const a = t * 118 * arc * (Math.PI / 180);
      const fold = row > 2 ? 0.022 * cos(t * 15) * (row - 2) * 0.6 : 0;
      return [sin(a) * (r + d + fold), y + (row > 3 ? 0.02 * cos(t * 15) : 0), -cos(a) * (r * 0.86 + d + fold)];
    };
    return [...Array.from({ length: n }, (_, i) => pt(i, 0)), ...Array.from({ length: n }, (_, i) => pt(n - 1 - i, -0.035))];
  });
  k.loft(rings, [c, c, c, c, 'trim'], { crease: 55 });
  k.pair((s) => k.tube(rings.map((q) => (s > 0 ? q[n - 1] : q[0])), 0.02, 'trim', { n: 5 }));
  k.pair((s) => k.at([s * wide * 0.93, 0.42, wide * 0.12, 0, s * 76, 0], () => { for (let i = 0; i < 4; i++) k.pair((q) => k.at([q * 0.026, i * 0.045 - 0.04, 0.012, 0, 0, q * -38], () => k.ball([0.013, 0.034, 0.01], 'trim', { n: 5, k: 3 }))); }));
}

const shoulder = (k, kind, r) => k.pair((s) => k.at([s * (r + 0.035), 1.0, 0, 0, 0, s * -14], () => {
  if (kind === 'big') {
    k.ball([0.135, 0.055, 0.125], 'trim', { n: 14, k: 5, from: 0 });
    k.at([0, 0.04, 0.0], () => k.ball([0.07, 0.035, 0.065], 'main', { n: 10, k: 4, from: 0 }));
    k.at([s * 0.008, -0.045, 0], () => k.lathe(Array.from({ length: 2 }, (_, i) => [0.15 - i * 0.02, -0.045 + i * 0.09]), 'trim2', { n: 18, sz: 0.93, bend: ([x, y, z]) => { const a = Math.atan2(z, x); const q = 1 + (y < 0 ? 0.06 * (Math.round(a * 2.86) % 2 ? 1 : -1) : 0); return [x * q, y, z * q]; } }));
  } else if (kind === 'board') {
    k.at([-s * 0.03, 0.045, 0], () => { k.box([0.17, 0.028, 0.11], 'trim', { b: 0.01 }); k.at([0, 0.013, 0], () => k.box([0.13, 0.012, 0.075], 'deep', { b: 0.004 })); });
  } else if (kind === 'pad') k.ball([0.13, 0.085, 0.13], 'metal2', { n: 12, k: 5, from: -10 });
  else if (kind === 'armor') { k.ball([0.145, 0.1, 0.145], 'trim', { n: 12, k: 5, from: -18 }); k.at([0, 0.012, 0], () => k.ball([0.142, 0.102, 0.142], 'main', { n: 12, k: 5, from: -8 })); }
}));

/** 手臂：從肩膀到手的位置，手肘自動彎曲。 */
function arm(k, s, hand, o) {
  const S = [s * (o.r + 0.0), 0.965, 0];
  const L = 0.29 * (o.reach || 1);
  let d = [0, 1, 2].map((i) => hand[i] - S[i]);
  let len = hypot(...d);
  if (len > L * 1.98) { d = d.map((v) => (v * L * 1.98) / len); len = L * 1.98; }
  const H = S.map((v, i) => v + d[i]);
  const u = d.map((v) => v / len);
  const hint = hand[1] > 1.12 ? [s * 0.9, -0.5, 0.1] : [s * 0.7, -0.6, -0.6];
  const dot = hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2];
  let q = hint.map((v, i) => v - u[i] * dot);
  const ql = hypot(...q) || 1;
  q = q.map((v) => v / ql);
  const up = sqrt(max(0, L * L - (len / 2) ** 2));
  const E = S.map((v, i) => v + d[i] / 2 + q[i] * up);
  const fat = o.arm || 0.1;
  const sleeve = o.sleeve || o.cloth || 'main';
  const at = (A, B, t) => A.map((v, i) => v + (B[i] - v) * t);
  k.tube(curve([S, at(S, E, 0.6), E, at(E, H, 0.4), at(E, H, 0.82)], 3), (t) => fat * (1.12 - 0.3 * t), sleeve, { n: 11 });
  const dir = [0, 1, 2].map((i) => (H[i] - E[i]) / (hypot(H[0] - E[0], H[1] - E[1], H[2] - E[2]) || 1));
  const p = (t) => H.map((v, i) => v + dir[i] * t);
  k.tube([p(-0.1), p(-0.045)], fat * 0.98, o.cuff || 'trim', { n: 11, round: false });
  k.tube([p(-0.16), p(-0.1)], fat * 0.96, o.sleeve || o.cloth || 'main', { n: 11, round: false });
  k.at([...H], () => { k.ball([0.088, 0.088, 0.088], o.glove || 'glove', { n: 11, k: 7 }); k.at([-s * 0.055, 0.045, 0.045], () => k.ball(0.036, o.glove || 'glove', { n: 7, k: 5 })); });
  return H;
}

// ── 頭 ──
const eyeZ = (x, y) => 0.285 * sqrt(max(0, 1 - (x / 0.3) ** 2 - (y / 0.3) ** 2));
const skull = (k, skin, jaw = 1) => {
  k.ball([0.3, 0.3, 0.285], skin, { n: 18, k: 12, bend: ([x, y, z]) => [x * (y < 0 ? 1 + 0.06 * jaw * (y / -0.3) * (1 - (y / 0.3) ** 2) * 3 : 1), y, z] });
  if (jaw > 1) k.at([0, -0.15, 0.04], () => k.ball([0.25, 0.16, 0.22], skin, { n: 14, k: 7 }));
  k.pair((s) => k.at([s * 0.295, -0.02, 0.01], () => k.ball([0.045, 0.07, 0.055], skin, { n: 8, k: 5 })));
};
function face(k, o) {
  const { brow = 'hairDark', eyes = 'open', tilt = 20, nose = 0.032, mouth = 'line', patch, skin } = o;
  const y0 = -0.035;
  k.pair((s) => {
    if (patch === s) return;
    const x = s * 0.112;
    const z = eyeZ(x, y0);
    if (eyes === 'open') {
      k.at([x, y0, z - 0.012, 0, s * 22], () => { k.ball([0.045, 0.062, 0.026], 'eye', { n: 9, k: 6 }); k.at([-0.014, 0.024, 0.024], () => k.ball([0.014, 0.018, 0.008], 'white', { n: 5, k: 3 })); });
    } else if (eyes === 'white') {
      k.at([x, y0, z - 0.014, 0, s * 22], () => { k.ball([0.055, 0.05, 0.022], 'white', { n: 9, k: 6 }); k.at([-s * 0.01, 0, 0.016], () => k.ball([0.028, 0.036, 0.014], 'eye', { n: 8, k: 5 })); });
    } else k.tube(curve([[x - 0.055, y0 - 0.008, eyeZ(x - 0.055, y0)], [x, y0 + 0.022, eyeZ(x, y0) + 0.006], [x + 0.055, y0 - 0.008, eyeZ(x + 0.055, y0)]], 2), 0.011, 'eye', { n: 5 }); // 笑瞇的眼睛
    if (brow) k.at([x + s * 0.004, y0 + 0.088, eyeZ(x, y0 + 0.088) + 0.006, -14, s * 24, s * tilt], () => k.box([0.115, o.thick || 0.03, 0.03], brow, { b: 0.012 }));
  });
  k.at([0, -0.095, 0.283], () => k.ball([nose, nose * 0.85, nose * 1.1], skin, { n: 8, k: 5 }));
  if (o.blush) k.pair((s) => k.at([s * 0.175, -0.115, eyeZ(0.175, 0.115) - 0.004, 0, s * 36], () => k.ball([0.034, 0.02, 0.008], 'blush', { n: 7, k: 3 })));
  if (mouth === 'line') k.at([0, -0.175, eyeZ(0, 0.175) + 0.002], () => k.box([0.07, 0.013, 0.012], 'mouth', { b: 0.004 }));
  if (mouth === 'smile') k.tube(curve([[-0.05, -0.16, eyeZ(0.05, 0.16)], [0, -0.182, eyeZ(0, 0.18) + 0.004], [0.05, -0.16, eyeZ(0.05, 0.16)]], 2), 0.009, 'mouth', { n: 5 });
  if (mouth === 'open') k.at([0, -0.17, eyeZ(0, 0.17) - 0.006, 14], () => { k.ball([0.055, 0.045, 0.02], 'mouth', { n: 10, k: 5 }); k.at([0, 0.022, 0.012], () => k.box([0.07, 0.016, 0.014], 'white', { b: 0.004 })); });
  if (mouth === 'grin') k.at([0, -0.17, eyeZ(0, 0.17) - 0.004, 14], () => { k.ball([0.075, 0.034, 0.018], 'white', { n: 10, k: 5 }); k.at([0, 0, 0.014], () => k.box([0.12, 0.006, 0.008], 'mouth', { b: 0.002 })); });
  if (patch) {
    const x = patch * 0.112;
    k.at([x, y0, eyeZ(x, y0) + 0.004, 0, patch * 22], () => k.ball([0.075, 0.075, 0.022], 'black', { n: 12, k: 5 }));
    k.at([0, 0.035, 0, 8, 0, patch * 16], () => k.ring(0.302, 0.012, 'black', { n: 20, k: 4, sz: 0.955 }));
  }
}

const HAIR = {
  /** 短髮：貼著頭，露出額頭與臉。 */
  short(k, c) {
    k.at([0, 0.035, -0.055], () => k.ball([0.318, 0.31, 0.3], c, { n: 16, k: 9 }));
    k.pair((s) => k.at([s * 0.262, -0.02, 0.085, 0, 0, s * 8], () => k.ball([0.05, 0.1, 0.06], c, { n: 8, k: 5 })));
    for (const [x, y] of [[-0.16, 0.13], [-0.05, 0.155], [0.07, 0.15], [0.17, 0.12]]) k.at([x, y, eyeZ(x, y) + 0.004, 24, 0, x * 130], () => k.ball([0.055, 0.075, 0.035], c, { n: 7, k: 5 }));
  },
  curly(k, c) {
    HAIR.short(k, c);
    k.pair((s) => { for (const [x, y, z, r] of [[0.28, -0.03, -0.02, 0.1], [0.3, -0.14, -0.06, 0.1], [0.24, -0.22, -0.13, 0.11], [0.27, 0.06, -0.08, 0.1], [0.1, -0.25, -0.2, 0.12], [0.3, -0.06, 0.07, 0.07]]) k.at([s * x, y, z], () => k.ball(r, c, { n: 9, k: 6 })); });
  },
  bob(k, c) {
    HAIR.short(k, c);
    k.at([0, -0.05, -0.05], () => k.lathe([[0.3, -0.22], [0.345, -0.17], [0.34, 0], [0.31, 0.16]], c, { n: 18, sz: 0.93, bend: ([x, y, z]) => [x, y, z > 0.08 ? 0.08 + (z - 0.08) * 0.25 : z] }));
    k.pair((s) => k.at([s * 0.27, -0.1, 0.11, 0, 0, s * -6], () => k.ball([0.06, 0.16, 0.07], c, { n: 8, k: 6 })));
  },
  long(k, c) {
    HAIR.short(k, c);
    k.pair((s) => k.tube(curve([[s * 0.27, 0.05, 0.05], [s * 0.3, -0.15, 0.03], [s * 0.3, -0.4, -0.06]]), (t) => 0.075 * (1 - t * 0.6), c, { n: 8 }));
    k.tube(curve([[0, 0.05, -0.2], [0.06, -0.28, -0.27], [0.16, -0.62, -0.3], [0.3, -0.92, -0.26]]), (t) => 0.24 * (1 - t * 0.72), c, { n: 12, flat: 0.6 });
  },
  pony(k, c) {
    HAIR.short(k, c);
    k.pair((s) => k.tube(curve([[s * 0.26, 0.08, 0.1], [s * 0.3, -0.1, 0.09], [s * 0.27, -0.25, 0.08]]), (t) => 0.05 * (1 - t * 0.5), c, { n: 7 }));
    k.at([-0.18, -0.08, -0.25], () => k.ball([0.08, 0.08, 0.08], 'deep', { n: 8, k: 5 }));
    k.tube(curve([[-0.18, -0.08, -0.25], [-0.38, -0.12, -0.27], [-0.46, -0.32, -0.22], [-0.4, -0.52, -0.2]]), (t) => 0.115 * (1 - t * 0.65), c, { n: 9 });
  },
  spiky(k, c) {
    HAIR.short(k, c);
    k.pair((s) => { for (const [x, y, z, rz, l] of [[0.27, 0.02, 0.02, -60, 0.2], [0.27, -0.1, -0.02, -80, 0.22], [0.24, -0.2, -0.08, -105, 0.22], [0.14, -0.25, -0.18, -140, 0.2], [0.25, -0.06, 0.1, -95, 0.17]]) k.at([s * x, y, z, 0, 0, s * rz], () => k.at([0, l * 0.4, 0], () => k.cyl(0.075, 0.006, l, c, { n: 7 }))); });
    for (const x of [-0.13, 0, 0.13]) k.at([x, 0.12, 0.27, 160, 0, x * 60], () => k.cyl(0.055, 0.005, 0.14, c, { n: 6 }));
  },
  dreads(k, c) {
    HAIR.short(k, c);
    for (let i = 0; i < 9; i++) { const a = -20 + i * 28; const x = cos((a * Math.PI) / 180); const y = sin((a * Math.PI) / 180); k.tube(curve([[0.06, -0.02 + y * 0.03, -0.24], [0.16 + x * 0.06, y * 0.1 + 0.02, -0.33], [0.22 + x * 0.13, y * 0.16 - 0.06, -0.34], [0.24 + x * 0.17, y * 0.18 - 0.17, -0.32]]), 0.03, c, { n: 6 }); }
  },
  bun(k, c) {
    HAIR.short(k, c);
    k.at([0.2, -0.16, -0.22], () => k.ball(0.13, c, { n: 10, k: 7 }));
    k.pair((s) => k.tube(curve([[s * 0.24, 0.1, 0.12], [s * 0.29, -0.06, 0.12], [s * 0.24, -0.2, 0.12]]), (t) => 0.045 * (1 - t * 0.6), c, { n: 6 }));
  },
  buzz(k, c) { k.at([0, 0.045, -0.03], () => k.ball([0.303, 0.285, 0.29], c, { n: 16, k: 9, from: -10 })); },
  none() { /* 光頭或整個遮住 */ },
};

const BEARD = {
  full(k, c) {
    k.at([0, -0.18, 0.1], () => k.ball([0.225, 0.17, 0.185], c, { n: 14, k: 8 }));
    k.at([0, -0.31, 0.12, 12], () => k.ball([0.12, 0.13, 0.1], c, { n: 10, k: 6 }));
    k.pair((s) => k.at([s * 0.24, -0.09, 0.09], () => k.ball([0.065, 0.13, 0.08], c, { n: 8, k: 6 })));
    BEARD.walrus(k, c);
  },
  thick(k, c) { k.at([0, -0.17, 0.075], () => k.ball([0.262, 0.19, 0.215], c, { n: 16, k: 8 })); k.pair((s) => k.at([s * 0.265, -0.05, 0.06], () => k.ball([0.05, 0.12, 0.08], c, { n: 8, k: 5 }))); BEARD.small(k, c); },
  walrus(k, c) { k.pair((s) => k.tube(curve([[s * 0.012, -0.125, 0.295], [s * 0.08, -0.14, 0.305], [s * 0.17, -0.165, 0.26], [s * 0.235, -0.135, 0.2]]), (t) => 0.018 + 0.034 * sin(Math.PI * min(1, 0.25 + t * 0.75)), c, { n: 7 })); },
  small(k, c) { k.pair((s) => k.tube(curve([[s * 0.008, -0.13, 0.285], [s * 0.05, -0.135, 0.285], [s * 0.11, -0.16, 0.255]]), (t) => 0.024 * (1 - t * 0.6), c, { n: 6 })); },
  goatee(k, c) { BEARD.small(k, c); k.at([0, -0.25, 0.185], () => k.ball([0.075, 0.08, 0.06], c, { n: 9, k: 5 })); },
  droop(k, c) { k.pair((s) => k.tube(curve([[s * 0.01, -0.13, 0.288], [s * 0.07, -0.145, 0.285], [s * 0.115, -0.22, 0.25], [s * 0.12, -0.36, 0.235]]), (t) => 0.03 * (1 - t * 0.7), c, { n: 6 })); },
  stubble(k) { k.at([0, -0.14, 0.012], () => k.ball([0.29, 0.165, 0.262], 'skin2', { n: 14, k: 7 })); },
};

// ── 帽子 ──
function goggles(k, y = 0.2, r = 0.4) {
  k.at([0, y, 0.0], () => {
    k.pair((s) => k.at([s * 0.125, 0.02, r * 0.93, -16, s * 22], () => { k.ball([0.118, 0.085, 0.055], 'trim', { n: 12, k: 5 }); k.at([0, 0, 0.022], () => k.ball([0.095, 0.066, 0.042], 'glass', { n: 12, k: 5 })); k.at([-0.035, 0.025, 0.056], () => k.ball([0.026, 0.012, 0.008], 'white', { n: 6, k: 3 })); }));
    k.lathe([[r + 0.002, -0.03], [r + 0.012, -0.02], [r + 0.01, 0.025], [r - 0.004, 0.035]], 'strap', { n: 20 });
  });
}
const HAT = {
  /** 大盤帽：深色帽圍、金辮、帽簷與向前翹起的帽頂。 */
  cap(k, o, side) {
    const tip = ([x, y, z]) => [x * 1.04, y + max(-0.12, z) * 0.4, z];
    k.at([0, 0.075, -0.03, -9], () => {
      k.lathe([[0.31, 0.04], [0.318, 0.06], [0.326, 0.15]], ['black', 'deep'], { n: 22 });
      k.at([0, 0.075, 0], () => k.ring(0.325, 0.02, 'trim', { n: 24, k: 6 }));
      k.lathe([[0.321, 0.135], [0.385, 0.205], [0.405, 0.236], [0.411, 0.25], [0.405, 0.264], [0.35, 0.305], [0.2, 0.33], [0, 0.335]], ['main', 'main', 'trim', 'trim', 'main'], { n: 24, bend: tip });
      const N = 11;
      const brim = Array.from({ length: N }, (_, j) => {
        const a = ((j / (N - 1)) * 2 - 1) * 1.1;
        const L = 0.1 * cos(a * 1.1) + 0.01;
        return [[0.31, 0.062], [0.31 + L, 0.05 - L * 0.2], [0.31 + L, 0.03 - L * 0.2], [0.3, 0.036]].map(([r, y]) => [sin(a) * r, y, cos(a) * r]);
      });
      k.loft(brim, 'boot', { crease: 40 });
      if (o.capGoggles) k.at([0, 0.01, 0.0], () => goggles(k, 0.12, 0.33));
      k.at([0, o.capGoggles ? 0.28 : 0.232, o.capGoggles ? 0.37 : 0.362, o.capGoggles ? -44 : -26], () => emblem(k, 0.088, side));
    });
  },
  /** 鋼盔。 */
  helmet(k, o, side) {
    const c = o.helm || 'main';
    k.at([0, 0.065, -0.03, -8, 0, 0, 0.93], () => {
      k.lathe([[0.36, 0.03], [0.425, -0.005], [0.43, 0.012], [0.375, 0.07], [0.365, 0.15], [0.325, 0.27], [0.23, 0.365], [0.11, 0.41], [0, 0.42]], [c, o.rim || c, c], { n: 22, bend: ([x, y, z]) => [x, y - max(0, -z - 0.2) * 0.25, z] });
      if (o.hatBand) k.lathe([[0.384, 0.075], [0.39, 0.085], [0.386, 0.135], [0.37, 0.145]], o.hatBand, { n: 20 });
      if (o.ridge) k.tube(curve([[0, 0.12, 0.385], [0, 0.33, 0.29], [0, 0.435, 0], [0, 0.33, -0.29]]), 0.034, 'trim', { n: 6, flat: 0.6 });
      if (o.goggles) goggles(k, 0.13, 0.375);
      k.at([0, o.goggles ? 0.29 : 0.2, o.goggles ? 0.315 : 0.368, o.goggles ? -44 : -14], () => emblem(k, o.goggles ? 0.062 : 0.082, side));
    });
    if (o.chin !== 0) k.pair((s) => k.tube(curve([[s * 0.31, 0.05, 0.06], [s * 0.3, -0.12, 0.1], [s * 0.17, -0.27, 0.13], [0, -0.305, 0.13]]), 0.016, 'strap', { n: 5 }));
  },
  bandana(k) {
    k.at([0, 0.05, -0.012, -6], () => k.lathe([[0.312, 0.03], [0.325, 0.05], [0.32, 0.15], [0.25, 0.25], [0.12, 0.29], [0, 0.3]], ['deep', 'main'], { n: 18 }));
    k.at([0.22, 0.12, -0.22], () => { k.ball(0.06, 'main', { n: 7, k: 5 }); for (const [y, z] of [[0.14, -0.1], [-0.06, -0.16]]) k.tube(curve([[0, 0, 0], [0.14, y * 0.6, z * 0.5], [0.26, y, z]]), (t) => 0.02 + 0.05 * t, 'main', { n: 6, flat: 0.4 }); });
  },
  /** 吉利服的草葉頭套。 */
  ghillie(k) {
    k.at([0, 0.05, -0.02], () => k.ball([0.36, 0.36, 0.35], 'leaf', { n: 14, k: 8, from: -8 }));
    for (let i = 0; i < 26; i++) { const a = i * 2.4; const y = 0.08 + (i % 7) * 0.045; const r = 0.37 * sqrt(max(0.1, 1 - (y / 0.44) ** 2)); if (sin(a) > 0.55 && y < 0.2) continue; k.at([cos(a) * r, y, sin(a) * r, 0, 90 - (a * 180) / Math.PI, 0], () => k.at([0, 0, 0, 55 + (i % 3) * 25], () => k.ball([0.045, 0.1, 0.018], i % 3 ? 'leaf' : 'leaf2', { n: 5, k: 3 }))); }
  },
  /** 防爆頭盔：掀起或放下的透明面罩。 */
  visor(k, o, side) {
    HAT.helmet(k, { ...o, chin: 0 }, side);
    k.at([0, 0.22, 0.02, -20], () => k.lathe([[0.415, 0.02], [0.428, 0.045], [0.41, 0.13], [0.36, 0.2]], ['trim', 'shield', 'shield'], { n: 22, sz: 0.98, bend: ([x, y, z]) => [x, y + (z < 0 ? z * 0.9 : 0), z < 0 ? z * 0.2 : z], caps: [false, false] }));
  },
  /** 作戰頭盔：帽簷短，兩側有通訊耳罩。 */
  tactical(k, o, side) {
    k.at([0, 0.03, -0.015], () => {
      k.lathe([[0.36, -0.02], [0.372, 0.0], [0.37, 0.13], [0.33, 0.27], [0.22, 0.37], [0, 0.41]], ['black', 'main'], { n: 20 });
      k.at([0, 0.09, 0.35, 22], () => k.box([0.3, 0.03, 0.14], 'black', { b: 0.012 }));
      k.at([0, 0.38, 0.16, 30], () => k.box([0.12, 0.07, 0.12], 'black'));
      k.at([0, 0.215, 0.335, -22], () => emblem(k, 0.085, side));
    });
  },
  /** 防護頭罩：整個包住頭，只露出面鏡。 */
  hood(k) {
    k.at([0, 0.01, -0.02], () => k.ball([0.39, 0.41, 0.38], 'main', { n: 20, k: 13, bend: ([x, y, z]) => [x, y, z > 0 ? z * (hypot(x / 0.3, (y + 0.04) / 0.31) < 1 ? 0.35 : 0.72) : z] }));
    k.tube(curve([[0, 0.24, 0.3], [0, 0.41, 0.1], [0, 0.41, -0.14], [0, 0.2, -0.37]]), 0.05, 'trim', { n: 7, flat: 0.5 });
    k.at([0, -0.31, 0], () => k.ring(0.26, 0.05, 'black', { n: 16 }));
  },
};

const ON_FACE = {
  monocle(k) { const x = 0.112; k.at([x, -0.035, eyeZ(x, 0) + 0.018, 90, 0, 0], () => k.ring(0.068, 0.012, 'trim', { n: 14, k: 5 })); k.tube(curve([[x + 0.06, -0.06, 0.25], [0.2, -0.2, 0.2], [0.19, -0.34, 0.16]]), 0.008, 'trim', { n: 4 }); },
  shades(k) { k.pair((s) => k.at([s * 0.115, -0.03, eyeZ(0.115, 0.03) + 0.008, 0, s * 24], () => k.ball([0.1, 0.06, 0.035], 'black', { n: 10, k: 5 }))); k.at([0, -0.015, 0.29], () => k.box([0.07, 0.022, 0.02], 'black', { b: 0.006 })); },
  glasses(k) { k.pair((s) => k.at([s * 0.115, -0.035, eyeZ(0.115, 0.03) + 0.02, 90, 0, s * -20], () => k.ring(0.078, 0.01, 'black', { n: 14, k: 4, sz: 0.8 }))); k.at([0, -0.03, 0.3], () => k.box([0.06, 0.012, 0.012], 'black', { b: 0.004 })); },
  headset(k) { k.pair((s) => k.at([s * 0.33, -0.02, 0, 0, 0, 90], () => { k.cyl(0.1, 0.1, 0.09, 'gunDark', { n: 14, b: 0.02 }); k.at([0, -s * 0.05, 0], () => k.cyl(0.06, 0.06, 0.02, 'trim', { n: 12 })); })); k.tube(curve([[-0.33, -0.06, 0.05], [-0.26, -0.18, 0.2], [-0.09, -0.19, 0.31]]), 0.013, 'black', { n: 5 }); k.at([-0.08, -0.19, 0.315], () => k.ball(0.028, 'black', { n: 6, k: 4 })); },
  aerial(k) { k.at([0.35, 0.2, -0.04], () => { k.cyl(0.03, 0.016, 0.44, 'gunDark', { n: 7 }); k.at([0, 0.24, 0], () => k.ball(0.028, 'trim', { n: 7, k: 4 })); }); },
  knife(k) { k.at([-0.09, -0.165, 0.3, 0, -8, 90], () => k.at([0, 0.03, 0], () => { k.box([0.05, 0.26, 0.012], 'steel', { b: 0.004, top: [0.3, 1] }); k.at([0, -0.18, 0], () => k.cyl(0.024, 0.024, 0.13, 'wood', { n: 7 })); })); },
  paint(k) { k.pair((s) => k.at([s * 0.15, -0.11, eyeZ(0.15, 0.11), 0, s * 32, s * 20], () => k.box([0.12, 0.022, 0.01], 'leaf', { b: 0.004 }))); },
  plaster(k) { k.at([0.16, -0.12, eyeZ(0.16, 0.12) + 0.002, 0, 34, 40], () => k.box([0.1, 0.034, 0.01], 'bandage', { b: 0.004 })); },
  /** 紅軍化學兵：米色大圓鏡面具與蛇腹管。 */
  maskOld(k) {
    k.ball([0.312, 0.312, 0.3], 'mask', { n: 16, k: 10 });
    k.pair((s) => k.at([s * 0.128, 0.0, 0.262, 0, s * 24], () => { k.ball([0.108, 0.108, 0.05], 'gun', { n: 14, k: 6 }); k.at([0, 0, 0.024], () => k.ball([0.084, 0.084, 0.04], 'glass', { n: 14, k: 6 })); k.at([-0.03, 0.035, 0.058], () => k.ball([0.02, 0.02, 0.008], 'white', { n: 6, k: 3 })); }));
    k.at([0, -0.15, 0.27, 62], () => { k.cyl(0.075, 0.09, 0.14, 'mask', { n: 12 }); k.at([0, 0.08, 0], () => k.cyl(0.08, 0.08, 0.05, 'gun', { n: 12, b: 0.01 })); });
    k.tube(curve([[0, -0.2, 0.36], [0.03, -0.36, 0.4], [0.12, -0.52, 0.36], [0.28, -0.52, 0.2], [0.36, -0.4, -0.05]], 5), (t) => 0.05 + 0.007 * (Math.round(t * 20) % 2), 'black', { n: 8 });
  },
  /** 藍軍化學兵：黑色面具與三個濾罐。 */
  maskNew(k) {
    k.ball([0.312, 0.312, 0.298], 'gunDark', { n: 16, k: 10 });
    k.pair((s) => k.at([s * 0.125, 0.0, 0.262, 0, s * 24], () => { k.ball([0.112, 0.098, 0.05], 'respir', { n: 14, k: 6 }); k.at([0, 0, 0.022], () => k.ball([0.09, 0.078, 0.042], 'glass', { n: 14, k: 6 })); k.at([-0.03, 0.03, 0.058], () => k.ball([0.024, 0.016, 0.008], 'white', { n: 6, k: 3 })); }));
    ON_FACE.respirator(k);
  },
  respirator(k) {
    k.at([0, -0.16, 0.22], () => k.ball([0.15, 0.11, 0.12], 'gunDark', { n: 12, k: 7 }));
    k.at([0, -0.17, 0.33, 80], () => { k.cyl(0.072, 0.066, 0.05, 'steel', { n: 12, b: 0.008 }); k.at([0, 0.026, 0], () => k.cyl(0.045, 0.045, 0.01, 'black', { n: 10 })); });
    k.pair((s) => k.at([s * 0.165, -0.19, 0.245, 78, 0, s * -48], () => { k.cyl(0.078, 0.078, 0.09, 'respir', { n: 12, b: 0.012 }); k.at([0, 0.046, 0], () => k.cyl(0.056, 0.056, 0.012, 'steel', { n: 12 })); }));
  },
  /** 毒霧兵的大面鏡。 */
  faceplate(k, side) {
    k.at([0, 0.0, 0.2, 90], () => k.ring(0.27, 0.036, side ? 'trim' : 'black', { n: 22, sx: 1.05, sz: 0.98 }));
    k.at([0, 0.0, 0.08], () => k.ball([0.275, 0.255, 0.22], 'skin', { n: 16, k: 9 }));
    k.at([0, 0.15, 0.2], () => k.ball([0.22, 0.09, 0.08], 'hairDark', { n: 10, k: 5 }));
    k.pair((s) => k.at([s * 0.105, 0.0, 0.278, 0, s * 18], () => { k.ball([0.045, 0.055, 0.022], 'eye', { n: 8, k: 5 }); k.at([-0.014, 0.02, 0.02], () => k.ball([0.013, 0.015, 0.006], 'white', { n: 5, k: 3 })); }));
    k.pair((s) => k.at([s * 0.105, 0.085, 0.284, 0, s * 18, s * 20], () => k.box([0.1, 0.026, 0.024], 'hairDark', { b: 0.008 })));
    k.at([0, 0.02, 0.03], () => ON_FACE.respirator(k));
  },
  cheeks(k) { k.at([0, -0.06, 0.3], () => k.ball([0.075, 0.062, 0.095], 'skin', { n: 10, k: 7 })); }, // 大鼻子
};

// ── 背上與胸前 ──
const ON_BODY = {
  medals(k, o) { for (const [i, c] of ['flower', 'trim', 'white'].entries()) k.at([0.095 + i * 0.05, 0.955, o.r * 0.7 - i * 0.012, -10, 22 + i * 6], () => { k.box([0.042, 0.03, 0.012], c, { b: 0.003 }); k.at([0, -0.045, 0], () => k.ball([0.02, 0.02, 0.01], 'trim', { n: 6, k: 3 })); }); },
  cords(k, o) { const s = o.cordSide || 1; for (const d of [0.1, 0.17]) k.tube(curve([[s * o.r * 0.95, 1.0, 0.08], [s * o.r * 0.7, 0.96 - d, o.r * 0.68], [s * 0.05, 0.98, o.r * 0.74]]), 0.014, 'trim', { n: 5 }); },
  sash(k, o) { const s = o.sashSide || 1; k.tube(curve([[-s * o.r * 0.6, 1.05, 0.06], [-s * o.r * 0.4, 0.96, o.r * 0.72], [0, 0.88, o.r * 0.83], [s * o.r * 0.55, 0.77, o.r * 0.68]]), 0.034, o.sashCloth || 'leather', { n: 6, flat: 0.42 }); },
  vest(k, o) { k.at([0, 0.885, 0], () => k.lathe([[o.r * 1.05, -0.12], [o.r * 1.1, -0.1], [o.r * 1.1, 0.07], [o.r * 0.98, 0.1]], o.vestCloth || 'gunDark', { n: 18, sz: 0.82 })); for (const x of [-0.13, 0, 0.13]) k.at([x, 0.845, o.r * 0.88 - x * x * 0.8, 0, x * 130], () => { k.box([0.1, 0.12, 0.055], o.vestPouch || 'strap', { b: 0.014 }); k.at([0, 0.02, 0.03], () => k.ball(0.011, 'trim', { n: 5, k: 3 })); }); k.at([0, 0.965, o.r * 0.84, -12], () => emblem(k, 0.04, o.side)); },
  harness(k, o) { k.pair((s) => k.tube(curve([[s * 0.12, 1.06, -0.05], [s * 0.15, 1.0, o.r * 0.62], [s * 0.135, 0.86, o.r * 0.76], [s * 0.12, 0.74, o.r * 0.74]]), 0.024, 'strap', { n: 5, flat: 0.5 })); },
  bandolier(k, o) { for (let i = 0; i < 9; i++) { const t = i / 8; const x = -o.r * 0.7 + t * o.r * 1.45; const y = 1.03 - t * 0.27; k.at([x, y, sqrt(max(0.02, 1 - (x / o.r) ** 2)) * o.r * 0.8 + 0.022, 0, x * 150, -28], () => k.cyl(0.016, 0.01, 0.1, 'brass', { n: 6 })); } },
  scarf(k) { k.at([0, 1.07, 0.01, 8], () => k.ring(0.19, 0.075, 'canvas', { n: 16 })); k.at([0.08, 0.96, 0.24, -8, 0, 8], () => k.box([0.13, 0.22, 0.045], 'canvas', { b: 0.018 })); },
  neck(k) { k.at([0, 1.07, 0.02, 6], () => k.ring(0.17, 0.05, 'band', { n: 14 })); },
  sling(k) { k.tube(curve([[-0.13, 1.08, 0.12], [-0.02, 0.97, 0.24], [0.1, 0.87, 0.29]]), 0.035, 'bandage', { n: 6, flat: 0.4 }); k.tube(curve([[0.3, 0.86, 0.06], [0.16, 0.8, 0.26], [-0.06, 0.88, 0.32]]), 0.105, 'bandage', { n: 10 }); k.at([-0.1, 0.9, 0.33], () => k.ball(0.075, 'glove', { n: 9, k: 6 })); },
  wrap(k, o) { k.tube(curve([[-o.r * 0.55, 1.03, 0.1], [0, 0.92, o.r * 0.84], [o.r * 0.6, 0.8, o.r * 0.68]]), 0.05, 'bandage', { n: 6, flat: 0.4 }); k.at([0.02, 0.91, o.r * 0.87], () => k.ball([0.035, 0.03, 0.01], 'flower', { n: 7, k: 3 })); },
  /** 背包與捲起的毛毯。 */
  pack(k) { k.at([0, 0.88, -0.32], () => { k.box([0.4, 0.42, 0.22], 'pouch', { b: 0.06 }); k.at([0, 0.27, 0, 0, 0, 90], () => { k.cyl(0.095, 0.095, 0.5, 'canvas', { n: 12, b: 0.02 }); for (const y of [-0.14, 0.14]) k.at([0, y, 0], () => k.cyl(0.1, 0.1, 0.03, 'leather', { n: 12 })); }); k.pair((s) => k.at([s * 0.24, -0.05, 0.02], () => k.box([0.1, 0.2, 0.16], 'pouch', { b: 0.03 }))); }); },
  backRifle(k) { k.at([0.2, 0.92, -0.42, -90, 0, -14], () => PROPS.rifle(k)); },
  backShovel(k) { k.at([0.28, 1.02, -0.36, 0, 0, -12], () => PROPS.shovel(k)); },
  backShovelL(k) { k.at([0.3, 1.06, -0.32, 0, 0, -10], () => PROPS.shovel(k)); },
  /** 無線電背包。 */
  station(k) { k.at([0.14, 0.95, -0.32], () => { k.box([0.42, 0.5, 0.22], 'body2', { b: 0.03 }); k.at([0.215, 0.1, 0, 0, 90], () => k.cyl(0.06, 0.06, 0.03, 'white', { n: 12 })); for (const y of [-0.24, 0.24]) k.at([0, y, 0], () => k.box([0.45, 0.05, 0.25], 'trim', { b: 0.015 })); k.at([0.16, 0.62, 0], () => k.cyl(0.02, 0.011, 0.74, 'gunDark', { n: 7 })); k.at([0.16, 1.0, 0], () => k.ball(0.03, 'trim', { n: 7, k: 5 })); k.at([0.16, 0.3, 0], () => k.cyl(0.04, 0.03, 0.1, 'trim', { n: 9 })); }); },
  /** 氣瓶。 */
  tank(k, o) { const s = o.tankSide || 1; k.at([s * 0.16, 0.95, -0.33], () => { k.box([0.36, 0.48, 0.2], 'body2', { b: 0.04 }); k.at([s * 0.26, 0.0, 0.03], () => { k.cyl(0.095, 0.095, 0.42, 'hard', { n: 12, b: 0.04 }); for (const y of [-0.13, 0.13]) k.at([0, y, 0], () => k.cyl(0.1, 0.1, 0.035, 'trim', { n: 12 })); k.at([0, 0.25, 0], () => k.cyl(0.035, 0.035, 0.1, 'steel', { n: 8 })); }); }); },
  hose(k, o) { const s = o.tankSide || 1; k.tube(curve([[s * 0.4, 0.74, -0.28], [s * 0.46, 0.55, -0.05], [s * 0.36, 0.5, 0.22], [s * 0.15, 0.66, 0.36]], 5), (t) => 0.042 + 0.006 * (Math.round(t * 15) % 2), 'black', { n: 8 }); },
  dish(k) { k.at([-0.3, 1.12, -0.08, 0, -30, 14], () => { k.cyl(0.025, 0.03, 0.12, 'gun', { n: 7 }); k.at([0, 0.13, 0.05, 55], () => { k.lathe([[0, 0], [0.09, 0.02], [0.17, 0.08], [0.18, 0.085], [0.165, 0.09], [0.08, 0.035], [0, 0.02]], 'trim2', { n: 16 }); k.at([0, 0.09, 0], () => k.cyl(0.012, 0.012, 0.13, 'gun', { n: 5 })); k.at([0, 0.16, 0], () => k.ball(0.025, 'fire', { n: 6, k: 4 })); }); }); },
  leaves(k) { for (let i = 0; i < 46; i++) { const a = i * 2.4; const y = 0.42 + ((i * 7) % 23) * 0.028; const f = sin(a); if (f > 0.35 && y > 0.6) continue; const r = 0.36 + (1.05 - y) * 0.16; k.at([cos(a) * r, y, f * r * 0.85, 0, 90 - (a * 180) / Math.PI], () => k.at([0, 0, 0, 160 + (i % 4) * 12, 0, (i % 5) * 12 - 24], () => k.ball([0.055, 0.14, 0.018], i % 3 ? 'leaf' : 'leaf2', { n: 5, k: 4 }))); } },
  medic(k) { k.at([0.3, 0.6, 0.12, 0, 60], () => { k.box([0.26, 0.24, 0.12], 'bandage', { b: 0.03 }); k.at([0, 0, 0.065], () => { k.box([0.05, 0.13, 0.01], 'green', { b: 0.003 }); k.box([0.13, 0.05, 0.01], 'green', { b: 0.003 }); }); }); k.tube(curve([[-0.15, 1.05, 0.1], [0, 0.9, 0.25], [0.26, 0.7, 0.2]]), 0.03, 'bandage', { n: 5, flat: 0.4 }); },
  flask(k) { k.at([0.3, 0.6, 0.12], () => { k.ball([0.075, 0.095, 0.055], 'canvas', { n: 10, k: 6 }); k.at([0, 0.105, 0], () => k.cyl(0.026, 0.026, 0.04, 'steel', { n: 8 })); }); },
  tools(k) { k.at([-0.3, 0.62, 0.12, 0, -50], () => { k.box([0.17, 0.2, 0.1], 'leather', { b: 0.03 }); k.pair((s) => k.at([s * 0.04, 0.14, 0.01], () => { k.cyl(0.016, 0.016, 0.14, s > 0 ? 'wood' : 'steel', { n: 6 }); k.at([0, 0.08, 0], () => k.box([0.06, 0.05, 0.03], 'steel')); })); }); },
  tummy(k) { k.at([0, 0.93, 0.01], () => k.ball([0.3, 0.23, 0.21], 'skin', { n: 16, k: 9 })); k.pair((s) => { k.at([s * 0.12, 0.965, 0.155], () => k.ball([0.13, 0.095, 0.075], 'skin', { n: 10, k: 6 })); k.at([s * 0.3, 0.98, 0], () => k.ball([0.13, 0.125, 0.125], 'skin', { n: 10, k: 7 })); }); k.at([0, 0.88, 0.235], () => k.box([0.05, 0.08, 0.012], 'steel', { b: 0.008 })); k.pair((s) => k.tube([[s * 0.1, 1.06, 0.13], [s * 0.05, 0.98, 0.225], [0, 0.92, 0.24]], 0.008, 'steel', { n: 4 })); },
};

// 道具的前端：槍口、刀尖、噴頭
const TIPS = {
  sniper: [0, 0.03, 0.79], smg: [0, 0.02, 0.47], grenadier: [0, 0.02, 0.6], rifle: [0, 0.03, 0.66], lmg: [0, 0.03, 0.78], pistol: [0, 0.05, 0.21], shotgun: [0, 0.03, 0.6], launcher: [0, 0.06, 0.38],
  flare: [0, 0.06, 0.3], laser: [0, 0.05, 0.23], sprayer: [0, 0.02, 0.56], drill: [0, 0.05, 0.31], bugle: [0, 0, 0.42], megaphone: [0, 0.09, 0.32], sword: [0, 0, 0.84], baton: [0, 0, 0.2], scope: [0, 0, 0.3],
  cane: [0, -0.72, 0], pick: [0, 0.4, 0.2], baton2: [0, 0.35, 0], radio: [0.03, 0.44, 0], lantern: [0, -0.2, 0], bomb: [0, 0.16, 0], dynamite: [0, 0.13, 0], stickGrenade: [0, 0.19, 0], lens: [0, 0.16, 0], siren: [0, 0.16, 0], globe: [0, 0.16, 0],
};

const ALONG = new Set(['sniper', 'smg', 'grenadier', 'rifle', 'lmg', 'pistol', 'shotgun', 'launcher', 'flare', 'laser', 'sprayer', 'drill', 'bugle', 'megaphone', 'sword', 'baton', 'scope']); // 前端朝前的道具；其餘朝上

/** 依描述組出一個人物。 */
export function person(k, side, o) {
  const r = o.r || 0.27;
  const q = { ...o, r, side };
  k.at([0, 0.1, 0, 0, 0, 0, o.size || 1], () => {
    legs(k, q);
    k.piece('body', [0, 0.62, 0], () => {
      if (o.bare) { k.at([0, 0.66, 0], () => k.lathe([[0.23, -0.12], [0.255, -0.02], [0.24, 0.07], [0.22, 0.09]], [q.pants || 'pants', 'leather'], { n: 16, sz: 0.8 })); ON_BODY.tummy(k); } else coat(k, q);
      for (const x of o.wear || []) ON_BODY[x](k, q);
      if (o.epau) shoulder(k, o.epau, r);
      if (o.cape) k.piece('cape', [0, 1.03, -0.12], () => cape(k, o.cape === 1 ? {} : o.cape));
      k.piece('head', [0, 1.1, 0], () => k.at([0, 1.36, 0.02, o.nod ?? -13, o.look || 0, 0, 1.2], () => {
        const skin = o.skin || 'skin';
        const hood = o.hat === 'hood';
        if (!hood && !o.mask) { skull(k, skin, o.jaw); HAIR[o.hair?.[0] || 'short'](k, o.hair?.[1] || 'hairDark'); face(k, { brow: o.hair?.[1], ...o.face, skin }); } else if (o.mask) HAIR.none(k);
        if (o.beard) BEARD[o.beard[0]](k, o.beard[1] || o.hair?.[1]);
        if (o.hat) HAT[o.hat](k, q, side);
        for (const x of o.on || []) ON_FACE[x](k, side);
      }));
      // 平的東西靠在掌心前面，不要被手套穿過去
      const flat = { tablet: 0.1, book: 0.1, folder: 0.1, radar: 0.06, console: 0.09, map: 0.05, roundShield: 0.06, tallShield: 0.06 };
      const hold = (h) => h?.prop && k.at([...h.at, ...(h.rot || [0, 0, 0]), h.s || 1], () => k.at([0, 0, flat[h.prop] || 0], () => { PROPS[h.prop](k, side); k.mark(h.prop, TIPS[h.prop] || [0, 0, 0], ALONG.has(h.prop) ? [0, 0, 1] : h.prop === 'cane' ? [0, -1, 0] : [0, 1, 0]); }));
      const cloth = { ...q, arm: o.arm, reach: o.reach };
      if (o.gun) {
        // 雙手持槍：手臂與槍一起動
        k.piece('a', [0, 0.9, 0.1], () => { arm(k, -1, o.gun.a, cloth); arm(k, 1, o.gun.b, cloth); hold({ at: o.gun.at, rot: o.gun.rot, prop: o.gun.prop, s: o.gun.s }); });
      } else {
        for (const [name, s] of [['a', -1], ['b', 1]]) if (o[name]) k.piece(name, [s * r, 0.965, 0], () => { arm(k, s, o[name].at, cloth); hold(o[name]); });
      }
    });
  });
}

// ── 人物描述 ──
const officer = { hat: 'cap', skirt: 0.46, flare: 0.33, pouches: 2, stripe: 0 };
const trooper = { hat: 'helmet', skirt: 0.54, flare: 0.3, buttons: 1, trim: null, lapel: 0, epau: null, wide: 0.18 };
const chief = { ...officer, epau: 'big', cape: 1, wear: ['medals', 'cords'] };

export const RED = {
  CIC: [{ ...chief, hair: ['curly', 'hairGrey'], beard: ['full', 'hairWhite'], face: { eyes: 'white', tilt: 24, thick: 0.042, mouth: null }, on: ['monocle'], a: { at: [-0.36, 0.9, 0.3], prop: 'scroll', rot: [0, 0, 14] }, b: { at: [0.33, 0.7, 0.32], prop: 'cane', rot: [0, 0, 4] } }],
  COR: [{ ...chief, hair: ['curly', 'hairDark'], beard: ['goatee', 'hairDark'], face: { eyes: 'white', tilt: 26, patch: -1, mouth: 'grin' }, a: { at: [-0.36, 0.95, 0.3], prop: 'tablet', rot: [-12, 25, 8] }, b: { at: [0.34, 0.7, 0.32], prop: 'cane', rot: [0, 0, 6] } }],
  LTG: [{ ...chief, r: 0.25, hair: ['curly', 'hairSilver'], face: { eyes: 'white', brow: 'hairGrey', tilt: 12, mouth: 'smile', blush: 1 }, a: { at: [-0.38, 0.72, 0.24], prop: 'sword', rot: [62, -8, 0] }, b: { at: [0.36, 0.98, 0.26], prop: 'globe' } }],
  DIV: [
    { ...officer, epau: 'board', r: 0.24, hair: ['short', 'hairDark'], face: { eyes: 'white', tilt: 24 }, wear: ['sash'], a: { at: [-0.32, 1.2, 0.36], prop: 'scope', rot: [0, -38, 0] }, b: { at: [0.42, 1.0, 0.2], prop: 'radio', rot: [0, 10, -12] } },
    { ...officer, epau: 'board', r: 0.28, hair: ['short', 'hairBrown'], beard: ['walrus', 'hairBrown'], on: ['cheeks'], face: { eyes: 'white', tilt: 26, thick: 0.045, mouth: null }, wear: ['sash', 'medals'], a: { at: [-0.42, 0.98, 0.28], prop: 'compass' }, b: { at: [0.42, 0.98, 0.2], prop: 'pennant', rot: [0, 0, -12] } },
  ],
  BRG: [
    { ...officer, epau: 'pad', r: 0.33, belly: 0.82, arm: 0.13, jaw: 2, hair: ['buzz', 'hairDark'], beard: ['stubble'], face: { eyes: 'white', tilt: 26, thick: 0.045, mouth: 'grin' }, wear: ['sash'], stance: 1, wide: 0.2, a: { at: [-0.42, 1.16, 0.26], prop: 'launcher', rot: [0, -34, 0] }, b: { at: [0.44, 0.92, 0.26], prop: 'fist' } },
    { ...officer, epau: 'board', r: 0.25, hair: ['spiky', 'hairBlond'], hat: 'cap', on: ['headset', 'aerial'], face: { eyes: 'open', brow: 'hairBlond', tilt: 22, mouth: 'open', blush: 1 }, capGoggles: 1, wear: ['neck', 'harness'], stripe: 'main', a: { at: [-0.56, 1.02, 0.34], prop: 'baton', rot: [10, -56, 0] }, b: { at: [0.34, 0.9, 0.3], prop: 'binos', rot: [-10, -14, 0] } },
  ],
  REG: [
    { ...officer, epau: 'pad', r: 0.24, hair: ['long', 'hairDark'], face: { eyes: 'white', tilt: 14, mouth: 'smile' }, pouches: 2, gun: { prop: 'sniper', at: [-0.02, 0.88, 0.38], rot: [-24, -66, 0], a: [-0.26, 0.95, 0.42], b: [0.2, 0.8, 0.34] } },
    { ...officer, epau: 'pad', r: 0.34, belly: 0.86, arm: 0.13, hair: ['short', 'hairBrown'], beard: ['thick', 'hairBrown'], on: ['shades'], face: { eyes: 'none', mouth: 'grin', tilt: 10 }, wear: ['vest'], stripe: 'main', wide: 0.2, gun: { prop: 'grenadier', at: [0.0, 0.86, 0.42], rot: [4, -58, 0], a: [-0.2, 0.84, 0.46], b: [0.14, 0.78, 0.36] } },
  ],
  BAT: [
    { ...officer, r: 0.235, hair: ['curly', 'hairBrown'], face: { eyes: 'white', brow: 'hairBrown', tilt: 12, mouth: 'smile' }, stripe: 'main', a: { at: [-0.36, 1.02, 0.34], prop: 'bugle', rot: [16, -48, 0] }, b: { at: [0.33, 0.9, 0.24], prop: 'book', rot: [0, 18, -8] } },
    { ...officer, r: 0.28, hair: ['short', 'hairDark'], beard: ['droop', 'hairDark'], face: { eyes: 'white', tilt: 28, thick: 0.045, mouth: null }, stripe: 'main', a: { at: [-0.38, 1.04, 0.3], prop: 'watch' }, b: { at: [0.32, 0.84, 0.26], prop: 'book', rot: [0, 10, -14] } },
  ],
  COM: [
    { ...trooper, r: 0.26, hair: ['short', 'hairDark'], helm: 'main', face: { eyes: 'white', tilt: 26 }, wear: ['vest'], trim: 'trim', pouches: 2, pouch: 'gunDark', stripe: 'main', knee: 'gunDark', a: { at: [-0.4, 0.74, 0.18], prop: 'lantern' }, b: { at: [0.47, 1.1, 0.26], prop: 'fist' } },
    { ...trooper, r: 0.25, skin: 'skin2', hair: ['dreads', 'hairDark'], helm: 'main', face: { eyes: 'white', tilt: 16, mouth: 'smile' }, wear: ['vest'], trim: 'trim', pouches: 2, pouch: 'gunDark', stripe: 'main', knee: 'gunDark', a: { at: [-0.4, 1.04, 0.3], prop: 'lens', rot: [0, -16, 10] }, b: { at: [0.37, 0.96, 0.28], prop: 'siren' } },
  ],
  PLT: [
    { ...trooper, r: 0.29, hat: 'bandana', hair: ['short', 'hairDark'], face: { eyes: 'white', tilt: 28, thick: 0.045, mouth: null }, on: ['knife'], wear: ['bandolier'], pants: 'main', pouches: 4, puff: 1.12, size: 0.97, gun: { prop: 'lmg', at: [0.0, 0.82, 0.4], rot: [4, -62, 0], a: [-0.18, 0.8, 0.44], b: [0.18, 0.76, 0.32] } },
    { ...trooper, r: 0.28, helm: 'main', hair: ['short', 'hairDark'], beard: ['small', 'hairDark'], face: { eyes: 'white', tilt: 28, thick: 0.042, mouth: null }, wear: ['vest'], epau: 'pad', pants: 'main', knee: 'gunDark', a: { at: [-0.34, 0.8, 0.34], prop: 'roundShield', rot: [0, -20, 0], s: 0.95 }, b: { at: [0.42, 1.08, 0.2], prop: 'pistol', rot: [-62, 10, 0] } },
    { ...trooper, r: 0.28, hat: 'ghillie', hair: ['short', 'hairDark'], face: { eyes: 'white', tilt: 20, mouth: 'line' }, on: ['paint'], wear: ['leaves'], pants: 'main', gun: { prop: 'sniper', at: [0.02, 0.84, 0.42], rot: [-8, -68, 0], a: [-0.2, 0.84, 0.44], b: [0.2, 0.76, 0.36], s: 0.95 } },
  ],
  RIF: [
    { ...trooper, helm: 'helm', hatBand: 'band', hair: ['short', 'hairBrown'], face: { eyes: 'white', tilt: 22 }, wear: ['harness', 'pack', 'backRifle', 'flask'], cuff: 'bandage', pants: 'pants2', pouches: 4, pouch: 'pouch', a: { at: [-0.32, 1.0, 0.34], prop: 'binos', rot: [-8, -20, 0] }, b: { at: [0.42, 0.66, 0.14], prop: 'fist' } },
    { ...trooper, helm: 'helm', hatBand: 'band', hair: ['short', 'hairBrown'], beard: ['small', 'hairBrown'], face: { eyes: 'white', tilt: 24, mouth: null }, wear: ['harness', 'pack', 'backRifle', 'sling', 'flask'], pants: 'pants2', pouches: 4, pouch: 'pouch', a: { at: [-0.36, 1.04, 0.3], prop: 'radio', rot: [0, 0, 6] } },
    { ...trooper, r: 0.29, skin: 'skin3', helm: 'helm', hatBand: 'band', hair: ['short', 'hairDark'], face: { eyes: 'white', tilt: 24, mouth: 'grin' }, wear: ['pack', 'backShovel', 'scarf'], cuff: 'bandage', pants: 'pants2', pouches: 4, pouch: 'pouch', gun: { prop: 'rifle', at: [0.02, 0.84, 0.4], rot: [16, 62, 0], a: [-0.12, 0.88, 0.36], b: [0.24, 0.8, 0.42] } },
    { ...trooper, r: 0.255, helm: 'helm', hatBand: 'band', hair: ['bun', 'hairBrown'], face: { eyes: 'open', tilt: 12, mouth: 'smile', blush: 1 }, wear: ['harness', 'pack', 'medic'], cuff: 'bandage', pants: 'pants2', pouches: 2, pouch: 'pouch', gun: { prop: 'rifle', at: [-0.02, 0.86, 0.38], rot: [-8, -66, 0], a: [-0.24, 0.88, 0.42], b: [0.16, 0.8, 0.34] } },
  ],
  CHM: [{ ...trooper, helm: 'main', mask: 1, on: ['maskOld'], chin: 0, wear: ['harness', 'tank'], pants: 'main', knee: 'canvas', laces: 1, pouches: 4, pouch: 'canvas', a: { at: [-0.42, 1.04, 0.3], prop: 'geiger', rot: [0, 10, 8] }, b: { at: [0.3, 0.84, 0.3], prop: 'canister' } }],
  SIG: [{ ...trooper, helm: 'main', rim: 'trim', goggles: 1, trim: 'trim', hair: ['short', 'hairDark'], face: { eyes: 'open', tilt: 22, blush: 1 }, on: ['headset'], wear: ['harness', 'station'], pants: 'main', laces: 1, pouches: 4, pouch: 'leather', a: { at: [-0.31, 1.14, 0.32], prop: 'handset', rot: [0, 30, 8] }, b: { at: [0.42, 0.7, 0.22], prop: 'pistol', rot: [70, 0, 0] } }],
  ENG: [{ ...trooper, helm: 'main', rim: 'trim', goggles: 1, trim: 'trim', hair: ['short', 'hairDark'], epau: 'armor', face: { eyes: 'open', tilt: 22, mouth: 'smile' }, on: ['headset'], wear: ['harness', 'pack', 'backShovelL', 'tools'], pants: 'main', knee: 'gunDark', laces: 1, gun: { prop: 'pick', at: [0.0, 0.74, 0.42], rot: [0, 0, 62], a: [-0.24, 0.88, 0.38], b: [0.22, 0.68, 0.38], s: 1.05 } }],
  BOM: [{ ...trooper, hat: 'visor', helm: 'main', rim: 'trim', hair: ['short', 'hairDark'], epau: 'armor', face: { eyes: 'white', tilt: 24 }, on: ['headset'], wear: ['vest'], pants: 'main', knee: 'gunDark', laces: 1, a: { at: [-0.42, 0.98, 0.32], prop: 'dynamite', s: 1.15 }, b: { at: [0.42, 0.72, 0.16], prop: 'fist' } }],
  GAS: [{ ...trooper, hat: 'hood', on: ['faceplate'], wear: ['harness', 'tank', 'hose'], cuff: 'trim', pants: 'main', knee: 'gunDark', laces: 1, stripe: 'trim', gun: { prop: 'sprayer', at: [0.02, 0.76, 0.38], rot: [-14, -58, 0], a: [-0.2, 0.86, 0.46], b: [0.16, 0.72, 0.32], s: 1.05 } }],
};

export const BLUE = {
  CIC: [{ ...chief, cordSide: -1, hair: ['curly', 'hairGrey'], beard: ['walrus', 'hairWhite'], face: { eyes: 'white', brow: 'hairGrey', tilt: 26, thick: 0.045, mouth: 'line' }, a: { at: [-0.33, 0.7, 0.32], prop: 'cane', rot: [0, 0, -4] }, b: { at: [0.38, 0.88, 0.28], prop: 'scroll', rot: [0, 0, -14] } }],
  COR: [{ ...chief, cordSide: -1, hair: ['short', 'hairGrey'], beard: ['goatee', 'hairGrey'], face: { eyes: 'white', brow: 'hairGrey', tilt: 26, thick: 0.04, mouth: null }, a: { at: [-0.34, 0.7, 0.32], prop: 'cane', rot: [0, 0, -6] }, b: { at: [0.36, 0.95, 0.3], prop: 'tablet', rot: [-12, -25, -8] } }],
  LTG: [{ ...chief, cordSide: -1, hair: ['short', 'hairGrey'], face: { eyes: 'white', brow: 'hairGrey', tilt: 26 }, a: { at: [-0.38, 0.72, 0.24], prop: 'sword', rot: [62, 8, 0] }, b: { at: [0.36, 0.84, 0.28], prop: 'binos', rot: [24, 14, 0] } }],
  DIV: [
    { ...chief, cape: { low: 0.3, wide: 0.5 }, cordSide: -1, hair: ['short', 'hairGrey'], beard: ['small', 'hairGrey'], face: { eyes: 'white', brow: 'hairDark', tilt: 28, mouth: 'open' }, a: { at: [-0.44, 1.22, 0.24], prop: 'flare', rot: [-48, -30, 0], s: 1.2 }, b: { at: [0.4, 0.86, 0.24], prop: 'bugle', rot: [42, 40, 0] } },
    { ...chief, r: 0.25, cape: { low: 0.26, wide: 0.52 }, cordSide: -1, hair: ['bob', 'hairSilver'], face: { eyes: 'open', brow: 'hairGrey', tilt: 14, mouth: 'line', blush: 1 }, a: { at: [-0.36, 0.72, 0.28], prop: 'smg', rot: [42, 20, 0], s: 1.05 }, b: { at: [0.36, 1.12, 0.26], prop: 'radio', rot: [0, 0, -8] } },
  ],
  BRG: [
    { ...chief, r: 0.25, cape: { low: 0.34, wide: 0.48 }, wear: ['medals', 'sash'], hair: ['short', 'hairDark'], on: ['headset'], face: { eyes: 'white', tilt: 24 }, a: { at: [-0.44, 1.06, 0.22], prop: 'baton2', rot: [0, 0, 16] }, b: { at: [0.4, 1.02, 0.28], prop: 'console', rot: [-14, -12, -6] } },
    { ...chief, r: 0.24, cape: { low: 0.24, wide: 0.52 }, cordSide: 1, wear: ['medals', 'cords', 'dish'], hair: ['pony', 'hairSilver'], face: { eyes: 'open', brow: 'hairGrey', tilt: 18, blush: 1 }, a: { at: [-0.28, 0.86, 0.34], prop: 'radar', rot: [-10, -6, 0] }, b: { at: [0.46, 1.08, 0.3], prop: 'laser', rot: [-4, 44, 0] } },
  ],
  REG: [
    { ...chief, r: 0.33, belly: 0.86, arm: 0.13, cape: { low: 0.3, wide: 0.52 }, wear: ['sash', 'medals'], jaw: 2, hair: ['buzz', 'hairGrey'], on: ['headset'], face: { eyes: 'white', brow: 'hairDark', tilt: 28, thick: 0.045 }, wide: 0.2, knee: 'trim2', a: { at: [-0.44, 1.06, 0.2], prop: 'shotgun', rot: [-66, -14, 0], s: 1.05 }, b: { at: [0.42, 0.78, 0.3], prop: 'tallShield', rot: [0, 16, 0] } },
    { ...chief, r: 0.26, skin: 'skin2', cape: { low: 0.4, wide: 0.5 }, cordSide: -1, wear: ['cords', 'vest'], hair: ['spiky', 'hairDark'], face: { eyes: 'white', tilt: 28, thick: 0.04, mouth: 'open' }, knee: 'trim2', a: { at: [-0.18, 0.76, 0.34], prop: 'lmg', rot: [2, 52, 0] }, b: { at: [0.48, 1.14, 0.24], prop: 'smoke' } },
  ],
  BAT: [
    { ...officer, r: 0.26, epau: 'big', wear: ['sash', 'medals'], hair: ['short', 'hairGrey'], face: { eyes: 'white', brow: 'hairDark', tilt: 24 }, stripe: 'trim', a: { at: [-0.4, 0.8, 0.26], prop: 'smg', rot: [6, -36, 0], s: 1.05 }, b: { at: [0.34, 1.18, 0.34], prop: 'binos', rot: [0, 26, 0] } },
    { ...officer, r: 0.25, skirt: 0.32, flare: 0.36, epau: 'big', wear: ['sash', 'medals'], hair: ['short', 'hairGrey'], on: ['glasses'], face: { eyes: 'white', brow: 'hairDark', tilt: 10 }, a: { at: [-0.33, 0.82, 0.3], prop: 'folder', rot: [0, -16, 8] }, b: { at: [0.38, 1.18, 0.32], prop: 'scope', rot: [-8, 40, 0] } },
  ],
  COM: [
    { ...trooper, r: 0.25, helm: 'helm', hatBand: 'strap', hair: ['short', 'hairDark'], face: { eyes: 'open', tilt: 22 }, wear: ['harness', 'flask'], cloth: 'cloth', pants: 'cloth', pouches: 4, pouch: 'pouch', laces: 1, a: { at: [-0.42, 1.06, 0.26], prop: 'flare', rot: [-62, -10, 0], s: 1.15 }, b: { at: [0.42, 0.74, 0.22], prop: 'signalFlags' } },
    { ...trooper, r: 0.28, helm: 'helm', hair: ['short', 'hairDark'], face: { eyes: 'open', tilt: 16, mouth: 'smile' }, wear: ['harness', 'flask'], cloth: 'cloth', pants: 'cloth', knee: 'metal2', pouches: 4, pouch: 'pouch', laces: 1, a: { at: [-0.36, 0.74, 0.28], prop: 'smg', rot: [44, 22, 0] }, b: { at: [0.42, 1.06, 0.26], prop: 'megaphone', rot: [-8, 44, 0], s: 1.15 } },
  ],
  PLT: [
    { ...trooper, r: 0.32, arm: 0.125, jaw: 2, hat: null, hair: ['none'], face: { eyes: 'white', brow: 'hairDark', tilt: 28, thick: 0.045 }, wear: ['harness', 'pack', 'neck'], cloth: 'cloth', pants: 'cloth', pouches: 4, pouch: 'pouch', laces: 1, a: { at: [-0.42, 0.98, 0.22], prop: 'shotgun', rot: [-52, -10, 0] }, b: { at: [0.44, 0.74, 0.2], prop: 'fist' } },
    { ...trooper, r: 0.3, helm: 'helm', goggles: 1, hair: ['short', 'hairDark'], face: { eyes: 'white', tilt: 26, thick: 0.04 }, wear: ['harness', 'neck', 'sling'], cloth: 'cloth', pants: 'cloth', pouches: 4, pouch: 'pouch', laces: 1, a: { at: [-0.34, 0.74, 0.3], prop: 'lmg', rot: [26, -26, 0] } },
    { ...trooper, r: 0.28, hat: 'ghillie', hair: ['short', 'hairDark'], beard: ['small', 'hairDark'], face: { eyes: 'white', tilt: 18, mouth: null }, wear: ['leaves'], cloth: 'cloth', pants: 'cloth', laces: 1, a: { at: [-0.26, 0.76, 0.34], prop: 'rifle', rot: [-34, -58, 0] }, b: { at: [0.34, 1.16, 0.34], prop: 'binos', rot: [0, 24, 0] } },
  ],
  RIF: [
    { ...trooper, helm: 'main', rim: 'trim', trim: 'trim', hatBand: 'trim2', hair: ['short', 'hairDark'], face: { eyes: 'open', tilt: 22 }, wear: ['harness', 'pack'], glove: 'skin', pants: 'main', pouches: 4, laces: 1, a: { at: [-0.4, 0.86, 0.26], prop: 'rifle', rot: [-84, 0, 0] }, b: { at: [0.26, 0.86, 0.36], prop: 'binos', rot: [28, 12, 0] } },
    { ...trooper, helm: 'main', rim: 'trim', ridge: 1, trim: 'trim', hair: ['short', 'hairDark'], face: { eyes: 'shut', tilt: -6, mouth: 'open', blush: 1 }, wear: ['harness', 'pack', 'flask'], glove: 'skin', pants: 'main', pouches: 2, laces: 1, a: { at: [-0.4, 0.86, 0.26], prop: 'rifle', rot: [-84, 0, 0] }, b: { at: [0.34, 0.88, 0.32], prop: 'map' } },
    { ...trooper, r: 0.31, helm: 'main', rim: 'trim', hatBand: 'trim2', trim: 'trim', hair: ['short', 'hairWhite'], beard: ['walrus', 'hairWhite'], face: { eyes: 'shut', brow: 'hairWhite', thick: 0.04, tilt: -8, mouth: null, blush: 1 }, wear: ['harness', 'flask'], glove: 'skin', pants: 'main', pouches: 4, laces: 1, a: { at: [-0.4, 0.92, 0.26], prop: 'smg', rot: [-58, -14, 0], s: 1.1 }, b: { at: [0.42, 0.94, 0.26], prop: 'stickGrenade', rot: [0, 0, -14] } },
    { ...trooper, helm: 'main', rim: 'trim', hatBand: 'strap', trim: 'trim', hair: ['short', 'hairBrown'], on: ['plaster'], face: { eyes: 'white', tilt: -10, mouth: 'smile' }, wear: ['wrap', 'flask'], glove: 'skin', pants: 'main', pouches: 2, laces: 1, a: { at: [-0.4, 0.82, 0.26], prop: 'rifle', rot: [-80, 0, 0] }, b: { at: [0.36, 0.88, 0.3], prop: 'mug' } },
  ],
  CHM: [{ ...trooper, helm: 'main', goggles: 1, mask: 1, on: ['maskNew'], chin: 0, trim: 'trim', wear: ['vest', 'tank'], tankSide: -1, vestCloth: 'canvas', vestPouch: 'pouch', pants: 'main', knee: 'trim2', laces: 1, a: { at: [-0.34, 0.86, 0.32], prop: 'vial', rot: [0, 0, 8] }, b: { at: [0.42, 1.04, 0.28], prop: 'geiger', rot: [0, -10, -10] } }],
  SIG: [{ ...trooper, helm: 'main', rim: 'trim', goggles: 1, trim: 'trim', hair: ['short', 'hairDark'], face: { eyes: 'open', tilt: 22 }, on: ['headset'], wear: ['vest', 'station'], vestCloth: 'canvas', vestPouch: 'pouch', glove: 'skin', pants: 'main', knee: 'trim2', laces: 1, a: { at: [-0.26, 0.74, 0.34], prop: 'rifle', rot: [26, 42, 0], s: 0.9 }, b: { at: [0.33, 1.02, 0.3], prop: 'radio' } }],
  ENG: [{ ...trooper, helm: 'main', rim: 'trim', goggles: 1, trim: 'trim', hair: ['short', 'hairDark'], face: { eyes: 'open', tilt: 20, mouth: 'smile' }, on: ['headset'], wear: ['sash', 'tools'], pants: 'main', knee: 'trim2', laces: 1, pouches: 2, a: { at: [-0.44, 1.02, 0.26], prop: 'drill', rot: [-34, -24, 0], s: 1.25 }, b: { at: [0.4, 0.92, 0.28], prop: 'shell', s: 1.2 } }],
  BOM: [{ ...trooper, hat: 'tactical', hair: ['short', 'hairDark'], face: { eyes: 'white', tilt: 26 }, on: ['headset'], wear: ['vest'], cloth: 'cloth', pants: 'cloth', knee: 'gunDark', laces: 1, a: { at: [-0.45, 0.86, 0.3], prop: 'bomb', s: 1.05 }, b: { at: [0.42, 0.74, 0.16], prop: 'fist' } }],
  GAS: [{ ...trooper, hat: 'hood', on: ['faceplate'], wear: ['harness', 'tank', 'hose'], tankSide: -1, cuff: 'trim', pants: 'main', knee: 'metal2', laces: 1, gun: { prop: 'sprayer', at: [-0.02, 0.76, 0.38], rot: [-14, 58, 0], a: [-0.16, 0.72, 0.32], b: [0.2, 0.86, 0.46], s: 1.05 } }],
};
export const PEOPLE = [RED, BLUE];

