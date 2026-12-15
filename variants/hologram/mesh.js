// Holographic face-scan head for the hologram casting page: a sculpted procedural head (profile-driven slices, ears, neck), and a Canvas 2D renderer with rim light, silhouette, turn cue and scan coverage
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const g = (v, s) => Math.exp(-(v / s) * (v / s));

/* ---------- shape: horizontal slices whose half-width W, front depth F and back depth B follow a human profile ---------- */
// X right, Y up, Z toward the viewer; eyes at y 0.1, nose tip -0.15, mouth -0.45, chin -0.78, neck to -1.42
const CROWN = 1.12;
const DOME = 0.42;
const BASE = -1.42;
const KEYS = [
  // y, W, F, B, front superellipse exponent
  [0.42, 0.71, 0.74, 0.86, 2.3],
  [0.25, 0.70, 0.73, 0.86, 2.4],
  [0.10, 0.68, 0.69, 0.83, 2.6],
  [-0.05, 0.67, 0.67, 0.78, 2.6],
  [-0.25, 0.63, 0.645, 0.66, 2.4],
  [-0.45, 0.555, 0.615, 0.5, 2.1],
  [-0.62, 0.47, 0.575, 0.44, 1.85],
  [-0.74, 0.39, 0.545, 0.42, 1.65],
  [-0.8, 0.36, 0.49, 0.42, 1.7],
  [-0.85, 0.345, 0.34, 0.42, 1.9],
  [-0.9, 0.335, 0.25, 0.425, 2],
  [-1.05, 0.33, 0.22, 0.43, 2],
  [BASE, 0.36, 0.25, 0.45, 2],
];
const SLOPES = KEYS.map((k, i) => {
  const a = KEYS[Math.max(0, i - 1)]; const b = KEYS[Math.min(KEYS.length - 1, i + 1)];
  return [1, 2, 3, 4].map((c) => (i === 0 ? 0 : (b[c] - a[c]) / (b[0] - a[0])));
});

function slice(y) {
  if (y >= DOME) {
    const t = clamp((y - DOME) / (CROWN - DOME), 0, 1);
    const s = (1 - t ** 2.2) ** (1 / 2.2);
    return [0.71 * s, 0.74 * s, 0.86 * s, 2.3];
  }
  let i = 0;
  while (i < KEYS.length - 2 && y < KEYS[i + 1][0]) i += 1;
  const a = KEYS[i]; const b = KEYS[i + 1];
  const h = b[0] - a[0];
  const t = clamp((y - a[0]) / h, 0, 1);
  const t2 = t * t; const t3 = t2 * t;
  const out = [0, 0, 0, 0];
  for (let c = 1; c <= 4; c += 1) {
    out[c - 1] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * SLOPES[i][c - 1] + (-2 * t3 + 3 * t2) * b[c] + (t3 - t2) * h * SLOPES[i + 1][c - 1];
  }
  return out;
}

// nose: rises from the bridge to a rounded tip, then tucks under to the lip
function noseLift(y) {
  if (y > 0.17 || y < -0.25) return 0;
  if (y >= -0.15) return 0.27 * ((0.17 - y) / 0.32) ** 1.15;
  const q = (y + 0.25) / 0.1;
  return 0.27 * Math.sqrt(Math.max(0, 1 - (1 - q) * (1 - q)));
}

/* front relief along the centre of the face; ph is the angle around the head (0 faces the viewer) */
function relief(y, ph) {
  const a = Math.abs(ph);
  let d = 0;
  d += 0.045 * g(y - 0.27, 0.06) * g(ph, 0.9); // brow ridge
  d -= 0.022 * g(y - 0.175, 0.04) * g(ph, 0.3); // nasion
  d += noseLift(y) * g(ph, 0.1 + 0.11 * clamp((0.17 - y) / 0.36, 0, 1));
  d += 0.06 * g(y + 0.19, 0.045) * g(a - 0.19, 0.08); // nostril wings
  d += 0.045 * g(y + 0.34, 0.06) * g(ph, 0.42); // philtrum
  d += 0.055 * g(y + 0.41, 0.032) * g(ph, 0.42); // upper lip
  d -= 0.02 * g(y + 0.45, 0.012) * g(ph, 0.4); // mouth line
  d += 0.05 * g(y + 0.49, 0.034) * g(ph, 0.38); // lower lip
  d -= 0.03 * g(y + 0.57, 0.035) * g(ph, 0.42); // crease under the lip
  d += 0.07 * g(y + 0.7, 0.07) * g(ph, 0.45); // chin
  d -= 0.07 * g(y - 0.105, 0.07) * g(a - 0.38, 0.17); // eye sockets
  d += 0.03 * g(y + 0.03, 0.08) * g(a - 0.62, 0.2); // cheeks
  return d;
}

