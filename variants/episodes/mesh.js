// Head guide: a sculpted 3D head (profile, brow, nose, lips, chin, jaw, ears, neck, shoulders) as quad meshes, the nine poses seen in a selfie mirror, the turn cue, framing, and a shaded Canvas 2D renderer
const DEG = Math.PI / 180;

/* The guide is the applicant's selfie mirror: a turn to their own left shows the nose going to the screen's left.
   Three-quarter and profile turn the same way; the profile goes further. body turns the shoulders a little with the head. */
export const POSES = {
  front: { yaw: 0, pitch: 0, smile: 0, zoom: 1, body: 0 },
  front_smile: { yaw: 0, pitch: 0, smile: 1, zoom: 1, body: 0 },
  three_quarter_left: { yaw: -40, pitch: 0, smile: 0, zoom: 1, body: -6 },
  three_quarter_right: { yaw: 40, pitch: 0, smile: 0, zoom: 1, body: 6 },
  profile_left: { yaw: -84, pitch: 0, smile: 0, zoom: 1, body: -14 },
  profile_right: { yaw: 84, pitch: 0, smile: 0, zoom: 1, body: 14 },
  chin_up: { yaw: 0, pitch: 24, smile: 0, zoom: 1, body: 0 },
  chin_down: { yaw: 0, pitch: -20, smile: 0, zoom: 1, body: 0 },
  shoulders: { yaw: 0, pitch: 0, smile: 0.3, zoom: 0.58, body: 0 },
};

export function poseFor(key) {
  return { ...(POSES[key] || POSES.front) };
}

/* which way the arrow on the monitor points, and how far (0..1) */
export function cueFor(key) {
  const p = POSES[key] || POSES.front;
  if (Math.abs(p.yaw) >= 15) return { dir: p.yaw < 0 ? 'left' : 'right', amount: Math.min(1, Math.abs(p.yaw) / 90) };
  if (Math.abs(p.pitch) >= 10) return { dir: p.pitch > 0 ? 'up' : 'down', amount: Math.min(1, Math.abs(p.pitch) / 30) };
  return { dir: null, amount: 0 };
}

export function rotate([x, y, z], yaw, pitch) {
  const cp = Math.cos(pitch); const sp = Math.sin(pitch);
  const y1 = y * cp + z * sp;
  const z1 = -y * sp + z * cp;
  const cy = Math.cos(yaw); const sy = Math.sin(yaw);
  return [x * cy + z1 * sy, y1, -x * sy + z1 * cy];
}

export function project([x, y, z], { cx, cy, r, f = 5 }) {
  const s = f / (f - z);
  return [cx + x * s * r, cy - y * s * r];
}

/* the head turns and nods about the top of the neck */
const PIVOT = [0, -0.72, -0.1];
function rotAbout(v, yaw, pitch) {
  const r = rotate([v[0] - PIVOT[0], v[1] - PIVOT[1], v[2] - PIVOT[2]], yaw, pitch);
  return [r[0] + PIVOT[0], r[1] + PIVOT[1], r[2] + PIVOT[2]];
}
export function transformHead(v, pose) {
  return rotAbout(v, (pose.yaw || 0) * DEG, (pose.pitch || 0) * DEG);
}

/* framing: head, neck and the top of the shoulders; the "shoulders" pose zooms out to the chest.
   inset keeps the head clear of overlays (pixels at the top and bottom of the canvas) */
export function frameFor(w, h, zoom = 1, inset = {}) {
  const k = Math.max(0, Math.min(1, (1 - zoom) / 0.42));
  const top = 1.34;
  const bottom = -1.95 - 0.85 * k;
  const halfW = 1.38 + 0.8 * k; // room for the nose in profile
  const it = inset.top || 0;
  const ib = inset.bottom || 0;
  const hh = Math.max(h * 0.4, h - it - ib);
  const r = Math.min(hh / (top - bottom), w / (2 * halfW));
  return { cx: w / 2, cy: it + hh / 2 + ((top + bottom) / 2) * r, r, f: 5 };
}

