// Episodes casting controller: episode flow with cinematic cuts, story bars, the sculpted-head photo guide that demonstrates each turn, the scene strip, the glowing signature pad, validation, submit, Back-button history and the credits finale
import {
  PHOTO_ANGLES, EYE_COLORS, HAIR_COLORS, GENDERS, COUNTRIES,
  validateApplication, fitWithin, buildPayload,
} from '../../lib/casting.js';
import { campaignParams } from '../../lib/visit.js';
import { EPISODES, stepOf, stepErrors, orderedErrors, firstErrorStep, stepProgress, firstName, SHORT_HINTS } from './steps.js';
import { poseFor, drawHead, cueFor } from './mesh.js';

const config = () => ({ brand: 'DramaPop', metaPixelId: '', posthogKey: '', posthogHost: 'https://us.i.posthog.com', endpoint: '', debug: false, ...(window.CASTING_CONFIG || {}) });
const CFG = config();
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.85;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const real = (v) => typeof v === 'string' && v && !v.startsWith('REPLACE');
const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const reduced = () => motionQuery.matches;
const canAnimate = () => !reduced() && typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const form = $('#casting-form');
const photos = {};
const openedAt = Date.now();
let started = false;
let fullAttempted = false;
const attemptedSteps = new Set();
let current = -1; // -1 opening, 0..4 episodes, 5 finale
let furthest = -1;
let busyCut = false;

/* ---------- tracking: PostHog and the Meta pixel load after the page; no personal data goes to either ---------- */
const visit = { ...campaignParams(location.search), landing_url: location.href, referrer: document.referrer || '' };
const eventProps = { page: 'casting', ...campaignParams(location.search) };
const pending = [];
let posthog = null;
let fbq = null;
window.__castingEvents = [];

function log(sink, args) {
  window.__castingEvents.push({ sink, args, ts: Date.now() });
  if (!CFG.debug) return;
  const box = $('[data-debug]');
  box.hidden = false;
  box.textContent = window.__castingEvents.slice(-12).map((e) => `${e.sink} ${JSON.stringify(e.args)}`).join('\n');
}

function capture(name, props = {}) {
  const all = { ...eventProps, ...props };
  log('posthog', [name, all]);
  if (posthog) posthog.capture(name, all);
  else pending.push([name, all]);
}

function meta(...args) {
  log('fbq', args);
  if (fbq) fbq(...args);
}

async function startTracking() {
  try {
    const vendors = await import('../../lib/vendors.js');
    if (real(CFG.metaPixelId)) {
      fbq = vendors.loadMetaPixel(CFG.metaPixelId);
      meta('track', 'PageView');
    }
    if (real(CFG.posthogKey)) {
      posthog = await vendors.loadPostHog(CFG.posthogKey, CFG.posthogHost, {
        capture_pageview: false, autocapture: false, disable_session_recording: true, persistence: 'localStorage+cookie',
      });
      for (const [name, props] of pending.splice(0)) posthog.capture(name, props);
    }
  } catch (err) {
    console.warn('Tracking unavailable; the form still works.', err?.message || err);
  }
}

/* ---------- option lists ---------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const EYE_DOT = {
  brown: ['#5a3315', '#2b170a'], hazel: ['#8a6a2c', '#4d5a24'], green: ['#4f8f4f', '#1f4a2a'], blue: ['#5d9ad8', '#22477a'],
  gray: ['#9aa3ad', '#4a525c'], other: null,
};
const HAIR_DOT = {
  black: ['#2a2530', '#0b090d'], dark_brown: ['#5a3a26', '#2a1a10'], light_brown: ['#b08a5e', '#6e5236'], blonde: ['#f1d89a', '#c9a75c'],
  red: ['#c4532e', '#7a2812'], gray: ['#d4d4d8', '#8a8a90'], other: null,
};
const RAINBOW = 'conic-gradient(#ff4d9d, #ffd166, #6fe9ff, #8251ec, #ff4d9d)';
function eyeDot(v) {
  const c = EYE_DOT[v];
  if (!c) return RAINBOW;
  return `radial-gradient(circle at 50% 50%, #050307 0 26%, ${c[0]} 29% 52%, ${c[1]} 66%, #120c08 70%), #fff`;
}
function hairDot(v) {
  const c = HAIR_DOT[v];
  if (!c) return RAINBOW;
  return `repeating-linear-gradient(115deg, ${c[0]} 0 3px, ${c[1]} 3px 5px, ${c[0]} 5px 9px)`;
}

function fillOptions() {
  const country = $('[data-options="country"]');
  country.innerHTML = COUNTRIES.map((o) => `<option value="${esc(o.value)}"${o.value === 'UA' ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  $('[data-options="gender"]').innerHTML = GENDERS.map((o) => `<label class="choice"><input type="radio" name="gender" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join('');
  const swatch = (name, list, paint) => list.map((o) => `<label class="swatch"><input type="radio" name="${name}" value="${esc(o.value)}"><span><span class="dot" style="background:${paint(o.value)}"></span>${esc(o.label)}</span></label>`).join('');
  $('[data-options="eye_color"]').innerHTML = swatch('eye_color', EYE_COLORS, eyeDot);
  $('[data-options="hair_color"]').innerHTML = swatch('hair_color', HAIR_COLORS, hairDot);
}

/* ---------- head renderer: hero, monitor guide and static scene thumbnails ---------- */
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const POSE_KEYS = ['yaw', 'pitch', 'smile', 'zoom', 'body'];
const DEMO = { rest: 0.5, turn: 0.9, hold: 1.7, back: 0.5 }; // seconds: front, turn into the pose, hold it, ease back

