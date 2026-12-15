// Premiere casting controller: the title-sequence opening, four scenes with step validation, the nine-angle viewfinder session, the glowing signature, the send, the marquee success view, and tracking
import {
  PHOTO_ANGLES, EYE_COLORS, HAIR_COLORS, GENDERS, COUNTRIES,
  validateApplication, fitWithin, buildPayload,
} from '../../lib/casting.js';
import { campaignParams } from '../../lib/visit.js';
import { STEPS, stepOf, stepErrors, firstStepWithError, nextEmptyAngle, SHORT_HINTS, cueFor } from './scenes.js';
import { HeadView, drawStill } from './head.js';

const config = () => ({ brand: 'DramaPop', metaPixelId: '', posthogKey: '', posthogHost: 'https://us.i.posthog.com', endpoint: '', debug: false, ...(window.CASTING_CONFIG || {}) });
const CFG = config();
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.85;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const real = (v) => typeof v === 'string' && v && !v.startsWith('REPLACE');
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const wideQuery = window.matchMedia('(min-width: 1024px)');
const reduced = () => motionQuery.matches;
const ANGLE_KEYS = PHOTO_ANGLES.map((a) => a.key);

const form = $('#casting-form');
const photos = {};
let attempted = false;
let started = false;
let sending = false;
let summaryOpen = false;
const tried = new Set();
const openedAt = Date.now();

/* tracking: PostHog and the Meta pixel load after the page; no personal data goes to either */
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

/* option lists: country stays a select; gender, eye and hair colour are tap chips (eye and hair with a colour swatch) */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SWATCH = {
  eye_color: { brown: '#5b3a20', hazel: '#8d6a2c', green: '#4f7d4b', blue: '#5c90c9', gray: '#8f99a1', other: 'conic-gradient(#5b3a20, #4f7d4b, #5c90c9, #8f99a1, #5b3a20)' },
  hair_color: { black: '#151012', dark_brown: '#4a3020', light_brown: '#9b7450', blonde: '#e4c27c', red: '#b5532a', gray: '#bdb8b2', other: 'conic-gradient(#151012, #9b7450, #e4c27c, #b5532a, #151012)' },
};