/* ---------- shape: Catmull-Rom curves over height y (crown 1.2, chin -0.95) ---------- */
function curve(knots) {
  const n = knots.length;
  return (y) => {
    if (y >= knots[0][0]) return knots[0][1];
    if (y <= knots[n - 1][0]) return knots[n - 1][1];
    let i = 0;
    while (i < n - 2 && y < knots[i + 1][0]) i += 1;
    const p0 = knots[Math.max(0, i - 1)][1]; const p1 = knots[i][1]; const p2 = knots[i + 1][1]; const p3 = knots[Math.min(n - 1, i + 2)][1];
    const t = (knots[i][0] - y) / (knots[i][0] - knots[i + 1][0]);
    const t2 = t * t; const t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
}
// half width at the sides: dome, parietal, temples, cheekbones, jaw angle, chin
const WIDTH = curve([[1.2, 0], [1.17, 0.26], [1.12, 0.42], [1.04, 0.56], [0.94, 0.66], [0.8, 0.72], [0.6, 0.75], [0.4, 0.75], [0.2, 0.74], [0.05, 0.73], [-0.1, 0.71], [-0.25, 0.68], [-0.4, 0.64], [-0.55, 0.58], [-0.66, 0.51], [-0.76, 0.42], [-0.86, 0.33], [-0.94, 0.28], [-1.0, 0.27]]);
// face plane depth on the midline, before the nose and lips: forehead slope, brow ridge, nasion, philtrum, lip fold, chin, under the jaw
const FRONT = curve([[1.2, 0], [1.17, 0.24], [1.12, 0.4], [1.04, 0.54], [0.94, 0.65], [0.8, 0.74], [0.62, 0.8], [0.46, 0.83], [0.34, 0.855], [0.27, 0.86], [0.2, 0.83], [0.12, 0.8], [0, 0.79], [-0.15, 0.78], [-0.3, 0.76], [-0.4, 0.77], [-0.5, 0.76], [-0.6, 0.72], [-0.68, 0.72], [-0.76, 0.75], [-0.83, 0.72], [-0.89, 0.62], [-0.94, 0.46], [-0.98, 0.3], [-1.0, 0.24]]);
// back of the skull down to the nape
const BACK = curve([[1.2, 0], [1.17, 0.3], [1.12, 0.5], [1.04, 0.66], [0.94, 0.8], [0.8, 0.9], [0.6, 0.96], [0.4, 0.97], [0.2, 0.93], [0, 0.86], [-0.2, 0.74], [-0.35, 0.6], [-0.5, 0.46], [-0.65, 0.38], [-0.8, 0.34], [-1.0, 0.32]]);
// the nose: bridge from the nasion to the tip, then under the tip back to the lip
const NOSE = curve([[0.26, 0], [0.2, 0.012], [0.12, 0.04], [0.02, 0.09], [-0.08, 0.16], [-0.15, 0.235], [-0.19, 0.265], [-0.23, 0.2], [-0.27, 0.09], [-0.31, 0], [-0.4, 0]]);
/* the hairline height around the head: high on the forehead, down past the temples and over the ears, to the nape */
function hairlineAt(phi) {
  const a = Math.abs(phi) / Math.PI;
  const smooth = (t) => t * t * (3 - 2 * t);
  if (a < 0.2) return 0.66 - 0.08 * smooth(a / 0.2) + 0.03 * g(a / 0.06);
  if (a < 0.5) return 0.58 - 0.36 * smooth((a - 0.2) / 0.3);
  return 0.22 - 0.72 * smooth((a - 0.5) / 0.5);
}
const NOSE_W = curve([[0.26, 0.07], [0.1, 0.075], [-0.1, 0.09], [-0.2, 0.11], [-0.3, 0.12]]);
const NF = 2.5; // the face is flatter than an ellipse
const NB = 2.15;
const g = (u) => Math.exp(-u * u);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* features carved into the front: brow ridge, eye sockets, cheekbones, nose and wings, lips, chin */
function bumps(x, y) {
  const ax = Math.abs(x);
  let z = 0.03 * g((y - 0.3) / 0.07) * g(x / 0.42);
  z -= 0.05 * g((y - 0.12) / 0.09) * g((ax - 0.27) / 0.15);
  z += 0.045 * g((y + 0.04) / 0.12) * g((ax - 0.44) / 0.14);
  z += NOSE(y) * g(x / NOSE_W(y));
  z += 0.06 * g((y + 0.25) / 0.045) * g((ax - 0.11) / 0.05);
  const lipX = Math.exp(-((x / 0.23) ** 4));
  z += (0.07 * g((y + 0.4) / 0.045) + 0.06 * g((y + 0.53) / 0.05) - 0.025 * g((y + 0.465) / 0.02)) * lipX;
  z += 0.04 * g((y + 0.77) / 0.07) * g(x / 0.17);
  return z;
}

export function frontZ(x, y) {
  const w = Math.max(WIDTH(y), 1e-6);
  const f = Math.max(FRONT(y), 1e-6);
  const u = Math.min(1, Math.abs(x) / w);
  const z0 = f * (1 - u ** NF) ** (1 / NF);
  const c = (z0 / f) ** (NF / 2); // cos of the section angle, so bumps fade out toward the sides
  return z0 + bumps(x, y) * clamp01(c / 0.35);
}
export const midlineProfile = () => (y) => frontZ(0, y);

function headPoint(y, phi) {
  const s = Math.sin(phi); const c = Math.cos(phi);
  const w = WIDTH(y);
  const front = c >= 0;
  const e = 2 / (front ? NF : NB);
  const x = w * Math.sign(s) * Math.abs(s) ** e;
  let z = (front ? FRONT(y) : -BACK(y)) * Math.abs(c) ** e;
  if (front) z += bumps(x, y) * clamp01(c / 0.35);
  return [x, y, z];
}

function frontNormal(x, y) {
  const h = 0.01;
  const dx = (frontZ(x + h, y) - frontZ(x - h, y)) / (2 * h);
  const dy = (frontZ(x, y + h) - frontZ(x, y - h)) / (2 * h);
  const l = Math.hypot(dx, dy, 1);
  return [-dx / l, -dy / l, 1 / l];
}
const onFace = (x, y, lift = 0.015) => [x, y, frontZ(x, y) + lift];

/* ---------- meshes ---------- */
const HEAD_ROWS = [1.2, 1.17, 1.12, 1.06, 0.98, 0.88, 0.76, 0.64, 0.52, 0.42, 0.34, 0.27, 0.2, 0.14, 0.08, 0.02, -0.04, -0.1, -0.15, -0.2, -0.24, -0.28, -0.32, -0.37, -0.42, -0.47, -0.52, -0.57, -0.62, -0.68, -0.74, -0.8, -0.86, -0.91, -0.96, -1.0];
const HEAD_COLS = 40;

function grid(rows, cols, point) {
  const verts = [];
  for (let i = 0; i < rows.length; i += 1) for (let j = 0; j <= cols; j += 1) verts.push(point(rows[i], j / cols, i, j));
  const quads = [];
  const W = cols + 1;
  for (let i = 0; i < rows.length - 1; i += 1) {
    for (let j = 0; j < cols; j += 1) quads.push([i * W + j, i * W + j + 1, (i + 1) * W + j + 1, (i + 1) * W + j]);
  }
  return { verts, quads, rows: rows.length - 1, cols };
}

// columns crowd toward the face so the nose and lips get detail; the back of the head stays coarse
const faceCol = (t) => { const u = t * 2 - 1; return Math.PI * Math.sign(u) * Math.abs(u) ** 1.3; };

function buildEar(side) {
  const y0 = 0;
  const attach = headPoint(y0, side * (Math.PI / 2 + 0.12));
  const base = [attach[0] * 0.97, y0, attach[2]];
  const tilt = 15 * DEG; const flare = 28 * DEG;
  const v = [0, Math.cos(tilt), -Math.sin(tilt)];
  const u = [side * Math.sin(flare), 0, -Math.cos(flare)];
  const n = [side * Math.cos(flare), 0, Math.sin(flare)];
  const RINGS = [0, 0.45, 0.75, 0.9, 1];
  const SEG = 14;
  const at = (r, th) => {
    const lobe = Math.sin(th) < 0;
    const au = 0.1 * (lobe ? 0.82 : 1);
    const av = lobe ? 0.25 : 0.24;
    const a = 0.1 + r * au * Math.cos(th);
    const b = r * av * Math.sin(th);
    const hgt = 0.035 * clamp01((r - 0.55) / 0.35) ** 1.5 - 0.012 * (1 - r) + (r > 0.95 ? -0.012 : 0);
    return [base[0] + u[0] * a + v[0] * b + n[0] * hgt, base[1] + u[1] * a + v[1] * b + n[1] * hgt, base[2] + u[2] * a + v[2] * b + n[2] * hgt];
  };
  const verts = [];
  for (const r of RINGS) for (let k = 0; k <= SEG; k += 1) verts.push(at(r, (k / SEG) * Math.PI * 2));
  const quads = [];
  for (let i = 0; i < RINGS.length - 1; i += 1) for (let k = 0; k < SEG; k += 1) quads.push([i * (SEG + 1) + k, i * (SEG + 1) + k + 1, (i + 1) * (SEG + 1) + k + 1, (i + 1) * (SEG + 1) + k]);
  const helix = [];
  for (let k = 0; k <= 16; k += 1) helix.push(at(0.82, (-70 + (k / 16) * 250) * DEG));
  return { verts, quads, helix, normal: n };
}

function ring(ys, rx, rz, zc, cols, ex = 2) {
  return grid(ys, cols, (y, t, i) => {
    const phi = (t * 2 - 1) * Math.PI;
    const s = Math.sin(phi); const c = Math.cos(phi); const e = 2 / ex;
    return [rx[i] * Math.sign(s) * Math.abs(s) ** e, y, zc + rz[i] * Math.sign(c) * Math.abs(c) ** e];
  });
}

const NECK_Y = [-0.45, -0.7, -0.95, -1.2, -1.4, -1.56];
let meshCache = null;
function meshes() {
  if (meshCache) return meshCache;
  const head = grid(HEAD_ROWS, HEAD_COLS, (y, t) => headPoint(y, faceCol(t)));
  // short hair: a soft blend from skin to hair across the hairline, so the edge never steps
  head.hair = new Float32Array(head.quads.length);
  head.quads.forEach((q, k) => {
    const j = k % HEAD_COLS;
    const phi = faceCol((j + 0.5) / HEAD_COLS);
    const y = (head.verts[q[0]][1] + head.verts[q[3]][1]) / 2;
    head.hair[k] = clamp01((y - hairlineAt(phi) + 0.05) / 0.1);
  });
  const L = buildEar(-1); const R = buildEar(1);
  const ears = { verts: [...L.verts, ...R.verts], quads: [...L.quads, ...R.quads.map((q) => q.map((i) => i + L.verts.length))] };
  const neck = ring(NECK_Y, [0.34, 0.33, 0.33, 0.35, 0.39, 0.45], [0.32, 0.31, 0.31, 0.32, 0.34, 0.37], -0.1, 24);
  neck.ys = NECK_Y;
  // the top ring starts inside the neck, so the shoulders close around it without a gap
  const torso = ring([-1.45, -1.56, -1.66, -1.76, -1.88, -2.05, -2.35, -2.8], [0.3, 0.8, 1.25, 1.58, 1.76, 1.86, 1.9, 1.86], [0.24, 0.38, 0.46, 0.52, 0.56, 0.58, 0.6, 0.58], -0.12, 28, 3);
  torso.body = true;
  meshCache = { head, ears, neck, torso, earL: L, earR: R };
  return meshCache;
}

/* ---------- feature lines on the face ---------- */
function faceLine(kind, pts2) {
  const pts = pts2.map(([x, y, lift]) => onFace(x, y, lift ?? 0.015));
  return { kind, pts, normals: pts2.map(([x, y]) => frontNormal(x, y)) };
}
function sampled(n, fn) { const out = []; for (let i = 0; i <= n; i += 1) out.push(fn(i / n)); return out; }

function lips(smile) {
  const cw = 0.23 + 0.03 * smile; // corner x
  const cy = -0.465 + 0.07 * smile; // corner height
  const lines = [];
  // upper lip edge with the cupid's bow
  lines.push(faceLine('lip', sampled(16, (t) => {
    const x = (t * 2 - 1) * cw; const a = Math.abs(x) / cw;
    const bow = -0.372 - 0.014 * g((x) / 0.025) + 0.004 * g((Math.abs(x) - 0.06) / 0.03);
    return [x, bow * (1 - a ** 2.2) + cy * a ** 2.2, 0.02];
  })));
  // the line between the lips
  lines.push(faceLine('lip', sampled(16, (t) => {
    const x = (t * 2 - 1) * cw; const a = Math.abs(x) / cw;
    return [x, -0.466 + (cy + 0.466) * a ** 2 - 0.006 * (1 - a * a) * (1 + smile), 0.012];
  })));
  // lower lip edge
  lines.push(faceLine('lip', sampled(16, (t) => {
    const x = (t * 2 - 1) * cw; const a = Math.abs(x) / cw;
    return [x, (-0.565 - 0.02 * smile) * (1 - a ** 1.8) + cy * a ** 1.8, 0.02];
  })));
  return lines;
}

function staticFeatures() {
  const out = [];
  for (const side of [-1, 1]) {
    // upper and lower lids, outer corner a little higher
    out.push(faceLine('eye', sampled(12, (t) => [side * (0.13 + 0.28 * t), 0.118 + 0.052 * Math.sin(Math.PI * t) ** 0.8 + 0.012 * t, 0.04])));
    out.push(faceLine('eye', sampled(12, (t) => [side * (0.13 + 0.28 * t), 0.118 - 0.026 * Math.sin(Math.PI * t) + 0.012 * t, 0.04])));
    // iris
    out.push(faceLine('iris', sampled(12, (t) => [side * 0.27 + 0.034 * Math.cos(t * Math.PI * 2), 0.128 + 0.034 * Math.sin(t * Math.PI * 2), 0.045])));
    out.push(faceLine('brow', sampled(10, (t) => [side * (0.1 + 0.36 * t), 0.27 + 0.05 * Math.sin(Math.PI * t ** 0.8) - 0.012 * t, 0.02])));
    // nose wing and nostril
    out.push(faceLine('nose', [[side * 0.075, -0.16, 0.02], [side * 0.125, -0.215, 0.02], [side * 0.14, -0.265, 0.015], [side * 0.105, -0.3, 0.01], [side * 0.05, -0.29, 0.01]]));
    // jaw: from below the ear to the chin, a soft contour
    out.push({ kind: 'jaw', pts: sampled(10, (t) => { const y = -0.4 - 0.45 * t ** 1.2; const x = side * WIDTH(y) * (0.99 - 0.25 * t * t); return onFace(x, y, 0.004); }), normals: sampled(10, (t) => { const y = -0.4 - 0.45 * t ** 1.2; return [side * 0.8, -0.3, 0.5]; }) });
  }
  const m = meshes();
  for (const ear of [m.earL, m.earR]) out.push({ kind: 'ear', pts: ear.helix, normals: ear.helix.map(() => ear.normal) });
  return out;
}

let featureCache = null;
const lipCache = new Map();
export function buildHead(smile = 0) {
  const m = meshes();
  if (!featureCache) featureCache = staticFeatures();
  const key = Math.round(smile * 20) / 20;
  if (!lipCache.has(key)) lipCache.set(key, lips(key));
  const tipY = -0.19;
  const landmarks = {
    noseTip: [0, tipY, frontZ(0, tipY)],
    eyeL: onFace(-0.27, 0.125, 0.05), eyeR: onFace(0.27, 0.125, 0.05),
    mouthL: onFace(-(0.23 + 0.03 * key), -0.465 + 0.07 * key, 0.02), mouthR: onFace(0.23 + 0.03 * key, -0.465 + 0.07 * key, 0.02),
    chin: onFace(0, -0.8, 0.01), cheekL: onFace(-0.46, -0.06, 0.01), cheekR: onFace(0.46, -0.06, 0.01),
  };
  return { ...m, features: [...featureCache, ...lipCache.get(key)], landmarks };
}

/* ---------- renderer ---------- */
const LIGHT = (() => { const l = [-0.5, 0.62, 0.72]; const n = Math.hypot(...l); return l.map((v) => v / n); })();

function transformPart(part, fn) {
  const n = part.verts.length;
  if (!part.tx) { part.tx = new Float32Array(n * 3); part.px = new Float32Array(n * 2); }
  for (let i = 0; i < n; i += 1) {
    const p = fn(part.verts[i], i);
    part.tx[i * 3] = p[0]; part.tx[i * 3 + 1] = p[1]; part.tx[i * 3 + 2] = p[2];
  }
}
function projectPart(part, view) {
  const n = part.verts.length;
  for (let i = 0; i < n; i += 1) {
    const z = part.tx[i * 3 + 2];
    const s = view.f / (view.f - z);
    part.px[i * 2] = view.cx + part.tx[i * 3] * s * view.r;
    part.px[i * 2 + 1] = view.cy - part.tx[i * 3 + 1] * s * view.r;
  }
}

/* collects the quads of one or more parts that face the camera, shaded, nearest last */
function shadeQuads(parts, out, { twoSided = false } = {}) {
  for (const part of parts) {
    const { tx, px } = part;
    part.facing = part.facing || new Int8Array(part.quads.length);
    for (let q = 0; q < part.quads.length; q += 1) {
      const [a, b, c, d] = part.quads[q];
      const area = (px[a * 2] * px[b * 2 + 1] - px[b * 2] * px[a * 2 + 1])
        + (px[b * 2] * px[c * 2 + 1] - px[c * 2] * px[b * 2 + 1])
        + (px[c * 2] * px[d * 2 + 1] - px[d * 2] * px[c * 2 + 1])
        + (px[d * 2] * px[a * 2 + 1] - px[a * 2] * px[d * 2 + 1]);
      const front = area > 0;
      part.facing[q] = front ? 1 : 0;
      if (!front && !(twoSided && area < 0)) continue;
      if (Math.abs(area) < 0.02) continue;
      // normal from the diagonals
      const ux = tx[c * 3] - tx[a * 3]; const uy = tx[c * 3 + 1] - tx[a * 3 + 1]; const uz = tx[c * 3 + 2] - tx[a * 3 + 2];
      const vx = tx[b * 3] - tx[d * 3]; const vy = tx[b * 3 + 1] - tx[d * 3 + 1]; const vz = tx[b * 3 + 2] - tx[d * 3 + 2];
      let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const depth = tx[a * 3 + 2] + tx[b * 3 + 2] + tx[c * 3 + 2] + tx[d * 3 + 2];
      out.push({ part, q, depth, dif: Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]), rim: (1 - nz) ** 2.2 });
    }
  }
  out.sort((p, q) => p.depth - q.depth);
  return out;
}