class HeadView {
  constructor(canvas, style) {
    this.canvas = canvas;
    this.style = style;
    this.ctx = canvas.getContext('2d');
    this.pose = poseFor('front');
    this.target = poseFor('front');
    this.cue = { dir: null, amount: 0 };
    this.demoAt = 0;
    this.glow = 0;
    this.visible = true;
    this.active = style === 'hero';
    this.cost = 0;
    this.frame = 0;
    this.w = 0;
    this.h = 0;
  }
  // the guide shows the move: from facing the camera it turns into the pose, holds it, and eases back; delay lets a "take" finish first
  setTarget(key, { delay = 0 } = {}) {
    this.target = poseFor(key);
    this.cue = cueFor(key);
    this.demoAt = performance.now() / 1000 + delay - DEMO.rest;
    if (reduced()) { this.pose = { ...this.target }; this.draw(0); }
  }
  pulse() { this.glow = 1; if (reduced()) this.draw(0); }
  fit() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return false;
    const pw = Math.round(w * DPR());
    const ph = Math.round(h * DPR());
    if (pw !== this.w || ph !== this.h) {
      this.w = pw; this.h = ph;
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    return true;
  }
  desired(t) {
    const tg = this.target;
    if (this.style === 'hero') return { ...tg, yaw: Math.sin(t * 0.45) * 70, pitch: Math.sin(t * 0.7) * 8, smile: (Math.sin(t * 0.9) + 1) / 2, body: Math.sin(t * 0.45) * 10 };
    if (!this.cue.dir) return { ...tg, yaw: tg.yaw + Math.sin(t * 1.1) * 4, pitch: tg.pitch + Math.sin(t * 0.8) * 2 };
    const cycle = DEMO.rest + DEMO.turn + DEMO.hold + DEMO.back;
    const ph = ((t - this.demoAt) % cycle + cycle) % cycle;
    let k;
    if (t < this.demoAt + DEMO.rest) k = 0;
    else if (ph < DEMO.rest) k = 0;
    else if (ph < DEMO.rest + DEMO.turn) k = ease((ph - DEMO.rest) / DEMO.turn);
    else if (ph < DEMO.rest + DEMO.turn + DEMO.hold) k = 1;
    else k = 1 - ease((ph - DEMO.rest - DEMO.turn - DEMO.hold) / DEMO.back);
    const out = {};
    for (const key of POSE_KEYS) out[key] = (key === 'smile' || key === 'zoom' ? tg[key] : tg[key] * k);
    out.yaw += Math.sin(t * 1.1) * 2;
    return out;
  }
  step(dt, t) {
    const want = this.desired(t);
    const k = Math.min(1, dt * (this.style === 'hero' ? 20 : 7));
    for (const key of POSE_KEYS) this.pose[key] += ((want[key] ?? 0) - (this.pose[key] ?? 0)) * k;
    this.glow = Math.max(0, this.glow - dt * 1.4);
    // a slow device draws the head every other frame instead of dropping the page's frames
    this.frame += 1;
    if (this.cost > 9 && this.frame % 2) return;
    const t0 = performance.now();
    this.draw(t);
    this.cost = this.cost * 0.9 + (performance.now() - t0) * 0.1;
  }
  draw(t) {
    if (!this.fit()) return;
    const { ctx, w, h } = this;
    ctx.clearRect(0, 0, w, h);
    let pose = this.pose;
    if (reduced()) pose = this.style === 'hero' ? { ...this.target, yaw: -28, pitch: 4, smile: 0.6, body: -4 } : { ...this.target };
    const d = DPR();
    // keep the head clear of REC and the count at the top and of the scene caption at the bottom
    const inset = this.style === 'hero' ? { top: 48 * d, bottom: 28 * d } : { top: 44 * d, bottom: 78 * d };
    const orbit = this.style === 'hero' && !reduced();
    if (orbit) drawOrbit(ctx, w, h, t, false);
    drawHead(ctx, w, h, pose, { style: 'guide', glow: this.glow, time: reduced() ? 0 : t, dpr: d, cue: this.style === 'guide' ? this.cue : null, inset });
    if (orbit) drawOrbit(ctx, w, h, t, true);
  }
}

// particles circle the head: the far half is drawn before the head, the near half after it
function drawOrbit(ctx, w, h, t, near) {
  const size = Math.min(w, h);
  const cx = w / 2; const cy = h * 0.4; const rx = Math.min(w * 0.44, size * 0.62); const ry = size * 0.1;
  for (let i = 0; i < 28; i += 1) {
    const a = t * 0.6 + (i / 28) * Math.PI * 2;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry + Math.sin(a * 3 + i) * 4;
    const depth = (Math.sin(a) + 1) / 2;
    if ((Math.sin(a) > 0) !== near) continue;
    ctx.globalAlpha = 0.25 + depth * 0.6;
    ctx.fillStyle = i % 3 ? '#ffd166' : '#6fe9ff';
    ctx.beginPath();
    ctx.arc(x, y, (1 + depth * 2) * DPR(), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

const views = [];
let rafId = 0;
let lastT = 0;
function loop(now) {
  rafId = 0;
  const t = now / 1000;
  const dt = lastT ? Math.min(0.1, t - lastT) : 0.016;
  lastT = t;
  let any = false;
  for (const v of views) {
    if (v.active && v.visible) { v.step(dt, t); any = true; }
  }
  if (any && !document.hidden && !reduced()) rafId = requestAnimationFrame(loop);
  else lastT = 0;
}
function kick() {
  if (reduced()) { for (const v of views) if (v.active) v.draw(0); return; }
  if (!rafId && !document.hidden) rafId = requestAnimationFrame(loop);
}
function watchView(v) {
  views.push(v);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      for (const e of entries) v.visible = e.isIntersecting;
      kick();
    }).observe(v.canvas);
  }
}
// CSS loops (backdrop drift, grain, sheen, REC) stop with the tab, like the canvas loops
document.addEventListener('visibilitychange', () => {
  document.documentElement.classList.toggle('is-away', document.hidden);
  if (!document.hidden) kick();
});

