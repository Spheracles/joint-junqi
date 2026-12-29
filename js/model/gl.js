// 立體模型的繪圖器（WebGL 2）。整個網站共用一個畫布，畫好之後再複製到各處。
// 光線：一盞主燈加上十六個方向的天光，每個方向都各自算影子，凹處自然比較暗，像真的小模型。

import { ID, mul, pose } from './kit.js';

const SKY = 16;
const TILE = 256; // 天光影子圖每格的大小；主燈用左半邊的一整塊
const PARTS = 24;

const HEAD = `#version 300 es
precision highp float;
uniform mat4 uM[${PARTS}];
`;
const DEPTH_V = `${HEAD}layout(location=0) in vec3 aPos; layout(location=4) in vec4 aMat; uniform mat4 uL;
void main(){ gl_Position = uL * uM[int(aMat.z*255.+.5)] * vec4(aPos,1.); }`;
const DEPTH_F = `#version 300 es
precision mediump float; void main(){}`;
const MAIN_V = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec3 aOut; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aMat;
uniform mat4 uVP; uniform float uFat; uniform vec3 uEye;
out float vOn; out vec3 vP; out vec3 vN; out vec4 vC; out vec2 vS;
void main(){
  mat4 m = uM[int(aMat.z*255.+.5)]; vOn = aMat.z > 0. ? 1. : 0.;
  vec4 p = m * vec4(aPos,1.);
  if (uFat > 0.) { p.xyz += normalize(mat3(m) * aOut) * uFat; p.xyz -= uEye * uFat * 1.5; }
  vP = p.xyz; vN = mat3(m) * aNrm; vC = aCol; vS = aMat.xy;
  gl_Position = uVP * p;
}`;
const LIGHT = `
uniform highp sampler2DShadow uShade; uniform mat4 uK; uniform mat4 uS[${SKY}]; uniform vec3 uD[${SKY}]; uniform vec3 uKey;
float keyLit(vec3 p, vec3 n){
  vec3 q = (uK * vec4(p + n*.022, 1.)).xyz * .5 + .5;
  if (q.x<.0||q.x>1.||q.y<.0||q.y>1.) return 1.;
  float s = 0.; vec2 e = vec2(.5/1024., 1./1024.);
  for (int i=-1;i<=1;i+=2) for (int j=-1;j<=1;j+=2) s += texture(uShade, vec3(q.x*.5 + float(i)*e.x*.8, q.y + float(j)*e.y*.8, q.z - .002));
  return s*.25;
}
float skyLit(int i, vec3 p, vec3 n){
  vec3 q = (uS[i] * vec4(p + n*.035, 1.)).xyz * .5 + .5;
  if (q.x<.01||q.x>.99||q.y<.01||q.y>.99) return 1.;
  vec2 t = vec2(float(i%4), float(i/4));
  return texture(uShade, vec3(.5 + (t.x + q.x)*.125, (t.y + q.y)*.25, q.z - .003));
}`;
const MAIN_F = `#version 300 es
precision highp float; precision highp int;
in float vOn; in vec3 vP; in vec3 vN; in vec4 vC; in vec2 vS; out vec4 o;
uniform float uSink; uniform float uFat; uniform vec3 uEye; uniform float uHurt; uniform float uAlpha; uniform float uQuick;${LIGHT}
void main(){
  if (vOn > .5 && vP.y < uSink) discard;
  vec3 base = pow(vC.rgb, vec3(2.2));
  if (uFat > 0.) { o = vec4(pow(base*.10 + vec3(.004,.004,.006), vec3(1./2.2)), 1.) * uAlpha; return; }
  vec3 n = normalize(vN); vec3 v = uEye;
  vec3 amb = vec3(0.);
  for (int i=0;i<${SKY};i++){ float d = dot(n, uD[i]); if (d > 0.) amb += d * (uQuick > .5 ? .82 : skyLit(i, vP, n)) * mix(vec3(.80,.92,1.12), vec3(1.10,1.04,.94), uD[i].y); }
  amb *= ${(2.05 / SKY).toFixed(4)};
  amb += vec3(.10,.095,.085) * (.6 - .4*n.y);
  float lit = max(0., dot(n, uKey)); lit *= lit > 0. ? keyLit(vP, n) : 0.;
  vec3 h = normalize(uKey + v);
  float gloss = vS.x; float metal = vS.y;
  float pw = exp2(2. + gloss*7.);
  float spec = pow(max(0., dot(n,h)), pw) * (pw + 6.) * .05 * (lit > 0. ? keyLit(vP,n) : 0.) * gloss;
  float fr = pow(1. - max(0., dot(n, v)), 4.);
  vec3 r = reflect(-v, n);
  float band = smoothstep(-.15,.25,r.y) * .55 + smoothstep(.45,.62,r.y) * .75 + smoothstep(.2,.9,-r.x) * .25;
  vec3 env = mix(vec3(.16,.13,.11), vec3(1.02,1.05,1.1), band) * (.35 + .65*min(1.,amb.g*1.3));
  vec3 dif = base * (amb*.80 + lit*vec3(1.16,1.06,.92));
  vec3 met = base * (env*1.25 + lit*vec3(.62,.56,.48));
  vec3 c = mix(dif, met, metal);
  c += mix(vec3(1.), base*2.2, metal) * spec * 1.3;
  c += mix(vec3(.5), base, metal) * fr * env * (.10 + gloss*.55);
  c += base * vC.a * 2.4;
  c = mix(c, vec3(1.6,.62,.32), uHurt);
  c = c / (1. + max(vec3(0.), c - .72)*.62);
  o = vec4(pow(clamp(c, 0., 1.), vec3(1./2.2)), 1.) * uAlpha;
}`;
const FLOOR_V = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; uniform mat4 uVP; out vec3 vP; void main(){ vP = aPos*vec3(2.4,0.,2.4); gl_Position = uVP * vec4(vP,1.); }`;
const FLOOR_F = `#version 300 es
precision highp float; precision highp int; in vec3 vP; out vec4 o; uniform float uAlpha;${LIGHT}
void main(){ float a = 0.; float w = 0.; for (int i=0;i<${SKY};i++){ float q = uD[i].y*uD[i].y; a += q * skyLit(i, vP, vec3(0.,1.,0.)); w += q; }
  float s = (1. - a/w)*.62 + (1. - keyLit(vP, vec3(0.,1.,0.)))*.30; s *= smoothstep(1.35, .72, length(vP.xz)); o = vec4(0.,.02,.03, 1.) * min(.8, s) * uAlpha; }`;

