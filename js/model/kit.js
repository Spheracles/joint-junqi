// 立體模型的積木：用程式碼堆出多邊形，不需要任何模型檔。
// 座標以右為 +x、上為 +y、面向玩家為 +z；一枚棋子大約高 2、寬 1.6。
// 每個面都帶顏色與質感，並屬於某個「部位」，之後可以單獨轉動（手臂、砲塔、旋翼……）。

const { cos, hypot, max, min, PI, sin } = Math;
const TAU = PI * 2;
const RAD = PI / 180;

export const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; // 3×4，逐列存放
/** 先套用 b 再套用 a。 */
export function mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  }
  return o;
}
/** 位移、旋轉（度，依 y、x、z 的順序）與縮放。 */
export function pose(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
  const [a, b, c, d, e, f] = [cos(rx * RAD), sin(rx * RAD), cos(ry * RAD), sin(ry * RAD), cos(rz * RAD), sin(rz * RAD)];
  return [
    (c * e + d * b * f) * sx, (d * b * e - c * f) * sy, d * a * sz, x,
    a * f * sx, a * e * sy, -b * sz, y,
    (c * b * f - d * e) * sx, (d * f + c * b * e) * sy, c * a * sz, z,
  ];
}
const apply = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** 平滑曲線：通過每一個控制點。 */
export function curve(pts, per = 4) {
  if (pts.length < 3) return pts;
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(pts.length - 1, i + 2)]];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  out.push(pts.at(-1));
  return out;
}

/** 多邊形切成三角形（耳切法）；輸入為逆時針的二維點。 */
function ears(p) {
  const idx = p.map((_, i) => i);
  const out = [];
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 999) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const [a, b, c] = [idx[(i + idx.length - 1) % idx.length], idx[i], idx[(i + 1) % idx.length]];
      if (area(p[a], p[b], p[c]) <= 1e-9) continue;
      if (idx.some((q) => q !== a && q !== b && q !== c && area(p[a], p[b], p[q]) >= 0 && area(p[b], p[c], p[q]) >= 0 && area(p[c], p[a], p[q]) >= 0)) continue;
      out.push([a, b, c]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  out.push(idx.slice(0, 3));
  return out;
}

export const turn = (n, r = 1, a0 = 0, a1 = 360) => Array.from({ length: n }, (_, i) => { const a = (a0 + ((a1 - a0) * i) / (a1 - a0 === 360 ? n : n - 1)) * RAD; return [cos(a) * r, sin(a) * r]; });

export class Kit {
  /** @param {Object<string, number[]>} paints 顏色名稱 → [r, g, b, 光澤, 金屬感, 自發光]，皆為 0 到 1 */
  constructor(paints) {
    this.paints = paints;
    this.pos = [];
    this.nrm = [];
    this.out = []; // 平滑過的法線，描邊用
    this.col = [];
    this.mat = [];
    this.idx = [];
    this.m = ID;
    this.part = 0;
    this.parts = [{ name: 'root', at: [0, 0, 0], up: 0 }];
    this.marks = []; // 槍口、刀尖這類動畫要用到的位置
  }

  /** 在新的位置與角度裡堆積木。 */
  at(p, fn) {
    const old = this.m;
    this.m = mul(old, Array.isArray(p) && p.length === 12 ? p : pose(...p));
    fn(this);
    this.m = old;
    return this;
  }

  /** 記下一個位置與它朝向的方向（預設往前），交戰動畫用它決定火光從哪裡冒出來。 */
  mark(name, at, dir = [0, 0, 1]) {
    const p = apply(this.m, at);
    const q = apply(this.m, at.map((v, i) => v + dir[i]));
    const d = sub(q, p);
    const l = hypot(...d);
    this.marks.push({ name, part: this.part, at: p, dir: d.map((v) => v / l) });
    return this;
  }

  /** 左右對稱的一對；fn 收到 1（右）與 -1（左）。 */
  pair(fn) { fn(1); fn(-1); return this; }

