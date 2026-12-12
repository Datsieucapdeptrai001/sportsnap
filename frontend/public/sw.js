importScripts('/offline-assets.js');

const CACHE_PREFIX = 'sportsnap-shell-';
const CACHE_NAME = CACHE_PREFIX + self.offlineAssets.version;
const SHELL_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  ...self.offlineAssets.urls,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate' && url.pathname === '/') {
    // Keep the offline HTML paired with the hashed assets installed alongside it.
    event.respondWith(
      fetch(request)
        .then(async (response) => response.ok ? response : await caches.match('/', { cacheName: CACHE_NAME }) || response)
        .catch(() => caches.match('/', { cacheName: CACHE_NAME })),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || SHELL_URLS.includes(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        // Vite modules send Origin on import, while the precache requests do not.
        const cached = await cache.match(request, { ignoreVary: url.pathname.startsWith('/assets/') });
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone()).catch(() => {});
        return response;
      }),
    );
  }
});
