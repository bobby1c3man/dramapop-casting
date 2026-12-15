// Hologram casting page controller: four-step flow, face-scan guide, tilting photo cards, glowing signature, submit to the sheet receiver, holographic success card, tracking
import {
  PHOTO_ANGLES, EYE_COLORS, HAIR_COLORS, GENDERS, COUNTRIES,
  validateApplication, fitWithin, buildPayload,
} from '../../lib/casting.js';
import { campaignParams } from '../../lib/visit.js';
import {
  STEPS, FIELD_ORDER, stepOfField, stepErrors, firstErrorStep, nextEmptyAngle, poseFor, candidateId, firstName, shortHint,
} from './flow.js';
import { HoloHead } from './mesh.js';

const config = () => ({ brand: 'DramaPop', metaPixelId: '', posthogKey: '', posthogHost: 'https://us.i.posthog.com', endpoint: '', debug: false, ...(window.CASTING_CONFIG || {}) });
const CFG = config();
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.85;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const real = (v) => typeof v === 'string' && v && !v.startsWith('REPLACE');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rmQuery = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
let reduced = rmQuery.matches;

const form = $('#casting-form');
const studio = $('#studio');
const photos = {};
let attempted = false;
let started = false;
let current = 1;
const touchedSteps = new Set();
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

/* holographic heads */
const heroHead = new HoloHead($('[data-hero-mesh]'), { mode: 'hero', reduced });
const stageHead = new HoloHead($('[data-stage-mesh]'), { mode: 'stage', reduced });
let cardInput = null;
let shownAngle = null;
const miniHeads = [];
document.addEventListener('visibilitychange', () => {
  document.documentElement.toggleAttribute('data-paused', document.hidden);
  heroHead.kick(); stageHead.kick();
});
rmQuery.addEventListener?.('change', (e) => {
  reduced = e.matches;
  for (const h of [heroHead, stageHead]) { h.reduced = reduced; h.assemble = null; h.kick(); }
});

/* option lists */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const EYE_SWATCH = { brown: '#6b3f22', hazel: '#8d6e3a', green: '#4c8a58', blue: '#4f8fd6', gray: '#8b98a8' };
const HAIR_SWATCH = { black: '#15151c', dark_brown: '#4a2f20', light_brown: '#9a7350', blonde: '#e3c57e', red: '#b4492a', gray: '#c3c6cf' };

