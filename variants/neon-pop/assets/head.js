// Neon wireframe head for the nine-angle guide: a jaw-tapered ellipsoid mesh with face features, posed by spring physics on Canvas 2D; pauses when hidden or offscreen
const RX = 0.74;
const RY = 1;
const RZ = 0.86;
const DEG = Math.PI / 180;
const POSE_KEYS = ['yaw', 'pitch', 'smile', 'zoom'];

const taper = (y) => (y < 0 ? 1 - 0.3 * Math.pow(-y, 1.7) : 1 - 0.08 * y * y);
const surfZ = (x, y) => {
  const w = RX * taper(y);
  const k = 1 - (x / w) ** 2 - (y / RY) ** 2;
  return k > 0 ? RZ * Math.sqrt(k) : 0;
};
const headNormal = ([x, y, z]) => {
  const w = RX * taper(y);
  const n = [x / (w * w), y / (RY * RY), z / (RZ * RZ)];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};
/* chin and jaw forward, a rounder back of the head: turns the ellipsoid into a head in profile */
const deform = ([x, y, z]) => {
  let zz = z;
  if (z > 0 && y < -0.2) zz += 0.16 * (-y - 0.2) * (z / RZ);
  if (z < 0) zz *= 1.16 + 0.08 * Math.max(0, y);
  return [x, y, zz];
};
const onFace = (x, y, lift = 0.012) => deform([x, y, surfZ(x, y) + lift]);

/* static geometry, built once: lists of polylines, each point [x, y, z, nx, ny, nz] */
function buildMesh() {
  const lines = [];
  const add = (pts, normalFn = headNormal) => lines.push(pts.map((p) => [...deform(p), ...normalFn(p)]));
  for (let lat = -70; lat <= 70; lat += 17.5) {
    const phi = lat * DEG;
    const pts = [];
    for (let i = 0; i <= 40; i += 1) {
      const t = (i / 40) * Math.PI * 2;
      const y = RY * Math.sin(phi);
      pts.push([RX * taper(y) * Math.cos(phi) * Math.sin(t), y, RZ * Math.cos(phi) * Math.cos(t)]);
    }
    add(pts);
  }
  for (let m = 0; m < 16; m += 1) {
    const t = (m / 16) * Math.PI * 2;
    const pts = [];
    for (let i = 0; i <= 24; i += 1) {
      const phi = (-88 + (176 * i) / 24) * DEG;
      const y = RY * Math.sin(phi);
      pts.push([RX * taper(y) * Math.cos(phi) * Math.sin(t), y, RZ * Math.cos(phi) * Math.cos(t)]);
    }
    add(pts);
  }
  return lines;
}

