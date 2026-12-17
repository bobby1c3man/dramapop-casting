// Neon Pop casting variant, pure logic: the step map, specific form errors, the Instagram handle parser, photo file checks, the send state machine, and the angle hints and guide poses
import { PHOTO_ANGLES, validateApplication, normalizeInstagram, MIN_AGE, MAX_AGE } from '../../lib/casting.js';
export const STEPS = [
  { id: 'name', fields: ['name'] },
  { id: 'eligibility', fields: ['age', 'country'] },
  { id: 'gender', fields: ['gender'] },
  { id: 'eyes', fields: ['eye_color'] },
  { id: 'hair', fields: ['hair_color'] },
  { id: 'contacts', fields: ['instagram', 'email'] },
  { id: 'photos', fields: ['photos'] },
  { id: 'sign', fields: ['consent', 'signature'] },
];

export const FIELD_ORDER = STEPS.flatMap((s) => s.fields);

export const stepOfField = (field) => STEPS.findIndex((s) => s.fields.includes(field));

export function stepErrors(errors = {}, index) {
  const out = {};
  for (const f of STEPS[index]?.fields || []) if (errors[f]) out[f] = errors[f];
  return out;
}

export function firstErrorStep(errors = {}) {
  return STEPS.findIndex((s) => s.fields.some((f) => errors[f]));
}

/* ---------- the form flow: messages in the informal "ти" voice, each saying what is wrong and how to fix it ---------- */
const CHARS_RE = /^[a-z0-9._]+$/;
const OTHER_SITE_RE = /^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\//i;