/** 正交投影 × 視角；從 dir 方向看向 at。 */
function ortho(dir, at, w, h, deep) {
  const z = dir;
  const l = Math.hypot(z[0], z[2]) || 1;
  const x = [z[2] / l, 0, -z[0] / l];
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const d = (a) => -(a[0] * at[0] + a[1] * at[1] + a[2] * at[2]);
  return new Float32Array([
    x[0] / w, y[0] / h, -z[0] / deep, 0, x[1] / w, y[1] / h, -z[1] / deep, 0, x[2] / w, y[2] / h, -z[2] / deep, 0, d(x) / w, d(y) / h, -d(z) / deep, 1,
  ]);
}
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const EYE_UP = 27; // 視線俯角
const eyeAt = (up) => unit([0, Math.sin((up * Math.PI) / 180), Math.cos((up * Math.PI) / 180)]);
const KEY = unit([-0.55, 1.0, 0.72]);
// 天光方向：平均撒在上半球，略偏向玩家這一側
const DIRS = Array.from({ length: SKY }, (_, i) => {
  const y = 0.12 + 0.86 * ((i + 0.5) / SKY);
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.39996;
  return unit([Math.cos(a) * r, y, Math.sin(a) * r + 0.12]);
});
const REACH = 2.05; // 模型大約落在半徑多大的範圍裡
const MID = [0, 0.95, 0];