function fillOptions() {
  const country = $('[data-options="country"]');
  country.innerHTML = COUNTRIES.map((o) => `<option value="${esc(o.value)}"${o.value === 'UA' ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  const chips = (name, list) => list.map((o) => {
    const sw = SWATCH[name]?.[o.value];
    return `<label class="chip"><input type="radio" name="${name}" value="${esc(o.value)}"><span>${sw ? `<i class="sw" style="--sw:${sw}" aria-hidden="true"></i>` : ''}${esc(o.label)}</span></label>`;
  }).join('');
  $('[data-options="gender"]').innerHTML = chips('gender', GENDERS);
  $('[data-options="eye_color"]').innerHTML = chips('eye_color', EYE_COLORS);
  $('[data-options="hair_color"]').innerHTML = chips('hair_color', HAIR_COLORS);
}

/* photo session: the contact sheet (one frame per angle, each with its own file input) and the viewfinder strip */
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function renderSlots() {
  $('[data-slots]').innerHTML = PHOTO_ANGLES.map((a, i) => `
    <li class="frame" data-angle="${a.key}">
      <label class="frame-tile">
        <input class="sr-only" id="ph-${a.key}" type="file" accept="image/*" data-photo-input aria-label="Фото ${i + 1}: ${esc(a.label)}">
        <canvas class="frame-still" aria-hidden="true"></canvas>
        <img class="frame-img" alt="" hidden>
        <span class="frame-num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
        <span class="frame-ok" aria-hidden="true">${CHECK}</span>
        <span class="frame-busy" hidden>Обробка</span>
      </label>
      <span class="frame-label">${esc(a.label)}</span>
    </li>`).join('');
  $('[data-vf-strip]').innerHTML = PHOTO_ANGLES.map((a, k) => `<li data-cell="${a.key}" style="--k:${k}"><img alt="" hidden></li>`).join('');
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

let guide = null;
let heroView = null;
let vfAngle = ANGLE_KEYS[0];

function setViewfinder(key) {
  vfAngle = key;
  const i = ANGLE_KEYS.indexOf(key);
  const angle = PHOTO_ANGLES[i];
  $('[data-vf-num]').textContent = String(i + 1);
  $('[data-vf-label]').textContent = angle.label;
  $('[data-vf-hint]').textContent = SHORT_HINTS[key] || angle.label;
  $('[data-shutter-name]').textContent = `${photos[key] ? 'Замінити' : 'Додати'} фото ${i + 1}: ${angle.label}`;
  for (const f of $$('.frame')) f.classList.toggle('is-current', f.dataset.angle === key);
  for (const c of $$('[data-cell]')) c.classList.toggle('is-current', c.dataset.cell === key);
  if (guide) guide.setPose(key);
  const cue = $('[data-vf-cue]');
  const dir = cueFor(key);
  if (dir) cue.dataset.dir = dir;
  else delete cue.dataset.dir;
  if (!reduced()) restart(cue, 'is-go');
}

function updateCount() {
  const n = Object.keys(photos).length;
  $('[data-vf-count]').textContent = `${n} / ${ANGLE_KEYS.length}`;
  const complete = n === ANGLE_KEYS.length;
  $('[data-viewfinder]').classList.toggle('is-complete', complete);
  $('[data-vf-done]').hidden = !complete;
  updateActions();
}

/* the landing moment: shutter curtain, flash, the print develops in the viewfinder; queued so a gallery batch fires one by one */
const landQueue = [];
let landing = false;
function restart(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
function land(angle) {
  const frame = $(`.frame[data-angle="${angle}"]`);
  if (reduced()) return;
  try { navigator.vibrate?.(12); } catch { /* not every browser allows it */ }
  restart(frame, 'is-landed');
  landQueue.push(angle);
  if (!landing) playLanding();
}
function playLanding() {
  const angle = landQueue.shift();
  if (!angle) { landing = false; return; }
  landing = true;
  const vf = $('[data-viewfinder]');
  const print = $('[data-vf-print]');
  if (photos[angle]) print.src = photos[angle].preview;
  restart(vf, 'is-snap');
  setTimeout(playLanding, 420);
}

async function setPhoto(angle, file) {
  const frame = $(`.frame[data-angle="${angle}"]`);
  const busy = $('.frame-busy', frame);
  busy.hidden = false;
  try {
    const photo = await shrink(file);
    if (photos[angle]?.preview) URL.revokeObjectURL(photos[angle].preview);
    photos[angle] = photo;
    const img = $('.frame-img', frame);
    img.src = photo.preview;
    img.hidden = false;
    frame.dataset.filled = '';
    delete frame.dataset.invalid;
    const cell = $(`[data-cell="${angle}"] img`);
    cell.src = photo.preview;
    cell.hidden = false;
    $('[data-gallery-thumb]').style.backgroundImage = `url("${photo.preview}")`;
    $('[data-gallery-thumb]').classList.add('has-photo');
    land(angle);
    capture('casting_photo_added', { angle, count: Object.keys(photos).length });
    updateCount();
    if (angle === vfAngle || photos[vfAngle]) setViewfinder(nextEmptyAngle(ANGLE_KEYS, photos, angle) || angle);
  } catch {
    showError('photos', 'Не вдалося відкрити це фото. Спробуйте інше.');
  } finally {
    busy.hidden = true;
    markStarted();
    if (attempted) refresh();
    else if (tried.has(2)) refreshStep(2);
  }
}

function wirePhotos() {
  $('[data-slots]').addEventListener('change', (e) => {
    const input = e.target.closest('[data-photo-input]');
    if (!input || !input.files?.[0]) return;
    setPhoto(input.closest('.frame').dataset.angle, input.files[0]);
    input.value = '';
  });
  $('[data-slots]').addEventListener('click', (e) => {
    const frame = e.target.closest('.frame');
    if (frame) setViewfinder(frame.dataset.angle);
  });
  $('[data-photo-many]').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const empty = ANGLE_KEYS.filter((k) => !photos[k]);
    /* one at a time: nine full-size phone photos decoded together can run a phone out of memory, and the frames then land in order */
    const picked = files.slice(0, empty.length);
    for (let i = 0; i < picked.length; i += 1) await setPhoto(empty[i], picked[i]);
  });
  $('[data-shutter]').addEventListener('click', () => {
    $(`#ph-${vfAngle}`).click();
  });
}

