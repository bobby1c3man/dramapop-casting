// Neon Pop casting controller: one question per screen with springy steps, the nine-angle photo session and its live guide, the signature pad (drawn or typed), specific errors, a retryable send to the sheet receiver, the success view, and tracking
import {
  PHOTO_ANGLES, EYE_COLORS, HAIR_COLORS, GENDERS, COUNTRIES, fitWithin, buildPayload,
} from '../../lib/casting.js';
import { campaignParams } from '../../lib/visit.js';
import {
  STEPS, FIELD_ORDER, stepOfField, stepErrors, firstErrorStep, HINTS, POSES, nextEmptyAngle,
  describeErrors, instagramHandle, typedSignatureOk, photoProblem, decodeProblem, createSender, uploadTimeoutMs, SEND_COPY,
  fieldsPhrase, summaryItems, lookOf, sameLook, signatureFocusTarget, photoScale, submitMode,
} from './logic.js';

const config = () => ({ brand: 'DramaPop', metaPixelId: '', posthogKey: '', posthogHost: 'https://us.i.posthog.com', endpoint: '', readReply: true, debug: false, ...(window.CASTING_CONFIG || {}) });
const CFG = config();
const $ =(sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const real = (v) => typeof v === 'string' && v && !v.startsWith('REPLACE');
const reducedQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const reduced = () => reducedQuery.matches;
const ANGLE_KEYS = PHOTO_ANGLES.map((a) => a.key);
const LAST = STEPS.length - 1;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const form = $('#casting-form');
const liveBox = $('[data-live]');
/* the polite live region: step changes, photo counts, errors; cleared first so a repeated message is read again */
function announce(text) {
  liveBox.textContent = '';
  setTimeout(() => { liveBox.textContent = text; }, 60);
}
/* scroll to the top of the page's own content (not the window), so a parent that sizes this page's frame to its content follows too */
const toTop = () => $('.shell').scrollIntoView({ block: 'start' });
const photos = {};
const shown = new Set();
let attempt = ''; /* '' until a Next or Submit fails, then 'step' (that step's errors) or 'all' (the whole form) */
let started = false;
let cur = -1;
let maxReached = -1;
let selectedAngle = null;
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
      fbq('track', 'PageView');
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

/* visuals load after the form works; a failure here never touches the form. The head and the background load on their own, so one lost file
   (a flaky link) does not take the other with it; each is tried once more from a fresh URL */
const fx = { bg: null, heads: {}, mini: null, confetti: null };
const again = (load, retry) => load().catch(() => new Promise((r) => setTimeout(r, 2500)).then(retry)).catch(() => null);
const safely = (fn) => { try { fn(); } catch (err) { console.warn('Visual effects unavailable; the form still works.', err?.message || err); } };
function startVisuals() {
  return Promise.all([
    again(() => import('./assets/head.js'), () => import('./assets/head.js?r=1')).then((head) => head && safely(() => {
      const cycle = ANGLE_KEYS.map((k) => POSES[k]);
      for (const c of $$('[data-head]')) fx.heads[c.dataset.head] = new head.HeadGuide(c, { reduced: reduced(), poses: cycle, mini: c.dataset.head === 'role', lift: c.dataset.head === 'intro' ? 0.07 : 0 });
      fx.mini = head.drawMiniHead;
      pushLook();
      drawMiniHeads();
      applyScene(currentScene());
      updatePhotoUI(false);
    })),
    again(() => import('./assets/bg.js'), () => import('./assets/bg.js?r=1')).then((bg) => bg && safely(() => {
      fx.bg = bg.startBackground($('[data-bg]'), { reduced: reduced() });
      fx.bg.setMood(currentScene());
    })),
  ]);
}

/* caption-box headings: *marked* words become lime stickers */
function captionize(el) {
  const raw = el.textContent.trim();
  el.textContent = '';
  let hl = false;
  let i = 0;
  for (const token of raw.split(/\s+/)) {
    let word = token;
    let on = hl;
    if (word.startsWith('*')) { on = true; hl = true; word = word.slice(1); }
    if (word.includes('*')) { hl = false; word = word.replace(/\*/g, ''); }
    if (i) el.append(' ');
    const span = document.createElement('span');
    span.className = on ? 'w hl-lime' : 'w';
    span.style.setProperty('--i', String(i));
    span.textContent = word;
    el.append(span);
    i += 1;
  }
}

function fillTickers() {
  const words = ['Кастинг облич', 'DramaPop', 'Оплачувана роль', '9 фото', '5 хвилин', 'Без зйомок', 'Серіали з ШІ'];
  const star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z" fill="currentColor"/></svg>';
  const tape = (list) => { const run = list.map((w) => `<span>${w}</span>${star}`).join(''); return run + run; };
  for (const t of $$('[data-ticker]')) t.innerHTML = tape(words);
  /* photo tips ride a tape too; the same tips sit in a list for screen readers and for reduced motion */
  $('[data-tips-ticker]').innerHTML = tape($$('.tips li').map((li) => li.textContent.trim()));
  $('[data-ticker-done]').innerHTML = tape(['Ти в кастингу', 'DramaPop', 'Чекай на лист', '9 ракурсів є']);
}

/* option lists: the country select, and gender, eye and hair colour as tiles */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const EYE_SW = {
  brown: '#6b3e1f', hazel: '#94702f', green: '#4f8a3c', blue: '#3f86d6', gray: '#8d97a5',
};
const HAIR_SW = {
  black: 'linear-gradient(160deg,#2b2b2e,#0b0b0d)', dark_brown: 'linear-gradient(160deg,#6a4529,#2e1c10)', light_brown: 'linear-gradient(160deg,#b8946a,#7a5a3a)',
  blonde: 'linear-gradient(160deg,#f6e2a6,#c9a45c)', red: 'linear-gradient(160deg,#e0683a,#8e2f16)', gray: 'linear-gradient(160deg,#e3e3ea,#8d8d96)',
};
const RAINBOW = 'conic-gradient(#ff4d9d,#ff8a3d,#c6ff3d,#3f86d6,#8251ec,#ff4d9d)';
/* an iris: pupil, colour ring with a darker rim, a catch-light */
const eyeBg = (v) => (EYE_SW[v]
  ? `radial-gradient(circle at 36% 34%,#fff 0 9%,transparent 10%),radial-gradient(circle,#0b0710 0 30%,${EYE_SW[v]} 32% 74%,#1a1020 78%)`
  : `radial-gradient(circle at 36% 34%,#fff 0 9%,transparent 10%),radial-gradient(circle,#0b0710 0 30%,transparent 32%),${RAINBOW}`);
const eyeVisual = (v) => `<span class="eye" aria-hidden="true"><i style="background:${eyeBg(v)}"></i></span>`;
const hairVisual = (v) => `<span class="lock" style="background:${HAIR_SW[v] || RAINBOW}" aria-hidden="true"></span>`;
const GLYPH = {
  female: '<svg class="gl" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="18" r="11" fill="none" stroke="currentColor" stroke-width="4"/><path d="M24 29v14M17 37h14" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>',
  male: '<svg class="gl" viewBox="0 0 48 48" aria-hidden="true"><circle cx="20" cy="28" r="11" fill="none" stroke="currentColor" stroke-width="4"/><path d="M28 20l12-12M30 8h10v10" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function tile(name, o, visual) {
  return `<label class="tile"><input type="radio" name="${name}" value="${esc(o.value)}"><span class="tile-face"><span class="tile-tick" aria-hidden="true">${CHECK}</span>${visual}<span>${esc(o.label)}</span></span></label>`;
}

function fillOptions() {
  const country = $('[data-options="country"]');
  country.innerHTML = COUNTRIES.map((o) => `<option value="${esc(o.value)}"${o.value === 'UA' ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
  $('[data-options="gender"]').innerHTML = GENDERS.map((o) => tile('gender', o, GLYPH[o.value] || '')).join('');
  $('[data-options="eye_color"]').innerHTML = EYE_COLORS.map((o) => tile('eye_color', o, eyeVisual(o.value))).join('');
  $('[data-options="hair_color"]').innerHTML = HAIR_COLORS.map((o) => tile('hair_color', o, hairVisual(o.value))).join('');
}

/* photo slots: stickers with a mini head for the angle until a photo lands */
function renderSlots() {
  $('[data-slots]').innerHTML = PHOTO_ANGLES.map((a, i) => `
    <li class="slot" data-angle="${a.key}">
      <label class="slot-tile" for="ph-${a.key}">
        <input class="sr-only" id="ph-${a.key}" type="file" accept="image/*" data-photo-input aria-label="Фото ${i + 1}: ${esc(a.label)}">
        <span class="slot-num" aria-hidden="true">${i + 1}</span>
        <canvas class="slot-guide" aria-hidden="true"></canvas>
        <span class="slot-add" aria-hidden="true">Додати</span>
        <img class="slot-img" alt="" hidden>
        <span class="slot-ok" aria-hidden="true" hidden>${CHECK}</span>
        <span class="slot-busy" hidden>Обробка</span>
        <span class="slot-flash" aria-hidden="true"></span>
      </label>
      <span class="slot-label">${esc(a.label)}</span>
    </li>`).join('');
}

/* the opening's strip of nine sticker heads, one per angle (wide screens) */
function fillPoses() {
  $('[data-poses]').innerHTML = PHOTO_ANGLES.map((a, i) => `<li class="pose" style="--i:${i}"><canvas data-pose="${a.key}"></canvas><span>${i + 1}</span></li>`).join('');
}

/* the chosen eye and hair colour, shown on every head (heads without setLook ignore it) */
let look = lookOf({});
function pushLook() {
  for (const h of Object.values(fx.heads)) h.setLook?.(look);
}
function applyLook(next) {
  if (sameLook(look, next)) return;
  look = next;
  pushLook();
  drawMiniHeads();
}

function drawMiniHeads() {
  if (!fx.mini) return;
  for (const c of $$('[data-pose]')) if (c.offsetParent !== null) fx.mini(c, POSES[c.dataset.pose], look);
  for (const c of $$('.slot-guide')) {
    const key = c.closest('.slot').dataset.angle;
    if (!photos[key]) fx.mini(c, POSES[key], look);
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
    const { side, quality } = photoScale(document.documentElement.hasAttribute('data-lite'));
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, side);
    if (!width) throw new Error('empty image');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('encode');
    return { type: 'image/jpeg', data: await blobToBase64(blob), preview: URL.createObjectURL(blob), bytes: blob.size };
  } finally {
    URL.revokeObjectURL(url);
  }
}

let completeParty = false;
function burstAt(tileEl, n = 12) {
  if (reduced() || !tileEl) return;
  const b = document.createElement('span');
  b.className = 'burst';
  b.setAttribute('aria-hidden', 'true');
  const colors = ['#c6ff3d', '#ff4d9d', '#ff8a3d', '#bba0ff', '#ffffff'];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const d = 46 + Math.random() * 40;
    const s = document.createElement('i');
    s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
    s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
    s.style.background = colors[i % colors.length];
    if (i % 3 === 0) s.style.borderRadius = '50%';
    b.append(s);
  }
  tileEl.append(b);
  setTimeout(() => b.remove(), 900);
}

const slotSeq = {};
/* adds one photo; returns the problem to tell the applicant ('' when it went in). A failed pick keeps the photo already in the slot. */
async function setPhoto(angle, file) {
  const bad = photoProblem(file);
  if (bad) return bad.message;
  const slot = $(`.slot[data-angle="${angle}"]`);
  const busy = $('.slot-busy', slot);
  const mine = (slotSeq[angle] = (slotSeq[angle] || 0) + 1);
  busy.hidden = false;
  let problem = '';
  try {
    const photo = await shrink(file);
    if (mine !== slotSeq[angle]) { URL.revokeObjectURL(photo.preview); return ''; }
    if (photos[angle]?.preview) URL.revokeObjectURL(photos[angle].preview);
    photos[angle] = photo;
    const img = $('.slot-img', slot);
    img.src = photo.preview;
    img.hidden = false;
    $('.slot-add', slot).hidden = true;
    $('.slot-guide', slot).hidden = true;
    $('.slot-ok', slot).hidden = false;
    const idx = ANGLE_KEYS.indexOf(angle);
    $('[data-photo-input]', slot).setAttribute('aria-label', `Фото ${idx + 1}: ${PHOTO_ANGLES[idx].label}. Додано. Обери інше фото, щоб замінити.`);
    slot.dataset.filled = '';
    delete slot.dataset.invalid;
    slot.classList.remove('pop');
    void slot.offsetWidth;
    slot.classList.add('pop');
    setTimeout(() => slot.classList.remove('pop'), 900);
    burstAt($('.slot-tile', slot));
    fx.bg?.pulse();
    if (selectedAngle === angle) selectedAngle = null;
    const count = Object.keys(photos).length;
    capture('casting_photo_added', { angle, count });
    announce(`Фото ${idx + 1} додано. Є ${count} з ${ANGLE_KEYS.length}.${count === ANGLE_KEYS.length ? ' Натисни «Далі».' : ''}`);
    /* the ninth photo: the guide heads spin with a smile and the counter bursts */
    if (count === ANGLE_KEYS.length && !reduced()) {
      fx.heads.guide?.setPose(POSES.front_smile, 'party');
      if (STEPS[cur]?.id === 'photos') fx.heads.stage?.setPose(POSES.front_smile, 'party');
      burstAt($('.count'), 20);
      completeParty = true;
    }
  } catch {
    problem = decodeProblem(file).message;
  } finally {
    if (mine === slotSeq[angle]) busy.hidden = true;
    markStarted();
    updatePhotoUI(true);
    if (shown.has('photos')) refresh();
  }
  return problem;
}

/* a photo problem is read aloud and scrolled into view: its box sits under the slots, below a phone's first screen */
function photoNote(messages) {
  const text = messages.filter(Boolean).join(' ');
  showError('photo_file', text);
  if (!text) return;
  announce(text);
  $('#e-photo-file').scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
}

function updatePhotoUI(animate) {
  const count = Object.keys(photos).length;
  const n = $('[data-count]');
  if (n.textContent !== String(count)) {
    n.textContent = String(count);
    if (animate && !reduced()) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
  }
  const next = nextEmptyAngle(photos, ANGLE_KEYS);
  for (const s of $$('.slot')) {
    if (s.dataset.angle === next) s.dataset.current = '';
    else delete s.dataset.current;
  }
  const focus = selectedAngle || next || ANGLE_KEYS[ANGLE_KEYS.length - 1];
  const idx = ANGLE_KEYS.indexOf(focus);
  const angle = PHOTO_ANGLES[idx];
  const copy = $('.guide-copy');
  const changed = $('[data-guide-t]').textContent !== (next || selectedAngle ? angle.label : 'Фотосесію знято');
  const complete = !next && !selectedAngle;
  $('[data-guide-k]').textContent = complete ? 'Усі 9 ракурсів є' : `Ракурс ${idx + 1} з 9`;
  $('[data-guide-t]').textContent = complete ? 'Фотосесію знято' : angle.label;
  $('[data-guide-h]').textContent = complete ? 'Фото можна замінити' : HINTS[focus];
  if (changed && animate && !reduced()) { copy.classList.remove('swap'); void copy.offsetWidth; copy.classList.add('swap'); }
  const pose = complete ? POSES.front_smile : POSES[focus];
  const party = completeParty && complete;
  completeParty = false;
  if (!party) fx.heads.guide?.setPose(pose, 'pose', { arrow: !complete });
  if (STEPS[cur]?.id === 'photos') {
    if (!party) fx.heads.stage?.setPose(pose, 'pose', { arrow: !complete });
    $('[data-stage-t]').textContent = complete ? 'Фотосесію знято' : angle.label;
  }
  const shoot = $('[data-shoot]');
  if (next) {
    shoot.setAttribute('for', `ph-${next}`);
    $('[data-shoot-text]').textContent = `Фото ${ANGLE_KEYS.indexOf(next) + 1}: ${PHOTO_ANGLES[ANGLE_KEYS.indexOf(next)].label}`;
  }
  updateActions();
}

function wirePhotos() {
  const slots = $('[data-slots]');
  slots.addEventListener('change', async (e) => {
    const input = e.target.closest('[data-photo-input]');
    const file = input?.files?.[0];
    if (!file) return;
    const angle = input.closest('.slot').dataset.angle;
    input.value = '';
    photoNote([]);
    photoNote([await setPhoto(angle, file)]);
  });
  slots.addEventListener('click', (e) => {
    const slot = e.target.closest('.slot');
    if (!slot) return;
    selectedAngle = slot.dataset.angle;
    updatePhotoUI(true);
  });
  $('[data-photo-many]').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const empty = ANGLE_KEYS.filter((k) => !photos[k]);
    photoNote([]);
    const notes = await Promise.all(files.slice(0, empty.length).map((file, i) => new Promise((r) => setTimeout(r, i * 140)).then(() => setPhoto(empty[i], file))));
    if (!empty.length) notes.push('Усі 9 місць уже зайняті. Будь-яке фото можна замінити в його картці.');
    else if (files.length > empty.length) notes.push(`Вільних місць було ${empty.length}, тому решту файлів пропущено.`);
    photoNote(notes);
  });
  /* the shoot button is a label (it opens the chooser on touch); the keyboard gets the same through Enter and Space */
  const shoot = $('[data-shoot]');
  shoot.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    $(`#${shoot.htmlFor}`).click();
  });
}

