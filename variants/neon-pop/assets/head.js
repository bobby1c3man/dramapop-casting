// Neon guide head for the nine-angle photo session: a sculpted head (brow, nose, lips, chin, jaw, ears, hair) on a neck and shoulders, painter-sorted and lit in neon on Canvas 2D, posed by springs as a mirrored selfie; pauses when hidden or offscreen
const DEG = Math.PI / 180;
const POSE_KEYS = ['yaw', 'pitch', 'smile', 'zoom'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const gauss = (d, s) => Math.exp(-((d / s) ** 2));
const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;

/* Units: chin about y = -0.95, crown y = 1. x is the screen's right in the mirrored selfie view, z points at the viewer.
   The cross-section table from crown to shoulders: y, half-width, front z, back z, front pinch (narrows the chin), superellipse exponent. */
const TABLE = [
  [-2.9, 1.62, 0.42, -0.54, 0, 0.6],
  [-2.3, 1.62, 0.42, -0.54, 0, 0.6],
  [-1.95, 1.55, 0.42, -0.54, 0, 0.6],
  [-1.76, 1.4, 0.4, -0.52, 0, 0.62],
  [-1.6, 1.12, 0.35, -0.5, 0, 0.7],
  [-1.49, 0.78, 0.3, -0.47, 0, 0.82],
  [-1.4, 0.5, 0.25, -0.44, 0, 1],
  [-1.24, 0.45, 0.23, -0.43, 0.04, 1],
  [-1.06, 0.46, 0.25, -0.43, 0.18, 1],
  [-0.98, 0.47, 0.4, -0.43, 0.38, 1],
  [-0.91, 0.48, 0.64, -0.43, 0.5, 1],
  [-0.8, 0.51, 0.745, -0.45, 0.45, 1],
  [-0.65, 0.56, 0.765, -0.5, 0.32, 0.95],
  [-0.5, 0.6, 0.76, -0.62, 0.22, 0.95],
  [-0.3, 0.66, 0.775, -0.8, 0.12, 0.94],
  [-0.1, 0.7, 0.77, -0.9, 0.08, 0.93],
  [0.1, 0.71, 0.76, -0.97, 0.05, 0.92],
  [0.3, 0.72, 0.8, -1.0, 0.02, 0.9],
  [0.5, 0.7, 0.77, -1.0, 0, 0.86],
  [0.7, 0.63, 0.67, -0.93, 0, 0.86],
  [0.85, 0.5, 0.52, -0.8, 0, 0.88],
  [0.95, 0.31, 0.3, -0.56, 0, 0.9],
  [1.0, 0.03, 0.0, -0.12, 0, 1],
];

/* monotone cubic (Fritsch-Carlson) through each column of the table: smooth, and no overshoot at the jaw or the shoulders */
const TY = TABLE.map((r) => r[0]);
const SLOPES = [];
for (let c = 1; c < 6; c += 1) {
  const n = TABLE.length;
  const d = [];
  for (let i = 0; i < n - 1; i += 1) d.push((TABLE[i + 1][c] - TABLE[i][c]) / (TY[i + 1] - TY[i]));
  const m = [d[0]];
  for (let i = 1; i < n - 1; i += 1) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  m.push(d[n - 2]);
  SLOPES[c] = m;
}
function section(y) {
  const yy = clamp(y, TY[0], TY[TY.length - 1]);
  let i = 0;
  while (i < TY.length - 2 && yy > TY[i + 1]) i += 1;
  const h = TY[i + 1] - TY[i];
  const t = (yy - TY[i]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const out = [];
  for (let c = 1; c < 6; c += 1) {
    const a = TABLE[i][c];
    const b = TABLE[i + 1][c];
    out.push((2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * SLOPES[c][i] + (-2 * t3 + 3 * t2) * b + (t3 - t2) * h * SLOPES[c][i + 1]);
  }
  return { W: out[0], Zf: out[1], Zb: out[2], k: Math.max(0, out[3]), e: out[4] };
}

/* the widest point of a horizontal slice (front view outline) */
export const halfWidth = (y) => section(y).W;

const lerpTable = (tab, v) => {
  if (v <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i += 1) {
    if (v <= tab[i][0]) { const t = (v - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0]); return tab[i - 1][1] + (tab[i][1] - tab[i - 1][1]) * t; }
  }
  return tab[tab.length - 1][1];
};
/* the hairline by angle from the face (degrees): forehead, temples, sideburn, behind the ear, nape */
const HAIRLINE = [[0, 0.6], [35, 0.57], [60, 0.48], [78, 0.36], [90, 0.2], [100, 0.2], [118, 0.02], [140, -0.26], [180, -0.4]];
/* the lower edge of the jaw by angle (degrees): below it the skin steps in to the neck */
const JAW = [[0, -0.93], [30, -0.88], [60, -0.76], [85, -0.6], [100, -0.5]];

/* face relief on the front: brow, eye sockets and lids, nose, cheekbones, lips, chin; smile lifts the cheeks and the mouth corners */
function relief(x, y, smile) {
  const ax = Math.abs(x);
  let dz = 0;
  dz += 0.055 * gauss(y - (0.265 + 0.02 * Math.cos(x * 4)), 0.06) * Math.exp(-((x / 0.55) ** 4));
  dz -= 0.1 * gauss(ax - 0.27, 0.13) * gauss(y - 0.1, 0.085);
  dz += 0.062 * gauss(ax - 0.27, 0.085) * gauss(y - (0.1 + 0.008 * smile), 0.05);
  const ramp = clamp((0.2 - y) / 0.46, 0, 1) ** 1.3;
  const fall = smooth(-0.37, -0.25, y);
  const nose = 0.3 * ramp * fall + 0.022 * gauss(y - 0.12, 0.1);
  dz += nose * gauss(x, 0.05 + 0.06 * ramp);
  dz += 0.06 * gauss(ax - 0.095, 0.045) * gauss(y + 0.285, 0.045);
  dz += (0.045 + 0.02 * smile) * gauss(ax - 0.42 + 0.06 * smile, 0.13) * gauss(y + 0.02 + 0.2 * smile, 0.1 + 0.02 * smile);
  dz += 0.062 * gauss(x, 0.15 + 0.03 * smile) * gauss(y + 0.44, 0.045);
  dz += 0.05 * gauss(x, 0.13 + 0.03 * smile) * gauss(y + 0.54, 0.04);
  dz -= (0.02 + 0.015 * smile) * gauss(ax - 0.175 - 0.03 * smile, 0.04) * gauss(y + 0.485 - 0.03 * smile, 0.04);
  dz -= 0.025 * gauss(x, 0.15) * gauss(y + 0.645, 0.05);
  dz += 0.06 * gauss(x, 0.17) * gauss(y + 0.8, 0.08);
  return dz;
}

/* a point of the head, neck and shoulders surface at angle theta (0 = the face) and height y */
export function surfacePoint(theta, y, smile = 0) {
  const { W, Zf, Zb, k, e } = section(y);
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const zc = (Zf + Zb) / 2;
  const d = (Zf - Zb) / 2;
  const pinch = 1 - k * Math.max(0, c) ** 2;
  let x = W * pinch * spow(s, e);
  let z = zc + d * spow(c, e);
  const phi = Math.abs(Math.atan2(s, c)) / DEG;
  if (y > -1.2) {
    /* hair adds a little volume above the hairline */
    const above = y - lerpTable(HAIRLINE, phi);
    const vol = 0.045 * smooth(0, 0.08, above) * (y > -0.5 ? 1 : 0);
    /* under the jaw the skin steps in towards the neck, so the jaw line catches the light */
    const jaw = phi < 102 ? 0.09 * smooth(0, 0.1, lerpTable(JAW, phi) - y) * smooth(110, 60, phi) * smooth(-1.3, -1.05, y) : 0;
    const f = 1 + vol / Math.max(0.2, Math.hypot(x, z - zc)) - jaw;
    x *= f;
    z = zc + (z - zc) * f;
  }
  if (c > 0 && y > -1.0 && y < 0.62) z += relief(x, y, smile) * smooth(0.25, 0.7, c);
  return [x, y, z];
}

/* 0 on skin, 1 in the hair, soft across the hairline so the edge never shows the mesh blocks */
const hairAmount = (theta, y) => {
  const phi = Math.abs(Math.atan2(Math.sin(theta), Math.cos(theta))) / DEG;
  return smooth(-0.06, 0.06, y - lerpTable(HAIRLINE, phi)) * smooth(-0.62, -0.45, y);
};

/* a point on the face by its front-view x (the theta that lands there, found by bisection) */
function facePoint(x, y, smile = 0, lift = 0.01) {
  let lo = -Math.PI / 2;
  let hi = Math.PI / 2;
  for (let i = 0; i < 26; i += 1) {
    const mid = (lo + hi) / 2;
    if (surfacePoint(mid, y, smile)[0] < x) lo = mid; else hi = mid;
  }
  const th = (lo + hi) / 2;
  const p = surfacePoint(th, y, smile);
  const n = normalAt(th, y, smile);
  return [p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift, ...n];
}
function normalAt(theta, y, smile) {
  const e = 0.004;
  const a = surfacePoint(theta - e, y, smile);
  const b = surfacePoint(theta + e, y, smile);
  const c = surfacePoint(theta, y - e, smile);
  const d = surfacePoint(theta, y + e, smile);
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/* rows (heights) and columns (angles): dense on the face, sparse behind; thin neon contour bands every 0.12 on the head */
const LINE_T = 0.016;
function buildRows(hi = false) {
  const plain = hi ? [1.0, 0.985, 0.96, 0.93] : [1.0, 0.975, 0.94, 0.89, 0.83, 0.76, 0.69, 0.62, 0.555];
  if (hi) for (let y = 0.89; y > 0.52; y -= 0.035) plain.push(+y.toFixed(3));
  for (let y = 0.5; y > -1.0; y -= hi ? 0.028 : 0.045) plain.push(+y.toFixed(3));
  plain.push(-1.0, -1.06, -1.14, -1.24, -1.33, -1.41, -1.48, -1.55, -1.63, -1.72, -1.83, -1.96, -2.12, -2.35, -2.9);
  const lines = [];
  for (let y = 0.9; y > -0.98; y -= 0.12) lines.push(+y.toFixed(3));
  lines.push(-1.1, -1.25);
  const rows = plain.filter((y) => !lines.some((l) => Math.abs(y - l) < 0.014 || Math.abs(y - (l - LINE_T)) < 0.014)).map((y) => ({ y, line: false }));
  for (const l of lines) { rows.push({ y: l, line: true }); rows.push({ y: +(l - LINE_T).toFixed(3), line: false }); }
  rows.sort((a, b) => b.y - a.y);
  return rows;
}
function buildCols(hi = false) {
  const cols = [];
  for (let a = -76; a < 76; a += hi ? 3 : 4.5) cols.push(a * DEG);
  const back = hi ? 26 : 17;
  for (let k = 0; k < back; k += 1) cols.push((76 + (k * 208) / back) * DEG);
  return cols;
}

/* the ear: a cupped oval on each side, attached at the front edge, flaring out at the back */
function buildEars(smile = 0) {
  const ears = [];
  for (const side of [-1, 1]) {
    const pts = [];
    const ring = [0.3, 0.6, 0.85, 1];
    const n = 14;
    for (const r of ring) {
      for (let i = 0; i < n; i += 1) {
        const t = (i / n) * Math.PI * 2;
        const u = Math.cos(t);
        const v = Math.sin(t);
        const y = -0.04 + 0.245 * r * v + 0.03 * r * u;
        const z = -0.12 + 0.125 * r * u * (v < 0 ? 0.8 : 1) - 0.04 * r * v;
        const back = smooth(-0.6, 0.9, -u);
        const out = 0.022 + (0.03 + 0.075 * back) * r ** 1.4 - (r < 0.7 ? 0.02 : 0);
        const head = Math.abs(surfacePoint(side * 96 * DEG, y, smile)[0]);
        pts.push([side * (head + out), y, z]);
      }
    }
    ears.push(pts);
  }
  return ears;
}
export const EARS = buildEars();

/* the mesh: vertices for a neutral face and a smile (lerped per frame), quads with a material */
const MAT = { skin: 0, hair: 1, line: 2, torso: 4, ear: 5 };
function buildMesh(lod = 1, hi = false) {
  let rows = buildRows(hi);
  let cols = buildCols(hi);
  if (lod > 1) {
    rows = rows.filter((r, i) => !r.line && (i % lod === 0 || i === rows.length - 1)).map((r) => ({ y: r.y, line: false }));
    cols = cols.filter((c, i) => i % lod === 0);
  }
  const R = rows.length;
  const C = cols.length;
  const v0 = [];
  const v1 = [];
  const rowY = [];
  for (const r of rows) {
    for (const th of cols) {
      v0.push(...surfacePoint(th, r.y, 0));
      v1.push(...surfacePoint(th, r.y, 1));
      rowY.push(r.y);
    }
  }
  const quads = [];
  for (let i = 0; i < R - 1; i += 1) {
    for (let j = 0; j < C; j += 1) {
      const j2 = (j + 1) % C;
      const a = i * C + j;
      const b = i * C + j2;
      const c = (i + 1) * C + j2;
      const d = (i + 1) * C + j;
      const ym = (rows[i].y + rows[i + 1].y) / 2;
      const thm = cols[j] + ((((cols[j2] - cols[j]) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / 2;
      const hair = hairAmount(thm, ym);
      let m = ym < -1.42 ? MAT.torso : MAT.skin;
      if (rows[i].line && ym >= -1.42) m = MAT.line;
      quads.push([a, b, c, d, m, ym, hair]);
    }
  }
  /* ears join the same vertex list */
  const ears0 = buildEars(0);
  const ears1 = buildEars(1);
  const base = v0.length / 3;
  for (let e = 0; e < 2; e += 1) {
    const off = base + e * 56;
    for (const p of ears0[e]) { v0.push(...p); rowY.push(p[1]); }
    for (const p of ears1[e]) v1.push(...p);
    for (let r = 0; r < 3; r += 1) {
      for (let i = 0; i < 14; i += 1) {
        const i2 = (i + 1) % 14;
        quads.push([off + r * 14 + i, off + r * 14 + i2, off + (r + 1) * 14 + i2, off + (r + 1) * 14 + i, MAT.ear, -0.04, 0]);
      }
    }
    for (let i = 0; i < 14; i += 2) quads.push([off + i, off + ((i + 1) % 14), off + ((i + 2) % 14), off + ((i + 2) % 14), MAT.ear, -0.04, 0]);
  }
  return { v0: new Float32Array(v0), v1: new Float32Array(v1), rowY: new Float32Array(rowY), quads, count: v0.length / 3 };
}

/* neon strokes on the face: lids, irises, brows, nostrils, lips, the ear rim; each point carries its surface normal */
function buildFeatures(smile) {
  const f = [];
  const line = (fn, n, kind) => { const pts = []; for (let i = 0; i <= n; i += 1) pts.push(fn(i / n)); f.push({ kind, pts }); };
  for (const s of [-1, 1]) {
    const cx = s * 0.27;
    line((t) => { const u = t * 2 - 1; return facePoint(cx + u * 0.118, 0.103 + 0.047 * (1 - u * u) ** 0.8 + 0.008 * u * s - 0.012 * smile * (1 - u * u), smile); }, 10, 'lid');
    line((t) => { const u = t * 2 - 1; return facePoint(cx + u * 0.11, 0.098 - (0.03 - 0.014 * smile) * (1 - u * u), smile); }, 8, 'lid');
    line((t) => facePoint(s * (0.13 + 0.33 * t), 0.24 + 0.045 * Math.sin(Math.PI * t ** 0.8) - 0.012 * t + 0.015 * smile, smile, 0.016), 8, 'brow');
    line((t) => { const a = Math.PI * (0.15 + 0.7 * t); return facePoint(s * (0.075 + 0.035 * Math.cos(a)), -0.315 + 0.022 * Math.sin(a), smile, 0.014); }, 5, 'nostril');
    f.push({ kind: 'iris', pts: [facePoint(cx, 0.1 + 0.006 * smile, smile, 0.02)], s });
  }
  const half = 0.175 + 0.045 * smile;
  line((t) => { const u = t * 2 - 1; return facePoint(u * half, -0.487 + smile * 0.05 * u * u - (1 - smile) * 0.008 * (1 - u * u) - smile * 0.012, smile, 0.012); }, 14, 'mouth');
  line((t) => {
    const u = t * 2 - 1;
    const bow = -0.442 - 0.014 * gauss(u, 0.18) + 0.006 * gauss(Math.abs(u) - 0.3, 0.2);
    const y = -0.487 + smile * 0.05 * u * u - smile * 0.012 + (bow + 0.487) * (1 - u ** 6);
    return facePoint(u * half * 0.98, y, smile, 0.014);
  }, 14, 'lip');
  line((t) => { const u = t * 2 - 1; return facePoint(u * half * 0.86, -0.487 + smile * 0.05 * u * u - smile * 0.03 - 0.075 * (1 - u * u) ** 0.9 * (1 - u ** 6), smile, 0.012); }, 12, 'lip');
  return f;
}
const FEATURES = [buildFeatures(0), buildFeatures(1)];
const EAR_RIMS = (() => {
  const ears = [buildEars(0), buildEars(1)];
  return ears.map((pair) => pair.map((pts) => {
    const rim = [];
    for (let i = 2; i <= 12; i += 1) rim.push(pts[42 + (i % 14)]);
    const side = Math.sign(pts[0][0]);
    return rim.map((p) => [p[0] * 1.012, p[1], p[2], side * 0.99, 0, -0.14]);
  }));
})();

const MESH = buildMesh(1);
const MINI = buildMesh(2);
/* a denser mesh for the big desktop stage only, built on first use: phones never draw it */
let HI = null;

export function meshStats() {
  return { quads: MESH.quads.length, miniQuads: MINI.quads.length, vertices: MESH.count, hiQuads: (HI || buildMesh(1, true)).quads.length };
}

/* pose transform: the head turns on the neck, the shoulders follow a little; pivots sit at the top of the neck */
const PIVOT_Y = -0.92;
const PIVOT_Z = -0.12;
const yawShare = (y) => (y > -0.95 ? 1 : y < -1.42 ? 0.18 : 0.18 + 0.82 * smooth(-1.42, -0.95, y));
const pitchShare = (y) => (y > -0.95 ? 1 : y < -1.42 ? 0.06 : 0.06 + 0.94 * smooth(-1.42, -0.95, y));
function transform(x, y, z, yaw, pitch, out, o) {
  const ys = yawShare(y);
  const ps = pitchShare(y);
  const a = yaw * ys;
  const b = -pitch * ps;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const px = x;
  const py = y - PIVOT_Y;
  const pz = z - PIVOT_Z;
  const x1 = px * ca + pz * sa;
  const z1 = -px * sa + pz * ca;
  const y2 = py * cb - z1 * sb;
  const z2 = py * sb + z1 * cb;
  out[o] = x1;
  out[o + 1] = y2 + PIVOT_Y;
  out[o + 2] = z2 + PIVOT_Z;
}

/* where the nose tip lands, in head units from the centre line: < 0 is the screen's left (the applicant's left in the mirrored view) */
export function noseScreenX(pose) {
  const p = surfacePoint(0, -0.26);
  const out = [0, 0, 0];
  transform(p[0], p[1], p[2], pose.yaw * DEG, pose.pitch * DEG, out, 0);
  return out[0];
}

/* colour helpers: quantized rgb strings, cached */
const colorCache = new Map();
const colorNames = [];
let quant = 10;
function rgb(r, g, b) {
  const R = clamp(Math.round(r / quant) * quant, 0, 255);
  const G = clamp(Math.round(g / quant) * quant, 0, 255);
  const B = clamp(Math.round(b / quant) * quant, 0, 255);
  const key = (R << 16) | (G << 8) | B;
  let id = colorCache.get(key);
  if (id === undefined) { id = colorNames.length; colorNames.push(`rgb(${R},${G},${B})`); colorCache.set(key, id); }
  return id;
}
const L1 = (() => { const v = [-0.55, 0.45, 0.7]; const l = Math.hypot(...v); return v.map((c) => c / l); })();
const L2 = (() => { const v = [0.78, -0.08, 0.55]; const l = Math.hypot(...v); return v.map((c) => c / l); })();
const PINK = [255, 77, 157];
const VIOLET = [130, 81, 236];
const LIME = [198, 255, 61];
const LAV = [187, 160, 255];
const BASES = {
  [MAT.skin]: [[26, 19, 60], 0.62, 0.6, 0.8],
  [MAT.ear]: [[26, 19, 60], 0.62, 0.6, 0.8],
  [MAT.hair]: [[19, 13, 44], 0.3, 0.45, 0.58],
  [MAT.torso]: [[17, 13, 42], 0.32, 0.45, 0.6],
};
function lineColor(y, facing) {
  const t = clamp((0.9 - y) / 2.0, 0, 1);
  const a = t < 0.5 ? LIME : PINK;
  const b = t < 0.5 ? PINK : LAV;
  const u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  const k = 0.35 + 0.65 * Math.sqrt(Math.max(0, facing));
  return [(a[0] + (b[0] - a[0]) * u) * k, (a[1] + (b[1] - a[1]) * u) * k, (a[2] + (b[2] - a[2]) * u) * k];
}

/* blended feature points, cached per smile value so a held pose allocates nothing */
const blends = new Map();
function blendCache(id, a, b, t) {
  const k = Math.round(t * 50);
  const hit = blends.get(id);
  if (hit && hit.k === k) return hit.pts;
  const u = k / 50;
  const pts = a.map((p, i) => p.map((v, j) => v + (b[i][j] - v) * u));
  blends.set(id, { k, pts });
  return pts;
}

/* per-mesh scratch buffers, reused every frame */
function scratch(mesh) {
  if (!mesh.buf) {
    const n = mesh.quads.length;
    mesh.buf = {
      v: new Float32Array(mesh.count * 3), sx: new Float32Array(mesh.count), sy: new Float32Array(mesh.count),
      depth: new Float32Array(n + 200), key: new Float64Array(n + 200), color: new Int32Array(n + 200), order: [], items: new Array(n + 200),
    };
  }
  return mesh.buf;
}

/* draws one frame. opts.mini: the small icons (lighter mesh, no glow, no contour lines); opts.scanY: a bright scan band; opts.arrow: the turn to make */
export function drawHead(ctx, w, h, pose, opts = {}) {
  const { mini = false, scanY = null, time = 0, arrow = null, glow = true, lift = 0, hi = false } = opts;
  if (hi && !mini && !HI) HI = buildMesh(1, true);
  const mesh = mini ? MINI : hi ? HI : MESH;
  const buf = scratch(mesh);
  ctx.clearRect(0, 0, w, h);
  const zoom = pose.zoom;
  const scale = Math.min(w * (mini ? 0.3 : 0.34), h * (mini ? 0.25 : 0.25)) * zoom;
  const cx = w / 2;
  const cy = h * (0.42 - lift - (1 - zoom) * 0.3);
  const yaw = pose.yaw * DEG;
  const pitch = pose.pitch * DEG;
  const smile = clamp(pose.smile, 0, 1);
  const persp = 5;
  /* colour steps: coarse on small heads (fewer fills), fine on big ones (no visible banding) */
  quant = scale > 150 ? 3 : scale > 90 ? 5 : 10;

  if (glow) {
    /* the glow fades out before the canvas edge, so its box never shows */
    const reach = Math.max(scale * 0.6, Math.min(scale * 2.1, cy - 2, w / 2 - 2, h - cy - 2));
    const g = ctx.createRadialGradient(cx, cy - scale * 0.1, scale * 0.2, cx, cy, reach);
    g.addColorStop(0, mini ? 'rgba(255,77,157,0.7)' : 'rgba(255,77,157,0.55)');
    g.addColorStop(0.45, mini ? 'rgba(130,81,236,0.4)' : 'rgba(130,81,236,0.3)');
    g.addColorStop(1, 'rgba(130,81,236,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  /* vertices: blend neutral and smile, pose them, project them */
  const { v0, v1 } = mesh;
  const V = buf.v;
  for (let i = 0, n = mesh.count; i < n; i += 1) {
    const o = i * 3;
    const x = smile ? v0[o] + (v1[o] - v0[o]) * smile : v0[o];
    const y = v0[o + 1];
    const z = smile ? v0[o + 2] + (v1[o + 2] - v0[o + 2]) * smile : v0[o + 2];
    transform(x, y, z, yaw, pitch, V, o);
    const s = persp / (persp - V[o + 2]);
    buf.sx[i] = cx + V[o] * s * scale;
    buf.sy[i] = cy - V[o + 1] * s * scale;
  }

  /* quads: cull the backs, light the rest, sort far to near */
  const order = buf.order;
  order.length = 0;
  const quads = mesh.quads;
  const scanOn = scanY !== null && !mini;
  for (let q = 0; q < quads.length; q += 1) {
    const qd0 = quads[q];
    const a = qd0[0], b = qd0[1], c = qd0[2], d = qd0[3], m = qd0[4], ym = qd0[5];
    const ax = V[a * 3], ay = V[a * 3 + 1], az = V[a * 3 + 2];
    const bx = V[b * 3], by = V[b * 3 + 1], bz = V[b * 3 + 2];
    const cxv = V[c * 3], cyv = V[c * 3 + 1], czv = V[c * 3 + 2];
    const dx = V[d * 3], dy = V[d * 3 + 1], dz = V[d * 3 + 2];
    const ux = cxv - ax, uy = cyv - ay, uz = czv - az;
    const vx = dx - bx, vy = dy - by, vz = dz - bz;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = -(Math.hypot(nx, ny, nz) || 1);
    nx /= l; ny /= l; nz /= l;
    const mx = (ax + bx + cxv + dx) / 4, my = (ay + by + cyv + dy) / 4, mz = (az + bz + czv + dz) / 4;
    const facing = nx * -mx + ny * -my + nz * (persp - mz);
    if (m === MAT.ear) {
      if (facing < 0) { nx = -nx; ny = -ny; nz = -nz; }
    } else if (facing <= 0) continue;
    const hb = quads[q][6];
    const d1 = Math.max(0, nx * L1[0] + ny * L1[1] + nz * L1[2]);
    const d2 = Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]);
    const rim = (1 - Math.max(0, nz)) ** 3;
    const side = smooth(-0.35, 0.35, nx);
    const shade = (base) => {
      const k1 = base[1] * d1 ** 1.5 * 0.55;
      const k2 = base[2] * d2 * 0.55;
      const kr = base[3] * rim;
      const rcR = PINK[0] + (LIME[0] - PINK[0]) * side;
      const rcG = PINK[1] + (LIME[1] - PINK[1]) * side;
      const rcB = PINK[2] + (LIME[2] - PINK[2]) * side;
      return [base[0][0] + PINK[0] * k1 + VIOLET[0] * k2 + rcR * kr, base[0][1] + PINK[1] * k1 + VIOLET[1] * k2 + rcG * kr, base[0][2] + PINK[2] * k1 + VIOLET[2] * k2 + rcB * kr];
    };
    let col = shade(BASES[m === MAT.line ? MAT.skin : m]);
    if (mini) col = [col[0] * 1.5 + 30, col[1] * 1.4 + 22, col[2] * 1.4 + 40];
    if (hb > 0 && m !== MAT.torso) {
      const hc = shade(BASES[MAT.hair]);
      col = [col[0] + (hc[0] - col[0]) * hb, col[1] + (hc[1] - col[1]) * hb, col[2] + (hc[2] - col[2]) * hb];
    }
    let [r, g, bl] = col;
    if (m === MAT.line) {
      const lc = lineColor(ym, nz);
      const hl = [LAV[0] * 0.55 * nz + 30, LAV[1] * 0.45 * nz + 22, LAV[2] * 0.65 * nz + 52];
      for (let i = 0; i < 3; i += 1) lc[i] += (hl[i] - lc[i]) * hb;
      let mix = 0.8 - 0.35 * hb;
      if (scanOn && Math.abs(ym - scanY) < 0.1) { lc[0] = 240; lc[1] = 255; lc[2] = 190; mix = 1; }
      r += (lc[0] - r) * mix; g += (lc[1] - g) * mix; bl += (lc[2] - bl) * mix;
    } else if (scanOn && Math.abs(ym - scanY) < 0.05 && m !== MAT.torso) {
      r += 60; g += 80; bl += 20;
    }
    buf.depth[q] = mz;
    buf.color[q] = rgb(r, g, bl);
    order.push(q);
  }

  /* feature strokes join the sort as short chunks so the nose can hide the far eye */
  const feats = [];
  const f0 = FEATURES[0];
  const f1 = FEATURES[1];
  const tmp = [0, 0, 0];
  const tn = [0, 0, 0];
  const project = (p, out) => {
    transform(p[0], p[1], p[2], yaw, pitch, tmp, 0);
    const s = persp / (persp - tmp[2]);
    out.x = cx + tmp[0] * s * scale;
    out.y = cy - tmp[1] * s * scale;
    out.z = tmp[2];
  };
  const visible = (p) => {
    transform(p[0] + p[3], p[1] + p[4], p[2] + p[5], yaw, pitch, tn, 0);
    transform(p[0], p[1], p[2], yaw, pitch, tmp, 0);
    return (tn[0] - tmp[0]) * -tmp[0] + (tn[1] - tmp[1]) * -tmp[1] + (tn[2] - tmp[2]) * (persp - tmp[2]);
  };
  for (let fi = 0; fi < f0.length; fi += 1) {
    const A = f0[fi];
    const B = f1[fi];
    const pts = smile ? blendCache(`f${fi}`, A.pts, B.pts, smile) : A.pts;
    if (A.kind === 'iris') {
      const p = pts[0];
      const vis = visible(p);
      if (vis > 0.18) { const o = {}; project(p, o); feats.push({ kind: 'iris', z: o.z + 0.03, pts: [o], vis }); }
      continue;
    }
    for (let i = 0; i < pts.length - 1; i += 2) {
      const seg = pts.slice(i, Math.min(pts.length, i + 3));
      const vis = visible(seg[1] || seg[0]);
      if (vis < 0.1) continue;
      const ps = seg.map((p) => { const o = {}; project(p, o); return o; });
      feats.push({ kind: A.kind, z: ps.reduce((s, p) => s + p.z, 0) / ps.length + 0.03, pts: ps, vis });
    }
  }
  if (!mini) {
    for (const rim of [0, 1].map((i) => (smile ? blendCache(`e${i}`, EAR_RIMS[0][i], EAR_RIMS[1][i], smile) : EAR_RIMS[0][i]))) {
      const vis = visible(rim[5]);
      if (vis < 0.08) continue;
      const ps = rim.map((p) => { const o = {}; project(p, o); return o; });
      for (let i = 0; i < ps.length - 1; i += 2) {
        const seg = ps.slice(i, i + 3);
        feats.push({ kind: 'ear', z: seg.reduce((s, p) => s + p.z, 0) / seg.length + 0.02, pts: seg, vis: vis * 0.6 });
      }
    }
  }
  const nq = quads.length;
  for (let i = 0; i < feats.length; i += 1) {
    buf.depth[nq + i] = feats[i].z;
    buf.items[nq + i] = feats[i];
    order.push(nq + i);
  }
  /* sort far to near in thin depth slices, and by colour inside a slice: one fill per colour run keeps a phone's frame short */
  const depth = buf.depth;
  const key = buf.key;
  const bin = mini ? 0.07 : hi ? 0.006 : 0.03;
  for (let k = 0; k < order.length; k += 1) {
    const q = order[k];
    key[q] = Math.floor((depth[q] + 4) / bin) * 1e6 + (q >= nq ? 9e5 + k : buf.color[q]);
  }
  order.sort((p, q) => key[p] - key[q]);

  /* draw: batch neighbours of one colour into one path; each quad grows half a pixel so no seams show */
  const sx = buf.sx;
  const sy = buf.sy;
  const grow = mini ? 0.35 : 0.55;
  const lw = Math.max(1, scale / 55);
  let cur = null;
  let open = false;
  const flush = () => { if (open) { ctx.fill(); open = false; } };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let k = 0; k < order.length; k += 1) {
    const q = order[k];
    if (q >= nq) {
      flush();
      cur = null;
      drawFeature(ctx, buf.items[q], lw, mini);
      continue;
    }
    const col = buf.color[q];
    if (col !== cur) { flush(); ctx.fillStyle = colorNames[col]; cur = col; ctx.beginPath(); open = true; }
    const qd = quads[q];
    const mxs = (sx[qd[0]] + sx[qd[1]] + sx[qd[2]] + sx[qd[3]]) / 4;
    const mys = (sy[qd[0]] + sy[qd[1]] + sy[qd[2]] + sy[qd[3]]) / 4;
    for (let i = 0; i < 4; i += 1) {
      const vi = qd[i];
      let x = sx[vi] - mxs;
      let y = sy[vi] - mys;
      const len = Math.hypot(x, y) || 1;
      x = sx[vi] + (x / len) * grow;
      y = sy[vi] + (y / len) * grow;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  flush();

  /* the soft fade at the bottom: the shoulders melt into the dark */
  if (!mini) {
    const top = Math.min(h - 2, cy + scale * 1.95);
    const g = ctx.createLinearGradient(0, top, 0, Math.min(h, cy + scale * 2.7));
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g;
    ctx.fillRect(0, top, w, h - top);
    ctx.restore();
  }

  if (arrow && !mini) drawArrow(ctx, cx, cy, scale, arrow, time, lw);

  if (time && !mini) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 5; i += 1) {
      const a = time * 0.9 + i * 1.257;
      const x = cx + Math.cos(a) * scale * (1.3 + 0.08 * Math.sin(time * 2 + i));
      const y = cy - scale * 0.1 + Math.sin(a) * scale * 1.35;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(time * 3 + i);
      ctx.beginPath(); ctx.arc(x, y, lw * 1.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawFeature(ctx, f, lw, mini) {
  const a = clamp(f.vis * 2.2, 0, 1);
  if (f.kind === 'iris') {
    const p = f.pts[0];
    ctx.globalAlpha = a;
    ctx.fillStyle = '#c6ff3d';
    ctx.beginPath(); ctx.arc(p.x, p.y, mini ? 1.3 : lw * 2.3, 0, Math.PI * 2); ctx.fill();
    if (!mini) { ctx.fillStyle = '#0f0b24'; ctx.beginPath(); ctx.arc(p.x, p.y, lw * 0.9, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    return;
  }
  const width = { brow: 2.6, lid: 1.5, lip: 1.4, mouth: 1.7, nostril: 1.2, ear: 1.3 }[f.kind] || 1.4;
  const color = { brow: '#bba0ff', lid: '#fbf7ff', lip: '#ff8fbf', mouth: '#fbf7ff', nostril: '#fbf7ff', ear: '#ff8fbf' }[f.kind] || '#fbf7ff';
  ctx.globalAlpha = a * (f.kind === 'nostril' ? 0.7 : 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = mini ? Math.max(1, width * 0.55) : lw * width;
  ctx.beginPath();
  f.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/* the turn to make: a neon arc over the head sweeping towards the side the nose goes, or up and down beside it for the chin */
function drawArrow(ctx, cx, cy, scale, arrow, time, lw) {
  const { yaw = 0, pitch = 0 } = arrow;
  const pts = [];
  if (Math.abs(yaw) > 12) {
    const dir = Math.sign(yaw);
    const sweep = clamp(Math.abs(yaw) / 90, 0.35, 1) * 80 * DEG;
    const ey = cy - scale * 1.28;
    const rx = scale * 1.05;
    const ry = scale * 0.26;
    for (let i = 0; i <= 24; i += 1) {
      const a = Math.PI / 2 - dir * sweep * (i / 24);
      pts.push([cx + Math.cos(a) * rx, ey + Math.sin(a) * ry]);
    }
  } else if (Math.abs(pitch) > 8) {
    const dir = Math.sign(pitch);
    const ex = cx + scale * 1.22;
    for (let i = 0; i <= 20; i += 1) {
      const a = (i / 20) * 70 * DEG * dir;
      pts.push([ex + scale * 0.12 * Math.cos(a * 1.4) - scale * 0.12, cy - scale * 0.05 - Math.sin(a) * scale * 0.75]);
    }
  } else return;
  const pulse = time ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(198,255,61,${0.28 * pulse})`;
  ctx.lineWidth = lw * 7;
  path(); ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#c6ff3d';
  ctx.lineWidth = lw * 2.4;
  if (time && ctx.setLineDash) { ctx.setLineDash([lw * 6, lw * 4]); ctx.lineDashOffset = -time * lw * 22; }
  path(); ctx.stroke();
  if (ctx.setLineDash) ctx.setLineDash([]);
  const [x1, y1] = pts[pts.length - 1];
  const [x0, y0] = pts[pts.length - 3];
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const s = lw * 7;
  ctx.fillStyle = '#c6ff3d';
  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(ang) * s, y1 + Math.sin(ang) * s);
  ctx.lineTo(x1 + Math.cos(ang + 2.4) * s, y1 + Math.sin(ang + 2.4) * s);
  ctx.lineTo(x1 + Math.cos(ang - 2.4) * s, y1 + Math.sin(ang - 2.4) * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function sizeCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  /* large heads draw at 1.5x at most: the fill count, not the pixel count, sets the cost, but big canvases still add up on phones */
  const dpr = Math.min(window.devicePixelRatio || 1, r.width * r.height > 160000 ? 1.5 : 2);
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, dpr };
}

export function drawMiniHead(canvas, pose) {
  const { w, h } = sizeCanvas(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx || w < 2) return;
  drawHead(ctx, w, h, pose, { mini: true });
}

/* a live guide: springs toward a target pose; modes: 'pose' (hold with a gentle sway), 'cycle' (walks through poses, with a scan band), 'party' (one spin).
   A slow device draws every other frame. */
export class HeadGuide {
  constructor(canvas, { reduced = false, poses = [], mini = false, lift = 0 } = {}) {
    this.canvas = canvas;
    this.mini = mini;
    this.lift = lift;
    this.ctx = canvas.getContext('2d');
    this.reduced = reduced;
    this.poses = poses;
    this.mode = 'pose';
    this.arrow = false;
    this.cur = { yaw: 0, pitch: 0, smile: 0, zoom: 1 };
    this.vel = { yaw: 0, pitch: 0, smile: 0, zoom: 0 };
    this.target = { ...this.cur };
    this.visible = true;
    this.raf = 0;
    this.t0 = performance.now();
    this.last = this.t0;
    this.cycleAt = 0;
    this.cycleI = 0;
    this.spin = 0;
    this.cost = 0;
    this.frame = 0;
    this.loop = this.loop.bind(this);
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver((entries) => {
        this.visible = entries.some((e) => e.isIntersecting);
        this.kick();
      });
      this.io.observe(canvas);
    }
    if ('ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => { this.size = null; this.kick(true); });
      this.ro.observe(canvas);
    }
    document.addEventListener('visibilitychange', () => this.kick());
    this.kick(true);
  }

  setPose(pose, mode = 'pose', { arrow = false } = {}) {
    this.mode = mode;
    this.arrow = arrow;
    if (pose) this.target = { ...pose };
    if (mode === 'party') this.spin = 360;
    if (this.reduced) { this.cur = { ...this.target }; this.spin = 0; }
    this.kick(true);
  }

  kick(force = false) {
    if (!this.ctx) return;
    if (this.reduced) { if (force || this.visible) this.draw(performance.now()); return; }
    if (!this.raf && this.visible && !document.hidden) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); }
  }

  loop(now) {
    this.raf = 0;
    if (!this.visible || document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.mode === 'cycle' && now > this.cycleAt) {
      this.cycleAt = now + 1500;
      this.target = { ...this.poses[this.cycleI % this.poses.length] };
      this.cycleI += 1;
    }
    for (const k of POSE_KEYS) {
      const a = 95 * (this.target[k] - this.cur[k]) - 11 * this.vel[k];
      this.vel[k] += a * dt;
      this.cur[k] += this.vel[k] * dt;
    }
    if (this.spin > 0) { this.spin = Math.max(0, this.spin - dt * 420); if (!this.spin && this.mode === 'party') this.mode = 'pose'; }
    this.frame += 1;
    /* a settled pose only sways, so it redraws at a third of the rate; a slow device halves the rate while moving */
    const moving = this.mode !== 'pose' || this.spin > 0 || POSE_KEYS.some((k) => Math.abs(this.vel[k]) > 0.6 || Math.abs(this.target[k] - this.cur[k]) > 0.4);
    const every = moving ? (this.cost < 10 ? 1 : this.cost < 20 ? 2 : 3) : 3;
    if (this.frame % every === 0) {
      const t0 = performance.now();
      this.draw(now);
      this.cost = this.cost * 0.8 + (performance.now() - t0) * 0.2;
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  draw(now) {
    if (!this.size) {
      this.size = sizeCanvas(this.canvas);
      const r = this.canvas.getBoundingClientRect();
      this.hi = r.width >= 420 && r.height >= 420;
    }
    const { w, h } = this.size;
    if (w < 4 || h < 4) return;
    const t = (now - this.t0) / 1000;
    const sway = this.reduced ? 0 : 1;
    const pose = {
      yaw: this.cur.yaw + this.spin + sway * Math.sin(t * 0.9) * 3,
      pitch: this.cur.pitch + sway * Math.sin(t * 0.7) * 2,
      smile: clamp(this.cur.smile, 0, 1),
      zoom: this.cur.zoom,
    };
    const scanY = this.mode === 'cycle' && !this.reduced ? Math.sin(t * 1.4) * 1.0 : null;
    const arrow = this.arrow && this.mode === 'pose' ? this.target : null;
    drawHead(this.ctx, w, h, pose, { scanY: this.mini ? null : scanY, time: this.reduced || this.mini ? 0 : t, arrow: this.mini ? null : arrow, mini: this.mini, lift: this.lift, hi: this.hi });
  }
}