/* signature pad: strokes kept in CSS pixels, drawn as glowing gold ink on the page and exported dark on white */
const strokes = [];
let drawing = null;
const sparks = [];
let sparkRaf = 0;

function padSize(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  return { dpr, width: rect.width, height: rect.height };
}

function strokePath(ctx, list, scale) {
  ctx.beginPath();
  for (const s of list) {
    s.forEach(([x, y], i) => (i ? ctx.lineTo(x * scale, y * scale) : ctx.moveTo(x * scale, y * scale)));
    if (s.length === 1) ctx.lineTo(s[0][0] * scale + 0.1, s[0][1] * scale);
  }
}

function drawStrokes(ctx, list, { scale = 1, color, width = 2.5 }) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width * scale;
  strokePath(ctx, list, scale);
  ctx.stroke();
}

let padDims = { dpr: 1 };
function redrawPad(resize = true) {
  const canvas = $('[data-signature]');
  if (resize) padDims = padSize(canvas);
  const { dpr } = padDims;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!strokes.length) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  strokePath(ctx, strokes, dpr);
  ctx.strokeStyle = 'rgba(255, 122, 61, 0.14)';
  ctx.lineWidth = 16 * dpr;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(242, 192, 102, 0.32)';
  ctx.lineWidth = 7 * dpr;
  ctx.stroke();
  ctx.strokeStyle = '#fff0d2';
  ctx.lineWidth = 2.4 * dpr;
  ctx.stroke();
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
  const out = document.createElement('canvas');
  out.width = Math.round(rect.width * 2);
  out.height = Math.round(rect.height * 2);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  drawStrokes(ctx, strokes, { scale: 2, color: '#111111' });
  const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
  return { type: 'image/png', data: await blobToBase64(blob) };
}

function emitSparks(x, y) {
  if (reduced()) return;
  for (let i = 0; i < 2; i += 1) {
    sparks.push({ x, y, vx: (Math.random() - 0.5) * 1.6, vy: -Math.random() * 1.4 - 0.2, life: 1, hot: Math.random() > 0.5 });
  }
  if (sparks.length > 80) sparks.splice(0, sparks.length - 80);
  if (!sparkRaf) sparkRaf = requestAnimationFrame(tickSparks);
}

function tickSparks() {
  sparkRaf = 0;
  const canvas = $('[data-sparks]');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  if (canvas.width !== Math.round(rect.width * dpr)) {
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  for (const s of sparks) {
    s.x += s.vx;
    s.y += s.vy;
    s.vy += 0.08;
    s.life -= 0.035;
  }
  for (let i = sparks.length - 1; i >= 0; i -= 1) if (sparks[i].life <= 0) sparks.splice(i, 1);
  for (const s of sparks) {
    ctx.fillStyle = s.hot ? `rgba(255, 236, 200, ${s.life})` : `rgba(255, 138, 76, ${s.life})`;
    ctx.fillRect(s.x - 1, s.y - 1, 2, 2);
  }
  if (sparks.length && !document.hidden) sparkRaf = requestAnimationFrame(tickSparks);
  else ctx.clearRect(0, 0, rect.width, rect.height);
}

function wireSignature() {
  const canvas = $('[data-signature]');
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drawing = [point(e)];
    strokes.push(drawing);
    redrawPad(false);
    markStarted();
    canvas.closest('.pad').classList.add('is-inked');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = point(e);
    drawing.push(p);
    redrawPad(false);
    emitSparks(p[0], p[1]);
  });
  const end = () => {
    if (!drawing) return;
    drawing = null;
    $('.pad').classList.toggle('is-signed', hasSignature());
    if (attempted) refresh();
    else if (tried.has(3)) refreshStep(3);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  $('[data-signature-clear]').addEventListener('click', () => {
    strokes.length = 0;
    redrawPad(false);
    $('.pad').classList.remove('is-signed', 'is-inked');
    if (attempted) refresh();
    else if (tried.has(3)) refreshStep(3);
  });
  if ('ResizeObserver' in window) new ResizeObserver(() => redrawPad()).observe(canvas);
  else window.addEventListener('resize', () => redrawPad());
  redrawPad();
}