export function surface(y, ph, out = [0, 0, 0]) {
  const [W, F, B, nf] = slice(y);
  const s = Math.sin(ph); const c = Math.cos(ph);
  const a = Math.abs(ph);
  let x;
  let z;
  if (c >= 0) {
    const e = 2 / nf;
    x = W * Math.sign(s) * Math.abs(s) ** e;
    z = (F + relief(y, ph)) * c ** e;
  } else {
    const e = 2 / 2.1;
    x = W * Math.sign(s) * Math.abs(s) ** e;
    z = -B * (-c) ** e;
  }
  x *= 1 + 0.035 * g(y + 0.02, 0.1) * g(a - 1.05, 0.35) + 0.05 * g(y + 0.5, 0.09) * g(a - 1.5, 0.45);
  out[0] = x; out[1] = y; out[2] = z;
  return out;
}

export function normalAt(y, ph, out = [0, 0, 0]) {
  const h = 0.004;
  const a = surface(y + h, ph); const b = surface(y - h, ph);
  const c = surface(y, ph + h); const d = surface(y, ph - h);
  const ty = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const tp = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
  let nx = tp[1] * ty[2] - tp[2] * ty[1];
  let ny = tp[2] * ty[0] - tp[0] * ty[2];
  let nz = tp[0] * ty[1] - tp[1] * ty[0];
  const p = surface(y, ph);
  if (nx * p[0] + nz * (p[2] + 0.05) < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const l = Math.hypot(nx, ny, nz) || 1;
  out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
  return out;
}

// rows sit at equal steps along the profile outline, so the nose, lips and under-jaw get as many rows as the dome
function rowYs(rows) {
  const N = 1400; const top = CROWN - 0.012;
  const ys = new Float64Array(N + 1); const cum = new Float64Array(N + 1);
  let pf = surface(top, 0); let pb = surface(top, Math.PI); let pw = slice(top)[0];
  ys[0] = top;
  for (let i = 1; i <= N; i += 1) {
    const y = top - ((top - BASE) * i) / N;
    const f = surface(y, 0); const b = surface(y, Math.PI); const w = slice(y)[0];
    const dy = ys[i - 1] - y;
    cum[i] = cum[i - 1] + Math.hypot(dy, f[2] - pf[2]) + 0.6 * Math.hypot(dy, b[2] - pb[2]) + 0.5 * Math.abs(w - pw);
    ys[i] = y; pf = f; pb = b; pw = w;
  }
  const out = []; let k = 0;
  for (let r = 0; r < rows; r += 1) {
    const target = (cum[N] * r) / (rows - 1);
    while (k < N && cum[k + 1] < target) k += 1;
    const span = cum[k + 1] - cum[k] || 1;
    out.push(ys[k] + (ys[Math.min(N, k + 1)] - ys[k]) * clamp((target - cum[k]) / span, 0, 1));
  }
  return out;
}

// columns bunch toward the face (k > 0) so the features get more lines than the back of the head
const colPhi = (j, cols) => { const v = -1 + (2 * j) / cols; return Math.PI * (v - (0.33 * Math.sin(Math.PI * v)) / Math.PI); };

export function buildHead({ rows = 46, cols = 44 } = {}) {
  const n = rows * cols;
  const verts = new Float32Array(n * 3);
  const norms = new Float32Array(n * 3);
  const yphi = new Float32Array(n * 2);
  const ys = rowYs(rows);
  const p = [0, 0, 0]; const q = [0, 0, 0];
  let k = 0;
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols; j += 1) {
      const ph = colPhi(j, cols);
      surface(ys[i], ph, p); normalAt(ys[i], ph, q);
      verts[k * 3] = p[0]; verts[k * 3 + 1] = p[1]; verts[k * 3 + 2] = p[2];
      norms[k * 3] = q[0]; norms[k * 3 + 1] = q[1]; norms[k * 3 + 2] = q[2];
      yphi[k * 2] = ys[i]; yphi[k * 2 + 1] = ph;
      k += 1;
    }
  }
  return { rows, cols, verts, norms, yphi };
}

/* ---------- features: polylines lifted onto the surface, each point carries its normal for visibility ---------- */
const lift = (y, ph, off = 0.012) => {
  const p = surface(y, ph); const n = normalAt(y, ph);
  return [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off, n[0], n[1], n[2]];
};

