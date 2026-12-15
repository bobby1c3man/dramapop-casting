// Premiere variant head guide: a parametric human head (profile curve, jaw, ears, neck, shoulders) with normals, its mirror-view projection, and a Canvas 2D renderer that draws the silhouette contour, hides the far side, and pauses when hidden or offscreen
import { POSES, mixPose, ease, cueFor } from './scenes.js';

const PI = Math.PI;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const gauss = (d, s) => Math.exp(-(d * d) / (2 * s * s));

/* a smooth curve through [y, value] knots: cubic Hermite with flat tangents at peaks and dips, so features never overshoot */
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
  return (y) => {
    if (y <= k[0][0]) return k[0][1];
    if (y >= k[n - 1][0]) return k[n - 1][1];
    let i = 0;
    while (y > k[i + 1][0]) i += 1;
    const h = k[i + 1][0] - k[i][0];
    const t = (y - k[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * tan[i] + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * tan[i + 1];
  };
}

/* head proportions in head units: crown y 1.02, eyes y 0, nose tip -0.32, mouth -0.565, chin -1.0; +z is the face, +x the screen right */
const Y0 = 0.3;
const CROWN = 1.02;
const PF = 2.6; /* the face is flatter across than the back of the head */
const PB = 2.2;
const WF = curve([[0.3, 0.72], [0.1, 0.71], [-0.12, 0.74], [-0.35, 0.7], [-0.55, 0.64], [-0.7, 0.58], [-0.8, 0.5], [-0.9, 0.36], [-0.98, 0.24], [-1.04, 0.18]]);
const WB = curve([[0.3, 0.74], [0, 0.76], [-0.3, 0.72], [-0.5, 0.56], [-0.65, 0.42], [-0.8, 0.35], [-1.04, 0.33]]);
const FRONT = curve([[0.3, 0.8], [0.2, 0.83], [0.12, 0.83], [0.04, 0.79], [-0.1, 0.8], [-0.3, 0.82], [-0.45, 0.82], [-0.6, 0.81], [-0.7, 0.79], [-0.82, 0.76], [-0.92, 0.68], [-0.99, 0.52], [-1.04, 0.3]]);
const BACK = curve([[0.3, -1.0], [0.1, -1.02], [-0.15, -0.96], [-0.35, -0.82], [-0.5, -0.64], [-0.65, -0.5], [-0.85, -0.43], [-1.04, -0.42]]);
const BROW = curve([[0.26, 0], [0.13, 0.035], [0.04, 0]]);
const NOSE = curve([[0.07, 0], [0.03, 0.01], [-0.05, 0.06], [-0.2, 0.16], [-0.31, 0.24], [-0.34, 0.23], [-0.38, 0.13], [-0.42, 0.03], [-0.46, 0]]);
const NOSE_W = curve([[0.03, 0.06], [-0.2, 0.07], [-0.32, 0.085], [-0.42, 0.1]]);
const LIPS = curve([[-0.43, 0], [-0.5, 0.07], [-0.555, 0.045], [-0.565, 0.045], [-0.61, 0.07], [-0.66, 0.03], [-0.71, 0]]);
const CHIN = curve([[-0.72, 0], [-0.82, 0.09], [-0.92, 0.1], [-0.99, 0.08], [-1.04, 0.04]]);

/* bumps on the front of the face: brow ridge, nose and its wings, lips, chin, eye sockets with the eyeball, cheekbones */
function bumps(x, y, smile = 0) {
  const ax = Math.abs(x);
  let z = BROW(y) * Math.exp(-((x / 0.55) ** 4));
  z += NOSE(y) * gauss(x, NOSE_W(y));
  z += 0.05 * gauss(ax - 0.1, 0.045) * gauss(y + 0.35, 0.045);
  z += LIPS(y + 0.012 * smile * (ax / 0.25) ** 2) * Math.exp(-((x / (0.25 + 0.03 * smile)) ** 4));
  z += CHIN(y) * gauss(x, 0.21);
  z += -0.085 * gauss(ax - 0.3, 0.13) * gauss(y - 0.0, 0.09) + 0.05 * gauss(ax - 0.3, 0.075) * gauss(y + 0.005, 0.055);
  z += 0.03 * gauss(ax - 0.5, 0.12) * gauss(y + 0.14, 0.12);
  return z;
}

/* the cross-section at height y: half widths front and back, front and back depth, and the centre the depths are measured from */
function section(y) {
  if (y <= Y0) return { wf: WF(y), wb: WB(y), df: FRONT(y), db: -BACK(y), zc: 0 };
  const k = Math.sqrt(Math.max(0, 1 - ((y - Y0) / (CROWN - Y0)) ** 2));
  const f0 = FRONT(Y0);
  const b0 = BACK(Y0);
  const zc = (f0 + b0) / 2;
  return { wf: WF(Y0) * k, wb: WB(Y0) * k, df: (f0 - zc) * k, db: (zc - b0) * k, zc };
}

/* a point on the head skin: u turns around the head (0 = the face, +pi/2 = the screen right), y is the height */
export function skin(u, y) {
  const { wf, wb, df, db, zc } = section(y);
  const s = Math.sin(u);
  const c = Math.cos(u);
  const w = wf + (wb - wf) * smooth(0.3 * PI, 0.7 * PI, Math.abs(u));
  const p = c >= 0 ? PF : PB;
  const x = w * Math.sign(s) * Math.abs(s) ** (2 / p);
  let z = zc + (c >= 0 ? df : -db) * Math.abs(c) ** (2 / p);
  if (c > 0 && y <= Y0) z += bumps(x, y) * smooth(0, 0.35, c);
  return { x, y, z };
}

/* the front surface at a given x (for features drawn on the face), and its normal */
function faceZ(x, y, smile = 0) {
  const { wf, df } = section(y);
  const t = clamp(Math.abs(x) / wf, 0, 0.999);
  const s = t ** (PF / 2);
  const c = Math.sqrt(1 - s * s);
  return df * c ** (2 / PF) + bumps(x, y, smile) * smooth(0, 0.35, c);
}
function onFace(x, y, lift = 0.008, smile = 0) {
  const e = 0.004;
  const z = faceZ(x, y, smile);
  const dx = (faceZ(x + e, y, smile) - faceZ(x - e, y, smile)) / (2 * e);
  const dy = (faceZ(x, y + e, smile) - faceZ(x, y - e, smile)) / (2 * e);
  const n = Math.hypot(dx, dy, 1);
  return { x, y, z: z + lift, nx: -dx / n, ny: -dy / n, nz: 1 / n };
}

function skinNormal(u, y) {
  const e = 0.002;
  const a = skin(u - e, y);
  const b = skin(u + e, y);
  const c = skin(u, y - e);
  const d = skin(u, y + e);
  const du = [b.x - a.x, b.y - a.y, b.z - a.z];
  const dv = [d.x - c.x, d.y - c.y, d.z - c.z];
  let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  const p = skin(u, y);
  const out = [p.x, p.y - 0.1, p.z + 0.1];
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((v) => -v);
  let len = Math.hypot(...n);
  if (len < 1e-9) { n = out; len = Math.hypot(...n); }
  return { nx: n[0] / len, ny: n[1] / len, nz: n[2] / len };
}

/* the head turns on the neck: w = 1 moves fully with the head, 0 with the shoulders */
const PIVOT = { y: -1.02, z: -0.1 };

export function buildHead() {
  const points = [];
  const lines = [];
  const quads = [];
  const add = (p, g, part, w = g === 'body' ? 0 : 1, extra = {}) => points.push({ ...p, g, part, w, ...extra }) - 1;
  const chain = (ids, kind, closed = false) => {
    for (let i = 1; i < ids.length; i += 1) lines.push([ids[i - 1], ids[i], kind]);
    if (closed) lines.push([ids[ids.length - 1], ids[0], kind]);
  };

  /* skin grid: dense across the face so the contour finds the nose, lips and chin; only every other line is drawn */
  const SEGS = 40;
  const us = [];
  for (let k = 0; k < SEGS; k += 1) {
    const t = -1 + (2 * k) / SEGS;
    us.push(PI * t * (0.45 + 0.55 * Math.abs(t)));
  }
  const ys = [1.0, 0.95, 0.87, 0.77, 0.66, 0.55, 0.45, 0.36];
  for (let y = 0.28; y >= -1.041; y -= 0.04) ys.push(Math.round(y * 1000) / 1000);
  const crown = add({ x: 0, y: CROWN, z: section(Y0).zc, nx: 0, ny: 1, nz: 0 }, 'head', 'skin');
  const grid = ys.map((y) => us.map((u) => add({ ...skin(u, y), ...skinNormal(u, y) }, 'head', 'skin')));
  const mid = us.indexOf(0) >= 0 ? us.indexOf(0) : SEGS / 2;
  grid.forEach((ring, r) => {
    const drawn = r < 8 || r % 2 === 0;
    for (let k = 0; k < SEGS; k += 1) {
      lines.push([ring[k], ring[(k + 1) % SEGS], drawn ? 'grid' : 'hide']);
      if (r === 0) lines.push([crown, ring[k], k % 2 === 0 ? 'grid' : 'hide']);
      if (r === 0) quads.push([crown, crown, ring[(k + 1) % SEGS], ring[k]]);
      if (r > 0) lines.push([grid[r - 1][k], ring[k], k % 2 === 0 ? 'grid' : 'hide']);
      if (r > 0) quads.push([grid[r - 1][k], grid[r - 1][(k + 1) % SEGS], ring[(k + 1) % SEGS], ring[k]]);
    }
  });

  /* the midline profile, finely sampled: drawn only as it turns side-on, where it is the silhouette */
  const profile = [];
  for (let y = 0.62; y >= -1.04; y -= 0.01) {
    const yy = Math.round(y * 1000) / 1000;
    profile.push(add({ ...skin(0, yy), ...skinNormal(0, yy) }, 'head', 'profile'));
  }

  /* neck: a soft cylinder that leans a little forward; its rings turn partly with the head */
  const neckRings = [];
  [[-0.98, 0.3, 0.28, -0.12, 1], [-1.1, 0.31, 0.29, -0.11, 0.75], [-1.22, 0.32, 0.3, -0.1, 0.5], [-1.33, 0.34, 0.3, -0.09, 0.25], [-1.42, 0.38, 0.31, -0.08, 0]]
    .forEach(([y, rx, rz, cz, w]) => {
      const ring = [];
      for (let k = 0; k < 24; k += 1) {
        const t = (k / 24) * 2 * PI;
        const nx = Math.sin(t) / rx;
        const nz = Math.cos(t) / rz;
        const n = Math.hypot(nx, nz);
        ring.push(add({ x: rx * Math.sin(t), y, z: cz + rz * Math.cos(t), nx: nx / n, ny: 0, nz: nz / n }, w > 0 ? 'head' : 'body', 'neck', w));
      }
      neckRings.push(ring);
    });
  neckRings.forEach((ring, r) => {
    for (let k = 0; k < 24; k += 1) {
      if (r > 0) lines.push([ring[k], ring[(k + 1) % 24], 'grid']);
      if (r > 0) lines.push([neckRings[r - 1][k], ring[k], k % 2 === 0 ? 'grid' : 'hide']);
      if (r > 0) quads.push([neckRings[r - 1][k], neckRings[r - 1][(k + 1) % 24], ring[(k + 1) % 24], ring[k]]);
    }
  });
  const throat = add({ x: 0, y: -1.12, z: -0.11 + 0.29, nx: 0, ny: -0.2, nz: 0.98 }, 'head', 'profile', 0.75);
  chain([profile[profile.length - 1], throat], 'profile');

  /* shoulders and chest: the trapezius slopes from the neck to the shoulders */
  const torso = [];
  [[-1.42, 0.42, 0.32, 0.02], [-1.47, 0.9, 0.38, 0.1], [-1.56, 1.28, 0.44, 0.16], [-1.68, 1.48, 0.48, 0.14], [-1.86, 1.56, 0.5, 0.08], [-2.2, 1.56, 0.5, 0.02], [-2.7, 1.46, 0.48, 0]].forEach(([y, rx, rz, drop]) => {
    const ring = [];
    for (let k = 0; k < 32; k += 1) {
      const t = (k / 32) * 2 * PI;
      const nx = Math.sin(t) / rx;
      const nz = Math.cos(t) / rz;
      const n = Math.hypot(nx, nz);
      ring.push(add({ x: rx * Math.sin(t), y: y - drop * Math.abs(Math.sin(t)) ** 3, z: -0.1 + rz * Math.cos(t), nx: nx / n, ny: 0.15, nz: nz / n }, 'body', 'torso'));
    }
    torso.push(ring);
  });
  torso.forEach((ring, r) => {
    for (let k = 0; k < 32; k += 1) {
      lines.push([ring[k], ring[(k + 1) % 32], 'grid']);
      if (r > 0) lines.push([torso[r - 1][k], ring[k], k % 2 === 0 ? 'grid' : 'hide']);
      if (r > 0) quads.push([torso[r - 1][k], torso[r - 1][(k + 1) % 32], ring[(k + 1) % 32], ring[k]]);
    }
  });

  /* face features, drawn on the surface */
  const feature = (list, kind, closed = false, lift = 0.008) => {
    const ids = list.map(([x, y]) => add(onFace(x, y, lift), 'head', 'face'));
    chain(ids, kind, closed);
    return ids;
  };
  const arc = (pts, n) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const t = j / n;
        out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  };
  const eyeLine = (side, pts) => pts.map(([x, y]) => [side * x, y]);
  for (const side of [-1, 1]) {
    /* almond eye: upper lid, lower lid, crease, iris */
    feature(eyeLine(side, [[0.17, -0.005], [0.22, 0.03], [0.3, 0.045], [0.38, 0.035], [0.44, 0.005]]), 'eye');
    feature(eyeLine(side, [[0.17, -0.005], [0.23, -0.03], [0.31, -0.038], [0.39, -0.025], [0.44, 0.005]]), 'lid');
    feature(eyeLine(side, [[0.19, 0.04], [0.3, 0.078], [0.42, 0.055], [0.46, 0.02]]), 'soft');
    const iris = [];
    for (let i = 0; i < 10; i += 1) {
      const t = (i / 10) * 2 * PI;
      iris.push([side * 0.305 + 0.042 * Math.cos(t), 0.002 + 0.04 * Math.sin(t)]);
    }
    feature(iris, 'iris', true, 0.012);
    add(onFace(side * 0.305, 0.002, 0.016), 'head', 'pupil');
    /* brow: a tapered arch */
    feature(eyeLine(side, [[0.13, 0.105], [0.22, 0.135], [0.32, 0.15], [0.42, 0.135], [0.5, 0.1]]), 'brow', false, 0.012);
    /* nose wing and nostril */
    feature(eyeLine(side, [[0.06, -0.25], [0.12, -0.3], [0.145, -0.35], [0.12, -0.395], [0.06, -0.405], [0.025, -0.39]]), 'nose');
    /* the fold from the nose wing to the mouth corner */
    feature(eyeLine(side, [[0.16, -0.36], [0.22, -0.46], [0.27, -0.56]]), 'soft');
    /* jaw line from under the ear to the chin, along the skin */
    const jaw = [[1.5, -0.42], [1.42, -0.6], [1.3, -0.74], [1.0, -0.86], [0.62, -0.95], [0.3, -0.99], [0, -1.0]]
      .map(([u, y]) => add({ ...skin(side * u, y), ...skinNormal(side * u, y) }, 'head', 'face'));
    chain(jaw, 'jaw');
    /* ear: the outer rim (helix down to the lobe) and the inner fold, standing just off the side of the head */
    const earPts = (pts, lift) => pts.map(([zz, yy]) => {
      const sideX = Math.abs(skin(side * PI / 2, yy).x);
      const nx = side * 0.95;
      const nz = 0.3;
      const n = Math.hypot(nx, nz);
      return add({ x: side * (sideX + lift), y: yy, z: zz, nx: nx / n, ny: 0, nz: nz / n }, 'head', `ear${side}`);
    });
    const rim = earPts([[-0.04, 0.05], [-0.1, 0.1], [-0.19, 0.09], [-0.26, 0.02], [-0.27, -0.09], [-0.23, -0.2], [-0.18, -0.3], [-0.13, -0.37], [-0.07, -0.37], [-0.05, -0.3], [-0.03, -0.22]], 0.05);
    chain(rim, 'ear');
    const fold = earPts([[-0.08, 0.02], [-0.16, 0.03], [-0.2, -0.04], [-0.19, -0.14], [-0.13, -0.2], [-0.08, -0.16]], 0.04);
    chain(fold, 'ear');
    points[fold[fold.length - 1]].earCentre = true;
  }
  /* nose tip */
  feature([[-0.05, -0.31], [-0.02, -0.335], [0.02, -0.335], [0.05, -0.31]], 'soft', false, 0.006);

  /* lips: they bend with the pose's smile, so their points are computed per frame */
  const lip = (fn) => {
    const ids = [];
    for (let i = 0; i <= 12; i += 1) {
      const t = -1 + (2 * i) / 12;
      const dyn = (pose) => {
        const smile = pose.smile || 0;
        const [x, y] = fn(t, smile);
        return onFace(x, y, 0.01, smile);
      };
      ids.push(points.push({ ...dyn(POSES.front), g: 'head', part: 'face', w: 1, dyn }) - 1);
    }
    return ids;
  };
  const corner = (smile) => ({ w: 0.24 + 0.035 * smile, y: -0.565 + 0.035 * smile });
  chain(lip((t, smile) => {
    const c = corner(smile);
    return [t * c.w, c.y + (-0.565 - 0.004 * smile - c.y) * (1 - t * t) - 0.006 * smile * (1 - t * t)];
  }), 'mouth');
  chain(lip((t, smile) => {
    const c = corner(smile);
    const bow = 0.012 * gauss(Math.abs(t) - 0.32, 0.18) - 0.008 * gauss(t, 0.12);
    return [t * c.w, c.y + (0.055 + bow) * (1 - t ** 4)];
  }), 'lip');
  chain(lip((t, smile) => {
    const c = corner(smile);
    return [t * c.w * 0.96, c.y - (0.06 + 0.01 * smile) * (1 - t * t) ** 0.8];
  }), 'lip');

  /* collarbones */
  for (const side of [-1, 1]) {
    const ids = [[0.1, -1.58], [0.4, -1.6], [0.8, -1.56]].map(([x, y]) => {
      const rz = 0.44;
      const rx = 1.28;
      const z = -0.1 + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) + 0.01;
      return add({ x: side * x, y, z, nx: 0, ny: 0.2, nz: 0.98 }, 'body', 'torso');
    });
    chain(ids, 'soft');
  }

  /* centre the mesh on x (it is symmetric up to rounding) */
  const meanX = points.reduce((s, p) => s + p.x, 0) / points.length;
  for (const p of points) p.x -= meanX;

  /* landmarks along the profile */
  const prof = profile.map((i) => ({ i, y: points[i].y, z: points[i].z }));
  const pick = (lo, hi, best) => prof.filter((p) => p.y <= hi && p.y >= lo).reduce((a, b) => (best(b.z, a.z) ? b : a)).i;
  const max = (a, b) => a > b;
  const min = (a, b) => a < b;
  const landmarks = {
    forehead: pick(0.44, 0.46, max),
    brow: pick(0.08, 0.2, max),
    nasion: pick(-0.02, 0.1, min),
    noseTip: pick(-0.4, -0.2, max),
    subnasale: pick(-0.47, -0.38, min),
    upperLip: pick(-0.555, -0.46, max),
    lowerLip: pick(-0.68, -0.575, max),
    sulcus: pick(-0.78, -0.64, min),
    chin: pick(-0.98, -0.76, max),
    throat,
    occiput: grid[ys.indexOf(0.08) >= 0 ? ys.indexOf(0.08) : 14][0],
  };
  return { points, lines, quads, nose: landmarks.noseTip, landmarks };
}