/* signature pad: strokes kept in CSS pixels; neon ink with a glow on the page, dark ink on white in the export */
const strokes = [];
let drawing = null;
const sparks = [];
let sparkRaf = 0;

function padSize(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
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
  const { dpr } = padSize(canvas);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 0.28;
  drawStrokes(ctx, strokes, { scale: dpr, color: '#ff4d9d', width: 16 });
  ctx.globalAlpha = 0.6;
  drawStrokes(ctx, strokes, { scale: dpr, color: '#ff4d9d', width: 8 });
  ctx.globalAlpha = 1;
  drawStrokes(ctx, strokes, { scale: dpr, color: '#c6ff3d', width: 3.4 });
  drawStrokes(ctx, strokes, { scale: dpr, color: 'rgba(255,255,255,0.75)', width: 1.1 });
  for (const p of sparks) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.arc(p.x * dpr, p.y * dpr, p.r * dpr * p.life, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function sparkLoop() {
  sparkRaf = 0;
  for (const p of sparks) { p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= 0.045; }
  for (let i = sparks.length - 1; i >= 0; i -= 1) if (sparks[i].life <= 0) sparks.splice(i, 1);
  redrawPad();
  if (sparks.length && !document.hidden) sparkRaf = requestAnimationFrame(sparkLoop);
}

function spark(x, y) {
  if (reduced()) return;
  const cs = ['#c6ff3d', '#ff4d9d', '#ffffff', '#ff8a3d'];
  for (let i = 0; i < 2; i += 1) {
    sparks.push({ x, y, vx: (Math.random() - 0.5) * 2.4, vy: (Math.random() - 0.8) * 2.2, r: 1.5 + Math.random() * 2, life: 1, c: cs[(Math.random() * cs.length) | 0] });
  }
  if (sparks.length > 80) sparks.splice(0, sparks.length - 80);
  if (!sparkRaf) sparkRaf = requestAnimationFrame(sparkLoop);
}

function signatureLength() {
  let total = 0;
  for (const s of strokes) for (let i = 1; i < s.length; i += 1) total += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
  return total;
}
const drawnSignature = () => signatureLength() >= 40;
const typedName = () => String(form.elements.typed_signature.value || '').trim().replace(/\s+/g, ' ');
/* a signature is a drawn one or, from the keyboard, a typed first and last name (drawn wins when both are there) */
const hasSignature = () => drawnSignature() || typedSignatureOk(typedName());

async function signaturePng() {
  const canvas = $('[data-signature]');
  const rect = canvas.getBoundingClientRect();
  const out = document.createElement('canvas');
  const typed = !drawnSignature();
  out.width = typed ? 720 : Math.round(rect.width * 2);
  out.height = typed ? 240 : Math.round(rect.height * 2);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  if (typed) {
    /* the typed name in a script face, shrunk to fit; dark ink on white like a drawn one */
    ctx.fillStyle = '#111111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 96;
    do { ctx.font = `italic ${size}px "Snell Roundhand","Segoe Script","Brush Script MT",cursive`; size -= 4; } while (size > 24 && ctx.measureText(typedName()).width > out.width - 48);
    ctx.fillText(typedName(), out.width / 2, out.height / 2);
  } else drawStrokes(ctx, strokes, { scale: 2, color: '#111111' });
  const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
  return { type: 'image/png', data: await blobToBase64(blob) };
}

function updateSignedOk() {
  const ok = hasSignature();
  const badge = $('[data-signed-ok]');
  if (badge.hidden === ok) badge.hidden = !ok;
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
    redrawPad();
    markStarted();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = point(e);
    drawing.push(p);
    spark(p[0], p[1]);
    redrawPad();
  });
  const end = () => {
    if (!drawing) return;
    drawing = null;
    updateSignedOk();
    if (shown.has('signature')) refresh();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  $('[data-signature-clear]').addEventListener('click', () => {
    strokes.length = 0;
    sparks.length = 0;
    redrawPad();
    updateSignedOk();
    if (shown.has('signature')) refresh();
  });
  window.addEventListener('resize', redrawPad);
}

function updateSignedAs() {
  const name = String(form.elements.name.value || '').trim().replace(/\s+/g, ' ');
  const date = new Date().toLocaleDateString('uk-UA');
  $('[data-signed-as]').textContent = name ? `${name} · ${date}` : 'Пальцем або мишкою';
}

/* the role card: answers land on it as stickers; a chip pops the first time it gets a value */
const GENDER_SHORT = { female: 'Жінка', male: 'Чоловік' };
function setChip(key, html, on) {
  const chip = $(`[data-chip="${key}"]`);
  if (!chip) return;
  if (!on) { chip.hidden = true; return; }
  if (html !== null && chip.dataset.html !== html) { chip.dataset.html = html; chip.innerHTML = html; }
  if (chip.hidden) {
    chip.hidden = false;
    if (!reduced()) { chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop'); }
  }
}
function updateRole() {
  const f = readFields();
  const name = String(f.name || '').trim().replace(/\s+/g, ' ');
  const nameEl = $('[data-role-name]');
  const text = name || "Твоє ім'я";
  if (nameEl.textContent !== text) nameEl.textContent = text;
  nameEl.classList.toggle('is-empty', !name);
  const ageText = String(f.age || '').trim();
  const age = /^\d{1,3}$/.test(ageText) ? Number(ageText) : NaN;
  const okAge = age >= 18 && age <= 99;
  setChip('age', okAge ? String(age) : null, okAge);
  setChip('gender', f.gender ? esc(GENDER_SHORT[f.gender] || '') : null, !!f.gender);
  if (f.eye_color) $('[data-chip="eye_color"] i').style.background = eyeBg(f.eye_color);
  setChip('eye_color', null, !!f.eye_color);
  if (f.hair_color) $('[data-chip="hair_color"] .lock').style.background = HAIR_SW[f.hair_color] || RAINBOW;
  setChip('hair_color', null, !!f.hair_color);
  applyLook(lookOf(f));
  const handle = instagramHandle(f.instagram).handle;
  setChip('instagram', handle ? esc(`@${handle}`) : null, !!handle);
}

/* validation */
const FIELD_LABELS = {
  name: "Ім'я та прізвище", age: 'Вік', gender: 'Стать', country: 'Країна', instagram: 'Instagram', email: 'Пошта',
  eye_color: 'Колір очей', hair_color: 'Колір волосся', photos: 'Фото', consent: 'Згода', signature: 'Підпис',
};
const FOCUS_TARGET = {
  gender: () => $('input[name="gender"]'), eye_color: () => $('input[name="eye_color"]'), hair_color: () => $('input[name="hair_color"]'),
  photos: () => $('#photos'), signature: () => (signatureFocusTarget(typedName()) === 'typed' ? form.elements.typed_signature : $('.pad')), consent: () => form.elements.consent,
};
const RADIO_GROUPS = { gender: 'l-gender', eye_color: 'l-eye', hair_color: 'l-hair' };
/* a control name to the field whose error it belongs to */
const fieldOf = (name) => ({ typed_signature: 'signature', photo_file: 'photos' })[name] || name;

function readFields() {
  const f = form.elements;
  const checked = (n) => form.querySelector(`input[name="${n}"]:checked`)?.value;
  return {
    name: f.name.value, age: f.age.value, gender: checked('gender'),
    country: f.country.value, instagram: f.instagram.value, email: f.email.value,
    eye_color: checked('eye_color'), hair_color: checked('hair_color'), consent: f.consent.checked,
  };
}

const validate = () => describeErrors(readFields(), { photos, hasSignature: hasSignature(), typedSignature: typedName() });

/* a pasted profile link becomes the handle in the box, so what the applicant sees is what is sent */
function tidyInstagram() {
  const box = form.elements.instagram;
  const { handle } = instagramHandle(box.value);
  if (handle && handle !== box.value) box.value = handle;
}

function showError(field, message) {
  const box = $(`[data-error-for="${field}"]`);
  if (!box) return;
  if (box.textContent !== (message || '')) box.textContent = message || '';
  box.hidden = !message;
  const holder = box.closest('.field');
  if (holder) {
    if (message) holder.dataset.invalid = '';
    else delete holder.dataset.invalid;
  }
  if (RADIO_GROUPS[field]) {
    $(`[aria-labelledby="${RADIO_GROUPS[field]}"]`)?.setAttribute('aria-invalid', message ? 'true' : 'false');
    return;
  }
  for (const control of field === 'signature' ? [form.elements.typed_signature] : [form.elements[field]]) {
    if (control && control.setAttribute && !(control instanceof RadioNodeList)) control.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}

function render(result) {
  for (const field of FIELD_ORDER) showError(field, shown.has(field) ? result.errors[field] || '' : '');
  for (const slot of $$('.slot')) {
    if (shown.has('photos') && result.missingPhotos.includes(slot.dataset.angle)) slot.dataset.invalid = '';
    else delete slot.dataset.invalid;
  }
  /* after a failed Next the summary lists that step's problems; after a failed final submit, every problem in the form; it shrinks as they are fixed */
  const summary = $('[data-summary]');
  const items = attempt ? summaryItems(result.errors, FIELD_LABELS, (f) => shown.has(f) && (attempt === 'all' || STEPS[cur]?.fields.includes(f))) : [];
  const html = items.length
    ? `<p>Перевір ${fieldsPhrase(items.length)}:</p><ul>${items.map((i) => `<li><a href="#e-${i.field}" data-goto="${i.field}">${esc(i.label)}: ${esc(i.message)}</a></li>`).join('')}</ul>`
    : '';
  if (summary.innerHTML !== html) summary.innerHTML = html;
  summary.hidden = !items.length;
  $$('.seg').forEach((seg, i) => seg.classList.toggle('is-bad', attempt === 'all' && STEPS[i].fields.some((f) => result.errors[f])));
}

function refresh() {
  const result = validate();
  render(result);
  return result;
}

/* focus goes to the field; the scroll shows the error summary from its top (CSS keeps it clear of the sticky bar) when there is one, else the field */
function focusField(field, { summary = false } = {}) {
  const target = FOCUS_TARGET[field] ? FOCUS_TARGET[field]() : form.elements[field];
  if (!target) return;
  if (typeof target.focus === 'function') target.focus({ preventScroll: true });
  const box = $('[data-summary]');
  const toSummary = summary && !box.hidden;
  (toSummary ? box : target).scrollIntoView({ block: toSummary ? 'start' : 'center', behavior: reduced() ? 'auto' : 'smooth' });
}

/* a failed attempt: show what is wrong, say it aloud, and put focus on the first problem */
function reportErrors(bad, errors) {
  announce(`Перевір ${fieldsPhrase(bad.length)}. ${errors[bad[0]]}`);
  focusField(bad[0], { summary: true });
}

function markStarted() {
  if (started) return;
  started = true;
  capture('casting_form_start', { ms_since_open: Date.now() - openedAt });
}

/* steps: one question per screen, springy in and out, history-aware */
const SCENES = {
  intro: { k: "Прем'єра", t: 'Твоє обличчя. Наш серіал.', head: 'cycle' },
  name: { k: 'Крок 1', t: 'Знайомство', pose: POSES.front },
  eligibility: { k: 'Крок 2', t: 'Вік і країна', pose: POSES.chin_up },
  gender: { k: 'Крок 3', t: 'Твій персонаж', pose: POSES.three_quarter_left },
  eyes: { k: 'Крок 4', t: 'Погляд', pose: { yaw: 0, pitch: 4, smile: 0, zoom: 1.35 } },
  hair: { k: 'Крок 5', t: 'Образ', pose: POSES.chin_down },
  contacts: { k: 'Крок 6', t: "Зв'язок", pose: POSES.front_smile },
  photos: { k: 'Знімає інша людина', t: 'Фотосесія', pose: null },
  sign: { k: 'Крок 8', t: 'Фінальний підпис', pose: POSES.three_quarter_right },
  done: { k: 'Готово', t: 'Ти в кастингу', head: 'party', pose: { ...POSES.front_smile, zoom: 0.9 } },
};
let viewName = 'intro';
const currentScene = () => viewName;

function applyScene(name) {
  viewName = name;
  document.body.dataset.scene = name;
  const s = SCENES[name];
  const cap = $('.stage-cap');
  $('[data-stage-k]').textContent = s.k;
  $('[data-stage-t]').textContent = s.t;
  if (!reduced()) { cap.classList.remove('swap'); void cap.offsetWidth; cap.classList.add('swap'); }
  fx.bg?.setMood(name);
  if (fx.heads.stage) {
    if (s.head === 'cycle') fx.heads.stage.setPose(null, 'cycle');
    else if (s.head === 'party') fx.heads.stage.setPose(s.pose, 'party');
    else if (name === 'photos') { const next = selectedAngle || nextEmptyAngle(photos, ANGLE_KEYS); fx.heads.stage.setPose(POSES[next || 'front_smile'], 'pose', { arrow: !!next }); }
    else fx.heads.stage.setPose(s.pose);
  }
  if (name === 'intro') fx.heads.intro?.setPose(null, 'cycle');
  if (s.pose && fx.heads.role) fx.heads.role.setPose(s.pose);
}

const stepEl = (i) => $(`.step[data-step="${STEPS[i].id}"]`);
let swapTimer = 0;

function updateHeader() {
  const inFlow = cur >= 0 && cur <= LAST;
  $('[data-back]').hidden = !inFlow;
  $('[data-progress]').hidden = !inFlow;
  document.body.classList.toggle('in-flow', inFlow);
  if (!inFlow) return;
  $('[data-progress-n]').textContent = `${cur + 1}/${STEPS.length}`;
  $('[data-progress]').setAttribute('aria-label', `Крок ${cur + 1} з ${STEPS.length}`);
  $$('.seg').forEach((seg, i) => {
    seg.classList.toggle('is-done', i < cur);
    seg.classList.toggle('is-cur', i === cur);
  });
}

function updateActions() {
  const id = STEPS[cur]?.id;
  const missing = nextEmptyAngle(photos, ANGLE_KEYS);
  $('[data-shoot]').hidden = !(id === 'photos' && missing);
  $('[data-next]').hidden = id === 'sign' || (id === 'photos' && !!missing);
  $('[data-submit]').hidden = id !== 'sign';
}

let seq = 0;
function goTo(index, { push = true, focus = true, refocus = false } = {}) {
  if (index === cur || index < 0 || index > LAST) return;
  const dir = index > cur ? 1 : -1;
  const from = cur;
  clearTimeout(swapTimer);
  for (const s of $$('.step')) s.classList.remove('in-fwd', 'in-back', 'out-fwd', 'out-back');
  const intro = $('[data-intro]');
  if (from === -1) {
    intro.hidden = true;
    form.hidden = false;
    $$('.step').forEach((s) => { s.hidden = true; });
  }
  cur = index;
  maxReached = Math.max(maxReached, index);
  form.dataset.step = STEPS[index].id;
  const next = stepEl(index);
  const prev = from >= 0 ? stepEl(from) : null;
  next.hidden = false;
  if (!reduced()) {
    next.classList.add(dir > 0 ? 'in-fwd' : 'in-back');
    if (prev) {
      prev.classList.add(dir > 0 ? 'out-fwd' : 'out-back');
      swapTimer = setTimeout(() => { prev.hidden = true; prev.classList.remove('out-fwd', 'out-back'); }, 340);
    }
  } else if (prev) prev.hidden = true;
  for (const s of $$('.step')) if (s !== next && s !== prev) s.hidden = true;
  toTop();
  updateHeader();
  updateActions();
  applyScene(STEPS[index].id);
  if (attempt === 'step') attempt = '';
  refresh();
  if (STEPS[index].id === 'photos') { updatePhotoUI(false); drawMiniHeads(); }
  if (STEPS[index].id === 'sign') { updateSignedAs(); requestAnimationFrame(redrawPad); }
  if (push) { seq += 1; try { history.pushState({ np: index, seq }, ''); } catch { /* sandboxed frames */ } }
  if (focus) {
    const field = $('input.inp, select.inp', next);
    const target = field && ['name', 'eligibility', 'contacts'].includes(STEPS[index].id) ? field : $('h1', next);
    target.focus({ preventScroll: true });
    /* a history traversal onto a URL with a fragment (the skip link adds #main) blurs the page right after the popstate handler: focus again once it is done */
    if (refocus) setTimeout(() => { if (cur === index && document.activeElement !== target) target.focus({ preventScroll: true }); }, 50);
  }
  capture('casting_step_view', { step: STEPS[index].id, index: index + 1 });
  announce(`Крок ${index + 1} з ${STEPS.length}: ${$('h1', next).textContent}`);
}

function goIntro() {
  cur = -1;
  form.hidden = true;
  $('[data-intro]').hidden = false;
  toTop();
  updateHeader();
  applyScene('intro');
  $('#h-intro').setAttribute('tabindex', '-1');
  $('#h-intro').focus({ preventScroll: true });
}

function onNext() {
  if (cur < 0 || cur > LAST) return;
  tidyInstagram();
  const result = validate();
  const errs = stepErrors(result.errors, cur);
  for (const f of STEPS[cur].fields) shown.add(f);
  const bad = STEPS[cur].fields.filter((f) => errs[f]);
  if (bad.length && !attempt) attempt = 'step';
  render(result);
  if (bad.length) {
    const card = $('.card', stepEl(cur));
    if (!reduced()) { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); }
    reportErrors(bad, errs);
    return;
  }
  goTo(cur + 1);
}

/* bottom sheets ("Як це працює", "Згода і дані"): each opens from the button that names it in aria-controls; focus stays inside while one is open */
let sheetReturn = null;
let openSheetEl = null;
const triggersOf = (sheet) => $$(`[aria-controls="${sheet.id}"]`);
function openSheet(sheet) {
  if (openSheetEl) closeSheet({ restore: false });
  sheetReturn = document.activeElement;
  openSheetEl = sheet;
  sheet.hidden = false;
  for (const b of triggersOf(sheet)) b.setAttribute('aria-expanded', 'true');
  document.body.classList.add('sheet-open');
  for (const el of $$('.shell')) el.setAttribute('inert', '');
  requestAnimationFrame(() => sheet.classList.add('is-open'));
  $('.sheet-panel', sheet).focus({ preventScroll: true });
  capture('casting_step_view', { step: sheet.dataset.sheet });
}
function closeSheet({ restore = true } = {}) {
  const sheet = openSheetEl;
  if (!sheet) return;
  openSheetEl = null;
  sheet.classList.remove('is-open');
  for (const b of triggersOf(sheet)) b.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('sheet-open');
  for (const el of $$('.shell')) el.removeAttribute('inert');
  setTimeout(() => { sheet.hidden = true; }, reduced() ? 0 : 260);
  if (restore && sheetReturn && typeof sheetReturn.focus === 'function') sheetReturn.focus({ preventScroll: true });
}
function wireSheet() {
  for (const sheet of $$('[data-sheet]')) {
    /* the checkbox's link to the consent is a trigger too: no fragment jump, which the step history would read as "back to the opening" */
    for (const b of triggersOf(sheet)) b.addEventListener('click', (e) => { e.preventDefault(); openSheet(sheet); });
    for (const b of $$('[data-sheet-close]', sheet)) b.addEventListener('click', () => closeSheet());
    sheet.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
      if (e.key !== 'Tab') return;
      const items = $$('button, [href], [tabindex]:not([tabindex="-1"])', sheet).filter((el) => !el.hidden && el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === $('.sheet-panel', sheet))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }
  $('[data-sheet-start]').addEventListener('click', () => { closeSheet({ restore: false }); goTo(0); });
}

/* submit: one POST of the whole payload; the sender allows one request at a time and keeps its state across retries */
const sender = createSender({
  post: (body, signal) => fetch(config().endpoint, { method: 'POST', mode: CFG.readReply === false ? 'no-cors' : 'cors', headers: { 'content-type': 'text/plain;charset=UTF-8' }, body, signal }),
  isOnline: () => navigator.onLine !== false,
  timeoutFor: uploadTimeoutMs,
});
let slowTimer = 0;
let failKind = '';

function setSending(on) {
  const button = $('[data-submit]');
  button.disabled = on;
  $('[data-retry]').disabled = on;
  if (on) button.setAttribute('aria-busy', 'true');
  else button.removeAttribute('aria-busy');
  button.classList.toggle('is-sending', on);
  $('[data-submit-text]').textContent = on ? 'Надсилаємо заявку' : failKind ? SEND_COPY.retry : 'Надіслати заявку';
  const note = $('[data-send-note]');
  clearTimeout(slowTimer);
  note.hidden = true;
  if (on) {
    announce('Надсилаємо заявку');
    slowTimer = setTimeout(() => { note.textContent = SEND_COPY.slow; note.hidden = false; }, 8000);
  }
}

function showSendError(kind) {
  failKind = kind;
  const panel = $('[data-send-error]');
  $('[data-send-msg]').textContent = SEND_COPY[kind];
  panel.hidden = false;
  $('[data-submit-text]').textContent = SEND_COPY.retry;
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
}

function hideSendError() {
  failKind = '';
  $('[data-send-error]').hidden = true;
}

async function finalSubmit() {
  if (sender.state === 'sending') return;
  tidyInstagram();
  attempt = 'all';
  for (const f of FIELD_ORDER) shown.add(f);
  const result = validate();
  render(result);
  const missing = FIELD_ORDER.filter((f) => result.errors[f]);
  capture('casting_submit_attempt', { ok: result.ok, missing, photos: Object.keys(photos).length });
  if (!result.ok) {
    const s = firstErrorStep(result.errors);
    if (s !== cur) goTo(s, { focus: false });
    reportErrors(missing, result.errors);
    return;
  }
  hideSendError();
  if (submitMode(config()) === 'demo') { showDone(result.values); return; }
  if (!config().endpoint) {
    $('[data-send-msg]').textContent = SEND_COPY.no_endpoint;
    $('[data-send-error]').hidden = false;
    $('[data-send-error]').scrollIntoView({ block: 'center' });
    capture('casting_submit_failed', { reason: 'no_endpoint' });
    return;
  }
  setSending(true);
  let body;
  try {
    body = JSON.stringify(buildPayload({ values: result.values, photos, signature: await signaturePng(), visit, userAgent: navigator.userAgent, now: new Date() }));
  } catch (err) {
    setSending(false);
    showSendError('prepare');
    capture('casting_submit_failed', { reason: 'prepare', message: String(err?.message || err).slice(0, 120) });
    return;
  }
  const res = await sender.send(body);
  if (res.kind === 'busy') return;
  if (res.ok) {
    setSending(false);
    capture('casting_submitted', { ms_since_open: Date.now() - openedAt, body_kb: Math.round(body.length / 1024) });
    meta('track', 'SubmitApplication', { content_name: 'casting' });
    showDone(result.values);
    return;
  }
  setSending(false);
  showSendError(res.kind);
  capture('casting_submit_failed', { reason: res.kind, body_kb: Math.round(body.length / 1024) });
}

function submit(e) {
  e.preventDefault();
  const final = (e.submitter && e.submitter.matches('[data-submit]')) || cur === LAST;
  if (final) finalSubmit();
  else onNext();
}

function showDone({ email, instagram }) {
  for (const el of $$('[data-form-view]')) el.hidden = true;
  cur = LAST + 1;
  updateHeader();
  $('[data-done-email]').textContent = email;
  $('[data-done-handle]').textContent = `@${instagram}`;
  $('[data-reel]').innerHTML = ANGLE_KEYS.map((k, i) => `<span class="reel-item" style="--i:${i};--a:${(i - 4) * 8}deg"><img src="${photos[k].preview}" alt=""></span>`).join('');
  $('[data-done]').hidden = false;
  toTop();
  $('#h-done').focus({ preventScroll: true });
  announce("Заявку надіслано. Кастинг-директор скоро з тобою зв'яжеться.");
  applyScene('done');
  fx.bg?.party();
  if (!reduced()) {
    import('./assets/confetti.js').then(({ burstConfetti }) => setTimeout(() => burstConfetti({}), 350)).catch(() => {});
  }
  /* Back from here leaves the finished form instead of walking back through its steps: rewind to the first entry and mark it done */
  const settle = () => { try { history.replaceState({ np: -1, seq: 0, done: true }, ''); } catch { /* sandboxed frames */ } };
  if (seq > 0) {
    const back = seq;
    seq = 0;
    window.addEventListener('popstate', settle, { once: true });
    try { history.go(-back); } catch { settle(); }
  } else settle();
}

function wireForm() {
  form.addEventListener('submit', submit);
  form.addEventListener('input', (e) => {
    markStarted();
    updateRole();
    if (e.target.name === 'name') updateSignedAs();
    if (e.target.name === 'typed_signature') updateSignedOk();
    if (shown.has(fieldOf(e.target.name)) || attempt === 'all') refresh();
  });
  /* after the first attempt, or once something is typed, a field is checked when the applicant leaves it; a fixed error clears while typing */
  form.addEventListener('focusout', (e) => {
    const t = e.target;
    if (!t.matches?.('input.inp, select.inp')) return;
    const field = fieldOf(t.name);
    if (!t.value.trim() && !shown.has(field)) return;
    shown.add(field);
    refresh();
  });
  let lastPointer = 0;
  let autoTimer = 0;
  form.addEventListener('pointerdown', () => { lastPointer = Date.now(); });
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'country') shown.add('country');
    if (t.name === 'instagram') tidyInstagram();
    if (t.type === 'radio') markStarted();
    updateRole();
    if (shown.has(t.name) || attempt === 'all' || t.name === 'country') refresh();
    if (t.type === 'radio' && Date.now() - lastPointer < 1200 && STEPS[cur]?.fields.includes(t.name)) {
      clearTimeout(autoTimer);
      const at = cur;
      autoTimer = setTimeout(() => { if (cur === at) onNext(); }, reduced() ? 120 : 480);
    }
  });
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const t = e.target;
    if (t.matches('input.inp') && cur < LAST) { e.preventDefault(); onNext(); }
  });
  $('[data-next]').addEventListener('click', onNext);
  $('[data-retry]').addEventListener('click', finalSubmit);
  window.addEventListener('online', () => { if (['offline', 'network'].includes(failKind)) $('[data-send-msg]').textContent = SEND_COPY.back; });
  $('[data-start]').addEventListener('click', () => goTo(0));
  $('[data-back]').addEventListener('click', () => {
    if (cur <= 0) { if (seq > 0) history.back(); else goIntro(); return; }
    if (seq > 0) history.back();
    else goTo(cur - 1, { push: false });
  });
  window.addEventListener('popstate', (e) => {
    if (cur > LAST) return;
    const st = e.state || {};
    seq = st.seq || 0;
    if (typeof st.np !== 'number' || st.np < 0) { if (cur !== -1) goIntro(); return; }
    if (st.np <= maxReached) goTo(st.np, { push: false, refocus: true });
  });
  $('[data-summary]').addEventListener('click', (e) => {
    const link = e.target.closest('[data-goto]');
    if (!link) return;
    e.preventDefault();
    const s = stepOfField(link.dataset.goto);
    if (s !== cur) goTo(s, { focus: false });
    focusField(link.dataset.goto);
  });
  wireSheet();
  $('[data-segs]').innerHTML = STEPS.map(() => '<span class="seg"><i></i></span>').join('');
}

/* a hidden tab pauses every CSS loop too (tapes, orbits, pulses); the canvas loops stop on their own */
const syncHidden = () => document.documentElement.classList.toggle('is-hidden', document.hidden);
document.addEventListener('visibilitychange', syncHidden);
syncHidden();

for (const el of $$('[data-cap]')) captionize(el);
fillTickers();
fillPoses();
fillOptions();
renderSlots();
wirePhotos();
wireSignature();
wireForm();
updateSignedAs();
updateRole();
updatePhotoUI(false);
/* a restored page (back-forward cache, reload with saved values) shows the saved answers on the heads too */
window.addEventListener('pageshow', () => { updateRole(); pushLook(); });
try { history.replaceState({ np: -1, seq: 0 }, ''); } catch { /* ignore */ }
capture('casting_view');
startTracking();
if ('requestIdleCallback' in window) requestIdleCallback(() => startVisuals(), { timeout: 600 });
else setTimeout(startVisuals, 60);
if (window.__earlyStart) goTo(0);