export function buildFeatures(smile = 0) {
  const lines = [];
  const N = 10;
  for (const sg of [-1, 1]) {
    const up = []; const lo = []; const crease = []; const brow = [];
    for (let s = 0; s <= N; s += 1) {
      const u = s / N;
      const ph = sg * (0.235 + 0.29 * u);
      const arc = Math.sin(Math.PI * u);
      up.push(lift(0.1 + (0.034 - smile * 0.01) * arc + 0.012 * u, ph));
      lo.push(lift(0.1 - (0.02 - smile * 0.006) * arc + 0.012 * u + smile * 0.008, ph));
      crease.push(lift(0.142 + 0.03 * arc + 0.01 * u, sg * (0.25 + 0.27 * u)));
      brow.push(lift(0.235 + 0.045 * Math.sin(Math.PI * u ** 0.8) - 0.012 * u + smile * 0.01, sg * (0.16 + 0.52 * u)));
    }
    lines.push({ kind: 'eye', pts: up }, { kind: 'eye', pts: lo }, { kind: 'soft', pts: crease }, { kind: 'brow', pts: brow });
    lines.push({ kind: 'iris', pts: [lift(0.112, sg * 0.38, 0.02)] });
    lines.push({ kind: 'nose', pts: [[-0.1, 0.125], [-0.145, 0.19], [-0.185, 0.218], [-0.212, 0.19]].map(([y, a]) => lift(y, sg * a)) });
    lines.push({ kind: 'soft', pts: [[-0.222, 0.05], [-0.228, 0.1]].map(([y, a]) => lift(y, sg * a, 0.006)) });
    if (smile > 0.05) {
      lines.push({ kind: 'fold', alpha: smile, pts: [[-0.17, 0.29], [-0.27, 0.34], [-0.37, 0.39], [-0.46, 0.41]].map(([y, a]) => lift(y, sg * a)) });
    }
  }
  const ridge = [];
  for (let s = 0; s <= 14; s += 1) ridge.push(lift(0.16 - (0.38 * s) / 14, 0, 0.008));
  lines.push({ kind: 'soft', pts: ridge });
  const upper = []; const mouth = []; const lower = [];
  for (let s = 0; s <= 16; s += 1) {
    const u = (s / 16) * 2 - 1;
    const w = 0.29 + smile * 0.04;
    upper.push(lift(-0.408 + 0.012 * (g(u - 0.16, 0.12) + g(u + 0.16, 0.12)) - 0.032 * u * u + smile * 0.03 * u * u, u * w));
    mouth.push(lift(-0.448 + smile * 0.055 * u * u - 0.006 * (1 - u * u), u * w));
    lower.push(lift(-0.452 - (0.052 - smile * 0.01) * (1 - u * u) ** 0.8 + smile * 0.04 * u * u, u * w * 0.86));
  }
  lines.push({ kind: 'lip', pts: upper }, { kind: 'lip', pts: mouth }, { kind: 'lip', pts: lower });
  const hl = [[0.16, -1.36], [0.36, -1.31], [0.53, -1.15], [0.57, -0.95], [0.63, -0.62], [0.665, -0.3], [0.675, 0]];
  lines.push({ kind: 'hairline', pts: [...hl, ...hl.slice(0, -1).reverse().map(([y, a]) => [y, -a])].map(([y, a]) => lift(y, a, 0.01)) });
  return lines;
}

/* ears: outer rim, inner fold and the tragus, standing off the side of the head */
export function buildEars() {
  const rim = [[0.0, 0.16], [-0.06, 0.215], [-0.14, 0.205], [-0.2, 0.14], [-0.225, 0.04], [-0.205, -0.07], [-0.155, -0.15], [-0.11, -0.215], [-0.055, -0.225], [-0.025, -0.175]];
  const fold = [[-0.045, 0.12], [-0.11, 0.135], [-0.155, 0.06], [-0.14, -0.05], [-0.095, -0.11]];
  const tragus = [[0.0, 0.0], [-0.03, 0.03], [-0.04, -0.035], [-0.015, -0.07]];
  const out = [];
  const nl = Math.hypot(0.94, 0.34);
  for (const side of [-1, 1]) {
    const make = (list, stand) => list.map(([z, y]) => {
      const w = slice(y)[0] * 0.985;
      return [side * (w + 0.015 + stand * Math.max(0, -z - 0.02)), y, z - 0.06, (side * 0.94) / nl, 0, 0.34 / nl];
    });
    out.push({ side, kind: 'ear', pts: make(rim, 0.38) }, { side, kind: 'ear', pts: make(fold, 0.22) }, { side, kind: 'ear', pts: make(tragus, 0.05) });
  }
  return out;
}

/* shoulders for the "до плечей" angle: chest lines across the front and arcs over each shoulder */
export function buildBody() {
  const torso = [];
  const line = (u) => { const a = Math.abs(u); const t = clamp((a - 0.18) / 0.62, 0, 1); return -1.2 - 0.26 * t * t * (3 - 2 * t) - (a > 0.86 ? (a - 0.86) * 2.6 : 0); };
  const front = (u) => 0.34 * Math.sqrt(Math.max(0, 1 - u * u * 0.8)) - 0.1;
  for (let b = 0; b <= 4; b += 1) {
    const row = [];
    for (let a = 0; a <= 28; a += 1) { const u = (a / 28) * 2 - 1; row.push([u * 1.85, line(u) - 0.06 - b * 0.17, front(u) - 0.02 * b]); }
    torso.push(row);
  }
  for (let a = 1; a < 28; a += 3) {
    const u = (a / 28) * 2 - 1; const x = u * 1.85; const y0 = line(u);
    const arc = [];
    for (let k = 0; k <= 8; k += 1) { const th = (k / 8) * Math.PI; arc.push([x, y0 + 0.05 * Math.sin(th) - 0.06, -0.12 - Math.cos(th) * (front(u) + 0.12) * 0.95]); }
    arc.push([x, y0 - 0.74, front(u) - 0.08]);
    torso.push(arc);
  }
  return { torso };
}