  /** 之後的積木屬於另一個部位；at 是轉動的軸心。部位可以包在別的部位裡。 */
  piece(name, at, fn) {
    const old = this.part;
    this.part = this.parts.length;
    this.parts.push({ name, at: apply(this.m, at), up: old });
    fn(this);
    this.part = old;
    return this;
  }

  /** 加入一片網格。相鄰的面夾角小於 crease 就平滑相接，否則是稜角。 */
  mesh(pts, faces, paint, crease = 42) {
    const P = pts.map((p) => apply(this.m, p));
    const flip = this.m[0] * (this.m[5] * this.m[10] - this.m[6] * this.m[9]) - this.m[1] * (this.m[4] * this.m[10] - this.m[6] * this.m[8]) + this.m[2] * (this.m[4] * this.m[9] - this.m[5] * this.m[8]) < 0;
    const tris = [];
    faces.forEach(([a, b, c, d], k) => {
      const col = typeof paint === 'function' ? paint(k) : paint;
      const put = (x, y, z) => {
        const n = cross(sub(P[y], P[x]), sub(P[z], P[x]));
        const l = hypot(...n);
        if (l > 1e-9) tris.push({ v: flip ? [x, z, y] : [x, y, z], n: flip ? n.map((q) => -q) : n, u: n.map((q) => (flip ? -q : q) / l), col });
      };
      put(a, b, c);
      if (d !== undefined) put(a, c, d);
    });
    // 位置相同的點視為同一點，接縫才不會有稜線
    const spot = P.map((p) => ((Math.round(p[0] * 2000) + 16384) * 32768 + Math.round(p[1] * 2000) + 16384) * 32768 + Math.round(p[2] * 2000) + 16384);
    const near = new Map(); // 位置 → { t: 相鄰的面, v: 已經輸出的頂點 }
    for (const t of tris) for (const v of t.v) { const q = near.get(spot[v]); if (q) q.t.push(t); else near.set(spot[v], { t: [t], v: [] }); }
    const limit = cos(crease * RAD);
    for (const t of tris) {
      const [a, b, c] = t.u;
      for (const v of t.v) {
        const here = near.get(spot[v]);
        let [x, y, z, ox, oy, oz] = [0, 0, 0, 0, 0, 0];
        for (const q of here.t) {
          ox += q.u[0]; oy += q.u[1]; oz += q.u[2];
          if (q.u[0] * a + q.u[1] * b + q.u[2] * c >= limit) { x += q.n[0]; y += q.n[1]; z += q.n[2]; }
        }
        const l = Math.sqrt(x * x + y * y + z * z) || 1;
        x /= l; y /= l; z /= l;
        let at = -1;
        for (const w of here.v) if (w.col === t.col && w.x * x + w.y * y + w.z * z > 0.999) { at = w.at; break; }
        if (at < 0) {
          at = this.pos.length / 3;
          here.v.push({ at, x, y, z, col: t.col });
          const k = this.paints[t.col] || this.paints.none;
          const o = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
          this.pos.push(P[v][0], P[v][1], P[v][2]);
          this.nrm.push(x, y, z);
          this.out.push(ox / o, oy / o, oz / o);
          this.col.push(k[0], k[1], k[2], k[5] || 0);
          this.mat.push(k[3] || 0, k[4] || 0, this.part / 255);
        }
        this.idx.push(at);
      }
    }
    return this;
  }

