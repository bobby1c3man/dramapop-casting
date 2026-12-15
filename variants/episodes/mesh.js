// Wireframe head for the photo guide: the nine poses, a 3D head model (rings, meridians, face features), rotation, projection and a Canvas 2D renderer
const DEG = Math.PI / 180;
const A = 0.84; // half width
const B = 1.1; // half height
const C = 0.96; // half depth

export const POSES = {
  front: { yaw: 0, pitch: 0, smile: 0, zoom: 1, body: 0 },
  front_smile: { yaw: 0, pitch: 0, smile: 1, zoom: 1, body: 0 },
  // "turn your head a little left": the guide is a mirror, so it turns to the screen's left
  three_quarter_left: { yaw: -38, pitch: 0, smile: 0, zoom: 1, body: 0 },
  three_quarter_right: { yaw: 38, pitch: 0, smile: 0, zoom: 1, body: 0 },
  // "left shoulder to the camera": you face your right, the mirror image faces the screen's right
  profile_left: { yaw: 84, pitch: 0, smile: 0, zoom: 1, body: 70 },
  profile_right: { yaw: -84, pitch: 0, smile: 0, zoom: 1, body: -70 },
  chin_up: { yaw: 0, pitch: 20, smile: 0, zoom: 1, body: 0 },
  chin_down: { yaw: 0, pitch: -20, smile: 0, zoom: 1, body: 0 },
  shoulders: { yaw: 0, pitch: 0, smile: 0.3, zoom: 0.58, body: 0 },
};

export function poseFor(key) {
  return { ...(POSES[key] || POSES.front) };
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

/* surface of a slightly tapered ellipsoid: the jaw narrows below the eyes */
function taper(y) {
  const t = Math.max(0, -y / B);
  return { tx: 1 - 0.24 * t ** 1.4, tz: 1 - 0.1 * t };
}
function surfacePoint(lat, lon) {
  const y = B * Math.sin(lat);
  const r = Math.cos(lat);
  const { tx, tz } = taper(y);
  return [A * r * Math.sin(lon) * tx, y, C * r * Math.cos(lon) * tz];
}
function normalAt([x, y, z]) {
  const n = [x / (A * A), y / (B * B), z / (C * C)];
  const l = Math.hypot(...n) || 1;
  return n.map((v) => v / l);
}
function frontZ(x, y) {
  const lat = Math.asin(Math.max(-1, Math.min(1, y / B)));
  const r = Math.cos(lat);
  const { tx, tz } = taper(y);
  const s = Math.max(-1, Math.min(1, x / (A * r * tx || 1e-6)));
  return C * r * Math.cos(Math.asin(s)) * tz;
}
const onFace = (x, y, lift = 0.012) => [x, y, frontZ(x, y) + lift];
function line(kind, pts, normals) {
  return { kind, pts, normals: normals || pts.map(normalAt) };
}

function buildMouth(smile) {
  const lift = 0.07 * smile;
  const upper = []; const lower = [];
  for (let i = 0; i <= 12; i += 1) {
    const t = i / 12 * 2 - 1;
    const x = t * (0.25 + 0.04 * smile);
    const edge = t * t;
    upper.push(onFace(x, -0.52 + lift * edge - 0.015 * (1 - edge) + 0.02 * Math.cos(t * Math.PI * 1.5) * (1 - edge)));
    lower.push(onFace(x, -0.52 + lift * edge - (0.06 + 0.05 * smile) * (1 - edge)));
  }
  return [line('mouth', upper), line('mouth', lower)];
}

const baseCache = { lines: null };
function buildBase() {
  const lines = [];
  for (let lat = -64; lat <= 80; lat += 16) {
    const pts = [];
    for (let i = 0; i <= 56; i += 1) pts.push(surfacePoint(lat * DEG, (i / 56) * Math.PI * 2));
    lines.push(line('ring', pts));
  }
  for (let m = 0; m < 16; m += 1) {
    const lon = (m / 16) * Math.PI * 2;
    const pts = [];
    for (let i = 0; i <= 24; i += 1) pts.push(surfacePoint((-80 + (i / 24) * 168) * DEG, lon));
    lines.push(line('meridian', pts));
  }
  for (const side of [-1, 1]) {
    const eye = [];
    for (let i = 0; i <= 20; i += 1) {
      const t = (i / 20) * Math.PI * 2;
      const h = Math.sin(t) > 0 ? 0.06 : 0.045;
      eye.push(onFace(side * 0.31 + Math.cos(t) * 0.14, 0.12 + Math.sin(t) * h, 0.02));
    }
    lines.push(line('eye', eye));
    const brow = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      brow.push(onFace(side * (0.15 + t * 0.32), 0.29 + Math.sin(t * Math.PI) * 0.05 - t * 0.02, 0.02));
    }
    lines.push(line('brow', brow));
    const ear = [];
    for (let i = 0; i <= 10; i += 1) {
      const t = i / 10;
      const y = 0.2 - t * 0.42;
      const lat = Math.asin(y / B);
      const edge = A * Math.cos(lat) * taper(y).tx;
      ear.push([side * (edge + Math.sin(t * Math.PI) * 0.1), y, -0.06 - Math.sin(t * Math.PI) * 0.04]);
    }
    const en = [side, 0, 0.3].map((v) => v / Math.hypot(1, 0.3));
    lines.push(line('ear', ear, ear.map(() => en)));
  }
  const nose = [onFace(0, 0.14), onFace(0, -0.06, 0.08), onFace(0, -0.24, 0.2), onFace(0, -0.3, 0.12)];
  lines.push(line('nose', nose, nose.map(() => [0, 0, 1])));
  const nostrils = [onFace(-0.13, -0.29, 0.04), onFace(-0.06, -0.33, 0.08), onFace(0, -0.3, 0.12), onFace(0.06, -0.33, 0.08), onFace(0.13, -0.29, 0.04)];
  lines.push(line('nose', nostrils));
  const chin = [];
  for (let i = 0; i <= 8; i += 1) { const t = i / 8 * 2 - 1; chin.push(onFace(t * 0.17, -0.86 + 0.03 * t * t)); }
  lines.push(line('chin', chin));
  return lines;
}