const DIST = 6;

/* rotate one point (and its normal) by the pose and project it into a w x h box.
   depth is 0 (far back) to 1 (nearest); facing is the cosine between the normal and the view, below 0 when it faces away */
export function projectPoint(p, pose, size, out = {}) {
  const src = p.dyn ? p.dyn(pose) : p;
  let { x, y, z } = src;
  let nx = src.nx ?? 0;
  let ny = src.ny ?? 0;
  let nz = src.nz ?? 1;
  const w = p.w ?? (p.g === 'body' ? 0 : 1);
  const pitch = pose.pitch * w;
  if (pitch) {
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const py = y - PIVOT.y;
    const pz = z - PIVOT.z;
    y = py * cp + pz * sp + PIVOT.y;
    z = -py * sp + pz * cp + PIVOT.z;
    const ny2 = ny * cp + nz * sp;
    nz = -ny * sp + nz * cp;
    ny = ny2;
  }
  const a = pose.body + (pose.yaw - pose.body) * w;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const zz = z - PIVOT.z;
  const rx = x * ca + zz * sa;
  const rz = -x * sa + zz * ca + PIVOT.z;
  const rnx = nx * ca + nz * sa;
  const rnz = -nx * sa + nz * ca;
  const zoom = pose.zoom || 1;
  const k = Math.min(size.w, size.h * 0.8) * 0.36 * zoom;
  const centre = -0.32 - 0.62 * ((1 - zoom) / 0.38);
  const f = DIST / (DIST - rz);
  out.x = size.w / 2 + rx * k * f;
  out.y = size.h / 2 - (y - centre) * k * f;
  out.depth = clamp((rz + 1.7) / 3.4, 0, 1);
  const vx = -rx;
  const vy = centre - y;
  const vz = DIST - rz;
  out.facing = (rnx * vx + ny * vy + rnz * vz) / Math.hypot(vx, vy, vz);
  return out;
}

