// Neon guide head: a soft parametric head as neon line art on Canvas 2D, with looks, a particle build-up, and spring motion (photographer's view)
const PI = Math.PI;
const DEG = PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const gauss = (d, s) => Math.exp(-(d * d) / (2 * s * s));
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };

/* monotone cubic through [x, value] knots: no overshoot */
function curve(knots) {
  const k = [...knots].sort((a, b) => a[0] - b[0]);
  const n = k.length;
  const slope = (i) => (k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]);
  const tan = k.map((_, i) => {
    if (i === 0) return slope(0);
    if (i === n - 1) return slope(n - 2);
    const a = slope(i - 1);
    const b = slope(i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    if (x <= k[0][0]) return k[0][1];
    if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0;
    while (x > k[i + 1][0]) i += 1;
    const h = k[i + 1][0] - k[i][0];
    const t = (x - k[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * tan[i] + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * tan[i + 1];
  };
}

/* head units: eyes y 0, chin -1, crown 1.02; +z the face, +x the screen right */
const Y0 = 0.3;
const CROWN = 1.02;
const PF = 2.6;
const PB = 2.2;
const HEAD_MIN = -1.045;
const WF = curve([[0.3, 0.72], [0.1, 0.71], [-0.12, 0.73], [-0.35, 0.7], [-0.55, 0.655], [-0.7, 0.6], [-0.8, 0.54], [-0.9, 0.45], [-0.98, 0.36], [-1.045, 0.3]]);
const WB = curve([[0.3, 0.74], [0, 0.76], [-0.3, 0.72], [-0.5, 0.6], [-0.65, 0.5], [-0.8, 0.45], [-1.045, 0.42]]);
const FRONT = curve([[0.3, 0.8], [0.2, 0.83], [0.12, 0.83], [0.04, 0.79], [-0.1, 0.8], [-0.3, 0.82], [-0.45, 0.82], [-0.6, 0.81], [-0.7, 0.79], [-0.82, 0.76], [-0.92, 0.68], [-0.99, 0.52], [-1.045, 0.32]]);
const BACK = curve([[0.3, -1.0], [0.1, -1.02], [-0.15, -0.96], [-0.35, -0.84], [-0.5, -0.7], [-0.65, -0.59], [-0.85, -0.53], [-1.045, -0.5]]);
const BROW = curve([[0.27, 0], [0.14, 0.03], [0.03, 0]]);
/* a soft nose: gentle bridge, rounded tip, no ridge */
const NOSE = curve([[0.08, 0], [0.02, 0.008], [-0.08, 0.04], [-0.2, 0.095], [-0.27, 0.13], [-0.325, 0.148], [-0.37, 0.136], [-0.41, 0.09], [-0.445, 0.035], [-0.475, 0]]);
const NOSE_W = curve([[0.03, 0.08], [-0.2, 0.09], [-0.33, 0.11], [-0.42, 0.125]]);
const LIPS = curve([[-0.43, 0], [-0.5, 0.055], [-0.555, 0.035], [-0.565, 0.035], [-0.61, 0.055], [-0.66, 0.025], [-0.71, 0]]);
const CHIN = curve([[-0.72, 0], [-0.82, 0.07], [-0.9, 0.08], [-0.97, 0.06], [-1.045, 0.03]]);
/* neck and shoulder rings: half width, half depth, centre, side drop */
const RX = curve([[-1.06, 0.4], [-1.2, 0.41], [-1.34, 0.43], [-1.44, 0.48], [-1.5, 0.7], [-1.57, 1.0], [-1.65, 1.28], [-1.75, 1.45], [-1.9, 1.55], [-2.2, 1.57], [-2.9, 1.5]]);
const RZ = curve([[-1.06, 0.33], [-1.3, 0.36], [-1.44, 0.37], [-1.55, 0.42], [-1.7, 0.48], [-1.9, 0.5], [-2.9, 0.48]]);
const CZ = curve([[-1.06, -0.15], [-1.44, -0.12], [-1.6, -0.1], [-2.9, -0.1]]);
const DROP = curve([[-1.4, 0], [-1.5, 0.08], [-1.6, 0.16], [-1.75, 0.14], [-1.9, 0.08], [-2.2, 0.02], [-2.9, 0]]);
/* hairline height by angle (degrees) */
const HAIRLINE = curve([[0, 0.6], [30, 0.58], [55, 0.5], [70, 0.38], [82, 0.24], [92, 0.18], [105, 0.17], [120, 0.08], [140, -0.2], [180, -0.42]]);
const wrapDeg = (u) => Math.abs(Math.atan2(Math.sin(u), Math.cos(u))) / DEG;
const hairAmount = (u, y) => (y < -0.6 ? 0 : smooth(-0.05, 0.05, y - HAIRLINE(wrapDeg(u))));

function bumps(x, y) {
  const ax = Math.abs(x);
  let z = BROW(y) * Math.exp(-((x / 0.55) ** 4));
  z += NOSE(y) * gauss(x, NOSE_W(y));
  z += 0.035 * gauss(ax - 0.1, 0.05) * gauss(y + 0.37, 0.045);
  z += LIPS(y) * Math.exp(-((x / 0.26) ** 4));
  z += CHIN(y) * gauss(x, 0.22);
  z += -0.075 * gauss(ax - 0.3, 0.13) * gauss(y, 0.09) + 0.045 * gauss(ax - 0.3, 0.075) * gauss(y + 0.005, 0.055);
  z += 0.04 * gauss(ax - 0.48, 0.13) * gauss(y + 0.16, 0.13);
  return z;
}

function section(y) {
  if (y <= Y0) return { wf: WF(y), wb: WB(y), df: FRONT(y), db: -BACK(y), zc: 0 };
  const k = Math.sqrt(Math.max(0, 1 - ((y - Y0) / (CROWN - Y0)) ** 2));
  const f0 = FRONT(Y0);
  const b0 = BACK(Y0);
  const zc = (f0 + b0) / 2;
  return { wf: WF(Y0) * k, wb: WB(Y0) * k, df: (f0 - zc) * k, db: (zc - b0) * k, zc };
}

/* a surface point: u = 0 is the face, pi/2 the screen right; y the height */
export function surfacePoint(u, y) {
  const s = Math.sin(u);
  const c = Math.cos(u);
  if (y < HEAD_MIN) return [RX(y) * s, y - DROP(y) * Math.abs(s) ** 3, CZ(y) + RZ(y) * c];
  const { wf, wb, df, db, zc } = section(y);
  const w = wf + (wb - wf) * smooth(0.3 * PI, 0.7 * PI, wrapDeg(u) * DEG);
  const p = c >= 0 ? PF : PB;
  let x = w * Math.sign(s) * Math.abs(s) ** (2 / p);
  let z = zc + (c >= 0 ? df : -db) * Math.abs(c) ** (2 / p);
  let yy = y;
  if (c > 0 && y <= Y0) z += bumps(x, y) * smooth(0, 0.35, c);
  /* the hair shell, fuller toward the crown */
  const hv = hairAmount(u, y) * (0.045 + 0.035 * smooth(0.2, 1, y));
  if (hv) {
    const r = Math.hypot(x, y - 0.15, z + 0.1) || 1;
    yy += ((y - 0.15) / r) * hv;
    x += (x / r) * hv;
    z += ((z + 0.1) / r) * hv;
  }
  return [x, yy, z];
}

function normalAt(u, y) {
  const e = 0.002;
  const a = surfacePoint(u - e, y);
  const b = surfacePoint(u + e, y);
  const c = surfacePoint(u, y < HEAD_MIN || y - e >= HEAD_MIN ? y - e : y);
  const d = surfacePoint(u, y >= HEAD_MIN || y + e < HEAD_MIN ? y + e : y);
  const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
  let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  const p = surfacePoint(u, y);
  const out = y < HEAD_MIN ? [p[0], 0, p[2] - CZ(y)] : [p[0], p[1] - 0.1, p[2] + 0.1];
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((v) => -v);
  return Math.hypot(...n) < 1e-9 ? unit(out) : unit(n);
}

/* the face surface at x, with its normal, for features */
function faceZ(x, y) {
  const { wf, df } = section(y);
  const s = clamp(Math.abs(x) / wf, 0, 0.999) ** (PF / 2);
  const c = Math.sqrt(1 - s * s);
  return df * c ** (2 / PF) + bumps(x, y) * smooth(0, 0.35, c);
}
function onFace(x, y, lift = 0.01) {
  const e = 0.004;
  const n = unit([-(faceZ(x + e, y) - faceZ(x - e, y)) / (2 * e), -(faceZ(x, y + e) - faceZ(x, y - e)) / (2 * e), 1]);
  return [x, y, faceZ(x, y) + lift, ...n];
}

/* the ear: a rounded egg-shaped rim leaning back, standing out at the back */
export const EARS = [-1, 1].map((side) => Array.from({ length: 40 }, (_, i) => {
  const v = Math.sin((i * PI) / 20);
  const h = Math.cos((i * PI) / 20);
  const dz = 0.105 * h * (1 + 0.15 * v);
  const y = -0.13 + dz * 0.169 + 0.235 * v * 0.986;
  return [side * (Math.abs(surfacePoint(side * 1.75, y)[0]) + 0.015 + 0.055 * smooth(-0.7, 0.9, -h)), y, -0.15 + dz * 0.986 - 0.235 * v * 0.169];
}));

/* features as polylines: neutral, smile, and a blink */
const BASE_SMILE = 0.12;
function featureList() {
  const list = [];
  const add = (g, fn, n, blink) => {
    const make = (sm, bl) => {
      const pts = [];
      for (let i = 0; i <= n; i += 1) { const q = fn(i / n, BASE_SMILE + (1 - BASE_SMILE) * sm, bl); pts.push(...onFace(q[0], q[1], q[2] ?? 0.01)); }
      return Float32Array.from(pts);
    };
    list.push({ g, p0: make(0, 0), p1: make(1, 0), pb: blink ? make(0, 1) : null });
  };
  for (const s of [-1, 1]) {
    const ex = (u) => s * (0.305 + 0.135 * u);
    const lower = (u, sm) => -0.002 - 0.036 * (1 - u * u) ** 1.1 * (1 + 0.1 * u) + 0.012 * sm * (1 - u * u);
    add('line', (t, sm, bl) => { const u = t * 2 - 1; const open = -0.002 + 0.048 * (1 - u * u) ** 0.9 * (1 - 0.12 * u) - 0.006 * sm * (1 - u * u); return [ex(u), open + (lower(u, sm) + 0.004 * (1 - u * u) - open) * bl]; }, 10, true);
    add('lid', (t, sm) => [ex(t * 2 - 1), lower(t * 2 - 1, sm)], 10);
    add('soft', (t) => [s * (0.19 + 0.27 * t), 0.035 + 0.045 * Math.sin(PI * t ** 0.8)], 6);
    add('brow', (t, sm) => [s * (0.13 + 0.37 * t), 0.105 + 0.05 * Math.sin(PI * t ** 0.85) - 0.006 * t + 0.012 * sm, 0.014], 8);
    add('soft', (t) => { const a = (100 - 200 * t) * DEG; return [s * (0.095 + 0.052 * Math.cos(a)), -0.37 + 0.042 * Math.sin(a), 0.012]; }, 8);
    add('soft', (t, sm) => [s * (0.165 + (0.09 + 0.03 * sm) * t), -0.37 - 0.19 * t + 0.01 * sm], 4);
    add('iris', () => [s * 0.305, 0, 0.012], 0);
  }
  add('soft', (t) => { const u = t * 2 - 1; return [0.042 * u, -0.408 - 0.01 * (1 - u * u), 0.01]; }, 6);
  const corner = (sm) => [0.235 + 0.04 * sm, -0.565 + 0.035 * sm];
  add('line', (t, sm) => { const u = t * 2 - 1; const [cw, cy] = corner(sm); return [u * cw, cy + (-0.565 - 0.01 * sm - cy) * (1 - u * u), 0.012]; }, 14);
  add('lip', (t, sm) => { const u = t * 2 - 1; const [cw, cy] = corner(sm); const bow = 0.012 * gauss(Math.abs(u) - 0.32, 0.18) - 0.008 * gauss(u, 0.12); return [u * cw, cy + (0.05 + bow) * (1 - u ** 4), 0.012]; }, 14);
  add('lip', (t, sm) => { const u = t * 2 - 1; const [cw, cy] = corner(sm); return [u * cw * 0.94, cy - (0.055 + 0.01 * sm) * (1 - u * u) ** 0.8, 0.012]; }, 12);
  for (const side of [-1, 1]) {
    const n = unit([side * 0.92, 0.05, 0.38]);
    const pack = (pts) => Float32Array.from(pts.flatMap((p) => [...p, ...n]));
    const rim = pack(EARS[side < 0 ? 0 : 1]);
    list.push({ g: 'ear', fill: 1, p0: rim, p1: rim });
  }
  return list;
}

/* the mesh: dense rings for the silhouette; line levels (1 to 3) thin out on small heads; a coarser fill grid */
const SHARES = 16;
const hash = (i) => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
function buildMesh(mini) {
  const SEGS = mini ? 24 : 40;
  const us = [];
  for (let k = 0; k < SEGS; k += 1) { const t = -1 + (2 * k) / SEGS; us.push(PI * t * (0.45 + 0.55 * Math.abs(t))); }
  const rows = (mini ? [1.0, 0.9, 0.75, 0.58, 0.42] : [1.0, 0.95, 0.87, 0.77, 0.66, 0.55, 0.45, 0.36]).map((y, i) => ({ y, lvl: [3, 1, 2, 1][i % 4] }));
  for (let d = 0, y = 0.28; y >= HEAD_MIN; d += 1, y -= mini ? 0.08 : 0.04) {
    const e = mini ? d * 2 : d;
    rows.push({ y: Math.round(y * 1000) / 1000, lvl: e % 8 === 0 ? 3 : e % 4 === 0 ? 2 : e % 2 === 0 ? 1 : 0 });
  }
  (mini ? [-1.12, -1.26, -1.4, -1.5, -1.6, -1.72, -1.88, -2.1, -2.5, -2.9] : [-1.1, -1.18, -1.26, -1.34, -1.42, -1.48, -1.54, -1.6, -1.67, -1.75, -1.85, -1.97, -2.12, -2.35, -2.9])
    .forEach((y, i) => rows.push({ y, lvl: [3, 1, 2, 1][i % 4], body: 1 }));
  const P = [];
  const add = (p, nrm, y, hair) => P.push({ p, nrm, share: Math.round(smooth(-1.5, -1.0, y) * SHARES), hair }) - 1;
  const crown = add(surfacePoint(0, CROWN), [0, 1, 0], CROWN, 1);
  const grid = rows.map((r) => us.map((u) => add(surfacePoint(u, r.y), normalAt(u, r.y), r.y, r.body ? -1 : r.y - HAIRLINE(wrapDeg(u)))));
  const colLvl = (k) => (k % 8 === 0 ? 3 : k % 4 === 0 ? 2 : k % 2 === 0 ? 1 : 0);
  const isHair = (...ids) => ids.every((i) => P[i].hair > 0);
  const quads = [];
  const fills = [];
  let up = null;
  const lines = [];
  grid.forEach((ring, r) => {
    const pushRow = (out, above) => { for (let k = 0; k < SEGS; k += 1) { const k2 = (k + 1) % SEGS; out.push(above ? above[k] : crown, above ? above[k2] : crown, ring[k2], ring[k], rows[r].body ? 0 : 1); } };
    pushRow(quads, grid[r - 1]);
    if (mini || rows[r].lvl) { pushRow(fills, up); up = ring; }
    const layer = rows[r].body ? 0 : 1;
    for (let k = 0; k < SEGS; k += 1) {
      const a = r ? grid[r - 1][k] : crown;
      /* the hair keeps only its meridians, like combed strands */
      if (rows[r].lvl && !(P[ring[k]].hair > 0 || P[ring[(k + 1) % SEGS]].hair > 0)) lines.push(ring[k], ring[(k + 1) % SEGS], rows[r].lvl, layer);
      if (colLvl(k)) lines.push(a, ring[k], colLvl(k), layer | (isHair(a, ring[k]) ? 2 : 0));
    }
  });
  const n = P.length;
  const f32 = (k) => new Float32Array(n * k);
  const M = { n, pos: f32(3), nrm: f32(3), hv: f32(1), share: new Uint8Array(n), rank: f32(1), scatter: f32(3), sx: f32(1), sy: f32(1), fac: f32(1), key: f32(1), fl: f32(1), hf: f32(1) };
  P.forEach((q, i) => {
    M.pos.set(q.p, i * 3);
    M.nrm.set(q.nrm, i * 3);
    M.hv[i] = q.hair;
    M.share[i] = q.share;
    /* build-up: points fly in from a shell, the crown first */
    M.rank[i] = clamp((1.1 - q.p[1]) / 4, 0, 1) * 0.8 + hash(i) * 0.2;
    const a = hash(i + 0.5) * 2 * PI;
    const b = Math.acos(hash(i + 0.25) * 2 - 1);
    const rr = 1.8 + hash(i + 0.75) * 1.6;
    M.scatter.set([Math.sin(b) * Math.cos(a) * rr, Math.cos(b) * rr * 0.9 - 0.3, Math.sin(b) * Math.sin(a) * rr], i * 3);
  });
  return Object.assign(M, {
    quads: Int32Array.from(quads), fills: Int32Array.from(fills), lines: Int32Array.from(lines),
    feats: featureList().filter((f) => !mini || ['line', 'brow', 'lip', 'iris', 'ear'].includes(f.g)),
  });
}
const meshes = {};
const getMesh = (mini) => meshes[+mini] || (meshes[+mini] = buildMesh(mini));

export function meshStats() {
  const m = getMesh(false);
  return { quads: m.quads.length / 5, lines: m.lines.length / 4, points: m.n + m.feats.reduce((a, f) => a + f.p0.length / 6, 0), miniQuads: getMesh(true).quads.length / 5 };
}

/* pitch (chin up > 0), yaw (nose right > 0), roll */
const PY = -0.95;
const PZ = -0.12;
function rotMat(p, a, r) {
  const [cp, sp, ca, sa, cr, sr] = [p, p, a, a, r, r].map((v, i) => (i % 2 ? Math.sin : Math.cos)(v * DEG));
  const app = (x, y, z) => { const y1 = cp * y + sp * z; const z1 = -sp * y + cp * z; const x2 = ca * x + sa * z1; return [cr * x2 - sr * y1, sr * x2 + cr * y1, -sa * x + ca * z1]; };
  const [ex, ey, ez] = [app(1, 0, 0), app(0, 1, 0), app(0, 0, 1)];
  return [ex[0], ey[0], ez[0], ex[1], ey[1], ez[1], ex[2], ey[2], ez[2]];
}

/* nose tip x: > 0 is screen right (the applicant's left) */
const TIP = surfacePoint(0, -0.33);
export function noseScreenX(pose) {
  const m = rotMat(pose.pitch || 0, pose.yaw || 0, 0);
  return m[0] * TIP[0] + m[1] * (TIP[1] - PY) + m[2] * (TIP[2] - PZ);
}

/* looks: neon tints for the lib/casting.js keys; null or unknown is neutral */
const EYE_TINT = { brown: [214, 140, 82], hazel: [214, 180, 95], green: [111, 224, 138], blue: [92, 184, 255], gray: [195, 207, 221], other: [255, 155, 214] };
const HAIR_TINT = { black: [58, 52, 96], dark_brown: [176, 120, 80], light_brown: [216, 173, 122], blonde: [255, 224, 138], red: [255, 122, 69], gray: [178, 182, 196], other: [199, 155, 255] };
export const NEUTRAL = { eye: [198, 255, 61], hair: [150, 110, 240] };
export const LOOK_MS = 300;
const pick = (map, key) => (typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : null);
export const lookColors = (look) => ({ eye: pick(EYE_TINT, look?.eye) || NEUTRAL.eye, hair: pick(HAIR_TINT, look?.hair) || NEUTRAL.hair });
export function mixLook(from, to, ms) {
  const k = smooth(0, LOOK_MS, ms);
  const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
  return k <= 0 ? from : k >= 1 ? to : { eye: mix(from.eye, to.eye), hair: mix(from.hair, to.hair) };
}

/* build-up progress per point (rank 0 first); exactly 1 from t = 1 */
export const BUILD_MS = 1400;
export const buildProgress = (t, rank) => 1 - (1 - clamp(t * 1.6 - rank * 0.6, 0, 1)) ** 3;
export function buildMix(from, to, t, rank) {
  const e = buildProgress(t, rank);
  return e >= 1 ? to : e <= 0 ? from : to - (to - from) * (1 - e);
}

/* critically damped spring, exact step */
export function springStep(x, v, target, w, dt) {
  const d = x - target;
  const c = v + w * d;
  const e = Math.exp(-w * dt);
  return [target + (d + c * dt) * e, (v - w * c * dt) * e];
}
export const clampDt = (ms) => clamp(ms / 1000, 0, 0.05);

/* Neon Pop colours */
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const lighten = (c, k) => c.map((v) => v + (255 - v) * k);
const INK = rgb([15, 11, 36]);
const PINK = rgb([255, 77, 157]);
const BLUSH = [255, 196, 226];
const BANDS = [[130, 81, 236], [187, 160, 255], [226, 160, 240], BLUSH].map(rgb);
const BAND_A = [0.3, 0.36, 0.48, 0.62];
const L1 = unit([-0.5, 0.45, 0.74]);
const L2 = unit([0.75, -0.05, 0.6]);
const GROUPS = { line: [[251, 247, 255], 1.5, 1], lid: [BLUSH, 1.1, 0.75], soft: [[187, 160, 255], 1, 0.38], lip: [[255, 125, 185], 1, 0.5], brow: [0, 2.2, 0.95], ear: [[222, 176, 255], 1.3, 0.85] };
const DIST = 6;
/* light spots: head units from the centre (y down); pink key upper left, violet fill right */
const LIGHTS = [[-0.42, -0.42, 1.05, '255,77,157', 0.2], [0.55, 0.05, 1.0, '130,81,236', 0.3]];

/* one frame: st is the pose plus body, spin, breath, blink, eye, hair, build */
export function drawHead(ctx, w, h, st, opts = {}) {
  const { mini = false, time = 0, arrow = null, lift = 0, dpr = 1, lite = false } = opts;
  const M = getMesh(mini);
  const { n, sx, sy, fac, key, fl, hv, hf, quads: Q, fills: FQ, lines: LN } = M;
  const zoom = st.zoom || 1;
  const sc = Math.min(w * 0.3, h * 0.25) * zoom;
  const cx = w / 2;
  const cy = h * (0.42 - lift - (1 - zoom) * 0.3);
  const b = st.build ?? 1;
  const A = smooth(0.2, 0.85, b);
  const F = smooth(0.6, 1, b);
  const hair = st.hair || NEUTRAL.hair;
  const lw = Math.max(1, sc / 60);
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = ctx.lineJoin = 'round';
  const begin = (a, op = 'lighter') => { ctx.globalCompositeOperation = op; ctx.globalAlpha = a; ctx.beginPath(); };
  const stroke = (s, style, a, width) => {
    if (!s.length || a <= 0.003) return;
    begin(a);
    for (let k = 0; k < s.length; k += 4) { ctx.moveTo(s[k], s[k + 1]); ctx.lineTo(s[k + 2], s[k + 3]); }
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const fillNow = (style) => { ctx.fillStyle = style; ctx.fill(); };

  /* a glow that fades before the canvas edge */
  const g = ctx.createRadialGradient(cx, cy - sc * 0.1, sc * 0.2, cx, cy, Math.max(sc * 0.6, Math.min(sc * 2.1, cy - 2, cx - 2, h - cy - 2)));
  g.addColorStop(0, `rgba(255,77,157,${mini ? 0.55 : 0.4})`);
  g.addColorStop(0.45, `rgba(130,81,236,${mini ? 0.32 : 0.22})`);
  g.addColorStop(1, 'rgba(130,81,236,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  /* the head turns fully, the neck partly, the shoulders late */
  const yaw = (st.yaw || 0) + (st.spin || 0);
  const body = (st.body || 0) + (st.spin || 0);
  const mats = [];
  for (let s = 0; s <= SHARES; s += 1) mats.push(rotMat((st.pitch || 0) * s / SHARES, body + ((yaw - body) * s) / SHARES, ((st.roll || 0) * s) / SHARES));
  const breath = (st.breath || 0) * 0.012;
  const R = [0, 0, 0, 0, 0, 0];
  const place = (x, y, z, nx, ny, nz, s) => {
    const m = mats[s];
    const py = y - PY;
    const pz = z - PZ;
    const X = m[0] * x + m[1] * py + m[2] * pz;
    const Y = m[3] * x + m[4] * py + m[5] * pz + PY + breath * (1 - (0.5 * s) / SHARES);
    const Z = m[6] * x + m[7] * py + m[8] * pz + PZ;
    const f = DIST / (DIST - Z);
    R[3] = m[0] * nx + m[1] * ny + m[2] * nz;
    R[4] = m[3] * nx + m[4] * ny + m[5] * nz;
    R[5] = m[6] * nx + m[7] * ny + m[8] * nz;
    R[0] = cx + X * sc * f;
    R[1] = cy - Y * sc * f;
    R[2] = (R[3] * -X - R[4] * Y + R[5] * (DIST - Z)) / Math.hypot(X, Y, DIST - Z);
    return R;
  };
  for (let i = 0; i < n; i += 1) {
    const o = i * 3;
    let x = M.pos[o];
    let y = M.pos[o + 1];
    let z = M.pos[o + 2];
    if (b < 1) { const r = M.rank[i]; const S = M.scatter; x = buildMix(S[o], x, b, r); y = buildMix(S[o + 1], y, b, r); z = buildMix(S[o + 2], z, b, r); }
    place(x, y, z, M.nrm[o], M.nrm[o + 1], M.nrm[o + 2], M.share[i]);
    sx[i] = R[0]; sy[i] = R[1]; fac[i] = R[2];
    hf[i] = Math.min(hv[i], R[2] * 4); /* hair only where it faces us */
    key[i] = Math.max(0, R[3] * L1[0] + R[4] * L1[1] + R[5] * L1[2]);
    fl[i] = Math.max(0, R[3] * L2[0] + R[4] * L2[1] + R[5] * L2[2]);
  }

  /* one winding for every quad: a mirrored (wrapped) quad cancelled its neighbour in one path */
  const quad = (L, q) => {
    const a = L[q]; const b = L[q + 1]; const c = L[q + 2]; const d = L[q + 3];
    const flip = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]) + (sx[c] - sx[a]) * (sy[d] - sy[a]) - (sx[d] - sx[a]) * (sy[c] - sy[a]) < 0;
    for (let e = 0; e < 4; e += 1) { const k = L[q + (flip ? 4 - e : e) % 4]; ctx[e ? 'lineTo' : 'moveTo'](sx[k], sy[k]); }
    ctx.closePath();
  };
  const facing = (L, q) => fac[L[q]] > 0 || fac[L[q + 1]] > 0 || fac[L[q + 2]] > 0 || fac[L[q + 3]] > 0;
  const fillQ = (layer, style, a) => {
    begin(a, 'source-over');
    for (let q = 0; q < FQ.length; q += 5) if ((FQ[q + 4] & 1) === layer && facing(FQ, q)) quad(FQ, q);
    fillNow(style);
  };
  /* marching squares on quad q: corners above lvl, then the crossings */
  const walk = (vals, lvl, q, corner, cross) => {
    for (let e = 0; e < 4; e += 1) {
      const p = Q[q + e]; const r = Q[q + ((e + 1) % 4)];
      const u = vals[p] - lvl; const v = vals[r] - lvl;
      if (u > 0 && corner) corner(sx[p], sy[p]);
      if ((u > 0) !== (v > 0)) { const t = u / (u - v); cross(sx[p] + (sx[r] - sx[p]) * t, sy[p] + (sy[r] - sy[p]) * t); }
    }
  };
  const iso = (vals, lvl, q, out) => { const len = out.length; walk(vals, lvl, q, 0, (x, y) => out.push(x, y)); if ((out.length - len) % 4) out.length -= 2; };
  let first;
  const to = (x, y) => { ctx[first ? 'moveTo' : 'lineTo'](x, y); first = false; };
  const rim = ctx.createLinearGradient(cx - sc * 1.3, 0, cx + sc * 1.3, 0);
  rim.addColorStop(0, PINK);
  rim.addColorStop(0.5, rgb(BLUSH));
  rim.addColorStop(1, '#c6ff3d');
  /* skip lines under about 7 css px apart */
  const css = sc / dpr;
  const minLvl = Math.max(lite ? 2 : 1, css * 0.08 >= 7 ? 1 : css * 0.16 >= 7 ? 2 : css * 0.32 >= 7 ? 3 : 4);

  for (const layer of [0, 1]) {
    /* a dark body hides the far side; pink and violet light */
    fillQ(layer, INK, (mini ? 0.94 : 0.88) * F);
    if (!lite) {
      /* soft light: gradients clipped to the body just filled (its path is current) */
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = F;
      for (const [lx, ly, lr, c, a] of LIGHTS) {
        const gx = cx + lx * sc;
        const gy = cy + ly * sc;
        const lg = ctx.createRadialGradient(gx, gy, 0, gx, gy, lr * sc);
        lg.addColorStop(0, `rgba(${c},${mini ? a * 1.6 : a})`);
        lg.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }
    if (layer) {
      /* hair, clipped at the hairline in each quad */
      begin((mini ? 0.5 : 0.34) * F, 'source-over');
      for (let q = 0; q < Q.length; q += 5) {
        if (!(Q[q + 4] & 1) || !facing(Q, q)) continue;
        first = true;
        walk(hf, 0, q, to, to);
        if (!first) ctx.closePath();
      }
      fillNow(rgb(hair));
    }
    /* grid lines: faint facing away, brighter with light and at the rim */
    if (minLvl < 4) {
      const bands = [[], [], [], [], [], [], [], []];
      for (let l = 0; l < LN.length; l += 4) {
        if (LN[l + 2] < minLvl || (LN[l + 3] & 1) !== layer) continue;
        const i = LN[l]; const j = LN[l + 1];
        const f = Math.min(fac[i], fac[j]);
        if (f < 0) continue;
        const I = 0.12 + 0.275 * (key[i] + key[j]) + 0.125 * (fl[i] + fl[j]) + 0.4 * (1 - f) ** 2;
        bands[Math.min(3, Math.floor(clamp(I, 0, 0.999) * 4)) + (LN[l + 3] & 2 ? 4 : 0)].push(sx[i], sy[i], sx[j], sy[j]);
      }
      for (let k = 0; k < 4; k += 1) {
        stroke(bands[k], BANDS[k], BAND_A[k] * A, lw * 0.6);
        stroke(bands[k + 4], rgb(hair), (BAND_A[k] + 0.12) * A, lw * 0.6);
      }
    }
    /* one clean silhouette, and the hairline */
    const edge = [];
    const hl = [];
    for (let q = 0; q < Q.length; q += 5) {
      if ((Q[q + 4] & 1) !== layer) continue;
      iso(fac, 0, q, edge);
      if (layer && fac[Q[q]] > 0.05 && fac[Q[q + 2]] > 0.05) iso(hv, 0, q, hl);
    }
    if (!mini && !lite) stroke(edge, PINK, 0.22 * F, lw * 3.5);
    stroke(edge, rim, 0.95 * F, lw * (mini ? 1.1 : 1.3));
    stroke(hl, rgb(lighten(hair, 0.3)), 0.55 * F, lw * 1.1);
  }

  /* features fade with how much they face the camera */
  const smile = clamp(st.smile || 0, 0, 1);
  const blink = clamp(st.blink || 0, 0, 1);
  const groups = {};
  const irises = [];
  const v6 = [0, 0, 0, 0, 0, 0];
  if (F > 0) {
    for (const f of M.feats) {
      const pts = [];
      for (let k = 0; k < f.p0.length; k += 6) {
        for (let c = 0; c < 6; c += 1) v6[c] = f.p0[k + c] + (f.p1[k + c] - f.p0[k + c]) * smile + (f.pb ? (f.pb[k + c] - f.p0[k + c]) * blink : 0);
        pts.push([...place(...v6, SHARES)]);
      }
      if (f.g === 'iris') { irises.push(pts[0]); continue; }
      if (f.fill) {
        const vis = pts.reduce((s, p) => s + p[2], 0) / pts.length;
        if (vis < 0.04) continue;
        begin(0.9 * F * clamp(vis * 6, 0, 1), 'source-over');
        pts.forEach((p, k) => ctx[k ? 'lineTo' : 'moveTo'](p[0], p[1]));
        fillNow('#22164a');
      }
      const s = (groups[f.g] ||= [[], []]);
      for (let k = 1; k < pts.length + (f.fill ? 1 : 0); k += 1) {
        const p = pts[k - 1]; const q = pts[k % pts.length];
        const v = Math.min(p[2], q[2]);
        if (v > 0.03) s[v < 0.35 ? 0 : 1].push(p[0], p[1], q[0], q[1]);
      }
    }
    for (const gname of Object.keys(groups)) {
      const [col, width, strength] = GROUPS[gname];
      groups[gname].forEach((s, t) => stroke(s, rgb(col || lighten(hair, 0.15)), strength * (t ? 1 : 0.45) * F, mini ? Math.max(1, width * lw * 0.75) : width * lw));
    }
    /* irises in the eye colour, foreshortened */
    for (const [x, y, v, nx, ny] of irises) {
      if (v < 0.15) continue;
      const r = Math.max(mini ? 1.1 : 1.5, 0.042 * sc);
      const rx = r * Math.sqrt(Math.max(0.12, 1 - nx * nx));
      const ry = Math.max(0.3, r * Math.sqrt(Math.max(0.12, 1 - ny * ny)) * (1 - 0.92 * blink));
      const dot = (k, style, dx = 0, dy = 0) => { begin(clamp((v - 0.15) * 4, 0, 1) * F, 'source-over'); ctx.ellipse(x + dx, y + dy, rx * k, ry * k, (st.roll || 0) * DEG, 0, 2 * PI); fillNow(style); };
      dot(1, rgb(st.eye || NEUTRAL.eye));
      if (!mini && r > 3) {
        dot(0.42, INK);
        if (blink < 0.5) dot(0.22, '#fff', -rx * 0.32, -ry * 0.32);
      }
    }
  }

  /* build-up particles */
  if (b < 1) {
    const ds = Math.max(1.5, lw * 1.3);
    ['#ff4d9d', '#bba0ff', '#c6ff3d'].forEach((c, ci) => {
      begin(0.85 * (1 - F));
      for (let i = ci; i < n; i += 6) ctx.rect(sx[i] - ds / 2, sy[i] - ds / 2, ds, ds);
      fillNow(c);
    });
  }
  /* the shoulders melt into the dark (small heads too) */
  const top = Math.min(h - 2, cy + sc * 1.95);
  const fade = ctx.createLinearGradient(0, top, 0, Math.min(h, cy + sc * 2.7));
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, '#000');
  begin(1, 'destination-out');
  ctx.rect(0, top, w, h - top);
  fillNow(fade);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  if (arrow && !mini && b >= 1) drawArrow(ctx, cx, cy, sc, arrow, time, lw * 1.1);
}

/* the turn to make: a lime arc toward the nose's side, or up or down for the chin */
function drawArrow(ctx, cx, cy, sc, arrow, time, lw) {
  const { yaw = 0, pitch = 0 } = arrow;
  const pts = [];
  if (Math.abs(yaw) > 12) {
    const sweep = clamp(Math.abs(yaw) / 90, 0.35, 1) * 80 * DEG * Math.sign(yaw);
    for (let i = 0; i <= 24; i += 1) pts.push([cx + Math.cos(PI / 2 - sweep * (i / 24)) * sc * 1.05, cy - sc * 1.3 + Math.sin(PI / 2 - sweep * (i / 24)) * sc * 0.26]);
  } else if (Math.abs(pitch) > 8) {
    for (let i = 0; i <= 20; i += 1) { const a = (i / 20) * 70 * DEG * Math.sign(pitch); pts.push([cx + sc * 1.1 + sc * 0.12 * Math.cos(a * 1.4), cy - sc * 0.05 - Math.sin(a) * sc * 0.75]); }
  } else return;
  const line = () => { ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(198,255,61,${0.28 * (time ? 0.75 + 0.25 * Math.sin(time * 4) : 1)})`;
  ctx.lineWidth = lw * 6;
  line(); ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = ctx.fillStyle = '#c6ff3d';
  ctx.lineWidth = lw * 2.2;
  if (time && ctx.setLineDash) { ctx.setLineDash([lw * 6, lw * 4]); ctx.lineDashOffset = -time * lw * 22; }
  line(); ctx.stroke();
  if (ctx.setLineDash) ctx.setLineDash([]);
  const [x1, y1] = pts[pts.length - 1];
  const [x0, y0] = pts[pts.length - 3];
  const ang = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath();
  for (const d of [0, 2.4, -2.4]) ctx.lineTo(x1 + Math.cos(ang + d) * lw * 6.5, y1 + Math.sin(ang + d) * lw * 6.5);
  ctx.fill();
  ctx.restore();
}

/* device pixels; big canvases and slow devices get a lower ratio */
function sizeCanvas(canvas, cap = 2) {
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, cap, cw * ch > 160000 ? 1.5 : 2);
  const w = Math.max(1, Math.round(cw * dpr));
  const h = Math.max(1, Math.round(ch * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, dpr };
}

/* a still small head (slots, pose strip) */
export function drawMiniHead(canvas, pose = {}, look) {
  const { w, h, dpr } = sizeCanvas(canvas);
  const ctx = canvas.getContext('2d');
  if (ctx && w > 1) drawHead(ctx, w, h, { ...pose, body: (pose.yaw || 0) * 0.2, ...lookColors(look) }, { mini: true, dpr });
}

/* a live head: 'pose', 'cycle' (tours the poses), 'party' (one spin). Springs, so a new pose never snaps; it tilts into turns,
   the shoulders lag, it blinks; a big head builds from points the first time it is seen (not under reduced motion) */
const OMEGA = { yaw: 6.5, pitch: 6.5, roll: 5, smile: 8, zoom: 5, body: 3.2, spin: 3.6 };
const DPR_CAP = [2, 1.5, 1, 1];
export class HeadGuide {
  constructor(canvas, { reduced = false, poses = [], mini = false, lift = 0 } = {}) {
    Object.assign(this, { canvas, reduced, poses, mini, lift, ctx: canvas.getContext('2d'), mode: 'pose', arrow: false });
    const zero = () => Object.fromEntries(Object.keys(OMEGA).map((k) => [k, 0]));
    this.x = { ...zero(), zoom: 1 };
    this.v = zero();
    this.tgt = { ...zero(), zoom: 1 };
    this.lookFrom = this.lookTo = NEUTRAL;
    Object.assign(this, { lookAt: -1e9, buildAt: null, visible: true, size: null, t0: performance.now() });
    this.last = this.t0;
    this.blinkAt = this.t0 + 2500;
    this.raf = this.cycleAt = this.cycleI = this.frame = this.cost = this.slow = this.quality = 0;
    this.loop = this.loop.bind(this);
    if ('IntersectionObserver' in window) new IntersectionObserver((en) => { this.visible = en.some((e) => e.isIntersecting); this.kick(); }).observe(canvas);
    if ('ResizeObserver' in window) new ResizeObserver(() => { this.size = null; this.kick(true); }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.kick());
    this.kick(true);
  }

  setPose(pose, mode = 'pose', { arrow = false } = {}) {
    if (mode === 'cycle' && this.mode !== 'cycle') this.cycleAt = 0;
    this.mode = mode;
    this.arrow = arrow;
    if (pose) Object.assign(this.tgt, { yaw: 0, pitch: 0, roll: 0, smile: 0, zoom: 1, ...pose });
    if (mode === 'party') this.tgt.spin = 360;
    if (this.reduced) {
      this.tgt.spin = 0;
      Object.assign(this.x, this.tgt, { body: this.tgt.yaw * 0.2 });
      if (mode === 'party') this.mode = 'pose';
    }
    this.kick(true);
  }

  /* { eye, hair } keys of lib/casting.js */
  setLook(look) {
    const now = performance.now();
    this.lookFrom = this.reduced ? lookColors(look) : mixLook(this.lookFrom, this.lookTo, now - this.lookAt);
    this.lookTo = lookColors(look);
    this.lookAt = now;
    this.kick(true);
  }

  kick(force = false) {
    if (!this.ctx) return;
    if (this.reduced) { if (force || this.visible) this.draw(performance.now()); return; }
    if (!this.raf && this.visible && !document.hidden) { this.last = performance.now(); this.fresh = 1; this.raf = requestAnimationFrame(this.loop); }
  }

  step(now, dt) {
    const { x, v, tgt } = this;
    if (this.mode === 'cycle' && this.poses.length && now > this.cycleAt) {
      this.cycleAt = now + 1800;
      Object.assign(tgt, { roll: 0, ...this.poses[this.cycleI % this.poses.length] });
      this.cycleI += 1;
    }
    /* tilt and dip into a turn; the shoulders follow late */
    const aim = { ...tgt, roll: tgt.roll + clamp(v.yaw * 0.03, -5, 5), pitch: tgt.pitch - Math.min(3, Math.abs(v.yaw) * 0.012), body: x.yaw * 0.2 };
    for (const k of Object.keys(OMEGA)) [x[k], v[k]] = springStep(x[k], v[k], aim[k], OMEGA[k], dt);
    if (tgt.spin && Math.abs(x.spin - tgt.spin) < 0.5 && Math.abs(v.spin) < 2) {
      x.spin = v.spin = tgt.spin = 0;
      if (this.mode === 'party') this.mode = 'pose';
    }
  }

  loop(now) {
    this.raf = 0;
    if (!this.visible || document.hidden) return;
    if (this.buildAt === null && !this.mini) this.buildAt = now;
    const gap = this.fresh ? 0 : now - this.last;
    this.step(now, clampDt(now - this.last));
    this.last = now;
    this.fresh = 0;
    const moving = (!this.mini && now - this.buildAt < BUILD_MS) || this.mode !== 'pose' || now - this.lookAt < LOOK_MS || now > this.blinkAt
      || Object.keys(OMEGA).some((k) => Math.abs(this.v[k]) > 0.4) || ['yaw', 'pitch', 'zoom'].some((k) => Math.abs(this.tgt[k] - this.x[k]) > 0.3);
    /* a settled head redraws at half rate */
    this.frame += 1;
    if (this.frame % ((moving ? 1 : 2) * (this.quality >= 3 ? 2 : 1)) === 0) {
      const t0 = performance.now();
      this.draw(now);
      this.adapt(performance.now() - t0, gap, moving);
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  /* slow frames step down: pixel ratio, lighter drawing, then half rate (slow draws only); late frames count
     under 50 fps and well under the display rate, so a 30 Hz power-save cap is not slow */
  adapt(ms, gap, moving) {
    this.cost = this.cost ? this.cost * 0.85 + ms * 0.15 : ms;
    if (gap) { this.gap = this.gap ? this.gap * 0.9 + gap * 0.1 : gap; this.minGap = Math.min(this.minGap || 1e9, gap); }
    if (!moving || this.quality >= 3) return;
    const late = this.quality < 2 && this.gap > Math.max(20, this.minGap * 1.5);
    this.slow = this.cost > 9 || late ? this.slow + 1 : 0;
    if (this.slow > 24) { this.quality += 1; this.slow = this.cost = this.gap = 0; this.size = null; }
  }

  blinkAmount(now) {
    if (now > this.blinkAt + 170) this.blinkAt = now + 2600 + ((now * 7.3) % 3400);
    const t = now - this.blinkAt;
    return !this.reduced && t > 0 && t < 170 ? Math.sin((PI * t) / 170) : 0;
  }

  draw(now) {
    if (!this.size) this.size = sizeCanvas(this.canvas, DPR_CAP[this.quality]);
    const { w, h, dpr } = this.size;
    if (w < 4 || h < 4) return;
    const t = (now - this.t0) / 1000;
    const live = this.reduced ? 0 : 1;
    const { x } = this;
    drawHead(this.ctx, w, h, {
      ...x,
      yaw: x.yaw + live * (2.2 * Math.sin(t * 0.8) + 0.7 * Math.sin(t * 1.9 + 1)),
      pitch: x.pitch + live * 1.3 * Math.sin(t * 0.6 + 0.5),
      roll: x.roll + live * 0.9 * Math.sin(t * 0.45 + 2),
      breath: live * Math.sin((t * 2 * PI) / 4.2),
      blink: this.blinkAmount(now),
      build: this.reduced || this.mini || this.buildAt === null ? 1 : clamp((now - this.buildAt) / BUILD_MS, 0, 1),
      ...mixLook(this.lookFrom, this.lookTo, now - this.lookAt),
    }, {
      mini: this.mini, dpr, lift: this.lift, lite: this.quality >= 2,
      time: live && !this.mini ? t : 0,
      arrow: this.arrow && this.mode === 'pose' && !this.mini ? this.tgt : null,
    });
  }
}
