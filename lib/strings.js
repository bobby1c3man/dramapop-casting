import { STRINGS as hi } from './strings-hi.js';
import { STRINGS as en } from './strings-en.js';
import { DEFAULT_LANG } from './visit.js';

const TABLES = { hi, en };
let strings = TABLES[DEFAULT_LANG];

export function setLang(lang) {
  strings = TABLES[lang] || TABLES[DEFAULT_LANG];
}

export function t(key, vars = {}) {
  const template = strings[key];
  if (template === undefined) return key;
  return template.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
}
