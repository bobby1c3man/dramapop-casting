import { t } from './strings.js';

/* no spaces or stray punctuation before the @; after it, labels of letters, digits, and hyphens and a letters-only top-level domain,
   each in one script: a label that mixes Latin and Cyrillic (gmаil, сom) is a keyboard-layout slip, not an address */
const LAT = '\\p{Script=Latin}';
const CYR = '\\p{Script=Cyrillic}\\p{M}';
const label = (letters) => `[${letters}\\p{N}](?:[${letters}\\p{N}-]*[${letters}\\p{N}])?`;
const EMAIL = new RegExp(`^[^\\s@,;:<>()[\\]"\\\\]+@(?:(?:${label(LAT)}|${label(CYR)})\\.)+(?:[${LAT}]{2,}|[${CYR}]{2,})$`, 'u');

export function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  return EMAIL.test(value.trim());
}

export function doorCopy({ brand, show, episode, reason }) {
  const shared = {
    cta: t('get_early_access'),
    fine: t('door_fine'),
    success: t('door_success_title'),
    successBody: t('door_success_body', { brand }),
  };
  if (reason === 'locked_episode') {
    return {
      ...shared,
      title: t('door_locked_title', { n: episode, brand }),
      body: t('door_locked_body', { brand, title: show?.title || t('this_series') }),
    };
  }
  if (reason === 'sign_in') {
    return {
      ...shared,
      title: t('door_sign_in_title'),
      body: t('door_sign_in_body', { brand }),
    };
  }
  return {
    ...shared,
    title: t('door_app_title', { brand }),
    body: t('door_app_body'),
  };
}

export function doorError({ email, consent }) {
  if (!isValidEmail(email)) return 'email';
  if (!consent) return 'consent';
  return null;
}
