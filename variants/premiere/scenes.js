// Premiere variant pure logic: the four scenes and their fields, step-filtered errors, the short angle hints, the next empty photo angle, and the head pose for each of the nine angles
export const STEPS = [
  { key: 'details', title: 'Знайомство', fields: ['name', 'age', 'gender', 'country'] },
  { key: 'contacts', title: 'Контакти і зовнішність', fields: ['instagram', 'email', 'eye_color', 'hair_color'] },
  { key: 'photos', title: 'Фотосесія', fields: ['photos'] },
  { key: 'sign', title: 'Згода і підпис', fields: ['consent', 'signature'] },
];

export function stepOf(field) {
  return STEPS.findIndex((s) => s.fields.includes(field));
}

export function stepErrors(errors, index) {
  const out = {};
  for (const f of STEPS[index]?.fields || []) if (errors[f]) out[f] = errors[f];
  return out;
}

export function firstStepWithError(errors) {
  return STEPS.findIndex((s) => s.fields.some((f) => errors[f]));
}

/* the head guide shows the turn, so each angle's hint is three words at most */
export const SHORT_HINTS = {
  front: 'Прямо в камеру',
  front_smile: 'Природна усмішка',
  three_quarter_left: 'Трохи ліворуч',
  three_quarter_right: 'Трохи праворуч',
  profile_left: 'Ліве плече вперед',
  profile_right: 'Праве плече вперед',
  chin_up: 'Голову трохи вгору',
  chin_down: 'Голову трохи вниз',
  shoulders: 'Голова і плечі',
};

/* the first empty angle after `after` (wrapping), or from the start when `after` is not given */
export function nextEmptyAngle(keys, photos, after) {
  const start = after ? keys.indexOf(after) + 1 : 0;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[(start + i) % keys.length];
    if (!photos[key]) return key;
  }
  return null;
}

/*
 * Poses read as a selfie preview (a mirror): a negative yaw turns the nose to the left of the screen.
 * yaw/pitch turn the head, body turns the shoulders, smile bends the mouth, zoom frames the shot.
 * "Profile left" follows its own hint (left shoulder to the camera), so the face looks to the screen's right.
 */
const BASE = { yaw: 0, pitch: 0, body: 0, smile: 0, zoom: 1 };
export const POSES = {
  front: { ...BASE },
  front_smile: { ...BASE, smile: 1 },
  three_quarter_left: { ...BASE, yaw: -0.62 },
  three_quarter_right: { ...BASE, yaw: 0.62 },
  profile_left: { ...BASE, yaw: 1.45, body: 1.2 },
  profile_right: { ...BASE, yaw: -1.45, body: -1.2 },
  chin_up: { ...BASE, pitch: 0.34 },
  chin_down: { ...BASE, pitch: -0.3 },
  shoulders: { ...BASE, zoom: 0.62 },
};

export function mixPose(a, b, t) {
  const out = {};
  for (const k of Object.keys(BASE)) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

export function ease(t) {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2;
}
