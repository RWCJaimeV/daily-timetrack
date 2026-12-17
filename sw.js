// Daily TimeTrack — service worker.
// Makes the app installable and lets it open offline.
// Strategy: serve from cache immediately, refresh the cache in the background
// ("stale-while-revalidate"). Bump CACHE_VERSION when you release changes.

const CACHE_VERSION = 'dtt-v1.2.0';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/checkin.js',
  './js/miniclock.js',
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
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never cache other sites (e.g. a future Supabase API)

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' })
      || (request.mode === 'navigate' ? await cache.match('./index.html') : undefined);

    const network = fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') cache.put(request, response.clone());
        return response;
      })
      .catch(() => undefined);

    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    const fresh = await network;
    return fresh || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