function fillQuads(ctx, list, tones) {
  for (const it of list) {
    const { px } = it.part;
    const [a, b, c, d] = it.part.quads[it.q];
    const base = it.part.body ? tones.body : tones.skin;
    const hk = it.part.hair ? it.part.hair[it.q] : 0;
    const mix = (ch) => {
      const t = base[ch][0] + base[ch][1] * it.dif + base[ch][2] * it.rim;
      if (!hk) return t;
      const h = tones.hair[ch][0] + tones.hair[ch][1] * it.dif + tones.hair[ch][2] * it.rim;
      return t + (h - t) * hk;
    };
    const r = Math.min(255, mix('r'));
    const gg = Math.min(255, mix('g'));
    const bb = Math.min(255, mix('b'));
    const col = `rgb(${r | 0},${gg | 0},${bb | 0})`;
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.moveTo(px[a * 2], px[a * 2 + 1]);
    ctx.lineTo(px[b * 2], px[b * 2 + 1]);
    ctx.lineTo(px[c * 2], px[c * 2 + 1]);
    ctx.lineTo(px[d * 2], px[d * 2 + 1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke(); // closes the hairline seams between quads
  }
}

/* edges where a camera-facing quad meets one that faces away: the head's outline, nose and chin included */
function silhouette(part, path, { fromRow = 0, toRow = Infinity, horizontal = true } = {}) {
  const { px, facing, rows, cols } = part;
  const W = cols + 1;
  const seg = (i1, i2) => { path.moveTo(px[i1 * 2], px[i1 * 2 + 1]); path.lineTo(px[i2 * 2], px[i2 * 2 + 1]); };
  for (let i = fromRow; i < Math.min(rows, toRow); i += 1) {
    for (let j = 0; j < cols; j += 1) {
      const q = i * cols + j;
      const right = i * cols + ((j + 1) % cols);
      if (facing[q] !== facing[right]) seg(i * W + j + 1, (i + 1) * W + j + 1);
      if (horizontal && i + 1 < rows && facing[q] !== facing[q + cols]) seg((i + 1) * W + j, (i + 1) * W + j + 1);
    }
  }
}

const TONES = {
  guide: {
    skin: { r: [22, 150, 220], g: [14, 104, 62], b: [40, 205, 140] },
    hair: { r: [16, 52, 190], g: [9, 26, 40], b: [34, 96, 150] },
    body: { r: [18, 82, 120], g: [12, 56, 30], b: [32, 120, 90] },
  },
  thumb: {
    skin: { r: [20, 120, 190], g: [13, 86, 54], b: [36, 170, 120] },
    hair: { r: [14, 44, 160], g: [8, 22, 34], b: [30, 84, 130] },
    body: { r: [16, 66, 100], g: [10, 46, 26], b: [28, 100, 76] },
  },
};

/* draws one frame; pose angles in degrees; style 'guide' | 'hero' | 'thumb'; cue {dir, amount} draws the turn arrow */
export function drawHead(ctx, w, h, pose, { style = 'guide', glow = 0, time = 0, dpr = 1, cue = null, inset = {} } = {}) {
  const model = buildHead(pose.smile || 0);
  const view = frameFor(w, h, pose.zoom ?? 1, inset);
  const yaw = (pose.yaw || 0) * DEG;
  const pitch = (pose.pitch || 0) * DEG;
  const body = (pose.body || 0) * DEG;
  const thumb = style === 'thumb';
  const tones = thumb ? TONES.thumb : TONES.guide;

  transformPart(model.head, (v) => rotAbout(v, yaw, pitch));
  transformPart(model.ears, (v) => rotAbout(v, yaw, pitch));
  // the neck twists from the body at its base to the head at its top
  transformPart(model.neck, (v) => {
    const k = clamp01((v[1] + 1.55) / 0.9);
    return rotAbout(v, body + (yaw - body) * k, pitch * k * 0.8);
  });
  transformPart(model.torso, (v) => rotate(v, body, 0));
  for (const p of [model.head, model.ears, model.neck, model.torso]) projectPart(p, view);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.75 * dpr;

  // body first, then the head over it
  fillQuads(ctx, shadeQuads([model.torso], []), tones);
  fillQuads(ctx, shadeQuads([model.neck], []), tones);
  fillQuads(ctx, shadeQuads([model.head, model.ears], []), tones);

  // a fine scan grid over the head
  if (!thumb) {
    const gridPath = new Path2D();
    const { px, facing, rows, cols } = model.head;
    const Wd = cols + 1;
    for (let i = 0; i < rows; i += 1) {
      for (let j = 0; j < cols; j += 1) {
        if (!facing[i * cols + j]) continue;
        const a = i * Wd + j;
        gridPath.moveTo(px[a * 2], px[a * 2 + 1]); gridPath.lineTo(px[(a + 1) * 2], px[(a + 1) * 2 + 1]);
        if (i % 2 === 0) { gridPath.moveTo(px[a * 2], px[a * 2 + 1]); gridPath.lineTo(px[(a + Wd) * 2], px[(a + Wd) * 2 + 1]); }
      }
    }
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#e6dcff';
    ctx.lineWidth = 0.6 * dpr;
    ctx.stroke(gridPath);
    ctx.globalAlpha = 1;
  }

  // outline: head, nose, lips and chin in profile, neck and shoulders
  const outline = new Path2D();
  silhouette(model.head, outline);
  const neckFrom = model.neck.ys.findIndex((y) => y < -0.9);
  const neckTo = model.neck.ys.findIndex((y) => y < -1.45);
  silhouette(model.neck, outline, { fromRow: Math.max(0, neckFrom), toRow: neckTo, horizontal: false });
  const hairline = new Path2D();
  {
    let prev = null;
    for (let k = 0; k <= 64; k += 1) {
      const phi = (-0.62 + (k / 64) * 1.24) * Math.PI;
      const pt = headPoint(hairlineAt(phi), phi);
      const nrm = [Math.sin(phi), 0.25, Math.cos(phi)];
      const vis = rotate(nrm, yaw, pitch)[2] > 0.12;
      const p = project(rotAbout([pt[0] * 1.01, pt[1], pt[2] * 1.01], yaw, pitch), view);
      if (prev && vis && prev.vis) { hairline.moveTo(prev.p[0], prev.p[1]); hairline.lineTo(p[0], p[1]); }
      prev = { p, vis };
    }
  }
  ctx.strokeStyle = 'rgba(255, 210, 236, 0.45)';
  ctx.lineWidth = 1.1 * dpr;
  ctx.stroke(hairline);
  ctx.strokeStyle = thumb ? 'rgba(255, 170, 214, 0.9)' : '#ffc2df';
  ctx.lineWidth = (thumb ? 1.1 : 1.7) * dpr;
  if (!thumb) { ctx.shadowColor = '#ff4d9d'; ctx.shadowBlur = (10 + glow * 18) * dpr; }
  ctx.stroke(outline);

  // eyes, brows, nose wings, lips, jaw, ears
  const face = new Path2D();
  const iris = new Path2D();
  const soft = new Path2D();
  for (const l of model.features) {
    const target = l.kind === 'iris' ? iris : l.kind === 'jaw' ? soft : face;
    let prev = null;
    for (let i = 0; i < l.pts.length; i += 1) {
      const p3 = rotAbout(l.pts[i], yaw, pitch);
      const n = rotate(l.normals[i], yaw, pitch);
      const vis = n[2] > (l.kind === 'jaw' ? 0.25 : 0.08);
      const p = project(p3, view);
      if (prev && vis && prev.vis) { target.moveTo(prev.p[0], prev.p[1]); target.lineTo(p[0], p[1]); }
      prev = { p, vis };
    }
  }
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 214, 236, 0.4)';
  ctx.lineWidth = 1.1 * dpr;
  ctx.stroke(soft);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = (thumb ? 1.1 : 1.6) * dpr;
  if (!thumb) ctx.shadowBlur = (6 + glow * 14) * dpr;
  ctx.stroke(face);
  ctx.shadowBlur = 0;
  ctx.fillStyle = thumb ? 'rgba(255,255,255,0.85)' : '#6fe9ff';
  ctx.fill(iris);

  if (!thumb) {
    // tracking points
    ctx.fillStyle = '#6fe9ff';
    const lm = model.landmarks;
    const pts = [lm.eyeL, lm.eyeR, lm.noseTip, lm.mouthL, lm.mouthR, lm.chin, lm.cheekL, lm.cheekR];
    pts.forEach((pt, i) => {
      const x = Math.abs(pt[0]) < 0.01 ? 0 : Math.sign(pt[0]) * 0.4;
      const n = rotate([x, 0.1, 0.9], yaw, pitch);
      if (n[2] < 0.15) return;
      const [sx, sy] = project(rotAbout(pt, yaw, pitch), view);
      const pulse = 1 + 0.35 * Math.sin(time * 3 + i);
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(sx, sy, 2 * dpr * pulse, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  if (cue && cue.dir) drawCue(ctx, view, cue, time, dpr);
}

/* the turn arrow: an arc over the head toward the turn, or an arrow beside the face for chin up and down */
function drawCue(ctx, view, cue, time, dpr) {
  const [hx, hy] = project([0, 0.05, 0], view);
  ctx.save();
  ctx.strokeStyle = '#ffd166';
  ctx.fillStyle = '#ffd166';
  ctx.lineWidth = 3 * dpr;
  ctx.shadowColor = 'rgba(255, 209, 102, 0.8)';
  ctx.shadowBlur = 10 * dpr;
  ctx.setLineDash([8 * dpr, 7 * dpr]);
  ctx.lineDashOffset = -time * 30 * dpr;
  let tip; let ang;
  if (cue.dir === 'left' || cue.dir === 'right') {
    const s = cue.dir === 'left' ? -1 : 1;
    const R = view.r * 1.32;
    const a0 = -Math.PI / 2 - s * 0.35;
    const a1 = -Math.PI / 2 + s * (0.55 + 0.55 * cue.amount);
    ctx.beginPath();
    ctx.ellipse(hx, hy, R, R * 0.92, 0, a0, a1, s < 0);
    ctx.stroke();
    tip = [hx + Math.cos(a1) * R, hy + Math.sin(a1) * R * 0.92];
    ang = a1 + s * Math.PI / 2;
  } else {
    const s = cue.dir === 'up' ? -1 : 1;
    const x = hx + view.r * 1.08;
    const y0 = hy - s * view.r * 0.35;
    const y1 = hy + s * view.r * 0.55;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
    tip = [x, y1];
    ang = s > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  ctx.setLineDash([]);
  const k = 11 * dpr;
  ctx.beginPath();
  ctx.moveTo(tip[0] + Math.cos(ang) * k, tip[1] + Math.sin(ang) * k);
  ctx.lineTo(tip[0] + Math.cos(ang + 2.4) * k, tip[1] + Math.sin(ang + 2.4) * k);
  ctx.lineTo(tip[0] + Math.cos(ang - 2.4) * k, tip[1] + Math.sin(ang - 2.4) * k);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