/** 畫面涵蓋的範圍：寬 2×WIDE、高 2×TALL，底座中心落在畫面高度的 BASE_AT 處。 */
export const WIDE = 1.08;
export const TALL = 1.3;
const LOOK = [0, 0.95, 0];
export const BASE_AT = 0.5 + (LOOK[1] * Math.cos((EYE_UP * Math.PI) / 180)) / (2 * TALL);

let one = null;
/** 共用的繪圖器；裝置不支援時回傳 null。 */
export function painter() {
  if (one === null) {
    try { one = new Painter(); } catch (e) { console.warn('無法使用立體模型', e); one = false; }
  }
  return one && !one.lost ? one : null;
}

class Painter {
  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('沒有 WebGL 2');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', () => { this.lost = true; one = null; }); // 下次使用時重新建立
    this.depth = this.program(DEPTH_V, DEPTH_F, ['uM', 'uL']);
    this.main = this.program(MAIN_V, MAIN_F, ['uM', 'uVP', 'uFat', 'uEye', 'uHurt', 'uAlpha', 'uQuick', 'uSink', 'uShade', 'uK', 'uS', 'uD', 'uKey']);
    this.floor = this.program(FLOOR_V, FLOOR_F, ['uVP', 'uAlpha', 'uShade', 'uK', 'uS', 'uD', 'uKey']);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, TILE * 8, TILE * 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.key = ortho(KEY, MID, REACH, REACH, 4);
    this.sky = DIRS.map((d) => ortho(d, MID, REACH, REACH, 4));
    this.skies = new Float32Array(this.sky.flatMap((m) => [...m]));
    this.dirs = new Float32Array(DIRS.flat());
    this.mats = new Float32Array(16 * PARTS);
    const quad = gl.createVertexArray();
    gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.quad = quad;
  }

  program(vs, fs, names) {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const x = gl.createShader(type);
      gl.shaderSource(x, src);
      gl.compileShader(x);
      gl.attachShader(p, x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x));
    }
    gl.linkProgram(p);
    const u = {};
    for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }

  /** 把模型送進顯示卡。 */
  load(m) {
    const { gl } = this;
    if (m.vao && m.home === this) return m;
    m.vao = gl.createVertexArray();
    m.home = this;
    gl.bindVertexArray(m.vao);
    const bufs = [];
    const buffer = () => { bufs.push(gl.createBuffer()); return bufs.at(-1); };
    const put = (at, size, type, data, norm) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, type, norm, 0, 0);
    };
    const byte = (a) => Uint8Array.from(a, (v) => Math.round(v * 255));
    put(0, 3, gl.FLOAT, new Float32Array(m.pos), false);
    put(1, 3, gl.FLOAT, new Float32Array(m.nrm), false);
    put(2, 3, gl.FLOAT, new Float32Array(m.out), false);
    put(3, 4, gl.UNSIGNED_BYTE, byte(m.col), true);
    const mat = new Uint8Array((m.mat.length / 3) * 4);
    for (let i = 0; i < m.mat.length / 3; i++) for (let k = 0; k < 3; k++) mat[i * 4 + k] = Math.round(m.mat[i * 3 + k] * 255);
    put(4, 4, gl.UNSIGNED_BYTE, mat, true);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.idx), gl.STATIC_DRAW);
    m.count = m.idx.length;
    m.bufs = bufs;
    m.pos = m.nrm = m.out = m.col = m.mat = m.idx = null; // 已經在顯示卡裡，不必再留一份
    return m;
  }

  /** 很久沒用到的模型就從顯示卡移走。 */
  free(m) {
    if (!m.vao || m.home !== this) return;
    m.bufs.forEach((b) => this.gl.deleteBuffer(b));
    this.gl.deleteVertexArray(m.vao);
    m.vao = null;
  }

  /** 算出每個部位的矩陣。act 為 { 部位名稱: [x, y, z, rx, ry, rz, 縮放] }；root 是整枚棋子。 */
  joints(m, act) {
    const list = [];
    m.parts.forEach((p, i) => {
      const a = act?.[p.name];
      let own = ID;
      if (a) own = mul(mul(pose(p.at[0] + (a[0] || 0), p.at[1] + (a[1] || 0), p.at[2] + (a[2] || 0)), a.spin || pose(0, 0, 0, a[3] || 0, a[4] || 0, a[5] || 0, a[6] ?? 1)), pose(-p.at[0], -p.at[1], -p.at[2]));
      list[i] = i ? mul(list[p.up], own) : own;
      const o = i * 16;
      const q = list[i];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.mats[o + c * 4 + r] = q[r * 4 + c];
      this.mats[o + 3] = 0; this.mats[o + 7] = 0; this.mats[o + 11] = 0; this.mats[o + 15] = 1;
    });
  }

  /**
   * 畫一枚模型到共用畫布，回傳那個畫布。
   * @param {object} m 模型
   * @param {number} w 寬（像素）；高依固定比例
   * @param {object} o {act 動作, line 描邊粗細, alpha 透明度, hurt 受擊的紅光, floor 是否畫影子, room 畫面比平常寬幾倍, sink 低於這個高度的部位不畫（底座除外，用來沉沒）, quick 省略天光的影子, up 視線的俯角}
   */
  draw(m, w, { act = null, line = 0.012, alpha = 1, hurt = 0, floor = true, room = 1, sink = -9, quick = false, up = EYE_UP } = {}) {
    const { gl, canvas } = this;
    const h = Math.round((w * TALL) / WIDE);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const eye = eyeAt(up);
    const view = this.view = ortho(eye, LOOK, WIDE * room, TALL * room, 6);
    this.load(m);
    this.joints(m, act);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // 影子
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.disable(gl.CULL_FACE);
    gl.viewport(0, 0, TILE * 8, TILE * 4);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.p);
    gl.uniformMatrix4fv(this.depth.u.uM, false, this.mats);
    gl.bindVertexArray(m.vao);
    const cast = () => gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    gl.viewport(0, 0, TILE * 4, TILE * 4);
    gl.uniformMatrix4fv(this.depth.u.uL, false, this.key);
    cast();
    if (!quick) this.sky.forEach((s, i) => {
      gl.viewport(TILE * (4 + (i % 4)), TILE * Math.floor(i / 4), TILE, TILE);
      gl.uniformMatrix4fv(this.depth.u.uL, false, s);
      cast();
    });
    // 本體
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    const light = (u) => {
      gl.uniformMatrix4fv(u.uVP, false, view);
      gl.uniform1i(u.uShade, 0);
      gl.uniformMatrix4fv(u.uK, false, this.key);
      gl.uniformMatrix4fv(u.uS, false, this.skies);
      gl.uniform3fv(u.uD, this.dirs);
      gl.uniform3fv(u.uKey, KEY);
      gl.uniform1f(u.uAlpha, alpha);
    };
    if (floor && !quick) {
      gl.useProgram(this.floor.p);
      light(this.floor.u);
      gl.bindVertexArray(this.quad);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);
    }
    const { u } = this.main;
    gl.useProgram(this.main.p);
    light(u);
    gl.uniformMatrix4fv(u.uM, false, this.mats);
    gl.uniform3fv(u.uEye, eye);
    gl.uniform1f(u.uHurt, hurt);
    gl.uniform1f(u.uQuick, quick ? 1 : 0);
    gl.uniform1f(u.uSink, sink);
    gl.bindVertexArray(m.vao);
    gl.uniform1f(u.uFat, 0);
    cast();
    if (line) {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.uniform1f(u.uFat, line);
      cast();
      gl.disable(gl.CULL_FACE);
    }
    return canvas;
  }

  /** 剛畫好的模型上某個位置，落在畫面的哪裡：[0 到 1 的橫向, 0 到 1 的縱向]。 */
  spot({ part, at }) {
    const m = this.mats.subarray(part * 16, part * 16 + 16);
    const p = [0, 1, 2].map((r) => m[r] * at[0] + m[4 + r] * at[1] + m[8 + r] * at[2] + m[12 + r]);
    const v = this.view;
    return [0, 1].map((r) => v[r] * p[0] + v[4 + r] * p[1] + v[8 + r] * p[2] + v[12 + r]).map((q, r) => (r ? 0.5 - q / 2 : 0.5 + q / 2));
  }
}