let heroView = null;
let guideView = null;
function setupHeads() {
  try {
    heroView = new HeadView($('[data-hero-canvas]'), 'hero');
    guideView = new HeadView($('[data-guide-canvas]'), 'guide');
    watchView(heroView);
    watchView(guideView);
    kick();
  } catch (err) {
    console.warn('Head guide unavailable', err?.message || err);
  }
}

// the scene cards' pose heads are drawn once, one per frame, so opening the photo step never stalls a phone
let thumbsDrawn = false;
function drawThumbs() {
  if (thumbsDrawn) return;
  thumbsDrawn = true;
  const list = $$('[data-thumb]');
  const one = () => {
    const c = list.shift();
    if (!c) return;
    try {
      c.width = 180; c.height = 240;
      drawHead(c.getContext('2d'), 180, 240, poseFor(c.dataset.thumb), { style: 'thumb', dpr: 1 });
    } catch { /* decorative */ }
    requestAnimationFrame(one);
  };
  requestAnimationFrame(one);
}

/* ---------- photo scenes ---------- */
const pad2 = (n) => String(n).padStart(2, '0');
function renderSlots() {
  $('[data-slots]').innerHTML = PHOTO_ANGLES.map((a, i) => `
    <li class="scene" data-angle="${a.key}">
      <label class="scene-tile">
        <input class="sr-only" id="ph-${a.key}" type="file" accept="image/*" data-photo-input aria-label="Сцена ${i + 1}: ${esc(a.label)}. ${esc(a.hint)}">
        <canvas class="scene-thumb" data-thumb="${a.key}" aria-hidden="true"></canvas>
        <img class="scene-img" alt="" hidden>
        <span class="scene-num" aria-hidden="true">Сцена ${pad2(i + 1)}</span>
        <span class="scene-stamp" aria-hidden="true"><span class="scene-tick"></span>Знято</span>
        <span class="scene-cap" aria-hidden="true">${esc(a.label)}<span class="scene-state" data-state>Додати</span></span>
        <span class="scene-busy" hidden><span class="spinner" aria-hidden="true"></span>Обробка</span>
      </label>
    </li>`).join('');
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function shrink(file) {
  const { img, url } = await loadImage(file);
  try {
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, MAX_SIDE);
    if (!width) throw new Error('empty image');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) throw new Error('encode');
    return { type: 'image/jpeg', data: await blobToBase64(blob), preview: URL.createObjectURL(blob), bytes: blob.size };
  } finally {
    URL.revokeObjectURL(url);
  }
}

let photoNote = '';
const nextAngle = () => PHOTO_ANGLES.find((a) => !photos[a.key]) || null;

let lastTarget = '';
function updateMonitor({ animate = false, delay = 0 } = {}) {
  const a = nextAngle();
  const count = Object.keys(photos).length;
  $('[data-monitor-count]').textContent = `${count}/${PHOTO_ANGLES.length}`;
  $('[data-monitor]').style.setProperty('--done', String(count / PHOTO_ANGLES.length));
  const idx = a ? PHOTO_ANGLES.indexOf(a) : -1;
  $('[data-monitor-scene]').textContent = a ? `Сцена ${idx + 1} · ${a.label}` : 'Усі 9 сцен знято';
  $('[data-monitor-hint] span').textContent = a ? SHORT_HINTS[a.key] || a.label : 'Можна перезняти';
  let currentEl = null;
  for (const s of $$('.scene')) {
    if (a && s.dataset.angle === a.key) { s.dataset.current = ''; currentEl = s; }
    else delete s.dataset.current;
  }
  const key = a ? a.key : 'front_smile';
  if (guideView && key !== lastTarget) { guideView.setTarget(key, { delay }); lastTarget = key; }
  if (currentEl) revealScene(currentEl);
  if (animate) {
    const m = $('[data-monitor]');
    m.classList.remove('pulse');
    void m.offsetWidth;
    m.classList.add('pulse');
  }
  updateActions();
  updateStories();
}

// on a phone the scenes are a swipeable strip: the current scene slides into view beside the guide; on a desktop the page scrolls to a hidden one
function revealScene(el) {
  const strip = $('[data-slots]');
  if (!strip) return;
  if (strip.scrollWidth <= strip.clientWidth + 1) {
    if (current !== 3) return;
    const b = el.getBoundingClientRect();
    const bar = $('[data-actions]').getBoundingClientRect();
    if (b.bottom > bar.top - 8) window.scrollBy({ top: b.bottom - bar.top + 24, behavior: reduced() ? 'auto' : 'smooth' });
    return;
  }
  const left = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
  if (typeof strip.scrollTo === 'function') strip.scrollTo({ left: Math.max(0, left), behavior: reduced() ? 'auto' : 'smooth' });
  else strip.scrollLeft = Math.max(0, left);
}