function updateSignedAs() {
  const name = String(form.elements.name.value || '').trim().replace(/\s+/g, ' ');
  const date = new Date().toLocaleDateString('uk-UA');
  $('[data-signed-as]').textContent = name ? `Підписуєте як ${name}, ${date}` : 'Пальцем або мишкою';
}

/* cinematic type: a title is split into characters that appear one by one; screen readers get the plain text */
function splitChars(el, text) {
  el.textContent = '';
  const sr = document.createElement('span');
  sr.className = 'sr-only';
  sr.textContent = text;
  const vis = document.createElement('span');
  vis.className = 'type';
  vis.setAttribute('aria-hidden', 'true');
  Array.from(text).forEach((ch, i) => {
    const c = document.createElement('span');
    c.className = 'ch';
    c.style.setProperty('--c', String(i));
    c.textContent = ch;
    vis.append(c);
  });
  vis.style.setProperty('--end', `${(text.length * 32 + 450) / 1000}s`);
  el.append(sr, vis);
}

/* the slate: scene number, take (a Next that finds errors is a new take), and the name in chalk, typed on */
const takes = STEPS.map(() => 1);
let roleTimer = 0;
function cleanName() {
  return String(form.elements.name.value || '').trim().replace(/\s+/g, ' ');
}
function setRole({ type = false } = {}) {
  const el = $('[data-slate-role]');
  const name = cleanName();
  clearInterval(roleTimer);
  el.classList.toggle('is-empty', !name);
  if (!type || reduced() || !name) {
    el.classList.remove('is-typing');
    el.textContent = name;
    return;
  }
  let n = 0;
  el.textContent = '';
  el.classList.add('is-typing');
  roleTimer = setInterval(() => {
    n += 1;
    el.textContent = name.slice(0, n);
    if (n >= name.length) { clearInterval(roleTimer); el.classList.remove('is-typing'); }
  }, 45);
}
function setSlate(i) {
  $('[data-slate-num]').textContent = String(i + 1).padStart(2, '0');
  $('[data-slate-take]').textContent = String(takes[i]);
}
function newTake() {
  takes[step] += 1;
  setSlate(step);
  if (reduced()) return;
  restart($('[data-slate-take]'), 'slate-take-bump');
  restart($('.clapper'), 'is-clap');
}

