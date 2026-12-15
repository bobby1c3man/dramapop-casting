export const CAMPAIGN_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'];
export const CASTS = ['in', 'eu'];
export const DEFAULT_CAST = 'in';
export const LANGS = ['hi', 'en'];
export const DEFAULT_LANG = 'hi';
const STORAGE_KEY = 'lp_visit';

export function splitHash(hash) {
  const h = String(hash || '');
  const at = h.search(/[?&]/);
  if (at < 0) return { route: h, tail: '' };
  return { route: h.slice(0, at), tail: h.slice(at + 1) };
}

export function urlWithHashParamsInQuery({ pathname, search, hash }) {
  const { route, tail } = splitHash(hash);
  if (!tail) return null;
  const params = new URLSearchParams(search);
  for (const [key, value] of new URLSearchParams(tail)) {
    if (!params.has(key)) params.append(key, value);
  }
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ''}${route === '#' ? '' : route}`;
}

export function moveHashParamsToQuery(win) {
  const url = urlWithHashParamsInQuery(win.location);
  if (!url) return false;
  try {
    win.history.replaceState(win.history.state, '', url);
    return true;
  } catch {
    return false;
  }
}

export function campaignParams(search) {
  const params = new URLSearchParams(search);
  const found = {};
  for (const key of CAMPAIGN_KEYS) {
    const value = params.get(key);
    if (value) found[key] = value;
  }
  return found;
}

function readStored(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeStored(storage, visit) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(visit));
  } catch {
    return;
  }
}

export function castParams(value) {
  const cast = String(value ?? '').trim().toLowerCase();
  return CASTS.includes(cast) ? { cast, cast_from_url: true } : { cast: DEFAULT_CAST, cast_from_url: false };
}

export function langParam(value) {
  const lang = String(value ?? '').trim().toLowerCase();
  return LANGS.includes(lang) ? lang : DEFAULT_LANG;
}

function storedCast(stored) {
  return CASTS.includes(stored.cast) ? { cast: stored.cast, cast_from_url: stored.cast_from_url === true } : castParams(null);
}

export function captureVisit({ location, referrer, storage }) {
  const params = new URLSearchParams(location.search);
  const campaign = campaignParams(location.search);
  const stored = storage ? readStored(storage) : null;
  if (stored && !Object.keys(campaign).length && !params.has('cast') && !params.has('lang')) {
    return { ...stored, ...storedCast(stored), lang: langParam(stored.lang) };
  }
  const visit = { ...campaign, ...castParams(params.get('cast')), lang: langParam(params.get('lang')), landing_url: location.href, referrer: referrer || '' };
  if (storage) writeStored(storage, visit);
  return visit;
}

export function superProperties(visit) {
  const props = {};
  for (const key of [...CAMPAIGN_KEYS, 'cast', 'lang']) {
    if (visit && visit[key]) props[key] = visit[key];
  }
  if (typeof visit?.cast_from_url === 'boolean') props.cast_from_url = visit.cast_from_url;
  return props;
}