const GOLD = '242, 192, 102';
const GOLD_HI = '255, 226, 168';
const EMBER = '255, 150, 86';
const CRIMSON = '196, 40, 72';

/* feature strokes: colour, width and strength */
const STYLE = {
  eye: [GOLD_HI, 1.5, 1], lid: [EMBER, 1.2, 0.8], iris: [GOLD_HI, 1.2, 0.95], brow: [GOLD_HI, 2.2, 0.9], nose: [EMBER, 1.3, 0.9],
  mouth: [GOLD_HI, 1.6, 1], lip: [EMBER, 1.2, 0.75], ear: [GOLD, 1.3, 0.85], jaw: [GOLD, 1.1, 0.5], soft: [EMBER, 1, 0.45],
};

/* Canvas 2D renderer. mode "tour" walks through the poses on its own; mode "guide" holds the pose it is given */
export class HeadView {
  constructor(canvas, { mode = 'guide', reduced = false, tour = Object.keys(POSES), still = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = mode;
    this.reduced = reduced;
    this.still = still;
    this.hold = false;
    this.mesh = buildHead();
    this.screen = this.mesh.points.map(() => ({ x: 0, y: 0, depth: 0, facing: 0 }));
    this.tour = tour;
    this.tourIndex = 0;
    this.from = { ...(POSES[tour[0]] || POSES.front) };
    this.to = this.from;
    this.t0 = 0;
    this.dur = 1;
    this.visible = true;
    this.raf = 0;
    this.lastTour = 0;
    this.size = { w: 0, h: 0, dpr: 1 };
    this.resize();
    if (still) return;
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver((entries) => {
        this.visible = entries[entries.length - 1].isIntersecting;
        this.kick();
      });
      this.io.observe(canvas);
    }
    document.addEventListener('visibilitychange', () => this.kick());
    if ('ResizeObserver' in window) new ResizeObserver(() => { this.resize(); this.paint(performance.now()); }).observe(canvas);
    else window.addEventListener('resize', () => { this.resize(); this.paint(performance.now()); });
    this.kick();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.size = { w, h, dpr };
  }