/* validation */
const FIELD_ORDER = ['name', 'age', 'gender', 'country', 'instagram', 'email', 'eye_color', 'hair_color', 'photos', 'consent', 'signature'];
const FIELD_LABELS = {
  name: "Ім'я та прізвище", age: 'Вік', gender: 'Стать', country: 'Країна', instagram: 'Instagram', email: 'Пошта',
  eye_color: 'Колір очей', hair_color: 'Колір волосся', photos: 'Фото', consent: 'Згода', signature: 'Підпис',
};
const FOCUS_TARGET = {
  gender: () => $('input[name="gender"]'),
  eye_color: () => $('input[name="eye_color"]'),
  hair_color: () => $('input[name="hair_color"]'),
  photos: () => $('[data-shutter]'),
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
    if (holder.getAttribute('role') === 'radiogroup') holder.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
  const control = form.elements[field];
  if (control && control.setAttribute && !(control instanceof RadioNodeList)) control.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function markPhotos(result) {
  for (const frame of $$('.frame')) {
    if (result.missingPhotos.includes(frame.dataset.angle)) frame.dataset.invalid = '';
    else delete frame.dataset.invalid;
  }
}

function refreshStep(i) {
  const result = validate();
  for (const f of STEPS[i].fields) showError(f, result.errors[f]);
  if (i === 2) markPhotos(result);
  return result;
}

function refresh() {
  const result = validate();
  for (const field of FIELD_ORDER) showError(field, result.errors[field]);
  markPhotos(result);
  const summary = $('[data-summary]');
  const bad = FIELD_ORDER.filter((f) => result.errors[f]);
  if (!summaryOpen) return result;
  summary.hidden = !bad.length;
  summary.innerHTML = bad.length
    ? `<p>Перевірте ${bad.length === 1 ? 'одне поле' : `поля (${bad.length})`}:</p><ul>${bad.map((f) => `<li><a href="#" data-goto="${f}">${FIELD_LABELS[f]}</a><span class="summary-msg">${esc(result.errors[f])}</span></li>`).join('')}</ul>`
    : '';
  return result;
}

function focusField(field) {
  const target = FOCUS_TARGET[field] ? FOCUS_TARGET[field]() : form.elements[field];
  if (!target) return;
  target.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  if (typeof target.focus === 'function') target.focus({ preventScroll: true });
}

function markStarted() {
  if (started) return;
  started = true;
  capture('casting_form_start', { ms_since_open: Date.now() - openedAt });
}

/* scenes */
let step = 0;
const scenes = $$('.scene');

function updateActions() {
  const last = step === STEPS.length - 1;
  $('[data-back]').hidden = step === 0 && wideQuery.matches;
  $('[data-next]').hidden = last;
  $('[data-submit]').hidden = !last;
  const next = $('[data-next]');
  if (step === 2) {
    const n = Object.keys(photos).length;
    next.textContent = n === ANGLE_KEYS.length ? 'Далі' : `Далі · ${n} з ${ANGLE_KEYS.length}`;
    next.classList.toggle('is-waiting', n !== ANGLE_KEYS.length);
  } else {
    next.textContent = 'Далі';
    next.classList.remove('is-waiting');
  }
}

function begin() {
  if (document.body.classList.contains('is-started')) return;
  document.body.classList.add('is-started');
  if (!reduced()) restart($('.stage'), 'is-cut');
}

function goTo(i, { push = true, field = null, scroll = true, quiet = false, focus = true } = {}) {
  const prev = step;
  const entering = !document.body.classList.contains('is-started');
  if (!quiet) begin();
  step = i;
  scenes.forEach((s, k) => { s.hidden = k !== i; });
  const scene = scenes[i];
  if (prev !== i) {
    summaryOpen = false;
    $('[data-summary]').hidden = true;
  }
  if (!reduced() && prev !== i) {
    scene.classList.remove('enter-fwd', 'enter-back');
    void scene.offsetWidth;
    scene.classList.add(i >= prev ? 'enter-fwd' : 'enter-back');
    restart($('.clapper'), 'is-clap');
  }
  document.body.dataset.step = String(i);
  $('[data-slate-n]').textContent = `Сцена ${i + 1}`;
  setSlate(i);
  if (prev !== i || entering) {
    setRole({ type: !quiet });
    if (!reduced() && !quiet) restart(scene, 'is-typing');
  }
  $$('.reel li').forEach((li, k) => {
    li.classList.toggle('is-done', k < i);
    li.classList.toggle('is-current', k === i);
  });
  $('[data-announce]').textContent = `Сцена ${i + 1} з ${STEPS.length}: ${STEPS[i].title}`;
  updateActions();
  if (push && (prev !== i || entering)) {
    try { history.pushState({ castStep: i }, ''); } catch { /* sandboxed frames */ }
  }
  if (prev !== i || push) capture('casting_step_view', { step: STEPS[i].key });
  if (heroView) { heroView.hold = wideQuery.matches && i === 2; heroView.kick(); }
  if (i === 2 && guide) { guide.resize(); guide.setPose(vfAngle); }
  if (i === 3) redrawPad();
  if (!focus) return;
  if (field) {
    focusField(field);
  } else if (!quiet) {
    if (scroll) {
      const top = form.getBoundingClientRect().top + window.scrollY - 72;
      if (window.scrollY > top || !wideQuery.matches) window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
    }
    $('h2', scene).focus({ preventScroll: true });
  }
}

function next() {
  const result = refreshStep(step);
  tried.add(step);
  const errs = stepErrors(result.errors, step);
  const first = FIELD_ORDER.find((f) => errs[f]);
  if (first) {
    focusField(first);
    newTake();
    if (!reduced()) restart($('.actionbar'), 'is-nope');
    return;
  }
  goTo(step + 1);
}

function showOpening() {
  document.body.classList.remove('is-started');
  window.scrollTo({ top: 0 });
  $('[data-start]').focus({ preventScroll: true });
}

function back() {
  if (step === 0) {
    if (wideQuery.matches) return;
    if (history.state?.castStep === 0) { history.back(); return; }
    showOpening();
    return;
  }
  goTo(step - 1);
}

/* submit */
async function submit(e) {
  e.preventDefault();
  if (sending) return;
  attempted = true;
  const result = refresh();
  const missing = FIELD_ORDER.filter((f) => result.errors[f]);
  capture('casting_submit_attempt', { ok: result.ok, missing, photos: Object.keys(photos).length });
  if (!result.ok) {
    const s = firstStepWithError(result.errors);
    goTo(s, { push: s !== step, focus: false });
    summaryOpen = true;
    refresh();
    focusField(missing[0]);
    return;
  }
  const endpoint = config().endpoint;
  const summary = $('[data-summary]');
  if (!endpoint) {
    summary.hidden = false;
    summary.innerHTML = '<p>Форма ще не підключена до відбору. Спробуйте, будь ласка, пізніше.</p>';
    summary.scrollIntoView({ block: 'center' });
    capture('casting_submit_failed', { reason: 'no_endpoint' });
    return;
  }
  const button = $('[data-submit]');
  sending = true;
  button.disabled = true;
  button.classList.add('is-sending');
  $('[data-submit-label]').textContent = 'Надсилаємо заявку';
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
    showDone(result.values.email, result.values.name);
  } catch (err) {
    summary.hidden = false;
    summary.innerHTML = '<p>Не вдалося надіслати заявку. Перевірте інтернет і спробуйте ще раз: усе, що ви заповнили, збережено на сторінці.</p>';
    summary.scrollIntoView({ block: 'center' });
    capture('casting_submit_failed', { reason: 'network', message: String(err?.message || err).slice(0, 120) });
    button.disabled = false;
    $('[data-submit-label]').textContent = 'Надіслати заявку';
  } finally {
    sending = false;
    button.classList.remove('is-sending');
  }
}

