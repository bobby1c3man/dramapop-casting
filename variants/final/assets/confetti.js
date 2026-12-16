// Brand-shaped confetti for the success moment: DramaPop marks (rounded gradient squares with a play triangle), lime stars and neon strips, Canvas 2D physics, removes itself when done
const COLORS = ['#c6ff3d', '#ff8a3d', '#bba0ff', '#ff4d9d', '#fbf7ff'];

function star(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const rr = i % 2 ? r * 0.38 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function mark(ctx, s, grad) {
  const r = s * 0.28;
  const h = s / 2;
  ctx.beginPath();
  ctx.moveTo(-h + r, -h);
  ctx.arcTo(h, -h, h, h, r);
  ctx.arcTo(h, h, -h, h, r);
  ctx.arcTo(-h, h, -h, -h, r);
  ctx.arcTo(-h, -h, h, -h, r);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-s * 0.12, -s * 0.2);
  ctx.lineTo(s * 0.22, 0);
  ctx.lineTo(-s * 0.12, s * 0.2);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
}

/* how many pieces this device gets: none on Save-Data, fewer on four cores or less or 2 GB or less of memory */
export function confettiCount({ connection, hardwareConcurrency, deviceMemory } = {}) {
  if (connection?.saveData) return 0;
  if ((hardwareConcurrency && hardwareConcurrency <= 4) || (deviceMemory && deviceMemory <= 2)) return 70;
  return 150;
}

export function burstConfetti({ x, y, count = confettiCount(globalThis.navigator || {}) } = {}) {
  if (!count) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth;
  const H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }
  ctx.scale(dpr, dpr);
  const ox = x ?? W / 2;
  const oy = y ?? H * 0.38;
  const pieces = [];
  const spawn = (px, py, angleMin, angleMax, n, power) => {
    for (let i = 0; i < n; i += 1) {
      const a = angleMin + Math.random() * (angleMax - angleMin);
      const v = power * (0.45 + Math.random() * 0.75);
      const kind = Math.random();
      pieces.push({
        x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 14,
        flip: Math.random() * Math.PI * 2, vf: 6 + Math.random() * 8,
        size: kind < 0.34 ? 16 + Math.random() * 10 : 8 + Math.random() * 8,
        kind: kind < 0.34 ? 'mark' : kind < 0.62 ? 'star' : 'strip',
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    }
  };
  spawn(ox, oy, 0, Math.PI * 2, Math.round(count * 0.55), 900);
  spawn(-10, H + 10, -Math.PI * 0.42, -Math.PI * 0.22, Math.round(count * 0.22), 1300);
  spawn(W + 10, H + 10, -Math.PI * 0.78, -Math.PI * 0.58, Math.round(count * 0.22), 1300);

  let last = performance.now();
  const start = last;
  const step = (now) => {
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, W, H);
    let alive = 0;
    for (const p of pieces) {
      p.vy += 1100 * dt;
      p.vx *= 1 - 1.6 * dt;
      p.vy *= 1 - 1.2 * dt;
      p.x += p.vx * dt + Math.sin(p.flip) * 0.6;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.flip += p.vf * dt;
      if (p.y > H + 40) continue;
      alive += 1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.abs(Math.cos(p.flip)) * 0.85 + 0.15);
      if (p.kind === 'mark') {
        const g = ctx.createLinearGradient(-p.size / 2, -p.size / 2, p.size / 2, p.size / 2);
        g.addColorStop(0, '#ff4d9d');
        g.addColorStop(1, '#8251ec');
        mark(ctx, p.size, g);
      } else if (p.kind === 'star') {
        ctx.fillStyle = p.color;
        star(ctx, p.size * 0.6);
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.18, -p.size * 0.6, p.size * 0.36, p.size * 1.2);
      }
      ctx.restore();
    }
    if (alive && now - start < 6000) requestAnimationFrame(step);
    else canvas.remove();
  };
  requestAnimationFrame(step);
}