function fillOptions() {
  const el = $('[data-options="country"]');
  el.innerHTML = COUNTRIES.map((o) => `<option value="${esc(o.value)}"${o.value === 'UA' ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  $('[data-options="gender"]').innerHTML = GENDERS.map((o) => `<label class="choice"><input type="radio" name="gender" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join('');
  const swatches = (name, list, colors) => list.map((o) => {
    const c = colors[o.value];
    return `<label class="swatch"><input type="radio" name="${name}" value="${esc(o.value)}"><span class="swatch-box"${c ? ` style="--c:${c}"` : ''}><span class="swatch-dot"${c ? '' : ' data-holo'} aria-hidden="true"></span><span>${esc(o.label)}</span></span></label>`;
  }).join('');
  $('[data-options="eye_color"]').innerHTML = swatches('eye_color', EYE_COLORS, EYE_SWATCH);
  $('[data-options="hair_color"]').innerHTML = swatches('hair_color', HAIR_COLORS, HAIR_SWATCH);
}

/* photo slots */
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function renderSlots() {
  $('[data-slots]').innerHTML = PHOTO_ANGLES.map((a, i) => `
    <li class="slot" data-angle="${a.key}">
      <label class="slot-card">
        <input class="sr-only" id="photo-${a.key}" type="file" accept="image/*" data-photo-input aria-label="Фото ${i + 1}: ${esc(a.label)}. ${esc(a.hint)}">
        <canvas class="slot-mini" aria-hidden="true"></canvas>
        <span class="slot-num" aria-hidden="true">${i + 1}</span>
        <span class="slot-check" aria-hidden="true">${CHECK}</span>
        <img class="slot-img" alt="" hidden>
        <span class="slot-foil" aria-hidden="true"></span>
        <span class="slot-glare" aria-hidden="true"></span>
        <span class="slot-flash" aria-hidden="true"></span>
        <span class="slot-scan" aria-hidden="true"></span>
        <span class="slot-busy" hidden>Обробка</span>
      </label>
      <span class="slot-label">${esc(a.label)}</span>
      <span class="slot-state">Немає фото</span>
    </li>`).join('');
  $('[data-stage-strip]').innerHTML = PHOTO_ANGLES.map((a) => `<span data-strip="${a.key}"></span>`).join('');
}

function ensureMinis() {
  if (miniHeads.length) return;
  for (const slot of $$('.slot')) {
    const canvas = $('.slot-mini', slot);
    const head = new HoloHead(canvas, { mode: 'mini', reduced: true, pose: poseFor(slot.dataset.angle), lineScale: 1.3, cue: true });
    head.sweepAt = -1e9;
    head.kick();
    miniHeads.push(head);
  }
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

function replay(el, attr) {
  delete el.dataset[attr];
  if (reduced) return;
  void el.offsetWidth;
  el.dataset[attr] = '';
}

async function setPhoto(angle, file) {
  const slot = $(`.slot[data-angle="${angle}"]`);
  const busy = $('.slot-busy', slot);
  busy.hidden = false;
  try {
    const photo = await shrink(file);
    if (photos[angle]?.preview) URL.revokeObjectURL(photos[angle].preview);
    photos[angle] = photo;
    const img = $('.slot-img', slot);
    img.src = photo.preview;
    img.hidden = false;
    slot.dataset.filled = '';
    delete slot.dataset.invalid;
    const strip = $(`[data-strip="${angle}"]`);
    if (strip) { strip.style.backgroundImage = `url("${photo.preview}")`; strip.dataset.on = ''; }
    replay(slot, 'landed');
    syncCoverage();
    landOnStage(photo.preview);
    if (navigator.vibrate && !reduced) { try { navigator.vibrate(12); } catch { /* ignore */ } }
    capture('casting_photo_added', { angle, count: Object.keys(photos).length });
  } catch {
    showError('photos', 'Не вдалося відкрити це фото. Спробуйте інше.');
  } finally {
    busy.hidden = true;
    markStarted();
    updateCapture();
    if (attempted || touchedSteps.has(3)) refresh();
  }
}

function wirePhotos() {
  const list = $('[data-slots]');
  list.addEventListener('change', (e) => {
    const input = e.target.closest('[data-photo-input]');
    if (!input || !input.files?.[0]) return;
    setPhoto(input.closest('.slot').dataset.angle, input.files[0]);
    input.value = '';
  });
  $('[data-photo-many]').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const empty = PHOTO_ANGLES.map((a) => a.key).filter((k) => !photos[k]);
    // decode at most two photos at a time: nine 12 MP photos at once can exhaust a phone's memory
    const jobs = files.slice(0, empty.length).map((file, i) => [empty[i], file]);
    const lane = async () => { while (jobs.length) { const [angle, file] = jobs.shift(); await setPhoto(angle, file); } };
    await Promise.all([lane(), lane()]);
  });
  // preview the tapped angle on the stage
  list.addEventListener('pointerdown', (e) => {
    const slot = e.target.closest('.slot');
    if (slot) showAngle(slot.dataset.angle);
  });
  list.addEventListener('focusin', (e) => {
    const slot = e.target.closest('.slot');
    if (slot) showAngle(slot.dataset.angle);
  });
  // tilt and glare under the pointer (decoration only; nothing depends on hover)
  list.addEventListener('pointermove', (e) => {
    if (reduced || e.pointerType === 'touch') return;
    const card = e.target.closest('.slot-card');
    if (!card) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    card.style.setProperty('--ry', `${(px * 18).toFixed(2)}deg`);
    card.style.setProperty('--rx', `${(-py * 18).toFixed(2)}deg`);
    card.style.setProperty('--gx', `${(px * r.width * 0.8).toFixed(1)}px`);
    card.style.setProperty('--gy', `${(py * r.height * 0.8).toFixed(1)}px`);
    card.dataset.tilting = '';
  });
  list.addEventListener('pointerout', (e) => {
    const card = e.target.closest('.slot-card');
    if (!card || card.contains(e.relatedTarget)) return;
    for (const p of ['--rx', '--ry', '--gx', '--gy']) card.style.removeProperty(p);
    delete card.dataset.tilting;
  });
}