/* success: curtains part, the marquee lights up bulb by bulb, the poster shows the applicant's own front photo */
function buildBulbs() {
  const box = $('[data-bulbs]');
  const rect = box.getBoundingClientRect();
  const across = Math.max(6, Math.round(rect.width / 26));
  const down = Math.max(2, Math.round(rect.height / 26));
  const spots = [];
  for (let i = 0; i < across; i += 1) spots.push([(i / (across - 1)) * 100, 0]);
  for (let i = 1; i < down; i += 1) spots.push([100, (i / down) * 100]);
  for (let i = across - 1; i >= 0; i -= 1) spots.push([(i / (across - 1)) * 100, 100]);
  for (let i = down - 1; i >= 1; i -= 1) spots.push([0, (i / down) * 100]);
  box.innerHTML = spots.map(([x, y], i) => `<span style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--i:${i}"></span>`).join('');
}

function showDone(email, name) {
  for (const el of $$('[data-form-view]')) el.hidden = true;
  const done = $('[data-done]');
  $('[data-done-email]').textContent = email;
  splitChars($('[data-done-name]'), name || '');
  const poster = $('[data-poster-photo]');
  if (photos.front?.preview) poster.src = photos.front.preview;
  document.body.classList.add('is-done');
  done.hidden = false;
  buildBulbs();
  window.scrollTo({ top: 0 });
  done.focus({ preventScroll: true });
}

function wireForm() {
  form.addEventListener('submit', submit);
  form.addEventListener('input', (e) => {
    markStarted();
    if (e.target.name === 'name') { updateSignedAs(); setRole(); }
    if (attempted) refresh();
    else {
      const s = stepOf(e.target.name);
      if (tried.has(s)) refreshStep(s);
    }
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'country') {
      const bad = COUNTRIES.find((c) => c.value === e.target.value)?.accepted === false;
      showError('country', bad ? validate().errors.country : '');
    }
    if (attempted) refresh();
    else if (tried.has(stepOf(e.target.name))) refreshStep(stepOf(e.target.name));
  });
  /* Enter moves to the next text field of the scene, then acts as Next; it never sends the form early */
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement) || ['checkbox', 'radio', 'file'].includes(e.target.type)) return;
    if (step === STEPS.length - 1) return;
    e.preventDefault();
    const fields = $$('input[type="text"], input[type="email"]', scenes[step]);
    const after = fields[fields.indexOf(e.target) + 1];
    if (after) after.focus();
    else next();
  });
  $('[data-summary]').addEventListener('click', (e) => {
    const link = e.target.closest('[data-goto]');
    if (!link) return;
    e.preventDefault();
    const f = link.dataset.goto;
    goTo(stepOf(f), { field: f, push: stepOf(f) !== step });
  });
  $('[data-next]').addEventListener('click', next);
  $('[data-back]').addEventListener('click', back);
  $('[data-start]').addEventListener('click', () => goTo(0, { push: true }));
  window.addEventListener('popstate', (e) => {
    if (!$('[data-done]').hidden) return;
    const s = e.state?.castStep;
    if (typeof s === 'number' && s >= 0) goTo(s, { push: false });
    else if (!wideQuery.matches) showOpening();
  });
  wideQuery.addEventListener?.('change', updateActions);
}