function buildFeatures(smile) {
  const f = [];
  const ellipse = (cx, cy, rx, ry, n = 18) => {
    const pts = [];
    for (let i = 0; i <= n; i += 1) {
      const t = (i / n) * Math.PI * 2;
      pts.push(onFace(cx + rx * Math.cos(t), cy + ry * Math.sin(t) * (1 - 0.35 * smile)));
    }
    return pts;
  };
  for (const s of [-1, 1]) {
    f.push(ellipse(s * 0.29, 0.13, 0.12, 0.05));
    const brow = [];
    for (let i = 0; i <= 8; i += 1) {
      const x = s * (0.15 + 0.28 * (i / 8));
      brow.push(onFace(x, 0.3 + 0.03 * Math.sin((i / 8) * Math.PI) + 0.02 * smile));
    }
    f.push(brow);
    const ear = [];
    for (let i = 0; i <= 14; i += 1) {
      const t = (i / 14) * Math.PI * 2;
      const y = 0.06 + 0.17 * Math.sin(t);
      const z = -0.04 + 0.09 * Math.cos(t);
      ear.push([s * (RX * taper(y) * 0.99 + 0.03), y, z - 0.06]);
    }
    f.push(ear);
  }
  const nz = (x, y, out) => deform([x, y, surfZ(x, y) + out]);
  f.push([nz(0, 0.12, 0.01), nz(0, -0.05, 0.09), nz(0, -0.2, 0.17), nz(0, -0.27, 0.06)]);
  f.push([nz(-0.09, -0.25, 0.02), nz(-0.05, -0.29, 0.05), nz(0, -0.27, 0.06), nz(0.05, -0.29, 0.05), nz(0.09, -0.25, 0.02)]);
  const mouth = [];
  for (let i = 0; i <= 14; i += 1) {
    const u = i / 14 * 2 - 1;
    const half = 0.18 + 0.05 * smile;
    mouth.push(onFace(u * half, -0.5 + smile * 0.07 * u * u - (1 - smile) * 0.008 * (1 - u * u)));
  }
  f.push(mouth);
  if (smile > 0.3) {
    const lower = [];
    for (let i = 0; i <= 12; i += 1) {
      const u = i / 12 * 2 - 1;
      const half = 0.18 + 0.05 * smile;
      lower.push(onFace(u * half * 0.92, -0.5 + smile * 0.07 * u * u - smile * 0.07 * (1 - u * u)));
    }
    f.push(lower);
  }
  return f.map((pts) => pts.map((p) => [...p, ...headNormal(p)]));
}

function buildBody() {
  const lines = [];
  const cyl = (p) => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l, 0, p[2] / l]; };
  for (const y of [-0.92, -1.12, -1.32]) {
    const pts = [];
    for (let i = 0; i <= 28; i += 1) {
      const t = (i / 28) * Math.PI * 2;
      pts.push([0.34 * Math.sin(t), y, 0.3 * Math.cos(t)]);
    }
    lines.push(pts.map((p) => [...p, ...cyl(p)]));
  }
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i += 1) {
      const u = i / 16;
      const x = s * (0.34 + 1.25 * Math.sin(u * Math.PI / 2));
      const y = -1.32 - 0.42 * u * u - (u > 0.8 ? (u - 0.8) * 3.2 : 0);
      pts.push([x, y, 0]);
    }
    lines.push(pts.map((p) => [...p, 0, 0, 1]));
    lines.push([[s * 0.34, -0.8, 0.0], [s * 0.34, -1.32, 0.0]].map((p) => [...p, 0, 0, 1]));
  }
  return lines;
}

/* the midline of the face with a nose, lips and chin: it fades in as the head turns, so a profile has a real silhouette instead of a bare ellipsoid */
function buildProfile() {
  const pts = [];
  const tri = (y, c, w) => Math.max(0, 1 - Math.abs(y - c) / w);
  for (let y = 0.86; y >= -0.97; y -= 0.03) {
    const out = 0.2 * tri(y, -0.13, 0.2) ** 1.2 + 0.05 * tri(y, -0.5, 0.05) + 0.045 * tri(y, -0.58, 0.05) - 0.03 * tri(y, -0.66, 0.06) + 0.035 * tri(y, 0.18, 0.1);
    pts.push(deform([0, y, surfZ(0, y) + 0.012 + out]));
  }
  return pts;
}

const MESH = buildMesh();
const PROFILE = buildProfile();
const BODY = buildBody();

function rotate(p, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = p[0] * cy + p[2] * sy;
  const z1 = -p[0] * sy + p[2] * cy;
  const y2 = p[1] * cp + z1 * sp;
  const z2 = -p[1] * sp + z1 * cp;
  return [x1, y2, z2];
}