  setPose(key, { instant = false } = {}) {
    const target = POSES[key] || POSES.front;
    const now = performance.now();
    this.from = instant || this.reduced ? { ...target } : this.current(now);
    this.to = { ...target };
    this.t0 = now;
    this.dur = instant || this.reduced ? 1 : 1000;
    /* a turning angle is demonstrated on a slow loop: halfway back toward front, then the turn again */
    this.demoKey = this.mode === 'guide' && cueFor(key) ? key : null;
    this.atTarget = true;
    this.kick();
  }

  current(now) {
    const t = ease((now - this.t0) / this.dur);
    return mixPose(this.from, this.to, t);
  }

  get alive() {
    return this.visible && !document.hidden && !this.reduced && !this.still && !this.hold;
  }

  kick() {
    if (this.alive) {
      if (!this.raf) this.raf = requestAnimationFrame((t) => this.loop(t));
    } else {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.paint(performance.now());
    }
  }

  loop(now) {
    this.raf = 0;
    if (!this.alive) return;
    if (this.demoKey && now - this.t0 > this.dur + (this.atTarget ? 3000 : 200)) {
      const target = POSES[this.demoKey];
      this.from = this.current(now);
      this.to = this.atTarget ? mixPose(POSES.front, target, 0.45) : { ...target };
      this.t0 = now;
      this.dur = this.atTarget ? 700 : 900;
      this.atTarget = !this.atTarget;
    }
    if (this.mode === 'tour' && now - this.lastTour > 2300) {
      this.lastTour = now;
      this.tourIndex = (this.tourIndex + 1) % this.tour.length;
      this.from = this.current(now);
      this.to = { ...POSES[this.tour[this.tourIndex]] };
      this.t0 = now;
      this.dur = 1150;
    }
    this.paint(now);
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  paint(now) {
    const { ctx } = this;
    const { w, h, dpr } = this.size;
    if (!w || !h) return;
    const live = !this.reduced && !this.still;
    const pose = this.current(now);
    if (live) {
      pose.yaw += 0.04 * Math.sin(now / 1500);
      pose.pitch += 0.015 * Math.sin(now / 1100);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pts = this.mesh.points;
    const scr = this.screen;
    const size = { w, h };
    for (let i = 0; i < pts.length; i += 1) projectPoint(pts[i], pose, size, scr[i]);
    const thin = this.still ? 0.8 : 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* a dark fill of the face-on skin hides most of the grid behind the head (cheap hidden-line removal) */
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(14, 8, 10, 0.55)';
    ctx.beginPath();
    for (const [a, b, c, d] of this.mesh.quads) {
      if (scr[a].facing <= 0 && scr[b].facing <= 0 && scr[c].facing <= 0 && scr[d].facing <= 0) continue;
      ctx.moveTo(scr[a].x, scr[a].y);
      ctx.lineTo(scr[b].x, scr[b].y);
      ctx.lineTo(scr[c].x, scr[c].y);
      ctx.lineTo(scr[d].x, scr[d].y);
      ctx.closePath();
    }
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    /* grid: faint crimson where it faces away, gold toward the camera */
    const bands = [[], [], [], []];
    const prof = [[], [], []];
    const feats = {};
    for (const [i, j, kind] of this.mesh.lines) {
      const f = Math.min(scr[i].facing, scr[j].facing);
      if (kind === 'grid') {
        bands[f < 0 ? 0 : f < 0.3 ? 1 : f < 0.65 ? 2 : 3].push(i, j);
      } else if (kind === 'profile') {
        const r = 1 - Math.abs((scr[i].facing + scr[j].facing) / 2);
        if (r > 0.55) prof[r > 0.9 ? 2 : r > 0.75 ? 1 : 0].push(i, j);
      } else if (kind !== 'hide') {
        if (f <= 0.02) continue;
        const b = f < 0.3 ? 0 : f < 0.6 ? 1 : 2;
        (feats[kind] ||= [[], [], []])[b].push(i, j);
      }
    }
    const strokeList = (list, style, width) => {
      if (!list.length) return;
      ctx.beginPath();
      for (let n = 0; n < list.length; n += 2) {
        ctx.moveTo(scr[list[n]].x, scr[list[n]].y);
        ctx.lineTo(scr[list[n + 1]].x, scr[list[n + 1]].y);
      }
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    const gridAlpha = this.still ? [0.05, 0.1, 0.16, 0.22] : [0.05, 0.09, 0.15, 0.2];
    bands.forEach((list, b) => strokeList(list, `rgba(${b === 0 ? CRIMSON : GOLD}, ${gridAlpha[b]})`, (b === 0 ? 0.7 : 0.9) * thin));

    /* the silhouette: where the skin turns from facing the camera to facing away (marching squares on facing) */
    const contour = [];
    const cross = (a, b) => {
      const fa = scr[a].facing;
      const fb = scr[b].facing;
      if ((fa > 0) === (fb > 0)) return null;
      const t = fa / (fa - fb);
      return [scr[a].x + (scr[b].x - scr[a].x) * t, scr[a].y + (scr[b].y - scr[a].y) * t];
    };
    for (const [a, b, c, d] of this.mesh.quads) {
      const hits = [cross(a, b), cross(b, c), cross(c, d), cross(d, a)].filter(Boolean);
      if (hits.length >= 2) contour.push(hits[0], hits[1]);
      if (hits.length === 4) contour.push(hits[2], hits[3]);
    }
    const drawContour = (style, width) => {
      ctx.beginPath();
      for (let n = 0; n < contour.length; n += 2) {
        ctx.moveTo(contour[n][0], contour[n][1]);
        ctx.lineTo(contour[n + 1][0], contour[n + 1][1]);
      }
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    if (!this.still) drawContour(`rgba(${EMBER}, 0.22)`, 5);
    drawContour(`rgba(${GOLD_HI}, 0.9)`, 1.5 * thin);

    /* the profile line sharpens the silhouette when the head is side-on */
    prof.forEach((list, b) => strokeList(list, `rgba(${GOLD_HI}, ${[0.35, 0.7, 1][b]})`, 1.6 * thin));

    /* features: strongest where they face the camera */
    for (const kind of Object.keys(feats)) {
      const [rgb, width, strength] = STYLE[kind] || STYLE.soft;
      feats[kind].forEach((list, b) => strokeList(list, `rgba(${rgb}, ${(strength * [0.3, 0.65, 1][b]).toFixed(3)})`, width * thin));
    }
    /* pupils */
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 1) {
      if (pts[i].part !== 'pupil' || scr[i].facing < 0.2) continue;
      ctx.moveTo(scr[i].x + 2.2, scr[i].y);
      ctx.arc(scr[i].x, scr[i].y, 2.2 * thin, 0, Math.PI * 2);
    }
    ctx.fillStyle = `rgba(${GOLD_HI}, 0.95)`;
    ctx.fill();

    /* vertices on the lit side, and a scan line that lights them as it passes */
    if (live) {
      const scanY = ((now / 3400) % 1) * h * 1.3 - h * 0.15;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 3) {
        const p = scr[i];
        if (p.facing < 0.35 || pts[i].part !== 'skin') continue;
        ctx.rect(p.x - 0.7, p.y - 0.7, 1.4, 1.4);
      }
      ctx.fillStyle = `rgba(${GOLD}, 0.4)`;
      ctx.fill();
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 1) {
        const p = scr[i];
        if (p.facing < 0.1 || Math.abs(p.y - scanY) > 5) continue;
        ctx.rect(p.x - 0.9, p.y - 0.9, 1.8, 1.8);
      }
      ctx.fillStyle = 'rgba(255, 240, 214, 0.45)';
      ctx.fill();
      const grad = ctx.createLinearGradient(0, scanY - 24, 0, scanY + 2);
      grad.addColorStop(0, `rgba(${GOLD}, 0)`);
      grad.addColorStop(1, `rgba(${GOLD}, 0.09)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, scanY - 24, w, 26);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

/* one still drawing of a pose (used in the empty frames of the contact sheet) */
export function drawStill(canvas, key) {
  const view = new HeadView(canvas, { still: true, tour: [key] });
  view.setPose(key, { instant: true });
  view.paint(0);
  return view;
}
