// Premiere variant wireframe head: a procedural point mesh (head, face, neck, shoulders), its perspective projection, and a Canvas 2D renderer that turns between poses and pauses when hidden or offscreen
import { POSES, mixPose, ease } from './scenes.js';

const TAU = Math.PI * 2;
const gauss = (d, s) => Math.exp(-(d * d) / (2 * s * s));
const wrap = (u) => {
  let x = u % TAU;
  if (x > Math.PI) x -= TAU;
  if (x < -Math.PI) x += TAU;
  return x;
};

/* the skull surface: u turns around the head (0 = the face), v runs from the crown (0) to the chin (pi) */
function surface(u, v, extra = 0) {
  const uu = wrap(u);
  const s = Math.sin(v);
  const c = Math.cos(v);
  const lower = Math.max(0, -c);
  let x = 0.74 * s * Math.sin(uu);
  const y = (c < 0 ? 1.12 : 1.04) * c;
  let z = 0.86 * s * Math.cos(uu);
  x *= 1 - 0.3 * lower ** 1.4;
  z *= 1 - 0.12 * lower;
  if (z < 0) z *= 1.07;
  if (z > 0) {
    const front = Math.max(0, Math.cos(uu));
    const brow = 0.05 * gauss(v - 1.3, 0.07) * front ** 4;
    const eyes = -0.05 * (gauss(Math.hypot(uu - 0.36, (v - 1.5) * 1.3), 0.09) + gauss(Math.hypot(uu + 0.36, (v - 1.5) * 1.3), 0.09));
    const chin = 0.05 * gauss(uu, 0.22) * gauss(v - 2.72, 0.12);
    const cheek = 0.03 * front * gauss(v - 1.85, 0.2);
    z += brow + eyes + chin + cheek + extra;
  }
  return { x, y, z };
}

/* the mouth bends with the pose's smile, so its points are computed per frame */
function mouthPoint(t, lip) {
  return (pose) => {
    const smile = pose.smile || 0;
    const w = 0.24 + 0.05 * smile;
    const corner = 2.1 - 0.06 * smile;
    const mid = 2.1 + 0.025 * smile + lip * (0.035 + 0.02 * smile);
    const u = t * w;
    const v = corner + (mid - corner) * (1 - t * t);
    return surface(u, v, 0.012);
  };
}