// the shot freezes on the monitor for a beat, stamped, before the head turns to the next scene
let takeTimer = 0;
function showTake(src, label) {
  if (reduced() || current !== 3) return false;
  const m = $('[data-monitor]');
  const img = $('[data-take]');
  img.src = src;
  $('[data-take-label]').textContent = label;
  m.classList.remove('is-take');
  void m.offsetWidth;
  m.classList.add('is-take');
  clearTimeout(takeTimer);
  takeTimer = setTimeout(() => m.classList.remove('is-take'), 1150);
  return true;
}

function flash() {
  if (reduced()) return;
  const f = $('[data-flash]');
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
}

async function setPhoto(angle, file) {
  let took = false;
  const slot = $(`.scene[data-angle="${angle}"]`);
  const busy = $('.scene-busy', slot);
  busy.hidden = false;
  try {
    const photo = await shrink(file);
    if (photos[angle]?.preview) URL.revokeObjectURL(photos[angle].preview);
    photos[angle] = photo;
    const img = $('.scene-img', slot);
    img.src = photo.preview;
    img.hidden = false;
    slot.dataset.filled = '';
    delete slot.dataset.invalid;
    $('[data-state]', slot).textContent = 'Перезняти';
    $('input', slot).setAttribute('aria-label', `Сцена ${PHOTO_ANGLES.findIndex((a) => a.key === angle) + 1}: ${PHOTO_ANGLES.find((a) => a.key === angle).label}. Фото додано, торкніться, щоб замінити`);
    if (!reduced()) {
      slot.classList.remove('is-landing');
      void slot.offsetWidth;
      slot.classList.add('is-landing');
    }
    flash();
    took = showTake(photo.preview, `Сцена ${PHOTO_ANGLES.findIndex((a) => a.key === angle) + 1} · Знято`);
    if (guideView) guideView.pulse();
    capture('casting_photo_added', { angle, count: Object.keys(photos).length });
    photoNote = '';
  } catch {
    photoNote = 'Не вдалося відкрити це фото. Спробуйте інше.';
  } finally {
    busy.hidden = true;
    markStarted();
    updateMonitor({ animate: true, delay: took ? 0.95 : 0 });
    refresh();
  }
}

function wirePhotos() {
  $('[data-slots]').addEventListener('change', (e) => {
    const input = e.target.closest('[data-photo-input]');
    if (!input || !input.files?.[0]) return;
    setPhoto(input.closest('.scene').dataset.angle, input.files[0]);
    input.value = '';
  });
  $('[data-photo-many]').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const empty = PHOTO_ANGLES.map((a) => a.key).filter((k) => !photos[k]);
    // one at a time: lighter on phone memory, and each scene lands in turn
    for (const [i, file] of files.slice(0, empty.length).entries()) await setPhoto(empty[i], file);
  });
  $('[data-shoot]').addEventListener('click', () => {
    const a = nextAngle();
    if (a) $(`#ph-${a.key}`).click();
  });
}

/* ---------- signature pad: strokes in CSS pixels, drawn as glowing ink on the page, exported dark on white ---------- */
const strokes = [];
let drawing = null;
let padBox = { width: 0, height: 0 };

// the bitmap is reallocated only when the pad really changed size: a pointermove must not rebuild a canvas
function padSize(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = DPR();
  if (rect.width) padBox = { width: rect.width, height: rect.height };
  const pw = Math.round(rect.width * dpr);
  const ph = Math.round(rect.height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  return { dpr, width: rect.width, height: rect.height };
}

function drawStrokes(ctx, list, { scale = 1, color, width = 2.5 }) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width * scale;
  for (const s of list) {
    ctx.beginPath();
    s.forEach(([x, y], i) => (i ? ctx.lineTo(x * scale, y * scale) : ctx.moveTo(x * scale, y * scale)));
    if (s.length === 1) ctx.lineTo(s[0][0] * scale + 0.1, s[0][1] * scale);
    ctx.stroke();
  }
}

function redrawPad() {
  const canvas = $('[data-signature]');
  const { dpr, width } = padSize(canvas);
  if (!width) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!strokes.length) return;
  ctx.save();
  ctx.shadowColor = '#ff4d9d';
  ctx.shadowBlur = 14 * dpr;
  drawStrokes(ctx, strokes, { scale: dpr, color: 'rgba(255, 120, 190, 0.9)', width: 4 });
  ctx.restore();
  drawStrokes(ctx, strokes, { scale: dpr, color: '#fff6fb', width: 1.8 });
}

// moves are drawn at most once per frame, so a long signature never queues redraws behind the finger
let padRaf = 0;
function schedulePad() {
  if (padRaf) return;
  padRaf = requestAnimationFrame(() => { padRaf = 0; redrawPad(); });
}

function signatureLength() {
  let total = 0;
  for (const s of strokes) for (let i = 1; i < s.length; i += 1) total += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
  return total;
}
const hasSignature = () => signatureLength() >= 40;

async function signaturePng() {
  const canvas = $('[data-signature]');
  const rect = canvas.getBoundingClientRect();
  const box = rect.width ? rect : padBox;
  const out = document.createElement('canvas');
  out.width = Math.round(box.width * 2);
  out.height = Math.round(box.height * 2);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  drawStrokes(ctx, strokes, { scale: 2, color: '#111111' });
  const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
  return { type: 'image/png', data: await blobToBase64(blob) };
}

