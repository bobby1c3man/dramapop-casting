export function createQueuedSink(methods, { cap = 200 } = {}) {
  let real = null;
  const queue = [];
  const proxy = {};
  for (const m of methods) {
    proxy[m] = (...args) => {
      if (real) return real[m](...args);
      queue.push([m, args]);
      if (queue.length > cap) queue.shift();
      return undefined;
    };
  }
  return {
    proxy,
    attach(lib) {
      real = lib;
      for (const [m, args] of queue.splice(0)) {
        if (typeof real[m] === 'function') real[m](...args);
      }
    },
  };
}

export function loadMetaPixel(pixelId, { doc = globalThis.document, win = globalThis.window } = {}) {
  if (win.fbq) return win.fbq;
  const n = function () {
    if (n.callMethod) n.callMethod.apply(n, arguments);
    else n.queue.push(arguments);
  };
  if (!win._fbq) win._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = '2.0';
  n.queue = [];
  win.fbq = n;
  const s = doc.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  doc.head.appendChild(s);
  n('init', pixelId);
  return n;
}

export function posthogAssetsUrl(apiHost) {
  const host = String(apiHost).replace(/\/+$/, '');
  const assets = host.replace(/^(https?:\/\/)([a-z0-9-]+)\.i\.posthog\.com$/i, '$1$2-assets.i.posthog.com');
  return `${assets}/static/array.js`;
}

export function loadPostHog(key, apiHost, options = {}, { doc = globalThis.document, win = globalThis.window } = {}) {
  return new Promise((resolve, reject) => {
    const s = doc.createElement('script');
    s.async = true;
    s.src = posthogAssetsUrl(apiHost);
    s.onload = () => {
      try {
        win.posthog.init(key, { api_host: apiHost, ...options });
        resolve(win.posthog);
      } catch (err) {
        reject(err);
      }
    };
    s.onerror = () => reject(new Error('PostHog script failed to load'));
    doc.head.appendChild(s);
  });
}