export function buildHead() {
  const points = [];
  const lines = [];
  const add = (p, g) => points.push({ ...p, g }) - 1;
  const chain = (ids, closed = false) => {
    for (let i = 1; i < ids.length; i += 1) lines.push([ids[i - 1], ids[i]]);
    if (closed) lines.push([ids[ids.length - 1], ids[0]]);
  };

  /* skull grid: rings and meridians */
  const RINGS = 14;
  const SEGS = 26;
  const grid = [];
  for (let r = 0; r < RINGS; r += 1) {
    const v = 0.2 + (r / (RINGS - 1)) * (2.92 - 0.2);
    const ring = [];
    for (let k = 0; k < SEGS; k += 1) ring.push(add(surface((k / SEGS) * TAU, v), 'head'));
    chain(ring, true);
    grid.push(ring);
  }
  for (let k = 0; k < SEGS; k += 1) chain(grid.map((ring) => ring[k]));

  /* face features */
  const feature = (list, closed) => chain(list.map(([u, v, e]) => add(surface(u, v, e), 'face')), closed);
  for (const side of [-1, 1]) {
    const eye = [];
    for (let i = 0; i < 14; i += 1) {
      const t = (i / 14) * TAU;
      eye.push([side * 0.36 + 0.15 * Math.cos(t), 1.5 + 0.05 * Math.sin(t) * (Math.sin(t) > 0 ? 1 : 0.8), 0.006]);
    }
    feature(eye, true);
    add(surface(side * 0.36, 1.5, 0.02), 'iris');
    const brow = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      brow.push([side * (0.18 + 0.38 * t), 1.33 - 0.035 * Math.sin(t * Math.PI), 0.025]);
    }
    feature(brow);
    /* ear: a small loop on the side of the head */
    const base = surface(side * Math.PI / 2, 1.62);
    const ear = [];
    for (let i = 0; i < 12; i += 1) {
      const t = (i / 12) * TAU;
      ear.push(add({ x: base.x + side * (0.03 + 0.02 * Math.cos(t)), y: -0.03 + 0.2 * Math.sin(t), z: -0.06 + 0.1 * Math.cos(t) }, 'face'));
    }
    chain(ear, true);
  }
  /* nose: ridge to tip, then the base and wings */
  const ridge = [];
  for (let i = 0; i <= 6; i += 1) {
    const t = i / 6;
    ridge.push(add(surface(0, 1.42 + 0.42 * t, 0.2 * t ** 1.3), 'face'));
  }
  chain(ridge);
  const nose = ridge[ridge.length - 1];
  for (const side of [-1, 1]) {
    chain([nose, add(surface(side * 0.12, 1.9, 0.05), 'face'), add(surface(side * 0.2, 1.84, 0), 'face')]);
  }
  /* lips: upper and lower, both bend with the smile */
  for (const lip of [0, 1]) {
    const ids = [];
    for (let i = 0; i <= 10; i += 1) {
      const t = -1 + (2 * i) / 10;
      const dyn = mouthPoint(t, lip);
      ids.push(points.push({ ...dyn(POSES.front), g: 'face', dyn }) - 1);
    }
    chain(ids);
  }

  /* neck: the top ring turns with the head, the rest with the body */
  const neck = [];
  [-0.82, -1.15, -1.48].forEach((y, r) => {
    const ring = [];
    for (let k = 0; k < 14; k += 1) {
      const t = (k / 14) * TAU;
      ring.push(add({ x: 0.3 * Math.sin(t), y, z: -0.1 + 0.28 * Math.cos(t) }, r === 0 ? 'head' : 'body'));
    }
    chain(ring, true);
    neck.push(ring);
  });
  for (let k = 0; k < 14; k += 1) chain(neck.map((ring) => ring[k]));

  /* shoulders and chest: ellipses that turn with the body */
  const torso = [];
  [[-1.62, 1.0, 0.4], [-1.86, 1.55, 0.5], [-2.25, 1.62, 0.55], [-2.7, 1.52, 0.55]].forEach(([y, rx, rz]) => {
    const ring = [];
    for (let k = 0; k < 22; k += 1) {
      const t = (k / 22) * TAU;
      ring.push(add({ x: rx * Math.sin(t), y: y - 0.12 * Math.abs(Math.sin(t)) ** 3, z: -0.12 + rz * Math.cos(t) }, 'body'));
    }
    chain(ring, true);
    torso.push(ring);
  });
  for (let k = 0; k < 22; k += 1) chain(torso.map((ring) => ring[k]));

  /* centre the mesh on x (it is symmetric up to rounding) */
  const meanX = points.reduce((s, p) => s + p.x, 0) / points.length;
  for (const p of points) p.x -= meanX;

  return { points, lines, nose };
}

const DIST = 6;
const PIVOT_Y = -0.75;

/* rotate one point by the pose and project it into a w x h box; depth is 0 (far back) to 1 (nearest) */
export function projectPoint(p, pose, size, out = {}) {
  const src = p.dyn ? p.dyn(pose) : p;
  let { x, y, z } = src;
  const isHead = p.g !== 'body';
  if (isHead) {
    const py = y - PIVOT_Y;
    const cp = Math.cos(pose.pitch);
    const sp = Math.sin(pose.pitch);
    y = py * cp + z * sp + PIVOT_Y;
    z = -py * sp + z * cp;
  }
  const a = isHead ? pose.yaw : pose.body;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const rx = x * ca + z * sa;
  const rz = -x * sa + z * ca;
  const zoom = pose.zoom || 1;
  const k = Math.min(size.w, size.h * 0.8) * 0.33 * zoom;
  const centre = -0.25 - 0.5 * ((1 - zoom) / 0.38);
  const f = DIST / (DIST - rz);
  out.x = size.w / 2 + rx * k * f;
  out.y = size.h / 2 - (y - centre) * k * f;
  out.depth = Math.min(1, Math.max(0, (rz + 1.7) / 3.4));
  return out;
}