function signState() {
  const has = hasSignature();
  $('[data-pad]').classList.toggle('has-ink', strokes.length > 0);
  $('[data-signed-ok]').hidden = !has;
  updateStories();
}

function wireSignature() {
  const canvas = $('[data-signature]');
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* older engines */ }
    drawing = [point(e)];
    strokes.push(drawing);
    redrawPad();
    markStarted();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    drawing.push(point(e));
    schedulePad();
  });
  const end = () => {
    if (!drawing) return;
    drawing = null;
    if (padRaf) { cancelAnimationFrame(padRaf); padRaf = 0; }
    redrawPad();
    signState();
    if (isShown('signature')) refresh();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  $('[data-signature-clear]').addEventListener('click', () => {
    strokes.length = 0;
    redrawPad();
    signState();
    if (isShown('signature')) refresh();
  });
  window.addEventListener('resize', redrawPad);
}

function updateSignedAs() {
  const name = String(form.elements.name.value || '').trim().replace(/\s+/g, ' ');
  const date = new Date().toLocaleDateString('uk-UA');
  $('[data-signed-as]').textContent = name ? `Підписуєте як ${name}, ${date}.` : '';
}

/* ---------- validation ---------- */
const FIELD_LABELS = {
  name: "Ім'я та прізвище", age: 'Вік', gender: 'Стать', country: 'Країна', instagram: 'Instagram', email: 'Пошта',
  eye_color: 'Колір очей', hair_color: 'Колір волосся', photos: 'Фото', consent: 'Згода', signature: 'Підпис',
};
const FOCUS_TARGET = {
  gender: () => $('input[name="gender"]:checked') || $('input[name="gender"]'),
  eye_color: () => $('input[name="eye_color"]:checked') || $('input[name="eye_color"]'),
  hair_color: () => $('input[name="hair_color"]:checked') || $('input[name="hair_color"]'),
  photos: () => { const a = nextAngle(); return a ? $(`#ph-${a.key}`) : $('#photos'); },
  signature: () => $('[data-signature]'),
  consent: () => form.elements.consent,
};

function readFields() {
  const f = form.elements;
  const radio = (n) => form.querySelector(`input[name="${n}"]:checked`)?.value;
  return {
    name: f.name.value, age: f.age.value, gender: radio('gender'),
    country: f.country.value, instagram: f.instagram.value, email: f.email.value,
    eye_color: radio('eye_color'), hair_color: radio('hair_color'), consent: f.consent.checked,
  };
}
const validate = () => validateApplication(readFields(), { photos, hasSignature: hasSignature() });

function showError(field, message) {
  const box = $(`[data-error-for="${field}"]`);
  if (!box) return;
  box.textContent = message || '';
  box.hidden = !message;
  const holder = box.closest('.field');
  if (holder) {
    if (message) holder.dataset.invalid = '';
    else delete holder.dataset.invalid;
  }
  const control = form.elements[field];
  if (control && control.setAttribute && !(control instanceof RadioNodeList)) control.setAttribute('aria-invalid', message ? 'true' : 'false');
}

// a field's error shows once its episode was attempted or the full submit ran
const isShown = (field) => fullAttempted || attemptedSteps.has(stepOf(field));

function renderSummary(fields) {
  const summary = $('[data-summary]');
  summary.hidden = !fields.length;
  summary.innerHTML = fields.length
    ? `<p>Перевірте ${fields.length === 1 ? 'одне поле' : `поля (${fields.length})`}:</p><ul>${fields.map((f) => `<li><a href="#" data-goto="${f}">${FIELD_LABELS[f]}</a></li>`).join('')}</ul>`
    : '';
}

function refresh() {
  const result = validate();
  for (const ep of EPISODES) for (const f of ep.fields) showError(f, (f === 'photos' && photoNote) || (isShown(f) ? result.errors[f] : ''));
  for (const slot of $$('.scene')) {
    const missing = isShown('photos') && result.missingPhotos.includes(slot.dataset.angle);
    if (missing) slot.dataset.invalid = '';
    else delete slot.dataset.invalid;
    if (!slot.hasAttribute('data-filled')) $('[data-state]', slot).textContent = missing ? 'Потрібне фото' : 'Додати';
  }
  const bad = orderedErrors(result.errors).filter(isShown);
  // the summary speaks only about the episode on screen; the submit jumps to the first episode with an error
  const scope = bad.filter((f) => stepOf(f) === current);
  renderSummary(scope);
  updateStories(result);
  return result;
}

function shake(field) {
  if (reduced()) return;
  const holder = $(`[data-error-for="${field}"]`)?.closest('.field');
  if (!holder) return;
  holder.classList.remove('shake');
  void holder.offsetWidth;
  holder.classList.add('shake');
}

async function focusField(field) {
  const step = stepOf(field);
  if (step >= 0 && step !== current) await goTo(step, { quick: true });
  const target = FOCUS_TARGET[field] ? FOCUS_TARGET[field]() : form.elements[field];
  if (!target) return;
  const box = target.closest('.field') || target.closest('.scene') || target;
  box.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  if (typeof target.focus === 'function') target.focus({ preventScroll: true });
}

function markStarted() {
  if (started) return;
  started = true;
  capture('casting_form_start', { ms_since_open: Date.now() - openedAt });
}

