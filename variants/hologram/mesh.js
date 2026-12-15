// Holographic face-scan head for the hologram casting page: a procedural 3D head mesh, its projection, and a Canvas 2D renderer that turns to each photo angle
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const g = (v, s) => Math.exp(-(v / s) * (v / s));

/* face-space deformations applied to the front of an ellipsoid; X right, Y up, Z toward the viewer */
function frontBumps(X, Y, fw) {
  let dz = 0;
  // nose: grows from the bridge to the tip, then tucks under to the lip
  const ramp = Y > 0.14 ? 0 : Y > -0.19 ? (0.14 - Y) / 0.33 : Math.max(0, 1 - (-0.19 - Y) / 0.08);
  dz += 0.27 * ramp ** 1.3 * g(X, 0.085 + 0.05 * ramp);
  dz += 0.06 * g(Y - 0.27, 0.07) * g(X, 0.45);
  dz -= 0.08 * (g(X - 0.26, 0.11) + g(X + 0.26, 0.11)) * g(Y - 0.12, 0.07);
  dz += 0.05 * g(X, 0.17) * g(Y + 0.44, 0.05);
  dz += 0.04 * g(X, 0.15) * g(Y + 0.53, 0.045);
  dz += 0.1 * g(X, 0.2) * g(Y + 0.8, 0.1);
  return dz * fw;
}

export function buildHead({ rows = 24, cols = 36 } = {}) {
  const verts = new Float32Array(rows * cols * 3);
  let k = 0;
  for (let i = 0; i < rows; i += 1) {
    const th = 0.05 + ((i + 0.5) / rows) * Math.PI * 0.86;
    for (let j = 0; j < cols; j += 1) {
      const ph = -Math.PI + (j / cols) * TAU;
      const x = Math.sin(th) * Math.sin(ph);
      const y = Math.cos(th);
      const z = Math.sin(th) * Math.cos(ph);
      let X = x * 0.74;
      const Y = y * 1.1 + 0.05;
      let Z = z * (z < 0 ? 1.02 : 0.88);
      if (Y < -0.2) {
        const t = Math.min(1, (-0.2 - Y) / 0.85);
        X *= 1 - 0.38 * t ** 1.4;
        Z *= z < 0 ? 1 - 0.45 * t : 1 - 0.1 * t;
      }
      if (z < 0 && Y > -0.1) Z *= 1.06 + 0.06 * Math.max(0, Y);
      const fw = Math.max(0, Math.cos(ph)) ** 2;
      X *= 1 + 0.04 * g(Y + 0.02, 0.15) * fw;
      Z += frontBumps(X, Y, fw);
      X += Math.sign(x) * 0.07 * g(Y - 0.02, 0.16) * g(z, 0.18);
      verts[k++] = X; verts[k++] = Y; verts[k++] = Z;
    }
  }
  return { rows, cols, verts };
}

function frontZ(X, Y) {
  const x = X / 0.74;
  const y = (Y - 0.05) / 1.1;
  const z0 = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const cosPh = z0 / Math.max(1e-3, Math.hypot(x, z0));
  const t = Y < -0.2 ? Math.min(1, (-0.2 - Y) / 0.85) : 0;
  return z0 * 0.88 * (1 - 0.1 * t) + frontBumps(X, Y, cosPh * cosPh) + 0.015;
}

/* polylines for eyes, brows, nose and lips; smile 0..1 lifts the mouth corners and narrows the eyes */
export function buildFeatures(smile = 0) {
  const lines = [];
  const N = 9;
  const at = (X, Y) => [X, Y, frontZ(X, Y)];
  for (const ex of [-0.27, 0.27]) {
    const up = []; const lo = []; const brow = [];
    for (let s = 0; s <= N; s += 1) {
      const u = s / N;
      const X = ex + (u - 0.5) * 0.21;
      up.push(at(X, 0.12 + (0.036 - smile * 0.012) * Math.sin(Math.PI * u)));
      lo.push(at(X, 0.12 - (0.024 - smile * 0.008) * Math.sin(Math.PI * u) + smile * 0.008));
      brow.push(at(ex + (u - 0.5) * 0.26, 0.245 + 0.032 * Math.sin(Math.PI * u) + (ex < 0 ? -0.01 : -0.01) * u));
    }
    lines.push({ kind: 'eye', pts: up }, { kind: 'eye', pts: lo }, { kind: 'brow', pts: brow });
    lines.push({ kind: 'iris', pts: [at(ex, 0.118)] });
  }
  lines.push({ kind: 'nose', pts: [at(-0.075, -0.17), at(-0.06, -0.205), at(-0.025, -0.215), at(0, -0.2), at(0.025, -0.215), at(0.06, -0.205), at(0.075, -0.17)] });
  lines.push({ kind: 'nose', pts: [at(-0.04, 0.08), at(-0.05, -0.02), at(-0.065, -0.12)] });
  const mouth = []; const lower = [];
  for (let s = 0; s <= 12; s += 1) {
    const u = (s / 12) * 2 - 1;
    const X = u * (0.17 + smile * 0.03);
    mouth.push(at(X, -0.46 + smile * 0.05 * u * u - 0.008 * (1 - u * u)));
    lower.push(at(X * 0.86, -0.5 - (0.035 + smile * 0.02) * (1 - u * u) + smile * 0.04 * u * u));
  }
  lines.push({ kind: 'lip', pts: mouth }, { kind: 'lip', pts: lower });
  return lines;
}