const GOLD = '242, 192, 102';
const EMBER = '255, 138, 76';
const CRIMSON = '196, 40, 72';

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
    this.screen = this.mesh.points.map(() => ({ x: 0, y: 0, depth: 0 }));
    this.tour = tour;
    this.tourIndex = 0;
    this.from = { ...POSES[tour[0]] || POSES.front };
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
    this.dur = instant || this.reduced ? 1 : 950;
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
    if (this.mode === 'tour' && now - this.lastTour > 2100) {
      this.lastTour = now;
      this.tourIndex = (this.tourIndex + 1) % this.tour.length;
      this.from = this.current(now);
      this.to = { ...POSES[this.tour[this.tourIndex]] };
      this.t0 = now;
      this.dur = 1100;
    }
    this.paint(now);
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  paint(now) {
    const { ctx } = this;
    const { w, h, dpr } = this.size;
    if (!w || !h) return;
    const pose = this.current(now);
    if (!this.reduced && !this.still) {
      pose.yaw += 0.05 * Math.sin(now / 1400);
      pose.pitch += 0.02 * Math.sin(now / 1100);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const pts = this.mesh.points;
    const scr = this.screen;
    const size = { w, h };
    for (let i = 0; i < pts.length; i += 1) projectPoint(pts[i], pose, size, scr[i]);
    const scanOn = !this.reduced && !this.still;
    const scanY = scanOn ? ((now / 3200) % 1) * h * 1.3 - h * 0.15 : -999;

    /* lines in four depth bands: crimson at the back, gold at the front */
    const bands = [[], [], [], []];
    const face = [];
    for (const [i, j] of this.mesh.lines) {
      const d = (scr[i].depth + scr[j].depth) / 2;
      if (pts[i].g === 'face' && pts[j].g === 'face') face.push([i, j, d]);
      else bands[Math.min(3, Math.floor(d * 4))].push([i, j]);
    }
    const lineAlpha = this.still ? [0.1, 0.16, 0.34, 0.6] : [0.08, 0.14, 0.32, 0.55];
    bands.forEach((list, b) => {
      ctx.beginPath();
      for (const [i, j] of list) {
        ctx.moveTo(scr[i].x, scr[i].y);
        ctx.lineTo(scr[j].x, scr[j].y);
      }
      ctx.strokeStyle = `rgba(${b < 2 ? CRIMSON : GOLD}, ${lineAlpha[b]})`;
      ctx.lineWidth = b < 2 ? 0.8 : 1;
      ctx.stroke();
    });
    /* face features: brighter on the side that faces the camera */
    ctx.lineWidth = this.still ? 1.1 : 1.35;
    ctx.lineCap = 'round';
    for (const front of [false, true]) {
      ctx.beginPath();
      for (const [i, j, d] of face) {
        if ((d > 0.55) !== front) continue;
        ctx.moveTo(scr[i].x, scr[i].y);
        ctx.lineTo(scr[j].x, scr[j].y);
      }
      ctx.strokeStyle = front ? `rgba(${EMBER}, 0.85)` : `rgba(${CRIMSON}, 0.25)`;
      ctx.stroke();
    }
    /* vertices: dots, lit up as the scan line passes */
    if (!this.still) {
      for (let b = 0; b < 3; b += 1) {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 1) {
          const p = scr[i];
          const band = p.depth > 0.62 ? 2 : p.depth > 0.45 ? 1 : 0;
          if (band !== b) continue;
          const r = 0.6 + b * 0.5;
          ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
        }
        ctx.fillStyle = `rgba(${GOLD}, ${[0.18, 0.45, 0.9][b]})`;
        ctx.fill();
      }
      if (scanOn) {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 1) {
          const p = scr[i];
          if (p.depth < 0.45 || Math.abs(p.y - scanY) > 7) continue;
          ctx.rect(p.x - 1.3, p.y - 1.3, 2.6, 2.6);
        }
        ctx.fillStyle = 'rgba(255, 240, 214, 0.75)';
        ctx.fill();
        const grad = ctx.createLinearGradient(0, scanY - 24, 0, scanY + 2);
        grad.addColorStop(0, `rgba(${GOLD}, 0)`);
        grad.addColorStop(1, `rgba(${GOLD}, 0.1)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, scanY - 24, w, 26);
      }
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