/* the landing moment, shown in the stage so it is on screen right after the picker closes */
function landOnStage(src) {
  if (reduced || current !== 3) return;
  const img = $('[data-stage-photo]');
  const ring = $('[data-ring]');
  if (typeof img.animate !== 'function') return;
  img.getAnimations().forEach((a) => a.cancel());
  img.src = src;
  img.hidden = false;
  const box = img.parentElement.getBoundingClientRect();
  const r = ring.getBoundingClientRect();
  const dx = r.left + r.width / 2 - (box.left + box.width / 2);
  const dy = r.top + r.height / 2 - (box.top + box.height / 2);
  const anim = img.animate([
    { transform: 'translate(-50%, -50%) scale(1.35)', filter: 'blur(12px) brightness(2.2) saturate(0)', opacity: 0, offset: 0 },
    { transform: 'translate(-50%, -50%) scale(1)', filter: 'blur(0) brightness(1) saturate(1)', opacity: 1, offset: 0.3 },
    { transform: 'translate(-50%, -50%) scale(1)', filter: 'blur(0) brightness(1) saturate(1)', opacity: 1, offset: 0.62 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.12) rotate(12deg)`, filter: 'blur(0) brightness(1.6) saturate(1)', opacity: 0, offset: 1 },
  ], { duration: 1500, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  anim.onfinish = () => { img.hidden = true; replay(ring, 'pulse'); };
}

function angleIndex(key) { return PHOTO_ANGLES.findIndex((a) => a.key === key); }

/* the scanned parts of the head light up as photos land */
function syncCoverage() { stageHead.setCoverage(PHOTO_ANGLES.filter((a) => photos[a.key]).map((a) => poseFor(a.key))); }

/* each new angle is demonstrated: the guide turns from the front into the pose, with an arrow showing the way */
function showAngle(key) {
  const i = angleIndex(key);
  if (i < 0) return;
  const a = PHOTO_ANGLES[i];
  const fresh = key !== shownAngle;
  shownAngle = key;
  stageHead.setPose({ ...poseFor(key), roll: 0 }, { sweep: fresh, from: fresh ? poseFor('front') : null });
  setCaption(`Ракурс ${i + 1} з 9`, a.label, shortHint(key));
}

function updateCapture() {
  const count = Object.keys(photos).length;
  const next = nextEmptyAngle(PHOTO_ANGLES, photos);
  for (const slot of $$('.slot')) {
    if (slot.dataset.angle === next) slot.dataset.active = '';
    else delete slot.dataset.active;
  }
  const box = $('[data-capture-box]');
  const btn = $('[data-capture]');
  const metaBox = $('.capture-meta', box);
  if (next) {
    const i = angleIndex(next);
    const a = PHOTO_ANGLES[i];
    delete box.dataset.complete;
    $('[data-capture-n]').textContent = String(i + 1);
    $('[data-capture-label]').textContent = a.label;
    $('[data-capture-hint]').textContent = shortHint(next);
    btn.htmlFor = `photo-${next}`;
    btn.hidden = false;
    if (current === 3) showAngle(next);
  } else {
    box.dataset.complete = '';
    $('[data-capture-n]').textContent = '9';
    $('[data-capture-label]').textContent = 'Скан завершено';
    $('[data-capture-hint]').textContent = 'Усі ракурси на місці';
    btn.hidden = true;
    if (current === 3) {
      stageHead.setPose(poseFor('front'));
      setCaption('9 з 9', 'Скан завершено', 'Далі підпис');
    }
  }
  replay(metaBox, 'flip');
  studio.toggleAttribute('data-scan-complete', !next);
  const ring = $('[data-ring]');
  ring.style.setProperty('--p', String(Math.round((count / PHOTO_ANGLES.length) * 100)));
  $('[data-ring-text]').textContent = `${count}/9`;
  updateActions();
}

/* signature pad: strokes kept in CSS pixels, drawn as glowing ink on the page and exported dark on white */
const strokes = [];
let drawing = null;

function padSize(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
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
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!strokes.length) return;
  const ink = ctx.createLinearGradient(0, 0, width * dpr, 0);
  ink.addColorStop(0, '#9ff3ff');
  ink.addColorStop(0.5, '#d2c2ff');
  ink.addColorStop(1, '#ffb5e1');
  ctx.save();
  ctx.shadowColor = 'rgba(185, 157, 255, 0.9)';
  ctx.shadowBlur = 12 * dpr;
  drawStrokes(ctx, strokes, { scale: dpr, color: ink, width: 2.8 });
  ctx.restore();
  drawStrokes(ctx, strokes, { scale: dpr, color: 'rgba(255, 255, 255, 0.55)', width: 1 });
  if (drawing && drawing.length) {
    const [x, y] = drawing[drawing.length - 1];
    const tip = ctx.createRadialGradient(x * dpr, y * dpr, 0, x * dpr, y * dpr, 14 * dpr);
    tip.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    tip.addColorStop(0.3, 'rgba(124, 246, 255, 0.5)');
    tip.addColorStop(1, 'rgba(124, 246, 255, 0)');
    ctx.fillStyle = tip;
    ctx.fillRect(x * dpr - 14 * dpr, y * dpr - 14 * dpr, 28 * dpr, 28 * dpr);
  }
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

function updatePadState() {
  const pad = $('[data-pad]');
  if (strokes.length) pad.dataset.inked = ''; else delete pad.dataset.inked;
  if (hasSignature()) pad.dataset.signed = ''; else delete pad.dataset.signed;
}

function wireSignature() {
  const canvas = $('[data-signature]');
  canvas.tabIndex = -1;
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; redrawPad(); });
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drawing = [point(e)];
    strokes.push(drawing);
    schedule();
    markStarted();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    drawing.push(point(e));
    schedule();
  });
  const end = () => {
    if (!drawing) return;
    drawing = null;
    schedule();
    updatePadState();
    if (attempted || touchedSteps.has(4)) refresh();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  $('[data-signature-clear]').addEventListener('click', () => {
    strokes.length = 0;
    redrawPad();
    updatePadState();
    if (attempted || touchedSteps.has(4)) refresh();
  });
  window.addEventListener('resize', redrawPad);
  redrawPad();
}

function updateSignedAs() {
  const name = String(form.elements.name.value || '').trim().replace(/\s+/g, ' ');
  const date = new Date().toLocaleDateString('uk-UA');
  $('[data-signed-as]').textContent = name ? `Підписуєте як ${name}, ${date}.` : '';
}

/* validation */
const FIELD_LABELS = {
  name: "Ім'я та прізвище", age: 'Вік', gender: 'Стать', country: 'Країна', instagram: 'Instagram', email: 'Пошта',
  eye_color: 'Колір очей', hair_color: 'Колір волосся', photos: 'Фото', consent: 'Згода', signature: 'Підпис',
};
const FOCUS_TARGET = {
  gender: () => $('input[name="gender"]'),
  eye_color: () => $('input[name="eye_color"]'),
  hair_color: () => $('input[name="hair_color"]'),
  photos: () => $('.slot:not([data-filled]) [data-photo-input]') || $('#photos'),
  signature: () => $('[data-signature]'),
  consent: () => form.elements.consent,
};

function readFields() {
  const f = form.elements;
  return {
    name: f.name.value, age: f.age.value, gender: form.querySelector('input[name="gender"]:checked')?.value,
    country: f.country.value, instagram: f.instagram.value, email: f.email.value,
    eye_color: form.querySelector('input[name="eye_color"]:checked')?.value || '',
    hair_color: form.querySelector('input[name="hair_color"]:checked')?.value || '',
    consent: f.consent.checked,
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

function refresh() {
  const result = validate();
  const live = FIELD_ORDER.filter((f) => attempted || touchedSteps.has(stepOfField(f)));
  for (const field of live) showError(field, result.errors[field]);
  const markSlots = attempted || touchedSteps.has(3);
  for (const slot of $$('.slot')) {
    if (markSlots && result.missingPhotos.includes(slot.dataset.angle)) slot.dataset.invalid = '';
    else delete slot.dataset.invalid;
  }
  const summary = $('[data-summary]');
  if (attempted) {
    const bad = FIELD_ORDER.filter((f) => result.errors[f]);
    summary.hidden = !bad.length;
    summary.innerHTML = bad.length
      ? `<p>Перевірте ${bad.length === 1 ? 'одне поле' : `поля (${bad.length})`}:</p><ul>${bad.map((f) => `<li><a href="#" data-goto="${f}">${FIELD_LABELS[f]}</a></li>`).join('')}</ul>`
      : '';
  }
  updateStepper(result);
  return result;
}

function focusField(field) {
  const step = stepOfField(field);
  if (step && step !== current) showStep(step, { focus: false, scroll: false });
  const target = FOCUS_TARGET[field] ? FOCUS_TARGET[field]() : form.elements[field];
  if (!target) return;
  const visible = target.closest('.slot-card') || target.closest('.pad') || target;
  visible.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  if (typeof target.focus === 'function') target.focus({ preventScroll: true });
}

function markStarted() {
  if (started) return;
  started = true;
  capture('casting_form_start', { ms_since_open: Date.now() - openedAt });
}

/* steps */
const STAGE_COPY = {
  1: ['Профіль', 'Ваш цифровий двійник', ''],
  2: ['Образ', 'Оберіть кольори', 'Двійник їх підхопить'],
};

function setCaption(kicker, title, hint) {
  $('[data-stage-kicker]').textContent = kicker;
  $('[data-stage-title]').textContent = title;
  const h = $('[data-stage-hint]');
  h.textContent = hint || '';
  h.hidden = !hint;
  replay($('[data-stage-caption]'), 'flip');
}

function updateStepper(result = validate()) {
  for (const btn of $$('[data-goto-step]')) {
    const n = Number(btn.dataset.gotoStep);
    if (n === current) btn.setAttribute('aria-current', 'step'); else btn.removeAttribute('aria-current');
    const errs = Object.keys(stepErrors(result.errors, n));
    if (!errs.length && n !== current) btn.dataset.passed = ''; else delete btn.dataset.passed;
    if (errs.length && (attempted || touchedSteps.has(n))) btn.dataset.bad = ''; else delete btn.dataset.bad;
    btn.setAttribute('aria-label', `Крок ${n}: ${STEPS[n - 1].title}${btn.dataset.passed !== undefined ? ', готово' : ''}`);
  }
  $('[data-stepper-fill]').style.transform = `scaleX(${current / STEPS.length})`;
}

function updateActions() {
  const back = $('[data-back]');
  const next = $('[data-next]');
  const submitBtn = $('[data-submit]');
  back.hidden = current === 1;
  next.hidden = current === STEPS.length;
  submitBtn.hidden = current !== STEPS.length;
  if (current < STEPS.length) $('[data-next-label]').textContent = `Далі: ${STEPS[current].title}`;
  const photoPrimary = current === 3 && nextEmptyAngle(PHOTO_ANGLES, photos);
  next.classList.toggle('btn-foil', !photoPrimary);
  next.classList.toggle('btn-ghost', !!photoPrimary);
}

function updateStage() {
  $('[data-stage-code]').textContent = ['ПРОФІЛЬ', 'ЦИФРОВИЙ ДВІЙНИК', 'СКАН ОБЛИЧЧЯ', 'ПІДПИС'][current - 1];
  stageHead.setCue(current === 3);
  if (current !== 3) shownAngle = null;
  if (current === 1 || current === 2) {
    stageHead.setSway(true);
    stageHead.setPose({ ...poseFor('front'), yaw: current === 2 ? 0.3 : 0 });
    setCaption(...STAGE_COPY[current]);
  } else if (current === 3) {
    stageHead.setSway(false);
    updateCapture();
  } else {
    stageHead.setSway(true);
    stageHead.setPose(poseFor('front'));
    const n = Object.keys(photos).length;
    setCaption('Підпис', n === 9 ? 'Скан завершено' : `Скан: ${n} з 9 фото`, 'Згода і підпис');
  }
}

let stepViewTracked = new Set();
function showStep(n, { dir, focus = true, scroll = true } = {}) {
  n = clamp(n, 1, STEPS.length);
  const from = current;
  dir = dir || (n >= from ? 'fwd' : 'back');
  current = n;
  for (const sec of $$('.step')) {
    const on = Number(sec.dataset.step) === n;
    sec.hidden = !on;
    delete sec.dataset.enter;
    if (on && from !== n && !reduced) { void sec.offsetWidth; sec.dataset.enter = dir; }
  }
  studio.dataset.current = String(n);
  if (n === 3) ensureMinis();
  if (n === 4) requestAnimationFrame(redrawPad);
  updateStepper();
  updateActions();
  updateStage();
  if (from !== n || !stepViewTracked.has(n)) { stepViewTracked.add(n); capture('casting_step_view', { step: n, name: STEPS[n - 1].key }); }
  if (scroll) {
    const top = studio.getBoundingClientRect().top + window.scrollY - 8;
    if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  }
  if (focus) $(`.step[data-step="${n}"] h2`).focus({ preventScroll: true });
}

function goNext() {
  touchedSteps.add(current);
  const result = refresh();
  const errs = stepErrors(result.errors, current);
  const fields = Object.keys(errs);
  if (fields.length) {
    focusField(fields[0]);
    return;
  }
  showStep(current + 1, { dir: 'fwd' });
}

/* submit */
function setSending(on) {
  $('[data-sending]').hidden = !on;
  const button = $('[data-submit]');
  button.disabled = on;
  $('[data-submit-label]').textContent = on ? 'Надсилаємо заявку' : 'Надіслати заявку';
}

async function submit(e) {
  e.preventDefault();
  if (current < STEPS.length) { goNext(); return; }
  attempted = true;
  const result = refresh();
  const missing = FIELD_ORDER.filter((f) => result.errors[f]);
  capture('casting_submit_attempt', { ok: result.ok, missing, photos: Object.keys(photos).length });
  if (!result.ok) {
    const step = firstErrorStep(result.errors);
    if (step !== current) showStep(step, { dir: 'back', focus: false, scroll: false });
    focusField(missing[0]);
    return;
  }
  const endpoint = config().endpoint;
  const summary = $('[data-summary]');
  if (!endpoint) {
    summary.hidden = false;
    summary.innerHTML = '<p>Форма ще не підключена до відбору. Спробуйте, будь ласка, пізніше.</p>';
    summary.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    capture('casting_submit_failed', { reason: 'no_endpoint' });
    return;
  }
  setSending(true);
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
    showDone(result.values);
  } catch (err) {
    setSending(false);
    summary.hidden = false;
    summary.innerHTML = '<p>Не вдалося надіслати заявку. Перевірте інтернет і спробуйте ще раз: усе, що ви заповнили, збережено на сторінці.</p>';
    summary.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    capture('casting_submit_failed', { reason: 'network', message: String(err?.message || err).slice(0, 120) });
  }
}

/* success: the nine photos assemble into a holographic character card: a thick foil slab over a light projector */
function showDone(values) {
  setSending(false);
  $('[data-sending]').hidden = true;
  for (const el of $$('[data-form-view]')) el.hidden = true;
  heroHead.destroy();
  stageHead.destroy();
  const done = $('[data-done]');
  $('[data-done-email]').textContent = values.email;
  $('[data-card-name]').textContent = firstName(values.name);
  $('[data-card-id]').textContent = candidateId(Date.now());
  $('[data-card-hero]').src = photos.front?.preview || '';
  $('[data-card-strip]').innerHTML = PHOTO_ANGLES.slice(1).map((a) => `<span class="card-tile"><img alt="" src="${photos[a.key]?.preview || ''}"></span>`).join('');
  done.hidden = false;
  const root = document.documentElement;
  root.style.scrollBehavior = 'auto';
  window.scrollTo(0, 0);
  root.style.scrollBehavior = '';
  done.focus({ preventScroll: true });
  // the back of the card carries the digital twin, drawn once
  try { new HoloHead($('[data-card-head]'), { mode: 'mini', reduced: true, pose: { ...poseFor('front'), yaw: -0.5 }, lineScale: 1.2 }); } catch { /* decoration only */ }
  if (reduced) return;
  done.dataset.reveal = '';
  const scene = $('[data-card-scene]');
  const spin = $('[data-card-spin]');
  if (typeof spin.animate !== 'function') { startCardMotion(scene); return; }
  const ease = 'cubic-bezier(0.16, 1, 0.3, 1)';
  spin.animate([{ opacity: 0, transform: 'translate3d(0, 40px, 0) scale(0.9)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: ease, fill: 'backwards' });
  const pieces = [$('.card-portrait', scene), ...$$('.card-tile', scene)];
  pieces.forEach((el, i) => {
    const a = Math.random() * Math.PI * 2;
    const r = 170 + Math.random() * 150;
    const z = i === 0 ? ' translateZ(22px)' : '';
    el.animate([
      { transform: `translate3d(${(Math.cos(a) * r).toFixed(0)}px, ${(Math.sin(a) * r).toFixed(0)}px, 0) rotate(${(Math.random() * 80 - 40).toFixed(0)}deg) scale(${i === 0 ? 0.6 : 0.4})${z}`, opacity: 0 },
      { transform: z.trim() || 'none', opacity: 1 },
    ], { duration: 900, delay: 300 + i * 90, easing: ease, fill: 'backwards' });
  });
  const assembled = 300 + pieces.length * 90 + 650;
  setTimeout(() => {
    burst(scene);
    const turn = spin.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(360deg)' }], { duration: 1500, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' });
    turn.onfinish = () => startCardMotion(scene);
  }, assembled);
}

function burst(scene) {
  const colors = ['#7cf6ff', '#b99dff', '#ff9bd6', '#ffd0a8', '#9dffd0'];
  for (let i = 0; i < 22; i += 1) {
    const s = document.createElement('span');
    s.className = 'spark';
    s.style.background = colors[i % colors.length];
    s.style.boxShadow = `0 0 12px ${colors[i % colors.length]}`;
    scene.appendChild(s);
    const a = (i / 22) * Math.PI * 2 + Math.random() * 0.3;
    const r = 140 + Math.random() * 120;
    const anim = s.animate([
      { transform: 'translate3d(-50%, -50%, 0) scale(1)', opacity: 1 },
      { transform: `translate3d(${Math.cos(a) * r}px, ${Math.sin(a) * r}px, 0) scale(0.2)`, opacity: 0 },
    ], { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'forwards' });
    anim.onfinish = () => s.remove();
  }
}

/* the card's idle swing and its response to the pointer or device tilt: one rAF loop writing --tx and --ty,
   which turn the slab and slide its foil, glare and sparkle; it stops when the tab is hidden or the card is offscreen */
function startCardMotion(scene) {
  if (reduced) return;
  let tx = -0.55; let ty = 0.22; let gx = 0; let gy = 0; let lastInput = -1e9; let raf = 0; let visible = true; let lastDraw = 0;
  const t0 = performance.now();
  const gap = matchMedia('(pointer: coarse)').matches ? 30 : 0;
  const frame = (now) => {
    raf = 0;
    if (!visible || document.hidden || reduced) return;
    if (now - lastDraw >= gap) {
      const t = (now - t0) / 1000;
      const idle = now - lastInput > 1800;
      const wx = idle ? Math.sin(t * 0.5) * 0.8 : gx;
      const wy = idle ? 0.15 + Math.sin(t * 0.77) * 0.2 : gy;
      tx += (wx - tx) * 0.09; ty += (wy - ty) * 0.09;
      scene.style.setProperty('--tx', tx.toFixed(3));
      scene.style.setProperty('--ty', ty.toFixed(3));
      lastDraw = now;
    }
    raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf && visible && !document.hidden && !reduced) raf = requestAnimationFrame(frame); };
  cardInput = (x, y) => { gx = clamp(x, -1, 1); gy = clamp(y, -1, 1); lastInput = performance.now(); kick(); };
  scene.addEventListener('pointermove', (e) => {
    const r = scene.getBoundingClientRect();
    cardInput(((e.clientX - r.left) / r.width - 0.5) * 2.4, ((e.clientY - r.top) / r.height - 0.5) * 2.2);
  });
  if (typeof IntersectionObserver === 'function') new IntersectionObserver((en) => { visible = en[en.length - 1].isIntersecting; kick(); }).observe(scene);
  document.addEventListener('visibilitychange', kick);
  kick();
}

/* device tilt on Android (no permission prompt); iOS needs a prompt, so it is skipped there */
function wireOrientation() {
  if (typeof window.DeviceOrientationEvent === 'undefined') return;
  if (typeof DeviceOrientationEvent.requestPermission === 'function') return;
  let raf = 0; let gx = 0; let gy = 0;
  window.addEventListener('deviceorientation', (e) => {
    if (reduced || e.gamma == null || e.beta == null || document.hidden) return;
    if (current !== 3 && $('[data-done]').hidden) return;
    gx = clamp(e.gamma, -30, 30);
    gy = clamp(e.beta - 50, -30, 30);
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const slots = $('[data-slots]');
      if (current === 3 && slots) {
        slots.style.setProperty('--ry', `${(gx * 0.4).toFixed(1)}deg`);
        slots.style.setProperty('--rx', `${(-gy * 0.3).toFixed(1)}deg`);
      }
      if (!$('[data-done]').hidden && cardInput) cardInput(gx / 25, gy / 25);
    });
  });
}

function wireForm() {
  form.addEventListener('submit', submit);
  form.addEventListener('input', (e) => {
    markStarted();
    if (e.target.name === 'name') updateSignedAs();
    if (e.target.name === 'instagram') e.target.parentElement.toggleAttribute('data-raw', /^@|\//.test(e.target.value.trim()));
    if (attempted || touchedSteps.has(stepOfField(e.target.name))) refresh();
  });
  form.addEventListener('change', (e) => {
    const name = e.target.name;
    if (name === 'eye_color' || name === 'hair_color') {
      markStarted();
      stageHead.setTint({ [name === 'eye_color' ? 'eye' : 'hair']: e.target.value });
      stageHead.setPose({ yaw: name === 'eye_color' ? 0.15 : 0.9 });
    }
    if (name === 'country') {
      const err = validate().errors.country;
      showError('country', err);
    }
    if (attempted || touchedSteps.has(stepOfField(name))) refresh();
  });
  $('[data-summary]').addEventListener('click', (e) => {
    const link = e.target.closest('[data-goto]');
    if (!link) return;
    e.preventDefault();
    focusField(link.dataset.goto);
  });
  $('[data-next]').addEventListener('click', goNext);
  $('[data-back]').addEventListener('click', () => showStep(current - 1, { dir: 'back' }));
  for (const btn of $$('[data-goto-step]')) btn.addEventListener('click', () => showStep(Number(btn.dataset.gotoStep)));
  $('[data-start]').addEventListener('click', (e) => {
    e.preventDefault();
    showStep(1, { focus: true, scroll: true });
  });
}

/* every CSS loop pauses while its element is offscreen (the tab-hidden case is the data-paused rule) */
const loopWatch = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver((entries) => { for (const e of entries) e.target.classList.toggle('is-off', !e.isIntersecting); }, { rootMargin: '120px' })
  : null;

fillOptions();
renderSlots();
if (loopWatch) for (const el of $$('.top, .scanner, .hero-title, .btn-foil, .card-scene, .done-title, .slot')) loopWatch.observe(el);
syncCoverage();
wirePhotos();
wireSignature();
wireForm();
wireOrientation();
updateSignedAs();
updateCapture();
updateStepper();
updateActions();
updateStage();
capture('casting_view');
heroHead.kick();
stageHead.kick();
startTracking();