/* ---------- pose and projection ---------- */
function rotator(pose) {
  const cy = Math.cos(pose.yaw || 0); const sy = Math.sin(pose.yaw || 0);
  const cp = Math.cos(pose.pitch || 0); const sp = Math.sin(pose.pitch || 0);
  const cr = Math.cos(pose.roll || 0); const sr = Math.sin(pose.roll || 0);
  return (x, y, z, out) => {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    out[0] = x1 * cr - y2 * sr;
    out[1] = x1 * sr + y2 * cr;
    out[2] = z2;
    return out;
  };
}

const D = 4.2;
const viewFor = (w, h, scale = 0.34) => { const s = Math.min(w, h) * scale; return { cx: w / 2, cy: h / 2 - 0.12 * s, scale: s }; };

export function projectHead(head, pose, view) {
  const n = head.rows * head.cols;
  const sx = new Float32Array(n); const sy = new Float32Array(n); const sz = new Float32Array(n);
  const rot = rotator(pose); const tmp = [0, 0, 0];
  const scale = view.scale * (pose.zoom || 1);
  const lift2 = (pose.shoulders || 0) * 0.55;
  for (let i = 0; i < n; i += 1) {
    rot(head.verts[i * 3], head.verts[i * 3 + 1], head.verts[i * 3 + 2], tmp);
    const s = (scale * D) / (D - tmp[2]);
    sx[i] = view.cx + tmp[0] * s; sy[i] = view.cy - (tmp[1] + lift2) * s; sz[i] = tmp[2];
  }
  return { sx, sy, sz };
}

/* which vertices a set of photo poses has seen: the surface faces that camera within about 55 degrees */
export function coverageFor(head, poses) {
  const n = head.rows * head.cols;
  const out = new Float32Array(n);
  for (const pose of poses) {
    // camera direction in model space: rotate the view axis (0,0,1) back through the pose
    const cy = Math.cos(pose.yaw || 0); const sy = Math.sin(pose.yaw || 0);
    const cp = Math.cos(pose.pitch || 0); const sp = Math.sin(pose.pitch || 0);
    const vx = -sy * cp; const vy = sp; const vz = cy * cp;
    for (let i = 0; i < n; i += 1) {
      const d = head.norms[i * 3] * vx + head.norms[i * 3 + 1] * vy + head.norms[i * 3 + 2] * vz;
      if (d > 0.58 && head.verts[i * 3 + 1] > -1.0) out[i] = 1;
    }
  }
  return out;
}

const HOLO = ['#7cf6ff', '#8ab8ff', '#b99dff', '#ff9bd6', '#ffd0a8', '#9dffd0'];
const LEVELS = [0.07, 0.15, 0.26, 0.4, 0.58, 0.8];
const LIGHT = (() => { const l = Math.hypot(-0.45, 0.6, 0.66); return [-0.45 / l, 0.6 / l, 0.66 / l]; })();

export const EYE_TINT = { brown: '#c98a55', hazel: '#d6b467', green: '#6fe08a', blue: '#74c2ff', gray: '#c3cfdd', other: '#ff9bd6' };
export const HAIR_TINT = { black: '#8f97c4', dark_brown: '#c08a62', light_brown: '#dcb282', blonde: '#ffe08a', red: '#ff8a55', gray: '#e6e9f2', other: '#c79bff' };