/* ---------- story bars, recap, action bar ---------- */
function updateStories(result = validate()) {
  const count = Object.keys(photos).length;
  for (const btn of $$('[data-story]')) {
    const i = Number(btn.dataset.story);
    let p = 0;
    if (current === 5) p = 1;
    else if (i <= furthest) p = stepProgress(result.errors, i, count);
    $('.story-fill', btn).style.transform = `scaleX(${p})`;
    btn.disabled = !(i <= furthest && current !== 5 && i !== current);
    if (i === current) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
  }
}

function recapText() {
  const v = readFields();
  const name = firstName(v.name);
  const bits = [];
  if (name) bits.push(`<b>${esc(name)}</b>`);
  if (/^\d{1,3}$/.test(String(v.age).trim())) bits.push(`${esc(String(v.age).trim())} р.`);
  const eye = EYE_COLORS.find((o) => o.value === v.eye_color);
  const hair = HAIR_COLORS.find((o) => o.value === v.hair_color);
  if (eye) bits.push(`очі: ${esc(eye.label.toLowerCase())}`);
  if (hair) bits.push(`волосся: ${esc(hair.label.toLowerCase())}`);
  return bits.length ? `Раніше в серіалі: ${bits.join(' · ')}` : '';
}

function updateActions() {
  const inEp = current >= 0 && current <= 4;
  const next = $('[data-next]');
  const shoot = $('[data-shoot]');
  const submit = $('[data-submit]');
  $('[data-back]').hidden = !inEp || current === 0;
  const isPhotos = current === 3;
  const a = nextAngle();
  shoot.hidden = !(isPhotos && a);
  if (a) $('[data-shoot-text]').textContent = `Зняти сцену ${PHOTO_ANGLES.indexOf(a) + 1} з ${PHOTO_ANGLES.length}`;
  next.hidden = !inEp || current === 4 || (isPhotos && !!a);
  submit.hidden = current !== 4;
}

/* ---------- episode switching with cinematic cuts ---------- */
const liveAnims = [];
function play(el, frames, opts) {
  if (!canAnimate()) return Promise.resolve();
  const anim = el.animate(frames, { fill: 'forwards', ...opts });
  liveAnims.push(anim);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(anim); } };
    anim.onfinish = finish;
    anim.oncancel = finish;
    setTimeout(finish, (opts.duration || 0) + (opts.delay || 0) + 120);
  });
}

function setView(index) {
  const view = index === -1 ? 'intro' : index === 5 ? 'done' : 'ep';
  document.body.dataset.view = view;
  $('[data-intro]').hidden = index !== -1;
  form.hidden = index === -1 || index === 5;
  $('[data-done]').hidden = index !== 5;
  for (const ep of $$('[data-ep]')) ep.hidden = Number(ep.dataset.ep) !== index;
  current = index;
  if (index >= 0 && index <= 4) furthest = Math.max(furthest, index);
  if (heroView) heroView.active = index === -1;
  if (guideView) guideView.active = index === 3;
  $('[data-top-tag]').textContent = index >= 0 && index <= 4 ? `Серія ${pad2(index + 1)} / 05` : index === 5 ? 'Фінал' : 'Кастинг облич';
  const recap = index > 0 && index <= 4 ? $(`[data-ep="${index}"] [data-recap]`) : null;
  if (recap) { const html = recapText(); recap.innerHTML = html; recap.hidden = !html; }
  if (index === 3) { updateMonitor(); drawThumbs(); }
  if (index === 4) {
    redrawPad();
    updateSignedAs();
    $('[data-recap-strip]').innerHTML = PHOTO_ANGLES.map((a) => photos[a.key]?.preview).filter(Boolean).map((src) => `<img src="${src}" alt="">`).join('');
  }
  if (index === 5) showSending(false);
  updateActions();
  refresh();
  window.scrollTo(0, 0);
  kick();
  if (index >= 0 && index <= 4) capture('casting_step_view', { step: EPISODES[index].key });
}

const EFFECTS = ['letterbox', 'letterbox', 'wipe', 'zoom', 'wipe'];

let cutPromise = Promise.resolve();
function goTo(index, opts = {}) {
  if (busyCut || index === current) return cutPromise;
  cutPromise = runCut(index, opts);
  return cutPromise;
}

