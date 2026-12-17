// Daily TimeTrack — service worker.
// Makes the app installable and lets it open offline.
// Strategy (v1.2.3):
//  - App code (pages, JS, CSS, manifest): ask the server first, always skipping the browser's
//    own short-term cache, so a new version shows up right away. If offline or the server is
//    slow (> 4 s), use the saved copy.
//  - Fonts and icons: use the saved copy (they rarely change).
// Bump CACHE_VERSION when you release changes.

const CACHE_VERSION = 'dtt-v1.3.0';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/checkin.js',
  './js/miniclock.js',
  './js/period.js',
  './js/config.js',
  './js/i18n.js',
  './js/sessions.js',
  './js/storage.js',
  './js/time.js',
  './fonts/barlow-condensed-latin-600-normal.woff2',
  './fonts/barlow-condensed-latin-700-normal.woff2',
  './fonts/barlow-condensed-latin-800-normal.woff2',
  './fonts/mulish-latin-400-normal.woff2',
  './fonts/mulish-latin-600-normal.woff2',
  './fonts/mulish-latin-700-normal.woff2',
  './fonts/mulish-latin-800-normal.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      // cache: 'reload' = download fresh copies, never the browser's possibly-old stored ones.
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isAppCode(request, url) {
  return request.mode === 'navigate' || /\.(js|css|html|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never cache other sites (e.g. a future sync service)

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const fromCache = async () => (await cache.match(request, { ignoreSearch: request.mode === 'navigate' }))
      || (request.mode === 'navigate' ? cache.match('./index.html') : undefined);

    if (isAppCode(request, url)) {
      // Network first (revalidated with the server), saved copy if offline or slow.
      const network = fetch(request, { cache: 'no-cache' }).then((response) => {
        if (response && response.ok && response.type === 'basic') cache.put(request, response.clone());
        return response;
      });
      const timeout = new Promise((resolve) => setTimeout(resolve, 4000));
      try {
        const response = await Promise.race([network, timeout]);
        if (response) return response;
      } catch { /* offline: fall through */ }
      const cached = await fromCache();
      if (cached) { network.catch(() => {}); return cached; }
      try { return await network; } catch { return new Response('Offline', { status: 503, statusText: 'Offline' }); }
    }

    // Fonts, icons: saved copy first.
    const cached = await fromCache();
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    } catch {
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