/* neck rings and a shoulder shell, shown for the "до плечей" angle */
export function buildBody() {
  const neck = [];
  for (let r = 0; r < 4; r += 1) {
    const Y = -0.82 - r * 0.15;
    const ring = [];
    for (let j = 0; j <= 20; j += 1) {
      const ph = (j / 20) * TAU;
      ring.push([Math.sin(ph) * 0.26, Y, Math.cos(ph) * 0.28 - 0.06]);
    }
    neck.push(ring);
  }
  const torso = [];
  const at = (u, b) => {
    const a = Math.abs(u);
    const slope = clamp((a - 0.18) / 0.65, 0, 1);
    const drop = a > 0.84 ? (a - 0.84) * 3.2 : 0;
    const X = u * 1.22 - Math.sign(u) * drop * 0.12;
    const Y = -1.16 - 0.3 * slope * slope * (3 - 2 * slope) - drop - b * 0.22 * (1 - slope * 0.3);
    return [X, Y, (0.36 - 0.04 * b) * Math.sqrt(Math.max(0, 1 - u * u * 0.9)) - 0.08];
  };
  for (let b = 0; b <= 3; b += 1) {
    const row = [];
    for (let a = 0; a <= 24; a += 1) row.push(at((a / 24) * 2 - 1, b));
    torso.push(row);
  }
  for (let a = 0; a <= 24; a += 2) torso.push([0, 1, 2, 3].map((b) => at((a / 24) * 2 - 1, b)));
  return { neck, torso };
}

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

export function projectHead(head, pose, view) {
  const n = head.rows * head.cols;
  const sx = new Float32Array(n); const sy = new Float32Array(n); const sz = new Float32Array(n);
  projectInto(head.verts, n, pose, view, sx, sy, sz);
  return { sx, sy, sz };
}

function projectInto(verts, n, pose, view, sx, sy, sz) {
  const rot = rotator(pose);
  const tmp = [0, 0, 0];
  const d = 4.2;
  const scale = view.scale * (pose.zoom || 1);
  const lift = (pose.shoulders || 0) * 0.55;
  for (let i = 0; i < n; i += 1) {
    rot(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2], tmp);
    const s = (scale * d) / (d - tmp[2]);
    sx[i] = view.cx + tmp[0] * s;
    sy[i] = view.cy - (tmp[1] + lift) * s;
    sz[i] = tmp[2];
  }
}

const HOLO = ['#7cf6ff', '#8ab8ff', '#b99dff', '#ff9bd6', '#ffd0a8', '#9dffd0'];
const ALPHAS = [0.07, 0.2, 0.42, 0.78];

export const EYE_TINT = { brown: '#b0703f', hazel: '#c9a55a', green: '#5fd27a', blue: '#66b8ff', gray: '#b9c6d6', other: '#ff9bd6' };
export const HAIR_TINT = { black: '#7d84a8', dark_brown: '#a8714c', light_brown: '#c99b6a', blonde: '#ffe08a', red: '#ff7a45', gray: '#dfe3ee', other: '#c79bff' };

