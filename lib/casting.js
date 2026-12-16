// Casting page logic: the nine photo angles, option lists, Instagram handles, form validation, image scaling and the submit payload
import { isValidEmail } from './door.js';

export const CONSENT_VERSION = '2026-12-15';
export const MIN_AGE = 18;
export const MAX_AGE = 99;

/* labels and hints in plain words (no "анфас" or "три чверті"); the keys name the files the receiver saves, so they never change.
   Left and right are the applicant's own. */
export const PHOTO_ANGLES = [
  { key: 'front', label: 'Прямо', hint: 'Дивіться прямо в камеру, нейтральний вираз' },
  { key: 'front_smile', label: 'Прямо з усмішкою', hint: 'Прямо в камеру, природна усмішка' },
  { key: 'three_quarter_left', label: 'Поворот ліворуч', hint: 'Поверніть голову трохи ліворуч' },
  { key: 'three_quarter_right', label: 'Поворот праворуч', hint: 'Поверніть голову трохи праворуч' },
  { key: 'profile_left', label: 'Профіль ліворуч', hint: 'Поверніть голову повністю ліворуч' },
  { key: 'profile_right', label: 'Профіль праворуч', hint: 'Поверніть голову повністю праворуч' },
  { key: 'chin_up', label: 'Підборіддя вгору', hint: 'Обличчям до камери, голова трохи піднята' },
  { key: 'chin_down', label: 'Підборіддя вниз', hint: 'Обличчям до камери, голова трохи опущена' },
  { key: 'shoulders', label: 'До плечей', hint: 'Обличчям до камери, у кадрі голова і плечі' },
];

export const GENDERS = [
  { value: 'female', label: 'Жінка' },
  { value: 'male', label: 'Чоловік' },
];

export const COUNTRIES = [
  { value: 'UA', label: 'Україна', accepted: true },
  { value: 'OTHER', label: 'Інша країна', accepted: false },
];

export const EYE_COLORS = [
  { value: 'brown', label: 'Карі' },
  { value: 'hazel', label: 'Горіхові' },
  { value: 'green', label: 'Зелені' },
  { value: 'blue', label: 'Блакитні' },
  { value: 'gray', label: 'Сірі' },
  { value: 'other', label: 'Інший колір' },
];

export const HAIR_COLORS = [
  { value: 'black', label: 'Чорне' },
  { value: 'dark_brown', label: 'Темно-русяве' },
  { value: 'light_brown', label: 'Світло-русяве' },
  { value: 'blonde', label: 'Блонд' },
  { value: 'red', label: 'Руде' },
  { value: 'gray', label: 'Сиве' },
  { value: 'other', label: 'Інший колір' },
];

const has = (list, value) => list.some((o) => o.value === value);

export function normalizeInstagram(value) {
  let s = String(value ?? '').trim().toLowerCase();
  const link = s.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#]+)/);
  if (link) s = link[1];
  s = s.replace(/^@/, '');
  return /^[a-z0-9._]{1,30}$/.test(s) ? s : null;
}

export function validateApplication(fields = {}, { photos = {}, hasSignature = false } = {}) {
  const errors = {};
  const values = {};

  const name = String(fields.name ?? '').trim().replace(/\s+/g, ' ');
  if (name.split(' ').filter(Boolean).length < 2) errors.name = "Вкажіть ім'я та прізвище.";
  else values.name = name;

  const ageText = String(fields.age ?? '').trim();
  const age = /^\d{1,3}$/.test(ageText) ? Number(ageText) : NaN;
  if (!Number.isInteger(age)) errors.age = 'Вкажіть вік цілим числом.';
  else if (age < MIN_AGE) errors.age = `Кастинг лише для тих, кому ${MIN_AGE} років або більше.`;
  else if (age > MAX_AGE) errors.age = 'Перевірте вік.';
  else values.age = age;

  if (!has(GENDERS, fields.gender)) errors.gender = 'Оберіть стать.';
  else values.gender = fields.gender;

  const country = COUNTRIES.find((c) => c.value === fields.country);
  if (!country) errors.country = 'Оберіть країну.';
  else if (!country.accepted) errors.country = 'Поки що приймаємо заявки лише з України.';
  else values.country = country.value;

  const instagram = normalizeInstagram(fields.instagram);
  if (!instagram) errors.instagram = 'Вкажіть нікнейм в Instagram, наприклад @olena.koval.';
  else values.instagram = instagram;

  const email = String(fields.email ?? '').trim().toLowerCase();
  if (!isValidEmail(email)) errors.email = 'Вкажіть пошту у форматі name@example.com.';
  else values.email = email;

  if (!has(EYE_COLORS, fields.eye_color)) errors.eye_color = 'Оберіть колір очей.';
  else values.eye_color = fields.eye_color;

  if (!has(HAIR_COLORS, fields.hair_color)) errors.hair_color = 'Оберіть колір волосся.';
  else values.hair_color = fields.hair_color;

  const missingPhotos = PHOTO_ANGLES.map((a) => a.key).filter((key) => !photos[key]);
  if (missingPhotos.length) {
    errors.photos = missingPhotos.length === PHOTO_ANGLES.length
      ? `Додайте ${PHOTO_ANGLES.length} фото обличчя.`
      : `Додайте ще ${missingPhotos.length} фото з ${PHOTO_ANGLES.length}.`;
  }

  if (fields.consent !== true) errors.consent = 'Потрібна ваша згода на обробку персональних даних.';
  if (!hasSignature) errors.signature = 'Поставте підпис у полі нижче.';

  return { ok: Object.keys(errors).length === 0, errors, values, missingPhotos };
}

export function fitWithin(width, height, max) {
  if (!width || !height) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export function buildPayload({ values, photos, signature, visit = {}, userAgent = '', now = new Date() }) {
  const list = PHOTO_ANGLES.map((a) => {
    const photo = photos?.[a.key];
    if (!photo || !photo.data) throw new Error(`Missing photo: ${a.key}`);
    return { angle: a.key, type: photo.type || 'image/jpeg', data: photo.data };
  });
  if (!signature || !signature.data) throw new Error('Missing signature');
  return {
    version: 1,
    application: values,
    consent: { version: CONSENT_VERSION, accepted: true, accepted_at: now.toISOString(), signed_name: values.name },
    photos: list,
    signature: { type: signature.type || 'image/png', data: signature.data },
    visit,
    user_agent: userAgent,
    page_ts: now.getTime(),
  };
}
