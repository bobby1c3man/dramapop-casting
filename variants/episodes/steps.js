// Pure episode logic for the Episodes casting variant: which fields live in which episode, per-episode errors, progress, recap names and the short angle hints
import { PHOTO_ANGLES } from '../../lib/casting.js';

export const EPISODES = [
  { key: 'about', title: 'Знайомство', fields: ['name', 'age', 'gender', 'country'] },
  { key: 'contacts', title: 'Контакти', fields: ['instagram', 'email'] },
  { key: 'looks', title: 'Образ', fields: ['eye_color', 'hair_color'] },
  { key: 'photos', title: 'Фотосесія', fields: ['photos'] },
  { key: 'sign', title: 'Згода і підпис', fields: ['consent', 'signature'] },
];

const ORDER = EPISODES.flatMap((e) => e.fields);

export function stepOf(field) {
  return EPISODES.findIndex((e) => e.fields.includes(field));
}

export function stepErrors(errors, index) {
  const out = {};
  for (const f of EPISODES[index]?.fields || []) if (errors[f]) out[f] = errors[f];
  return out;
}

export function orderedErrors(errors) {
  return ORDER.filter((f) => errors[f]);
}

export function firstErrorStep(errors) {
  const first = orderedErrors(errors)[0];
  return first ? stepOf(first) : -1;
}

export function stepProgress(errors, index, photoCount = 0) {
  const ep = EPISODES[index];
  if (!ep) return 0;
  if (ep.key === 'photos') return Math.min(1, photoCount / PHOTO_ANGLES.length);
  const done = ep.fields.filter((f) => !errors[f]).length;
  return done / ep.fields.length;
}

export function firstName(name) {
  return String(name ?? '').trim().split(/\s+/)[0] || '';
}

// on-screen angle hints, three words at most, with the same direction words as lib's long hints (left and right are the applicant's own)
export const SHORT_HINTS = {
  front: 'Прямо в камеру',
  front_smile: 'Усміхніться',
  three_quarter_left: 'Трохи ліворуч',
  three_quarter_right: 'Трохи праворуч',
  profile_left: 'Повністю ліворуч',
  profile_right: 'Повністю праворуч',
  chin_up: 'Голову трохи вгору',
  chin_down: 'Голову трохи вниз',
  shoulders: 'Голова і плечі',
};
