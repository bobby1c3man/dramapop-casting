// Neon Pop casting variant, pure logic: the step map, per-step errors, the informal voice, angle hints and guide poses, and palette contrast math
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

/* the library speaks formally ("ви"); this page speaks to the applicant as "ти" */
const VOICE = [
  [/Поставте підпис у полі нижче\./, 'Розпишися пальцем у полі для підпису.'],
  [/Потрібна ваша згода/, 'Потрібна твоя згода'],
  [/Вкажіть/g, 'Вкажи'],
  [/Оберіть/g, 'Обери'],
  [/Додайте/g, 'Додай'],
  [/Перевірте/g, 'Перевір'],
  [/Поставте/g, 'Постав'],
];
export function tyVoice(message) {
  if (!message) return '';
  let s = String(message);
  for (const [from, to] of VOICE) s = s.replace(from, to);
  return s;
}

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

/* guide poses as the applicant sees themself in a front (selfie, mirrored) camera: their own left is the screen's left.
   yaw < 0 turns the nose to the screen's left (the applicant's left), yaw > 0 to the right; pitch > 0 lifts the chin.
   Three quarters and the profile on one side turn the same way, the profile further. */
export const POSES = {
  front: { yaw: 0, pitch: 0, smile: 0, zoom: 1 },
  front_smile: { yaw: 0, pitch: 0, smile: 1, zoom: 1 },
  three_quarter_left: { yaw: -40, pitch: 0, smile: 0, zoom: 1 },
  three_quarter_right: { yaw: 40, pitch: 0, smile: 0, zoom: 1 },
  profile_left: { yaw: -88, pitch: 0, smile: 0, zoom: 1 },
  profile_right: { yaw: 88, pitch: 0, smile: 0, zoom: 1 },
  chin_up: { yaw: 0, pitch: 22, smile: 0, zoom: 1 },
  chin_down: { yaw: 0, pitch: -20, smile: 0, zoom: 1 },
  shoulders: { yaw: 0, pitch: 0, smile: 0.3, zoom: 0.62 },
};

export function nextEmptyAngle(photos = {}, keys = []) {
  return keys.find((k) => !photos[k]) || null;
}

/* contrast: WCAG relative luminance, alpha compositing, and the worst background a text can land on */
export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
export function luminance([r, g, b]) {
  const lin = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export function composite([r, g, b, a], [br, bg, bb]) {
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)];
}

export const PALETTE = {
  ink: '#0f0b24', ink2: '#1c1540', text: '#fbf7ff', muted: '#c9bfe6', lime: '#c6ff3d', pink: '#ff4d9d',
  violet: '#8251ec', lavender: '#bba0ff', tangerine: '#ff8a3d', paper: '#fff7fb', danger: '#ff8a8a', white: '#ffffff',
};

/* what can sit under each surface: the shader can reach any of its colours or white where blobs overlap */
const SHADER_EXTREMES = ['ink', 'violet', 'pink', 'lime', 'tangerine', 'white'];
export const SURFACES = {
  ink: { color: 'ink', alpha: 1 },
  ink2: { color: 'ink2', alpha: 1 },
  card: { color: 'ink', alpha: 0.9 },
  lime: { color: 'lime', alpha: 1 },
  pink: { color: 'pink', alpha: 1 },
  tangerine: { color: 'tangerine', alpha: 1 },
  lavender: { color: 'lavender', alpha: 1 },
  paper: { color: 'paper', alpha: 1 },
};

export function worstUnder(surfaceKey, textKey) {
  const s = SURFACES[surfaceKey];
  const top = [...hexToRgb(PALETTE[s.color]), s.alpha];
  const text = hexToRgb(PALETTE[textKey]);
  let worst = null;
  let worstRatio = Infinity;
  for (const k of SHADER_EXTREMES) {
    const bg = composite(top, hexToRgb(PALETTE[k]));
    const r = contrast(text, bg);
    if (r < worstRatio) { worstRatio = r; worst = bg; }
  }
  return worst;
}

export const TEXT_PAIRS = [
  { text: 'text', surface: 'ink' }, { text: 'muted', surface: 'ink' },
  { text: 'text', surface: 'ink2' }, { text: 'muted', surface: 'ink2' },
  { text: 'text', surface: 'card' }, { text: 'muted', surface: 'card' },
  { text: 'lime', surface: 'card' }, { text: 'danger', surface: 'card' }, { text: 'lavender', surface: 'card' },
  { text: 'danger', surface: 'ink2' }, { text: 'lime', surface: 'ink2' },
  { text: 'ink', surface: 'lime' }, { text: 'ink', surface: 'pink' }, { text: 'ink', surface: 'tangerine' },
  { text: 'ink', surface: 'lavender' }, { text: 'ink', surface: 'paper' },
];