/* atmosphere: a film-grain tile, and a spotlight that follows the finger, the mouse or the scroll */
function makeGrain() {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(160, 160);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = Math.random() * 90;
  }
  ctx.putImageData(img, 0, 0);
  $('[data-grain]').style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

function wireSpotlight() {
  const spot = $('[data-spot]');
  let x = window.innerWidth * 0.5;
  let y = window.innerHeight * 0.3;
  let tx = x;
  let ty = y;
  let raf = 0;
  let lastPointer = 0;
  const place = () => { spot.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`; };
  const tick = () => {
    raf = 0;
    x += (tx - x) * 0.12;
    y += (ty - y) * 0.12;
    place();
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.5 && !document.hidden) raf = requestAnimationFrame(tick);
  };
  const go = () => { if (!raf && !reduced()) raf = requestAnimationFrame(tick); };
  place();
  window.addEventListener('pointermove', (e) => {
    lastPointer = performance.now();
    tx = e.clientX;
    ty = e.clientY;
    go();
  }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    lastPointer = performance.now();
    tx = e.clientX;
    ty = e.clientY;
    go();
  }, { passive: true });
  window.addEventListener('scroll', () => {
    if (performance.now() - lastPointer < 1200) return;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = window.scrollY / max;
    tx = window.innerWidth * (0.5 + 0.3 * Math.sin(p * Math.PI * 2));
    ty = window.innerHeight * (0.25 + 0.4 * p);
    go();
  }, { passive: true });
}

/* visuals start after the first paint, so the page is readable before any animation code runs */
function initVisuals() {
  makeGrain();
  wireSpotlight();
  const hero = heroView = new HeadView($('[data-head="hero"]'), {
    mode: 'tour',
    reduced: reduced(),
    tour: ['front', 'three_quarter_left', 'profile_right', 'three_quarter_right', 'profile_left', 'front_smile', 'chin_up', 'chin_down', 'shoulders'],
  });
  if (reduced()) hero.setPose('three_quarter_left', { instant: true });
  guide = new HeadView($('[data-head="guide"]'), { mode: 'guide', reduced: reduced() });
  guide.setPose(vfAngle, { instant: true });
  const stills = () => $$('.frame').forEach((f) => drawStill($('.frame-still', f), f.dataset.angle));
  stills();
  let stillsW = 0;
  if ('ResizeObserver' in window) {
    new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w && w !== stillsW) { stillsW = w; stills(); }
    }).observe($('.frame-still'));
  }
  motionQuery.addEventListener?.('change', () => {
    hero.reduced = reduced();
    guide.reduced = reduced();
    hero.kick();
    guide.kick();
  });
}

fillOptions();
renderSlots();
for (const h of $$('.scene h2')) splitChars(h, h.textContent.trim());
setRole();
wirePhotos();
wireSignature();
wireForm();
updateSignedAs();
setViewfinder(vfAngle);
updateCount();
capture('casting_view');
goTo(0, { push: false, quiet: true });
try { history.replaceState({ castStep: wideQuery.matches ? 0 : -1 }, ''); } catch { /* ignore */ }
if (wideQuery.matches) {
  document.body.classList.add('is-started');
  capture('casting_step_view', { step: STEPS[0].key });
}
startTracking();
requestAnimationFrame(() => setTimeout(initVisuals, 0));
