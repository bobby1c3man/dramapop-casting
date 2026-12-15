// Pure step logic for the hologram casting flow: which fields live on which step, step-scoped errors, the next empty angle, the head pose per angle, the candidate id
export const STEPS = [
  { n: 1, key: 'profile', title: 'Профіль', fields: ['name', 'age', 'gender', 'country', 'instagram', 'email'] },
  { n: 2, key: 'look', title: 'Образ', fields: ['eye_color', 'hair_color'] },
  { n: 3, key: 'scan', title: '9 ракурсів', fields: ['photos'] },
  { n: 4, key: 'sign', title: 'Підпис', fields: ['consent', 'signature'] },
];

export const FIELD_ORDER = STEPS.flatMap((s) => s.fields);

export function stepOfField(field) {
  const step = STEPS.find((s) => s.fields.includes(field));
  return step ? step.n : 0;
}

export function stepErrors(errors = {}, n) {
  const step = STEPS.find((s) => s.n === n);
  const out = {};
  if (!step) return out;
  for (const f of step.fields) if (errors[f]) out[f] = errors[f];
  return out;
}

export function firstErrorStep(errors = {}) {
  const field = FIELD_ORDER.find((f) => errors[f]);
  return field ? stepOfField(field) : 0;
}

export function nextEmptyAngle(angles, photos = {}) {
  const hit = angles.find((a) => !photos[a.key]);
  return hit ? hit.key : null;
}

// Poses read as a mirror (the selfie view in a front camera): yaw > 0 turns the nose to screen right, pitch < 0 lifts the chin.
// The applicant's own left is screen left in a mirror, so both left angles turn the nose to screen left
// ("трохи ліворуч" 38 degrees, "повністю ліворуч" 86 degrees) and both right angles to screen right.
const deg = (d) => (d * Math.PI) / 180;
const POSES = {
  front: { yaw: 0, pitch: 0, smile: 0, zoom: 1, shoulders: 0 },
  front_smile: { yaw: 0, pitch: 0, smile: 1, zoom: 1, shoulders: 0 },
  three_quarter_left: { yaw: deg(-38), pitch: 0, smile: 0, zoom: 1, shoulders: 0 },
  three_quarter_right: { yaw: deg(38), pitch: 0, smile: 0, zoom: 1, shoulders: 0 },
  profile_left: { yaw: deg(-86), pitch: 0, smile: 0, zoom: 1, shoulders: 0 },
  profile_right: { yaw: deg(86), pitch: 0, smile: 0, zoom: 1, shoulders: 0 },
  chin_up: { yaw: 0, pitch: deg(-22), smile: 0, zoom: 1, shoulders: 0 },
  chin_down: { yaw: 0, pitch: deg(20), smile: 0, zoom: 1, shoulders: 0 },
  shoulders: { yaw: 0, pitch: 0, smile: 0, zoom: 0.56, shoulders: 1 },
};

export function poseFor(key) {
  return { ...(POSES[key] || POSES.front) };
}

export function candidateId(ts) {
  const s = Math.abs(Math.floor(Number(ts) || 0)).toString(36).toUpperCase().padStart(6, '0').slice(-6);
  return `DP-${s.slice(0, 4)}-${s.slice(4, 6)}`;
}

export function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

// Visible angle hints, three words at most; the full lib hint stays in each input's accessible name
const SHORT_HINTS = {
  front: 'Прямо в камеру',
  front_smile: 'Природна усмішка',
  three_quarter_left: 'Трохи ліворуч',
  three_quarter_right: 'Трохи праворуч',
  profile_left: 'Повністю ліворуч',
  profile_right: 'Повністю праворуч',
  chin_up: 'Підборіддя трохи вгору',
  chin_down: 'Підборіддя трохи вниз',
  shoulders: 'Голова і плечі',
};

export function shortHint(key) {
  return SHORT_HINTS[key] || '';
}