/* draws one frame; returns nothing. opts.mini drops glow and back lines for the small slot icons */
export function drawHead(ctx, w, h, pose, opts = {}) {
  const { mini = false, scanY = null, time = 0 } = opts;
  ctx.clearRect(0, 0, w, h);
  const zoom = pose.zoom;
  const scale = Math.min(w, h * 0.78) * (mini ? 0.36 : 0.33) * zoom;
  const cx = w / 2;
  const cy = h * (0.45 - (1 - zoom) * 0.32);
  const yaw = pose.yaw * DEG;
  const pitch = pose.pitch * DEG;
  const persp = 4.2;
  const proj = (p) => { const s = persp / (persp - p[2]); return [cx + p[0] * s * scale, cy - p[1] * s * scale]; };

  if (!mini) {
    const g = ctx.createRadialGradient(cx, cy, scale * 0.1, cx, cy, scale * 1.7);
    g.addColorStop(0, 'rgba(255,77,157,0.32)');
    g.addColorStop(0.55, 'rgba(130,81,236,0.16)');
    g.addColorStop(1, 'rgba(130,81,236,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  const front = new Path2D();
  const back = new Path2D();
  const scan = new Path2D();
  const trace = (lines, yawR, pitchR, frontOnly) => {
    for (const line of lines) {
      let prev = null;
      for (const pt of line) {
        const r = rotate(pt, yawR, pitchR);
        const n = rotate([pt[3], pt[4], pt[5]], yawR, pitchR);
        const xy = proj(r);
        if (prev) {
          const vis = (n[2] + prev.nz) / 2;
          if (vis > -0.04) {
            front.moveTo(prev.xy[0], prev.xy[1]);
            front.lineTo(xy[0], xy[1]);
          } else if (!frontOnly) {
            back.moveTo(prev.xy[0], prev.xy[1]);
            back.lineTo(xy[0], xy[1]);
          }
        }
        prev = { xy, nz: n[2] };
      }
    }
  };
  trace(BODY, yaw * 0.55, 0, mini);
  trace(MESH, yaw, pitch, mini);
  if (scanY !== null && Math.abs(scanY) < 0.95) {
    /* the face scan: one contour ring of the head at scanY, front half only */
    const r = Math.cos(Math.asin(scanY / RY));
    let prev = null;
    for (let i = 0; i <= 48; i += 1) {
      const t = (i / 48) * Math.PI * 2;
      const base = [RX * taper(scanY) * r * Math.sin(t), scanY, RZ * r * Math.cos(t)];
      const p3 = rotate(deform(base), yaw, pitch);
      const n = rotate(headNormal(base), yaw, pitch);
      const xy = proj(p3);
      if (prev && n[2] > -0.02 && prev.nz > -0.02) { scan.moveTo(prev.xy[0], prev.xy[1]); scan.lineTo(xy[0], xy[1]); }
      prev = { xy, nz: n[2] };
    }
  }

  const feat = new Path2D();
  const dots = [];
  for (const line of buildFeatures(pose.smile)) {
    let prev = null;
    for (const pt of line) {
      const r = rotate(pt, yaw, pitch);
      const n = rotate([pt[3], pt[4], pt[5]], yaw, pitch);
      const xy = proj(r);
      if (prev && n[2] > 0.1 && prev.nz > 0.1) { feat.moveTo(prev.xy[0], prev.xy[1]); feat.lineTo(xy[0], xy[1]); }
      prev = { xy, nz: n[2] };
    }
  }
  for (const s of [-1, 1]) {
    const p = onFace(s * 0.29, 0.13);
    const n = rotate(headNormal(p), yaw, pitch);
    if (n[2] > 0.05) dots.push(proj(rotate(p, yaw, pitch)));
  }

  const side = Math.min(1, Math.abs(Math.sin(yaw)) ** 1.3);
  const prof = new Path2D();
  if (side > 0.05) {
    PROFILE.forEach((pt, i) => {
      const xy = proj(rotate(pt, yaw, pitch));
      if (i) prof.lineTo(xy[0], xy[1]); else prof.moveTo(xy[0], xy[1]);
    });
  }

  const lw = Math.max(1, scale / 70);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!mini) {
    ctx.strokeStyle = 'rgba(187,160,255,0.2)';
    ctx.lineWidth = lw * 0.8;
    ctx.stroke(back);
  }
  const grad = ctx.createLinearGradient(0, cy - scale, 0, cy + scale * 1.4);
  grad.addColorStop(0, '#c6ff3d');
  grad.addColorStop(0.55, '#ff4d9d');
  grad.addColorStop(1, '#bba0ff');
  if (!mini) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = grad;
    ctx.lineWidth = lw * 4.5;
    ctx.stroke(front);
    ctx.restore();
  }
  ctx.strokeStyle = grad;
  ctx.lineWidth = mini ? 1 : lw * 1.2;
  ctx.globalAlpha = mini ? 0.8 : 0.95;
  ctx.stroke(front);
  ctx.globalAlpha = 1;
  if (scanY !== null && !mini) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(198,255,61,0.35)';
    ctx.lineWidth = lw * 9;
    ctx.stroke(scan);
    ctx.strokeStyle = '#eaffb0';
    ctx.lineWidth = lw * 2.4;
    ctx.stroke(scan);
    ctx.restore();
  }
  if (!mini) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = lw * 5;
    ctx.stroke(feat);
    ctx.restore();
  }
  ctx.strokeStyle = '#fbf7ff';
  ctx.lineWidth = mini ? 1.4 : lw * 2;
  ctx.stroke(feat);
  if (side > 0.05) {
    ctx.save();
    if (!mini) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.4 * side;
      ctx.strokeStyle = '#ff4d9d';
      ctx.lineWidth = lw * 6;
      ctx.stroke(prof);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = side;
    ctx.strokeStyle = '#fbf7ff';
    ctx.lineWidth = mini ? 1.4 : lw * 2.2;
    ctx.stroke(prof);
    ctx.restore();
  }
  ctx.fillStyle = '#c6ff3d';
  for (const [x, y] of dots) { ctx.beginPath(); ctx.arc(x, y, mini ? 1.4 : lw * 2.4, 0, Math.PI * 2); ctx.fill(); }
  if (time && !mini) {
    /* a few sparkles riding the silhouette */
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 5; i += 1) {
      const a = time * 0.9 + i * 1.257;
      const x = cx + Math.cos(a) * scale * (1.15 + 0.08 * Math.sin(time * 2 + i));
      const y = cy + Math.sin(a) * scale * 1.3;
      ctx.globalAlpha = 0.4 + 0.4 * Math.sin(time * 3 + i);
      ctx.beginPath(); ctx.arc(x, y, lw * 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export function sizeCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

/* a live guide: springs toward a target pose; modes: 'pose' (hold with a gentle sway), 'cycle' (walks through poses, with a scan line), 'party' (one spin) */
export class HeadGuide {
  constructor(canvas, { reduced = false, poses = [] } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reduced = reduced;
    this.poses = poses;
    this.mode = 'pose';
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

  setPose(pose, mode = 'pose') {
    this.mode = mode;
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
    if (this.spin > 0) this.spin = Math.max(0, this.spin - dt * 420);
    this.draw(now);
    this.raf = requestAnimationFrame(this.loop);
  }

  draw(now) {
    if (!this.size) this.size = sizeCanvas(this.canvas);
    const { w, h } = this.size;
    if (w < 4 || h < 4) return;
    const t = (now - this.t0) / 1000;
    const sway = this.reduced ? 0 : 1;
    const pose = {
      yaw: this.cur.yaw + this.spin + sway * Math.sin(t * 0.9) * 4,
      pitch: this.cur.pitch + sway * Math.sin(t * 0.7) * 2.5,
      smile: Math.max(0, Math.min(1, this.cur.smile)),
      zoom: this.cur.zoom,
    };
    const scanY = this.mode === 'cycle' && !this.reduced ? Math.sin(t * 1.4) * 1.05 : null;
    drawHead(this.ctx, w, h, pose, { scanY, time: this.reduced ? 0 : t });
  }
}
