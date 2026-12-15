import { t } from './strings.js';

export function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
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