  /** 把一圈圈的點連成曲面；paint 可以是陣列，依圈數上色。 */
  loft(rings, paint, { caps = [true, true], shut = true, crease = 42 } = {}) {
    const n = rings[0].length;
    const pts = rings.flat();
    const faces = [];
    const tint = [];
    for (let r = 0; r + 1 < rings.length; r++) {
      for (let i = 0; i < (shut ? n : n - 1); i++) {
        const j = (i + 1) % n;
        faces.push([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]);
        tint.push(Array.isArray(paint) ? paint[min(r, paint.length - 1)] : paint);
      }
    }
    const cap = (r, back) => {
      const c = rings[r].reduce((a, p) => a.map((v, k) => v + p[k] / n), [0, 0, 0]);
      const at = pts.push(c) - 1;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        faces.push(back ? [at, r * n + j, r * n + i] : [at, r * n + i, r * n + j]);
        tint.push(Array.isArray(paint) ? (back ? paint[0] : paint.at(-1)) : paint);
      }
    };
    if (caps[0]) cap(0, true);
    if (caps[1]) cap(rings.length - 1, false);
    // 各圈可能順時針也可能逆時針；由體積的正負判斷哪一面朝外
    const mid = pts.reduce((a, p) => a.map((v, k) => v + p[k] / pts.length), [0, 0, 0]);
    let vol = 0;
    for (const [a, b, c, d] of faces) {
      const [p, q, r] = [sub(pts[a], mid), sub(pts[b], mid), sub(pts[c], mid)];
      const m = cross(q, r);
      vol += p[0] * m[0] + p[1] * m[1] + p[2] * m[2];
      if (d !== undefined) { const t = sub(pts[d], mid); const w = cross(r, t); vol += p[0] * w[0] + p[1] * w[1] + p[2] * w[2]; }
    }
    return this.mesh(pts, vol < 0 ? faces.map((f) => [...f].reverse()) : faces, (k) => tint[k], crease);
  }

  /** 旋轉體：profile 為 [半徑, 高度]，由下往上。sx、sz 可以壓扁，bend 可以把點再推移。 */
  lathe(profile, paint, { n = 16, sx = 1, sz = 1, crease = 42, bend = null, caps } = {}) {
    const rings = profile.map(([r, y]) => Array.from({ length: n }, (_, i) => {
      const a = (-i / n) * TAU;
      const p = [cos(a) * r * sx, y, sin(a) * r * sz];
      return bend ? bend(p) : p;
    }));
    return this.loft(rings, paint, { crease, caps: caps || [profile[0][0] > 1e-4, profile.at(-1)[0] > 1e-4] });
  }

  /** 橢球；from、to 為緯度（−90 到 90），可以只取一截。 */
  ball(r, paint, { n = 14, k = 8, from = -90, to = 90, bend = null } = {}) {
    const [x, y, z] = typeof r === 'number' ? [r, r, r] : r;
    const prof = Array.from({ length: k + 1 }, (_, i) => { const a = (from + ((to - from) * i) / k) * RAD; return [max(0, cos(a)), sin(a) * y]; });
    return this.lathe(prof, paint, { n, sx: x, sz: z, bend, crease: 60 });
  }

  /** 圓柱或圓錐，沿 y 軸，中心在原點；b 為倒角。 */
  cyl(r0, r1, h, paint, { n = 14, b = 0, ...o } = {}) {
    const y = h / 2;
    return this.lathe(b ? [[max(0, r0 - b), -y], [r0, -y + b], [r1, y - b], [max(0, r1 - b), y]] : [[r0, -y], [r1, y]], paint, { n, ...o });
  }

  /** 方塊；b 為倒角，top 為頂面相對底面的縮放，lean 為頂面的位移。 */
  box([w, h, d], paint, { b = 0.02, top = [1, 1], lean = [0, 0] } = {}) {
    const c = min(b, w / 2.01, h / 2.01, d / 2.01);
    const ring = (y, e) => {
      const t = (y + h / 2) / h;
      const [x, z] = [(w / 2) * (1 + (top[0] - 1) * t) - e, (d / 2) * (1 + (top[1] - 1) * t) - e];
      const [ox, oz] = [lean[0] * t, lean[1] * t];
      const q = min(c, x * 0.9, z * 0.9);
      return [[x, z - q], [x - q, z], [q - x, z], [-x, z - q], [-x, q - z], [q - x, -z], [x - q, -z], [x, q - z]].map(([a, e2]) => [a + ox, y, e2 + oz]);
    };
    return this.loft([ring(-h / 2, c), ring(-h / 2 + c, 0), ring(h / 2 - c, 0), ring(h / 2, c)], paint, { crease: 50 });
  }

  /** 沿路徑的管子；r 可以是數字或依進度（0 到 1）變化的函式，flat 為截面的扁平程度。 */
  tube(path, r, paint, { n = 8, flat = 1, caps = [true, true], loop = false, round = true } = {}) {
    const R = typeof r === 'function' ? r : () => r;
    const L = path.length;
    const dir = path.map((p, i) => unit(sub(loop ? path[(i + 1) % L] : path[min(L - 1, i + 1)], loop ? path[(i + L - 1) % L] : path[max(0, i - 1)])));
    let u = unit(cross(dir[0], Math.abs(dir[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const rings = path.map((p, i) => {
      const t = dir[i];
      const k = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
      u = unit([u[0] - t[0] * k, u[1] - t[1] * k, u[2] - t[2] * k]);
      const v = cross(t, u);
      const rad = R(L > 1 ? i / (L - 1) : 0);
      return Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU; return p.map((q, m) => q + (u[m] * cos(a) + v[m] * sin(a) * flat) * rad); });
    });
    if (loop) rings.push(rings[0]);
    else if (round) {
      const tip = (i, s) => { const c = path[i]; const rad = R(i ? 1 : 0); return rings[i ? rings.length - 1 : 0].map((q) => mix(q, c, 0.42).map((v, m) => v + dir[i][m] * s * rad * 0.55)); };
      const [a, b] = [tip(0, -1), tip(L - 1, 1)];
      rings.unshift(a);
      rings.push(b);
    }
    return this.loft(rings, paint, { caps: loop ? [false, false] : caps, crease: 70 });
  }

  /** 圓環，平躺在 xz 平面。 */
  ring(R, r, paint, { n = 20, k = 6, sx = 1, sz = 1 } = {}) {
    return this.tube(Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return [cos(a) * R * sx, 0, sin(a) * R * sz]; }), r, paint, { n: k, loop: true });
  }

  /** 平板：把 xy 平面上的輪廓沿 z 擠出厚度 d，前緣可以倒角。bend 可以把點再推移。 */
  plate(shape, d, paint, { b = 0, side = null, bend = null } = {}) {
    let area = 0;
    shape.forEach(([x, y], i) => { const [u, v] = shape[(i + 1) % shape.length]; area += x * v - u * y; });
    const o = area > 0 ? shape : [...shape].reverse();
    const n = o.length;
    const c = o.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
    const inner = b ? o.map(([x, y]) => { const l = hypot(x - c[0], y - c[1]) || 1; const s = max(0, 1 - b / l); return [c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s]; }) : o;
    const lay = (list, z) => list.map(([x, y]) => (bend ? bend([x, y, z]) : [x, y, z]));
    const pts = [...lay(o, -d / 2), ...lay(o, d / 2 - b), ...(b ? lay(inner, d / 2) : [])];
    const top = b ? n * 2 : n;
    const faces = [];
    const tris = ears(o);
    for (const [i, j, k] of tris) faces.push([top + i, top + j, top + k]);
    const front = faces.length;
    for (const [i, j, k] of tris) faces.push([k, j, i]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push([i, j, n + j, n + i]);
      if (b) faces.push([n + i, n + j, 2 * n + j, 2 * n + i]);
    }
    return this.mesh(pts, faces, (k) => (k < front ? paint : side || paint), 30);
  }

  /** 完成：整理成可以送進顯示卡的陣列。 */
  done(extra = {}) {
    return { pos: this.pos, nrm: this.nrm, out: this.out, col: this.col, mat: this.mat, idx: this.idx, parts: this.parts, marks: this.marks, ...extra };
  }
}

// ── 常用輪廓 ──
/** n 角星。 */
export const star = (n, R, r, spin = 90) => Array.from({ length: n * 2 }, (_, i) => { const a = (spin + (i * 180) / n) * RAD; const q = i % 2 ? r : R; return [cos(a) * q, sin(a) * q]; });
/** 齒輪外緣。 */
export const gear = (n, R, r) => Array.from({ length: n * 4 }, (_, i) => { const a = ((Math.floor(i / 4) + [0.08, 0.2, 0.55, 0.67][i % 4]) / n) * TAU; const q = i % 4 === 1 || i % 4 === 2 ? R : r; return [cos(a) * q, sin(a) * q]; });