/* Canvas renderer. Modes: hero (particles assemble, sways), stage (follows a pose), mini (one static frame). */
export class HoloHead {
  constructor(canvas, { mode = 'stage', reduced = false, pose = {}, lineScale = 1, cue = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = mode;
    this.reduced = reduced;
    this.lineScale = lineScale;
    this.cue = cue;
    this.head = buildHead(mode === 'mini' ? { rows: 30, cols: 28 } : {});
    this.n = this.head.rows * this.head.cols;
    this.sx = new Float32Array(this.n); this.sy = new Float32Array(this.n); this.sz = new Float32Array(this.n);
    this.nz = new Float32Array(this.n); this.lit = new Float32Array(this.n); this.hue = new Uint8Array(this.n);
    this.hair = new Uint8Array(this.n);
    this.cover = new Float32Array(this.n); this.coverShown = new Float32Array(this.n);
    this.ears = buildEars();
    this.body = buildBody();
    this.features = buildFeatures(0);
    this.smileNow = 0;
    this.target = { yaw: 0, pitch: 0, roll: 0, smile: 0, zoom: 1, shoulders: 0, ...pose };
    this.cur = { ...this.target };
    this.sway = mode !== 'mini';
    this.tint = { eye: null, hair: null };
    this.t0 = performance.now();
    this.last = this.t0;
    this.sweepAt = this.t0;
    this.running = false;
    this.visible = true;
    this.frameGap = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 30 : 15;
    this.lastDraw = 0;
    this.markHair();
    this.assemble = mode === 'hero' && !reduced ? this.makeScatter() : null;
    this.size();
    if (typeof ResizeObserver === 'function' && mode !== 'mini') {
      this.ro = new ResizeObserver(() => { this.size(); if (!this.running) this.draw(performance.now()); });
      this.ro.observe(canvas);
    }
    if (typeof IntersectionObserver === 'function' && mode !== 'mini') {
      this.io = new IntersectionObserver((entries) => {
        this.visible = entries[entries.length - 1].isIntersecting;
        this.kick();
      });
      this.io.observe(canvas);
    }
  }

  markHair() {
    const { yphi } = this.head;
    for (let i = 0; i < this.n; i += 1) {
      const y = yphi[i * 2]; const a = Math.abs(yphi[i * 2 + 1]);
      const line = a < 0.95 ? 0.675 - 0.1 * (a / 0.95) ** 2 : 0.57 - (a - 0.95) * 0.9;
      this.hair[i] = (y > line && a < 1.4) || (a >= 1.4 && y > -0.22 + Math.max(0, 1.75 - a) * 0.9) ? 1 : 0;
    }
  }

  makeScatter() {
    const s = new Float32Array(this.n * 3);
    for (let i = 0; i < this.n; i += 1) {
      const a = Math.random() * TAU; const b = Math.acos(Math.random() * 2 - 1); const r = 1.6 + Math.random() * 1.6;
      s[i * 3] = Math.sin(b) * Math.cos(a) * r; s[i * 3 + 1] = Math.cos(b) * r; s[i * 3 + 2] = Math.sin(b) * Math.sin(a) * r;
    }
    return { from: s, verts: new Float32Array(this.head.verts), start: performance.now() + 150, dur: 1800 };
  }

  size() {
    // layout size, not the transformed box (the card back is drawn while rotated in 3D)
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, this.canvas.clientWidth || r.width); this.h = Math.max(1, this.canvas.clientHeight || r.height);
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* from: a pose to start the turn from (the guide turns from the front each time a new angle is shown) */
  setPose(p, { sweep = true, from = null } = {}) {
    Object.assign(this.target, p);
    if (sweep) this.sweepAt = performance.now();
    if (from && !this.reduced && this.running) Object.assign(this.cur, from);
    if (this.reduced || !this.running) { Object.assign(this.cur, this.target); this.smileNow = this.target.smile || 0; this.features = buildFeatures(this.smileNow); }
    this.kick();
  }

  setTint(t) { Object.assign(this.tint, t); this.kick(); }
  setSway(on) { this.sway = on; this.kick(); }
  setCue(on) { this.cue = on; this.kick(); }

  setCoverage(poses) {
    this.cover = coverageFor(this.head, poses);
    if (this.reduced || !this.running) this.coverShown.set(this.cover);
    this.kick();
  }

  kick() {
    if (this.mode === 'mini') { this.draw(performance.now()); return; }
    const want = this.visible && !document.hidden && !this.reduced;
    if (want && !this.running) {
      this.running = true;
      this.last = performance.now();
      const loop = (now) => {
        if (!this.running) return;
        if (now - this.lastDraw >= this.frameGap) { this.step(now); this.draw(now); this.lastDraw = now; }
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    } else if (!want) {
      this.running = false;
      if (this.raf) cancelAnimationFrame(this.raf);
      this.draw(performance.now());
    }
  }

  step(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const k = 1 - Math.exp(-dt * 4.2);
    for (const key of ['yaw', 'pitch', 'roll', 'zoom', 'shoulders']) this.cur[key] += (this.target[key] - this.cur[key]) * k;
    const sm = this.smileNow + ((this.target.smile || 0) - this.smileNow) * k;
    if (Math.abs(sm - this.smileNow) > 0.002) { this.smileNow = sm; this.features = buildFeatures(sm); }
    const kc = 1 - Math.exp(-dt * 2.6);
    for (let i = 0; i < this.n; i += 1) this.coverShown[i] += (this.cover[i] - this.coverShown[i]) * kc;
  }

  draw(now) {
    const { ctx, w, h } = this;
    const t = (now - this.t0) / 1000;
    ctx.clearRect(0, 0, w, h);
    const pose = { ...this.cur };
    if (this.sway && !this.reduced) {
      pose.yaw += Math.sin(t * 0.55) * (this.mode === 'hero' ? 0.5 : 0.06);
      pose.pitch += Math.sin(t * 0.8) * 0.03;
    }
    const view = viewFor(w, h);
    const { rows, cols, norms } = this.head;
    let verts = this.head.verts;
    let pA = 1;
    if (this.assemble) {
      const a = this.assemble;
      const p = clamp((now - a.start) / a.dur, 0, 1);
      pA = p;
      if (p >= 1) this.assemble = null;
      else {
        const base = this.head.verts;
        for (let i = 0; i < this.n; i += 1) {
          const local = clamp(p * 1.6 - (1 - (base[i * 3 + 1] + 1.4) / 2.6) * 0.6, 0, 1);
          const e = 1 - (1 - local) ** 3;
          for (let c = 0; c < 3; c += 1) a.verts[i * 3 + c] = a.from[i * 3 + c] + (base[i * 3 + c] - a.from[i * 3 + c]) * e;
        }
        verts = a.verts;
      }
    }

    // project vertices and rotate normals; track each row's leftmost and rightmost point for the silhouette
    const rot = rotator(pose);
    const tmp = [0, 0, 0];
    const scale = view.scale * (pose.zoom || 1);
    const lift2 = (pose.shoulders || 0) * 0.55;
    const shift = this.reduced ? 0 : t * 0.05;
    const L = [], R = [];
    for (let r = 0; r < rows; r += 1) {
      let li = -1; let ri = -1;
      for (let c = 0; c < cols; c += 1) {
        const i = r * cols + c;
        rot(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2], tmp);
        const s = (scale * D) / (D - tmp[2]);
        this.sx[i] = view.cx + tmp[0] * s; this.sy[i] = view.cy - (tmp[1] + lift2) * s; this.sz[i] = tmp[2];
        rot(norms[i * 3], norms[i * 3 + 1], norms[i * 3 + 2], tmp);
        this.nz[i] = tmp[2];
        this.lit[i] = Math.max(0, tmp[0] * LIGHT[0] + tmp[1] * LIGHT[1] + tmp[2] * LIGHT[2]);
        const hv = tmp[0] * 0.55 + tmp[1] * 0.45 + 0.5 + shift;
        this.hue[i] = ((Math.floor(hv * 6) % 6) + 6) % 6;
        if (li < 0 || this.sx[i] < this.sx[li]) li = i;
        if (ri < 0 || this.sx[i] > this.sx[ri]) ri = i;
      }
      L.push(li); R.push(ri);
    }
    const fadeTop = -0.98 - (pose.shoulders || 0) * 0.3;
    const fade = (i) => { const y = this.head.yphi[i * 2]; return y > fadeTop ? 1 : clamp(1 - (fadeTop - y) / 0.4, 0, 1); };

    // soft core glow
    const glow = ctx.createRadialGradient(view.cx, view.cy, 0, view.cx, view.cy, scale * 1.6);
    glow.addColorStop(0, 'rgba(120, 140, 255, 0.18)');
    glow.addColorStop(1, 'rgba(120, 140, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const sweepP = this.reduced ? -1 : ((now - this.sweepAt) / 1400);
    const loopScan = this.mode !== 'mini' && !this.reduced ? ((t * 0.3) % 1) : -1;
    const scanY = sweepP >= 0 && sweepP < 1 ? view.cy - scale * 1.3 + sweepP * scale * 3 : (loopScan >= 0 ? view.cy - scale * 1.4 + loopScan * scale * 3.1 : -9999);
    const hotBand = scale * 0.07;

    // bucket every mesh edge by colour and brightness: rim light + key light, back faces faint
    const paths = [];
    const pathFor = (key) => paths[key] || (paths[key] = new Path2D());
    const hairOn = !!this.tint.hair;
    const seg = (a, b) => {
      const f = (this.nz[a] + this.nz[b]) / 2;
      const fd = Math.min(fade(a), fade(b));
      if (fd <= 0.02) return;
      let key;
      if (f < -0.06) key = 90;
      else {
        const rim = (1 - clamp(f, 0, 1)) ** 2.4;
        const lit = (this.lit[a] + this.lit[b]) / 2;
        const cov = (this.coverShown[a] + this.coverShown[b]) / 2;
        let I = (0.14 + 0.6 * rim + 0.34 * lit + 0.28 * cov) * fd * (0.3 + 0.7 * pA);
        const lvl = Math.min(5, Math.floor(clamp(I, 0, 0.999) * 6));
        const my = (this.sy[a] + this.sy[b]) / 2;
        if (Math.abs(my - scanY) < hotBand && f > 0.1) key = 95;
        else if (cov > 0.5) key = 70 + lvl;
        else if (hairOn && this.hair[a] && this.hair[b]) key = 60 + lvl;
        else key = this.hue[a] * 8 + lvl;
      }
      const p = pathFor(key);
      p.moveTo(this.sx[a], this.sy[a]);
      p.lineTo(this.sx[b], this.sy[b]);
    };
    for (let i = 0; i < rows; i += 1) {
      for (let j = 0; j < cols; j += 1) {
        const a = i * cols + j;
        seg(a, i * cols + ((j + 1) % cols));
        if (i + 1 < rows) seg(a, (i + 1) * cols + j);
      }
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const lw = Math.max(0.6, scale / 165) * this.lineScale;
    ctx.lineWidth = lw;
    // back faces first, then a translucent body that dims them, then the front
    if (paths[90]) { ctx.globalAlpha = 0.07 * pA; ctx.strokeStyle = '#8ab8ff'; ctx.stroke(paths[90]); }

    const sil = new Path2D();
    let cut = rows - 1;
    while (cut > 0 && this.head.yphi[L[cut] * 2] < fadeTop - 0.2) cut -= 1;
    if (pA > 0.6) {
      for (let r = 0; r <= cut; r += 1) (r ? sil.lineTo(this.sx[L[r]], this.sy[L[r]]) : sil.moveTo(this.sx[L[r]], this.sy[L[r]]));
      for (let r = cut; r >= 0; r -= 1) sil.lineTo(this.sx[R[r]], this.sy[R[r]]);
      sil.closePath();
      const body = ctx.createLinearGradient(0, view.cy - scale * 1.2, 0, view.cy + scale * 1.3);
      body.addColorStop(0, 'rgba(34, 46, 120, 0.5)');
      body.addColorStop(0.6, 'rgba(14, 20, 58, 0.62)');
      body.addColorStop(1, 'rgba(10, 14, 40, 0)');
      ctx.globalAlpha = clamp((pA - 0.6) / 0.4, 0, 1);
      ctx.fillStyle = body;
      ctx.fill(sil);
    }

    const hairCol = hairOn ? HAIR_TINT[this.tint.hair] : null;
    for (let key = 0; key < 80; key += 1) {
      const p = paths[key];
      if (!p) continue;
      const lvl = key >= 70 ? key - 70 : key >= 60 ? key - 60 : key % 8;
      ctx.globalAlpha = LEVELS[lvl];
      ctx.strokeStyle = key >= 70 ? '#b6ffe0' : key >= 60 ? hairCol : HOLO[Math.floor(key / 8)];
      ctx.stroke(p);
    }
    if (paths[95]) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#eafcff';
      ctx.lineWidth = lw * 1.2;
      ctx.stroke(paths[95]);
      ctx.lineWidth = lw;
    }

    // vertex sparks along the lit side
    const dots = new Path2D();
    const ds = Math.max(1, lw * 1.5);
    for (let i = 0; i < this.n; i += 3) {
      if (this.nz[i] > 0.3 && this.lit[i] > 0.55 && fade(i) > 0.5) dots.rect(this.sx[i] - ds / 2, this.sy[i] - ds / 2, ds, ds);
    }
    ctx.globalAlpha = 0.5 * pA;
    ctx.fillStyle = '#e8f6ff';
    ctx.fill(dots);

    if (pA > 0.85) {
      const vis = clamp((pA - 0.85) / 0.15, 0, 1);
      const proj = (p) => {
        rot(p[0], p[1], p[2], tmp);
        const s = (scale * D) / (D - tmp[2]);
        const x = view.cx + tmp[0] * s; const y = view.cy - (tmp[1] + lift2) * s;
        let nzz = 1;
        if (p.length > 3) { rot(p[3], p[4], p[5], tmp); nzz = tmp[2]; }
        return [x, y, nzz];
      };
      // silhouette outline: a foil gradient from crown to neck
      if (cut > 2) {
        const top = Math.min(...L.slice(0, cut + 1).map((i) => this.sy[i]));
        const ol = ctx.createLinearGradient(0, top, 0, view.cy + scale * 1.2);
        ol.addColorStop(0, '#bff9ff'); ol.addColorStop(0.45, '#d9ccff'); ol.addColorStop(0.8, '#ffc4e6'); ol.addColorStop(1, 'rgba(255, 196, 230, 0)');
        ctx.strokeStyle = ol;
        for (const [wide, alpha] of [[4.5, 0.12], [1.5, 0.9]]) {
          ctx.lineWidth = lw * wide;
          ctx.globalAlpha = alpha * vis;
          for (const chain of [L, R]) {
            ctx.beginPath();
            for (let r = 0; r <= cut; r += 1) (r ? ctx.lineTo(this.sx[chain[r]], this.sy[chain[r]]) : ctx.moveTo(this.sx[chain[r]], this.sy[chain[r]]));
            ctx.stroke();
          }
        }
      }
      // features and ears, each only while its surface faces the viewer
      const hair = hairOn ? HAIR_TINT[this.tint.hair] : '#c8b6ff';
      for (const f of [...this.features, ...this.ears]) {
        if (f.kind === 'iris') {
          const [x, y, z] = proj(f.pts[0]);
          if (z < 0.2) continue;
          const r = scale * 0.032;
          ctx.globalAlpha = clamp((z - 0.2) * 2.5, 0, 1) * vis;
          ctx.fillStyle = this.tint.eye ? EYE_TINT[this.tint.eye] : '#9ff3ff';
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.32, 0, TAU); ctx.fill();
          continue;
        }
        const pts = f.pts.map(proj);
        const look = pts.reduce((s, p) => s + p[2], 0) / pts.length;
        const lo = f.kind === 'ear' ? -0.1 : 0.12;
        if (look < lo) continue;
        const base = { eye: 0.95, brow: 0.9, lip: 0.92, nose: 0.85, soft: 0.38, fold: 0.6 * (f.alpha || 0), hairline: 0.55, ear: 0.8 }[f.kind] ?? 0.8;
        ctx.globalAlpha = clamp((look - lo) * 2.2, 0, 1) * base * vis;
        ctx.strokeStyle = f.kind === 'hairline' ? hair : f.kind === 'ear' ? '#dff3ff' : '#f4fbff';
        ctx.lineWidth = lw * (f.kind === 'brow' ? 2.1 : f.kind === 'soft' ? 1.1 : 1.5);
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      ctx.lineWidth = lw;
      if ((pose.shoulders || 0) > 0.02) {
        ctx.globalAlpha = 0.6 * pose.shoulders;
        ctx.strokeStyle = '#b99dff';
        const body = new Path2D();
        for (const line of this.body.torso) line.map(proj).forEach(([x, y], i) => (i ? body.lineTo(x, y) : body.moveTo(x, y)));
        ctx.stroke(body);
      }
    }

    // scan band
    if (scanY > -9000) {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-atop';
      const band = ctx.createLinearGradient(0, scanY - hotBand * 3, 0, scanY + hotBand * 3);
      band.addColorStop(0, 'rgba(124, 246, 255, 0)');
      band.addColorStop(0.5, 'rgba(255, 255, 255, 0.85)');
      band.addColorStop(1, 'rgba(124, 246, 255, 0)');
      ctx.fillStyle = band;
      ctx.fillRect(view.cx - scale * 1.4, scanY - hotBand * 3, scale * 2.8, hotBand * 6);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.cue) this.drawCue(view, t);
    ctx.globalAlpha = 1;
  }

  /* turn cue: a curved arrow from the front toward the side the guide is turning to (screen side, as in a mirror) */
  drawCue(view, t) {
    const { ctx } = this;
    const p = this.target;
    const yaw = p.yaw || 0; const pitch = p.pitch || 0;
    if (Math.abs(yaw) < 0.2 && Math.abs(pitch) < 0.2) return;
    const s = view.scale * (p.zoom || 1);
    const lw = Math.max(1.4, s / 70) * (this.mode === 'mini' ? 1.15 : 1);
    const moving = !this.reduced && this.mode !== 'mini';
    const pts = [];
    if (Math.abs(yaw) >= 0.2) {
      const dir = Math.sign(yaw);
      const span = Math.abs(yaw) > 1 ? 1.45 : 0.85;
      const cy = view.cy + s * 0.86; const rx = s * 0.95; const ry = s * 0.24;
      for (let k = 0; k <= 24; k += 1) { const a = Math.PI / 2 - dir * span * (k / 24); pts.push([view.cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
    } else {
      const up = pitch < 0;
      const cx = view.cx + s * 1.0; const rx = s * 0.22; const ry = s * 0.62;
      for (let k = 0; k <= 20; k += 1) { const a = (up ? 1 : -1) * (k / 20) * 1.25; pts.push([cx + rx * Math.cos(a) - rx, view.cy + s * 0.1 - ry * Math.sin(a)]); }
    }
    const [ex, ey] = pts[pts.length - 1]; const [px, py] = pts[pts.length - 3];
    const ang = Math.atan2(ey - py, ex - px);
    const grad = ctx.createLinearGradient(pts[0][0], pts[0][1], ex, ey);
    grad.addColorStop(0, 'rgba(124, 246, 255, 0)');
    grad.addColorStop(1, 'rgba(190, 250, 255, 1)');
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = grad;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    if (moving) { ctx.setLineDash([lw * 3, lw * 2.4]); ctx.lineDashOffset = -t * lw * 12; }
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);
    const hs = lw * 3.6;
    ctx.fillStyle = '#c4fbff';
    ctx.shadowColor = 'rgba(124, 246, 255, 0.8)';
    ctx.shadowBlur = this.mode === 'mini' ? 0 : 10;
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(ang) * hs, ey + Math.sin(ang) * hs);
    ctx.lineTo(ex + Math.cos(ang + 2.4) * hs, ey + Math.sin(ang + 2.4) * hs);
    ctx.lineTo(ex + Math.cos(ang - 2.4) * hs, ey + Math.sin(ang - 2.4) * hs);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  destroy() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.io?.disconnect();
  }
}