async function runCut(index, { quick = false } = {}) {
  const forward = index > current;
  if (!canAnimate()) { setView(index); focusHeading(index); return; }
  busyCut = true;
  const cut = $('[data-cut]');
  cut.classList.add('on');
  const main = $('[data-main]');
  try {
    if (!forward || quick) {
      await play(main, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(12px)' }], { duration: 160, easing: 'ease-in' });
      setView(index);
      await play(main, [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
    } else {
      const effect = index === 5 ? 'zoom' : EFFECTS[index] || 'letterbox';
      const top = $('[data-cut-top]'); const bottom = $('[data-cut-bottom]');
      const wipe = $('[data-cut-wipe]'); const black = $('[data-cut-black]'); const card = $('[data-cut-card]');
      $('[data-cut-no]').textContent = index === 5 ? 'Фінал' : `Серія ${pad2(index + 1)}`;
      $('[data-cut-title]').textContent = index === 5 ? 'Титри' : EPISODES[index].title;
      const ease = 'cubic-bezier(0.77, 0, 0.18, 1)';
      if (effect === 'letterbox') {
        await Promise.all([
          play(top, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 380, easing: ease }),
          play(bottom, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 380, easing: ease }),
          play(main, [{ filter: 'blur(0px)' }, { filter: 'blur(6px)' }], { duration: 380 }),
        ]);
      } else if (effect === 'wipe') {
        await play(wipe, [{ transform: 'translateX(-120%) skewX(-14deg)' }, { transform: 'translateX(0) skewX(-14deg)' }], { duration: 420, easing: ease });
      } else {
        await Promise.all([
          play(main, [{ transform: 'scale(1)', filter: 'blur(0px)', opacity: 1 }, { transform: 'scale(1.14)', filter: 'blur(10px)', opacity: 0.2 }], { duration: 380, easing: 'ease-in' }),
          play(black, [{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-in' }),
        ]);
      }
      setView(index);
      main.getAnimations?.().forEach((a) => a.cancel());
      for (const a of liveAnims) if (a.effect?.target === main) a.cancel();
      await play(card, [{ opacity: 0, transform: 'translateY(calc(-50% + 16px)) scale(0.94)' }, { opacity: 1, transform: 'translateY(-50%) scale(1)' }], { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      await wait(420);
      const out = [play(card, [{ opacity: 1, transform: 'translateY(-50%) scale(1)' }, { opacity: 0, transform: 'translateY(calc(-50% - 12px)) scale(1.04)' }], { duration: 220 })];
      if (effect === 'letterbox') {
        out.push(play(top, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 460, easing: ease, delay: 80 }));
        out.push(play(bottom, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 460, easing: ease, delay: 80 }));
      } else if (effect === 'wipe') {
        out.push(play(wipe, [{ transform: 'translateX(0) skewX(-14deg)' }, { transform: 'translateX(120%) skewX(-14deg)' }], { duration: 460, easing: ease, delay: 80 }));
      } else {
        out.push(play(black, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 60 }));
      }
      out.push(play(main, [{ transform: 'scale(1.06)', filter: 'blur(8px)', opacity: 0.4 }, { transform: 'scale(1)', filter: 'blur(0px)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', delay: 80 }));
      await Promise.all(out);
    }
  } finally {
    for (const a of liveAnims.splice(0)) a.cancel();
    cut.classList.remove('on');
    busyCut = false;
  }
  focusHeading(index);
}

function focusHeading(index) {
  const h = index === 5 ? $('[data-done]') : index === -1 ? null : $(`#t-ep${index}`);
  if (h) h.focus({ preventScroll: true });
}

function next() {
  // a second tap during a cut is ignored, so a double tap never skips an episode
  if (busyCut || current < 0 || current > 3) return;
  attemptedSteps.add(current);
  const result = refresh();
  const errs = Object.keys(stepErrors(result.errors, current));
  if (errs.length) {
    errs.forEach(shake);
    focusField(errs[0]);
    return;
  }
  renderSummary([]);
  // once an episode passes, later episodes show their errors only when they are attempted, not because an earlier submit ran
  fullAttempted = false;
  goTo(current + 1);
}

/* ---------- submit ---------- */
async function submit(e) {
  e.preventDefault();
  if (busyCut) await cutPromise;
  fullAttempted = true;
  const result = refresh();
  const missing = orderedErrors(result.errors);
  capture('casting_submit_attempt', { ok: result.ok, missing, photos: Object.keys(photos).length });
  if (!result.ok) {
    const step = firstErrorStep(result.errors);
    if (step !== current) await goTo(step, { quick: true });
    refresh();
    const first = missing.find((f) => stepOf(f) === step);
    shake(first);
    focusField(first);
    return;
  }
  const endpoint = config().endpoint;
  const summary = $('[data-summary]');
  if (!endpoint) {
    summary.hidden = false;
    summary.innerHTML = '<p>Форма ще не підключена до відбору. Спробуйте, будь ласка, пізніше.</p>';
    capture('casting_submit_failed', { reason: 'no_endpoint' });
    return;
  }
  const button = $('[data-submit]');
  button.disabled = true;
  button.textContent = 'Надсилаємо заявку';
  showSending(true);
  const sendStart = Date.now();
  try {
    const payload = buildPayload({
      values: result.values,
      photos,
      signature: await signaturePng(),
      visit,
      userAgent: navigator.userAgent,
      now: new Date(),
    });
    const body = JSON.stringify(payload);
    await fetch(endpoint, { method: 'POST', mode: 'no-cors', headers: { 'content-type': 'text/plain;charset=UTF-8' }, body });
    capture('casting_submitted', { ms_since_open: Date.now() - openedAt, body_kb: Math.round(body.length / 1024) });
    meta('track', 'SubmitApplication', { content_name: 'casting' });
    if (!reduced()) await wait(Math.max(0, 1400 - (Date.now() - sendStart)));
    await showDone(result.values);
  } catch (err) {
    showSending(false);
    summary.hidden = false;
    summary.innerHTML = '<p>Не вдалося надіслати. Перевірте інтернет і спробуйте ще раз: усе збережено.</p>';
    capture('casting_submit_failed', { reason: 'network', message: String(err?.message || err).slice(0, 120) });
    button.disabled = false;
    button.textContent = 'Надіслати заявку';
    summary.scrollIntoView({ block: 'center' });
  }
}

function showSending(on) {
  const box = $('[data-sending]');
  if (on) {
    const imgs = PHOTO_ANGLES.map((a) => photos[a.key]?.preview).filter(Boolean).map((src) => `<img src="${src}" alt="">`).join('');
    $('[data-reel]').innerHTML = `<div class="reel-strip">${imgs}${imgs}</div>`;
  }
  box.hidden = !on;
}

// [role, name, class]: the billing block rolls up the poster and stops on the lead
const CREDITS = (name) => [
  ['Кастинг облич', 'Сезон 2026'],
  ['9 сцен', 'анфас, профілі, усмішка'],
  ['Підпис', 'власноруч'],
  ['Серіали', 'створені з ШІ'],
  ['Відповідь', 'лише обраним'],
  ['У головній ролі', name, 'credit-lead'],
];

async function showDone(values) {
  const name = firstName(values.name);
  $('[data-done-email]').textContent = values.email;
  const front = photos.front?.preview;
  const img = $('[data-poster-img]');
  if (front) { img.src = front; img.hidden = false; }
  $('[data-done-sheet]').innerHTML = PHOTO_ANGLES.map((a, i) => (photos[a.key]?.preview ? `<img src="${photos[a.key].preview}" alt="" style="--i:${i}">` : '')).join('');
  $('[data-credits]').innerHTML = CREDITS(name).map(([role, who, cls]) => `<div class="credit${cls ? ` ${cls}` : ''}">${role ? `<span class="credit-role">${esc(role)}</span>` : ''}${who ? `<span class="credit-name"${cls ? ' data-poster-name' : ''}>${esc(who)}</span>` : ''}</div>`).join('');
  await goTo(5);
  if (current !== 5) setView(5);
  fitName();
  rollCredits();
  updateStories();
}

// the lead's name fills the poster width without breaking a word
function fitName() {
  const el = $('[data-poster-name]');
  if (!el) return;
  el.style.fontSize = '';
  const room = el.parentElement.clientWidth;
  let size = parseFloat(getComputedStyle(el).fontSize) || 56;
  el.style.whiteSpace = 'nowrap';
  while (size > 24 && el.scrollWidth > room) { size -= 2; el.style.fontSize = `${size}px`; }
}

// credits enter from below the poster's billing area and stop with the lead's name at the bottom
function rollCredits() {
  const box = $('.poster-credits');
  const roll = $('[data-credits]');
  const end = `translateY(${-(roll.scrollHeight - box.clientHeight)}px)`;
  if (!canAnimate()) { roll.style.transform = end; return; }
  roll.style.transform = end;
  roll.animate([{ transform: `translateY(${box.clientHeight}px)` }, { transform: end }], { duration: 6500, delay: 900, easing: 'cubic-bezier(0.25, 0.1, 0.2, 1)', fill: 'backwards' });
}

/* ---------- wiring ---------- */
function wireForm() {
  form.addEventListener('submit', submit);
  form.addEventListener('input', (e) => {
    markStarted();
    if (e.target.name === 'name') updateSignedAs();
    refresh();
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'country' && e.target.value !== 'UA') attemptedSteps.add(0);
    refresh();
  });
  // Enter before the last episode means "next episode", never the browser's implicit submit of the whole form
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || current > 3) return;
    const t = e.target;
    if (t.tagName === 'INPUT' && t.type !== 'file') { e.preventDefault(); next(); }
  });
  $('[data-summary]').addEventListener('click', (e) => {
    const link = e.target.closest('[data-goto]');
    if (!link) return;
    e.preventDefault();
    focusField(link.dataset.goto);
  });
  $('[data-next]').addEventListener('click', next);
  $('[data-back]').addEventListener('click', () => { if (current > 0) goTo(current - 1); });
  $('[data-start]').addEventListener('click', () => { markStarted(); armBack(); goTo(0); });
  window.addEventListener('popstate', onBack);
  $('[data-stories]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-story]');
    if (b && !b.disabled) goTo(Number(b.dataset.story));
  });
}