/* a nick, an @nick, or any Instagram profile link in; { handle, reason }: the handle is lowercase, the reason says why there is none */
export function instagramHandle(raw) {
  let s = String(raw ?? '').trim().toLowerCase();
  const link = s.match(/^(?:https?:\/\/)?(?:(?:www|m)\.)?(?:instagram\.com|instagr\.am)\/(.*)$/);
  if (link) {
    const parts = link[1].split(/[?#]/)[0].split('/').filter(Boolean);
    if (parts[0] === '_u') parts.shift();
    if (['p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 's'].includes(parts[0])) return { handle: null, reason: 'post' };
    s = parts[0] || '';
  } else if (OTHER_SITE_RE.test(s)) return { handle: null, reason: 'other_site' };
  else if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(s)) return { handle: null, reason: 'email' };
  s = s.replace(/^@/, '');
  if (!s) return { handle: null, reason: 'empty' };
  if (!CHARS_RE.test(s)) return { handle: null, reason: 'chars' };
  if (/^\.|\.$|\.\./.test(s)) return { handle: null, reason: 'dots' };
  if (s.length > 30) return { handle: null, reason: 'long' };
  return { handle: normalizeInstagram(s), reason: null };
}

/* a typed name is the keyboard way to sign: two words of letters */
const lettered = (text) => {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  return words.length >= 2 && words.every((w) => /\p{L}/u.test(w));
};
export const typedSignatureOk = lettered;

/* the keyboard user lands on the typed field when that is what the message is about, on the pad otherwise */
export const signatureFocusTarget = (typed) => (String(typed ?? '').trim() ? 'typed' : 'pad');

/* an address with a doubled dot, or a dot at the edge of a part, cannot receive mail */
const dotsInEmail = (e) => /\.\.|^\.|\.@|@\.|\.$/.test(e);

const IG = {
  empty: 'Напиши свій нік в Instagram, наприклад @olena.koval.',
  post: 'Це посилання на допис, а не на профіль. Встав посилання на свій профіль або просто нік.',
  email: 'Тут потрібен нік в Instagram, а не пошта. Пошту вкажеш у полі нижче.',
  other_site: 'Це посилання не на Instagram. Встав посилання на свій профіль в Instagram або просто нік.',
  chars: 'У ніку можуть бути лише латинські літери, цифри, крапка і підкреслення, без пробілів. Наприклад @olena.koval.',
  long: 'Нік в Instagram має бути до 30 символів. Перевір, чи не вставлено зайве.',
  dots: 'У ніку Instagram крапка не буває на початку чи в кінці, і не можна дві крапки поспіль. Перевір нік, наприклад @olena.koval.',
};

function emailMessage(raw) {
  const e = String(raw ?? '').trim();
  if (!e) return 'Напиши свою пошту, наприклад name@gmail.com.';
  if (/\s/.test(e)) return 'У пошті не має бути пробілів.';
  if (/[,;:<>()[\]"\\]/.test(e)) return 'Прибери з пошти зайві знаки: коми, крапки з комою, дужки. Приклад: name@gmail.com.';
  if ((e.split('@')[1] || '').split('.').some((part) => /\p{Script=Latin}/u.test(part) && /\p{Script=Cyrillic}/u.test(part))) {
    return 'Схоже, частину адреси після @ набрано українською розкладкою. Перевір літери, наприклад name@gmail.com.';
  }
  if (!e.includes('@')) return 'У пошті бракує @. Приклад: name@gmail.com.';
  if (e.split('@').length > 2) return 'Перевір пошту: вона має бути схожа на name@gmail.com.';
  if (dotsInEmail(e)) return 'Перевір крапки в пошті: не можна дві крапки поспіль чи крапку біля @ або в кінці. Приклад: name@gmail.com.';
  if (!/\.[^.@]{2,}$/.test(e.split('@')[1] || '')) return 'Після @ потрібен повний домен, наприклад gmail.com.';
  return 'Перевір пошту: вона має бути схожа на name@gmail.com.';
}

function photosMessage(missing) {
  if (missing.length === PHOTO_ANGLES.length) return `Додай ${PHOTO_ANGLES.length} фото обличчя: по одному на кожен ракурс.`;
  const names = PHOTO_ANGLES.filter((a) => missing.includes(a.key)).map((a) => a.label);
  const list = names.length > 3 ? `${names.slice(0, 3).join(', ')} і ще ${names.length - 3}` : names.join(', ');
  return `Бракує ще ${missing.length} фото з ${PHOTO_ANGLES.length}: ${list}.`;
}

/* validateApplication decides what is valid; this decides what to say about each failure */
export function describeErrors(fields = {}, { photos = {}, hasSignature = false, typedSignature = '' } = {}) {
  const ig = instagramHandle(fields.instagram);
  const r = validateApplication({ ...fields, instagram: ig.handle ?? '' }, { photos, hasSignature });
  const e = r.errors;
  /* validateApplication takes any two words and any address with an @ and a dot: refuse the junk it lets through */
  if (!e.name && !lettered(fields.name)) e.name = '-';
  if (!e.email && dotsInEmail(String(fields.email ?? '').trim())) e.email = '-';
  if (e.name) {
    const t = String(fields.name ?? '').trim();
    e.name = !t ? "Напиши своє ім'я та прізвище."
      : t.split(/\s+/).length < 2 ? "Додай ще прізвище: потрібні і ім'я, і прізвище."
        : "Напиши ім'я та прізвище літерами, наприклад Олена Коваль.";
  }
  if (e.age) {
    const t = String(fields.age ?? '').trim();
    const n = /^\d{1,3}$/.test(t) ? Number(t) : NaN;
    if (!t) e.age = 'Напиши свій вік цифрами, наприклад 24.';
    else if (Number.isNaN(n)) e.age = 'Вік пиши лише цифрами, без літер і крапок, наприклад 24.';
    else if (n < MIN_AGE) e.age = `У кастингу беруть участь лише дорослі: тобі має бути ${MIN_AGE} або більше.`;
    else e.age = `Схоже на помилку у віці. Перевір цифри: приймаємо від ${MIN_AGE} до ${MAX_AGE}.`;
  }
  if (e.gender) e.gender = 'Обери одну відповідь: жінка чи чоловік.';
  if (e.country) e.country = fields.country === 'OTHER' ? 'Поки що приймаємо заявки лише з України. Якщо ти живеш в Україні, обери її в списку.' : 'Обери країну зі списку.';
  if (e.instagram) e.instagram = IG[ig.reason] || IG.chars;
  if (e.email) e.email = emailMessage(fields.email);
  if (e.eye_color) e.eye_color = 'Колір очей: обери один з варіантів.';
  if (e.hair_color) e.hair_color = 'Колір волосся: обери один з варіантів.';
  if (e.photos) e.photos = photosMessage(r.missingPhotos);
  if (e.consent) e.consent = 'Постав галочку, що погоджуєшся на обробку даних. Без цього ми не можемо прийняти заявку.';
  if (e.signature) {
    e.signature = String(typedSignature ?? '').trim()
      ? "Для підпису з клавіатури потрібні ім'я та прізвище, як у першому кроці."
      : "Розпишися в полі або введи ім'я та прізвище з клавіатури.";
  }
  r.ok = Object.keys(e).length === 0;
  return r;
}

/* ---------- photo files ---------- */
export const MAX_PHOTO_MB = 30;
const IMAGE_EXT = /\.(?:jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i;
const HEIC = /\.hei[cf]$|^image\/hei[cf]/i;
const shortName = (f) => { const n = String(f.name || 'файл'); return `«${n.length > 24 ? `${n.slice(0, 23)}…` : n}»`; };

export function photoProblem(file) {
  const label = shortName(file);
  if (!(String(file.type || '').startsWith('image/') || (!file.type && IMAGE_EXT.test(file.name || '')))) {
    return { code: 'type', message: `${label} не схоже на фото. Обери знімок у форматі JPG, PNG, WebP або HEIC.` };
  }
  if (!file.size) return { code: 'empty', message: `${label} порожнє. Обери інше фото.` };
  if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
    const mb = (file.size / 1048576).toFixed(file.size % 1048576 ? 1 : 0).replace('.', ',');
    return { code: 'size', message: `${label} завелике (${mb} МБ). Максимум ${MAX_PHOTO_MB} МБ: вибери інший знімок або зроби новий.` };
  }
  return null;
}

export function decodeProblem(file) {
  const label = shortName(file);
  if (HEIC.test(file.type || '') || HEIC.test(file.name || '')) {
    return { code: 'decode', message: `${label} у форматі HEIC цей браузер не відкриває. Обери копію у форматі JPG або відкрий сторінку в Safari.` };
  }
  return { code: 'decode', message: `Не вдалося відкрити ${label}. Файл пошкоджений або формат не підтримується: обери інше фото.` };
}

/* ---------- sending: one state machine, so a double tap posts once and a retry posts the same body ---------- */
export const SEND_COPY = {
  offline: 'Немає інтернету. Усі відповіді й фото залишаються на сторінці: підключись до мережі й надішли ще раз.',
  network: "Не вдалося з'єднатися з сервером. Перевір інтернет: усі відповіді й фото збережені на сторінці, можна надіслати ще раз.",
  timeout: 'Зв\'язок надто повільний: заявка не встигла надіслатися. Спробуй із Wi-Fi або там, де сигнал краще. Усе заповнене збережено.',
  server: 'Сервер зараз відповідає з помилкою. Нічого не втрачено: усе збережено на сторінці, спробуй надіслати ще раз за хвилину.',
  rejected: 'Сервер не прийняв заявку. Спробуй надіслати ще раз; якщо повториться, спробуй трохи пізніше.',
  prepare: 'Не вдалося підготувати фото до надсилання. Усе заповнене збережено: заміни останнє фото й спробуй ще раз.',
  no_endpoint: 'Форма ще не підключена до відбору. Спробуй, будь ласка, пізніше.',
  retry: 'Надіслати ще раз',
  slow: 'Ще надсилаємо: фото важкі, тож це може зайняти хвилину. Не закривай сторінку.',
  back: 'Інтернет знову є. Натисни «Надіслати ще раз».',
};

/* at least 45 s, then 30 s plus the body at a floor of 15 KB/s (a weak 3G), never over ten minutes (a retry restarts from zero, so cutting a slow upload short only loses it) */
export const uploadTimeoutMs = (bytes) => Math.min(600000, Math.max(45000, 30000 + Math.round(bytes / 15)));

/* on Save-Data or 2g the photos are scaled down: a smaller body is the difference between sent and timed out */
export const photoScale = (lite) => (lite ? { side: 1280, quality: 0.78 } : { side: 1600, quality: 0.85 });

/* what the receiver said. An opaque answer (a no-cors post, the old mode) cannot be read: the request completed, which is all that can be known.
   A readable one counts only when the sheet script's JSON says message "ok": the script answers 200 even when it refuses the body or fails, and Google's own error page is HTML */
export async function answerKind(res) {
  if (!res || res.type === 'opaque' || res.type === 'opaqueredirect') return null;
  if (!res.ok) return res.status >= 500 ? 'server' : 'rejected';
  const text = await res.text();
  let said = '';
  try { said = String(JSON.parse(text)?.message ?? ''); } catch { return 'server'; }
  if (said === 'ok') return null;
  return said.startsWith('rejected: busy') || !said ? 'server' : 'rejected';
}

export function createSender({ post, isOnline = () => true, timeoutFor = uploadTimeoutMs }) {
  let state = 'idle';
  const fail = (kind) => { state = 'failed'; return { ok: false, kind, message: SEND_COPY[kind], retry: true }; };
  return {
    get state() { return state; },
    async send(body) {
      if (state === 'sending' || state === 'done') return { ok: false, kind: 'busy', retry: false };
      if (!isOnline()) return fail('offline');
      state = 'sending';
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutFor(body.length));
      try {
        const kind = await answerKind(await post(body, ctl.signal));
        if (kind) return fail(kind);
        state = 'done';
        return { ok: true };
      } catch {
        return fail(ctl.signal.aborted ? 'timeout' : isOnline() ? 'network' : 'offline');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/* ---------- the error summary ---------- */
export function fieldsPhrase(n) {
  if (n === 1) return 'одне поле';
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 14;
  return `${n} ${last === 1 && !teen ? 'поле' : last >= 2 && last <= 4 && !teen ? 'поля' : 'полів'}`;
}

export const summaryItems = (errors, labels, inScope) => FIELD_ORDER.filter((f) => errors[f] && inScope(f)).map((f) => ({ field: f, label: labels[f], message: errors[f] }));

/* ---------- the head look: eye and hair colour keys, null until chosen ---------- */
export const lookOf = (f = {}) => ({ eye: f.eye_color || null, hair: f.hair_color || null });
export const sameLook = (a, b) => !!a && !!b && a.eye === b.eye && a.hair === b.hair;

/* hints of three words at most: the guide head shows the turn, the words only name it */
export const HINTS = {
  front: 'Прямо в камеру',
  front_smile: 'Природна усмішка',
  three_quarter_left: 'Трохи ліворуч',
  three_quarter_right: 'Трохи праворуч',
  profile_left: 'Повністю ліворуч',
  profile_right: 'Повністю праворуч',
  chin_up: 'Голова трохи піднята',
  chin_down: 'Голова трохи опущена',
  shoulders: 'Голова і плечі',
};

export const wordCount = (text) => String(text ?? '').trim().split(/\s+/).filter(Boolean).length;

/* guide poses as the photographer sees the applicant: another person shoots with the rear camera, which does not mirror,
   so the applicant's own left is the screen's right (a selfie distorts the proportions; the casting lead wants it shot this way).
   yaw > 0 turns the nose to the screen's right (the applicant's own left), yaw < 0 to the screen's left; pitch > 0 lifts the chin.
   Three quarters and the profile on one side turn the same way, the profile further. */
export const POSES = {
  front: { yaw: 0, pitch: 0, smile: 0, zoom: 1 },
  front_smile: { yaw: 0, pitch: 0, smile: 1, zoom: 1 },
  three_quarter_left: { yaw: 40, pitch: 0, smile: 0, zoom: 1 },
  three_quarter_right: { yaw: -40, pitch: 0, smile: 0, zoom: 1 },
  profile_left: { yaw: 88, pitch: 0, smile: 0, zoom: 1 },
  profile_right: { yaw: -88, pitch: 0, smile: 0, zoom: 1 },
  chin_up: { yaw: 0, pitch: 22, smile: 0, zoom: 1 },
  chin_down: { yaw: 0, pitch: -20, smile: 0, zoom: 1 },
  shoulders: { yaw: 0, pitch: 0, smile: 0.3, zoom: 0.62 },
};

export function nextEmptyAngle(photos = {}, keys = []) {
  return keys.find((k) => !photos[k]) || null;
}

/** What a valid submit does: 'send' with an endpoint; 'demo' (preview copies only) shows the success view without sending; 'off' shows the not-configured message. */
export const submitMode = (cfg = {}) => (cfg.endpoint ? 'send' : cfg.demo ? 'demo' : 'off');