const mouthCache = new Map();
export function headModel(smile = 0) {
  if (!baseCache.lines) baseCache.lines = buildBase();
  const key = Math.round(smile * 20) / 20;
  if (!mouthCache.has(key)) mouthCache.set(key, buildMouth(key));
  const mouth = mouthCache.get(key);
  const landmarks = [
    onFace(-0.31, 0.12, 0.03), onFace(0.31, 0.12, 0.03), onFace(0, -0.24, 0.2),
    mouth[0].pts[0], mouth[0].pts[12], onFace(0, -0.9, 0.01), onFace(-0.55, -0.3), onFace(0.55, -0.3),
  ];
  return { lines: [...baseCache.lines, ...mouth], landmarks, landmarkNormals: landmarks.map(normalAt) };
}

/* body: neck and shoulders turn with the body yaw only */
const BODY = (() => {
  const neck = [];
  for (const s of [-1, 1]) neck.push([[s * 0.36, -0.78, 0.05], [s * 0.4, -1.5, 0.05]]);
  const shoulders = [];
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12;
      pts.push([s * (0.4 + t * 1.75), -1.5 - Math.sin(t * Math.PI * 0.5) * 0.45 - t * t * 0.5, 0.15 * (1 - t)]);
    }
    shoulders.push(pts);
  }
  const collar = [];
  for (let i = 0; i <= 16; i += 1) { const t = (i / 16) * Math.PI * 2; collar.push([Math.cos(t) * 0.4, -1.5, Math.sin(t) * 0.3]); }
  return [...neck, ...shoulders, collar];
})();

const PINK = '#ff4d9d';
const VIOLET = '#8251ec';
const CYAN = '#6fe9ff';

/* draws one frame; pose angles in degrees; style: 'guide' | 'hero' | 'thumb' */
export function drawHead(ctx, w, h, pose, { style = 'guide', glow = 0, time = 0, dpr = 1 } = {}) {
  const yaw = pose.yaw * DEG;
  const pitch = pose.pitch * DEG;
  const bodyYaw = (pose.body || 0) * DEG;
  const zoom = pose.zoom ?? 1;
  const r = Math.min(w, h) * (style === 'thumb' ? 0.3 : 0.29) * zoom;
  const view = { cx: w / 2, cy: h * (0.47 - (1 - zoom) * 0.42), r, f: 5 };
  const model = headModel(pose.smile || 0);
  const lw = style === 'thumb' ? 1 * dpr : 1.25 * dpr;

  const grad = ctx.createLinearGradient(0, view.cy - r * 1.3, 0, view.cy + r * 1.3);
  grad.addColorStop(0, PINK);
  grad.addColorStop(1, VIOLET);

  const front = new Path2D();
  const back = new Path2D();
  const face = new Path2D();
  for (const l of model.lines) {
    const isGrid = l.kind === 'ring' || l.kind === 'meridian';
    let prev = null;
    for (let i = 0; i < l.pts.length; i += 1) {
      const p = project(rotate(l.pts[i], yaw, pitch), view);
      const nz = rotate(l.normals[i], yaw, pitch)[2];
      const vis = nz > (isGrid ? 0 : 0.08);
      if (prev) {
        const target = isGrid ? (vis && prev.vis ? front : back) : face;
        if (isGrid || (vis && prev.vis)) { target.moveTo(prev.p[0], prev.p[1]); target.lineTo(p[0], p[1]); }
      }
      prev = { p, vis };
    }
  }
  const body = new Path2D();
  for (const pts of BODY) {
    pts.forEach((pt, i) => {
      const p = project(rotate(pt, bodyYaw, 0), view);
      if (i) body.lineTo(p[0], p[1]); else body.moveTo(p[0], p[1]);
    });
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = style === 'thumb' ? 0.22 : 0.16;
  ctx.strokeStyle = '#b9a6ff';
  ctx.lineWidth = lw * 0.8;
  ctx.stroke(back);
  ctx.globalAlpha = style === 'thumb' ? 0.55 : 0.5;
  ctx.strokeStyle = grad;
  ctx.lineWidth = lw * 1.1;
  ctx.stroke(body);
  ctx.globalAlpha = style === 'thumb' ? 0.75 : 0.62 + glow * 0.3;
  ctx.lineWidth = lw;
  ctx.stroke(front);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = lw * (style === 'thumb' ? 1.3 : 1.6);
  if (style !== 'thumb') { ctx.shadowColor = PINK; ctx.shadowBlur = (8 + glow * 18) * dpr; }
  ctx.stroke(face);
  ctx.shadowBlur = 0;

  if (style !== 'thumb') {
    ctx.fillStyle = CYAN;
    model.landmarks.forEach((pt, i) => {
      const nz = rotate(model.landmarkNormals[i], yaw, pitch)[2];
      if (nz < 0.1) return;
      const [x, y] = project(rotate(pt, yaw, pitch), view);
      const pulse = 1 + 0.35 * Math.sin(time * 3 + i);
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 2.2 * dpr * pulse, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
}