/* Canvas renderer. Modes: hero (particles assemble, sways), stage (follows a pose), mini (one static frame). */
export class HoloHead {
  constructor(canvas, { mode = 'stage', reduced = false, pose = {}, lineScale = 1 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = mode;
    this.reduced = reduced;
    this.lineScale = lineScale;
    this.head = buildHead(mode === 'mini' ? { rows: 16, cols: 24 } : {});
    this.n = this.head.rows * this.head.cols;
    this.sx = new Float32Array(this.n); this.sy = new Float32Array(this.n); this.sz = new Float32Array(this.n);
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
    this.frameGap = matchMedia('(pointer: coarse)').matches ? 30 : 15;
    this.lastDraw = 0;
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

  makeScatter() {
    const s = new Float32Array(this.n * 3);
    for (let i = 0; i < this.n; i += 1) {
      const a = Math.random() * TAU; const b = Math.acos(Math.random() * 2 - 1); const r = 1.6 + Math.random() * 1.6;
      s[i * 3] = Math.sin(b) * Math.cos(a) * r; s[i * 3 + 1] = Math.cos(b) * r; s[i * 3 + 2] = Math.sin(b) * Math.sin(a) * r;
    }
    return { from: s, verts: new Float32Array(this.head.verts), start: performance.now() + 150, dur: 1700 };
  }

  size() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setPose(p, { sweep = true } = {}) {
    Object.assign(this.target, p);
    if (sweep) this.sweepAt = performance.now();
    if (this.reduced || !this.running) { Object.assign(this.cur, this.target); this.smileNow = this.target.smile || 0; this.features = buildFeatures(this.smileNow); }
    this.kick();
  }

  setTint(t) { Object.assign(this.tint, t); this.kick(); }
  setSway(on) { this.sway = on; this.kick(); }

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
    const k = 1 - Math.exp(-dt * 5);
    for (const key of ['yaw', 'pitch', 'roll', 'zoom', 'shoulders']) this.cur[key] += (this.target[key] - this.cur[key]) * k;
    const sm = this.smileNow + ((this.target.smile || 0) - this.smileNow) * k;
    if (Math.abs(sm - this.smileNow) > 0.002) { this.smileNow = sm; this.features = buildFeatures(sm); }
  }

  draw(now) {
    const { ctx, w, h } = this;
    const t = (now - this.t0) / 1000;
    ctx.clearRect(0, 0, w, h);
    const pose = { ...this.cur };
    if (this.sway && !this.reduced) {
      pose.yaw += Math.sin(t * 0.55) * (this.mode === 'hero' ? 0.42 : 0.05);
      pose.pitch += Math.sin(t * 0.8) * 0.03;
    }
    const view = { cx: w / 2, cy: h * 0.5, scale: Math.min(w, h) * 0.36 };
    let verts = this.head.verts;
    let pAssemble = 1;
    if (this.assemble) {
      const a = this.assemble;
      const p = clamp((now - a.start) / a.dur, 0, 1);
      pAssemble = p;
      if (p >= 1) this.assemble = null;
      else {
        const base = this.head.verts;
        for (let i = 0; i < this.n; i += 1) {
          const yy = base[i * 3 + 1];
          const local = clamp(p * 1.6 - (1 - (yy + 1.1) / 2.3) * 0.6, 0, 1);
          const e = 1 - (1 - local) ** 3;
          for (let c = 0; c < 3; c += 1) a.verts[i * 3 + c] = a.from[i * 3 + c] + (base[i * 3 + c] - a.from[i * 3 + c]) * e;
        }
        verts = a.verts;
      }
    }
    projectInto(verts, this.n, pose, view, this.sx, this.sy, this.sz);

    // soft core glow
    const glow = ctx.createRadialGradient(view.cx, view.cy, 0, view.cx, view.cy, view.scale * 1.5);
    glow.addColorStop(0, 'rgba(120, 140, 255, 0.16)');
    glow.addColorStop(1, 'rgba(120, 140, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const sweepP = this.reduced ? -1 : ((now - this.sweepAt) / 1400);
    const loopScan = this.mode !== 'mini' && !this.reduced ? ((t * 0.32) % 1) : -1;
    const scanY = sweepP >= 0 && sweepP < 1 ? view.cy - view.scale * 1.3 + sweepP * view.scale * 2.9 : (loopScan >= 0 ? view.cy - view.scale * 1.4 + loopScan * view.scale * 3 : -9999);
    const hotBand = view.scale * 0.07;

    const { rows, cols } = this.head;
    const paths = new Map();
    const pathFor = (key) => { let p = paths.get(key); if (!p) { p = new Path2D(); paths.set(key, p); } return p; };
    const base = this.head.verts;
    const shift = this.reduced ? 0 : t * 0.12;
    const hair = this.tint.hair ? HAIR_TINT[this.tint.hair] : null;
    const seg = (a, b) => {
      const za = this.sz[a]; const zb = this.sz[b];
      const f = clamp(((za + zb) / 2 + 0.35) / 1.15, 0, 1);
      const ab = Math.min(3, Math.floor(f * 4));
      const my = (this.sy[a] + this.sy[b]) / 2;
      let key;
      if (Math.abs(my - scanY) < hotBand && f > 0.2) key = 'hot';
      else {
        const by = base[a * 3 + 1]; const bz = base[a * 3 + 2];
        if (hair && (by > 0.52 || (bz < -0.05 && by > -0.25))) key = `hair|${ab}`;
        else {
          const hv = by * 0.45 + base[a * 3] * 0.3 + shift;
          const ci = ((Math.floor(hv * 6) % 6) + 6) % 6;
          key = `${ci}|${ab}`;
        }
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
    const lw = Math.max(0.6, view.scale / 160) * this.lineScale;
    ctx.lineWidth = lw;
    for (const [key, p] of paths) {
      if (key === 'hot') continue;
      const [c, ab] = key.split('|');
      ctx.globalAlpha = ALPHAS[Number(ab)] * (0.35 + 0.65 * pAssemble);
      ctx.strokeStyle = c === 'hair' ? hair : HOLO[Number(c)];
      ctx.stroke(p);
    }
    if (paths.has('hot')) {
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#eafcff';
      ctx.lineWidth = lw * 1.15;
      ctx.stroke(paths.get('hot'));
      ctx.lineWidth = lw;
    }

    // vertex sparks on the facing side
    ctx.fillStyle = '#e8f6ff';
    const dots = new Path2D();
    const ds = Math.max(1, lw * 1.4);
    for (let i = 0; i < this.n; i += 2) {
      if (this.sz[i] > 0.35) dots.rect(this.sx[i] - ds / 2, this.sy[i] - ds / 2, ds, ds);
    }
    ctx.globalAlpha = 0.55 * pAssemble;
    ctx.fill(dots);

    // features: only the parts that face the viewer
    if (pAssemble > 0.85) {
      const rot = rotator(pose);
      const tmp = [0, 0, 0];
      const d = 4.2;
      const scale = view.scale * (pose.zoom || 1);
      const lift = (pose.shoulders || 0) * 0.55;
      const proj = (p) => { rot(p[0], p[1], p[2], tmp); const s = (scale * d) / (d - tmp[2]); return [view.cx + tmp[0] * s, view.cy - (tmp[1] + lift) * s, tmp[2]]; };
      ctx.lineWidth = lw * 1.5;
      ctx.strokeStyle = '#f4fbff';
      for (const f of this.features) {
        if (f.kind === 'iris') {
          const [x, y, z] = proj(f.pts[0]);
          if (z < 0.25) continue;
          const r = view.scale * (pose.zoom || 1) * 0.034;
          ctx.globalAlpha = clamp((z - 0.25) * 2.5, 0, 1);
          ctx.fillStyle = this.tint.eye ? EYE_TINT[this.tint.eye] : '#9ff3ff';
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, TAU); ctx.fill();
          continue;
        }
        const pts = f.pts.map(proj);
        const vis = pts.reduce((s, p) => s + p[2], 0) / pts.length;
        if (vis < 0.2) continue;
        ctx.globalAlpha = clamp((vis - 0.2) * 2, 0, 0.95);
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      const turn = Math.abs(Math.sin(pose.yaw || 0));
      if (turn > 0.3) {
        const j0 = this.head.cols / 2;
        ctx.globalAlpha = clamp((turn - 0.3) * 2.2, 0, 1);
        ctx.strokeStyle = '#e9fbff';
        ctx.lineWidth = lw * 1.7;
        ctx.beginPath();
        for (let i = 0; i < this.head.rows; i += 1) {
          const v = i * this.head.cols + j0;
          if (i) ctx.lineTo(this.sx[v], this.sy[v]); else ctx.moveTo(this.sx[v], this.sy[v]);
        }
        ctx.stroke();
      }
      ctx.lineWidth = lw;
      const neck = new Path2D();
      for (const line of this.body.neck) line.map(proj).forEach(([x, y], i) => (i ? neck.lineTo(x, y) : neck.moveTo(x, y)));
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = '#8ab8ff';
      ctx.stroke(neck);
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
      band.addColorStop(0.5, 'rgba(255, 255, 255, 0.9)');
      band.addColorStop(1, 'rgba(124, 246, 255, 0)');
      ctx.fillStyle = band;
      ctx.fillRect(view.cx - view.scale * 1.3, scanY - hotBand * 3, view.scale * 2.6, hotBand * 6);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }

  destroy() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.io?.disconnect();
  }
}