/* phone Back (in-app browsers too) steps back one episode instead of leaving the page; one history entry at most */
let backArmed = false;
function armBack() {
  if (backArmed || !window.history || typeof history.pushState !== 'function') return;
  try { history.pushState({ casting: true }, ''); backArmed = true; } catch { /* sandboxed frames */ }
}
function onBack() {
  if (!backArmed) return;
  backArmed = false;
  if (current === 5 || current === -1) return; // after sending, or on the opening: the next Back leaves
  if (current > 0) { armBack(); goTo(current - 1); } else goTo(-1);
}

/* subtitle captions: each word gets its own index so CSS can bring them in one after another */
function splitWords() {
  for (const el of $$('[data-words]')) {
    const words = el.textContent.trim().split(/\s+/);
    el.innerHTML = `<span class="cap">${words.map((w, i) => `<span class="w" style="--i:${i}">${esc(w)}</span>`).join(' ')}</span>`;
  }
}

// the letterbox bars are in the markup (class "premiere"), so they open from the first paint; the class goes once they are done
function premiere() {
  const cut = $('[data-cut]');
  if (reduced()) { cut.classList.remove('premiere'); return; }
  setTimeout(() => cut.classList.remove('premiere'), 1500);
}

splitWords();
fillOptions();
renderSlots();
wirePhotos();
wireSignature();
wireForm();
updateSignedAs();
setView(-1);
premiere();
capture('casting_view');
// the head guide and vendors start after first paint
requestAnimationFrame(() => setTimeout(() => { setupHeads(); drawThumbs(); updateMonitor(); }, 0));
startTracking();
