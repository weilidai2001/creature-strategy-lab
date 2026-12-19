// Offline support: serve the app from cache, refresh the cache in the background.
// Every GitHub Pages project on this account shares one origin, and so one set of caches:
// only ever delete our own old versions, never another app's.
const PREFIX = 'creature-strategy-lab-';
const CACHE = PREFIX + 'v4';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/engine.js',
  './js/explain.js',
  './js/missions.js',
  './js/replay.js',
  './js/sound.js',
  './js/sprites.js',
  './js/store.js',
  './js/tracks.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // 'reload' skips the browser's HTTP cache (GitHub Pages sets max-age=600), so a new
      // version's cache is filled with the new files rather than the ones fetched minutes ago.
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf(PREFIX) === 0 && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(request, { ignoreSearch: true }).then((cached) => {
        const fresh = fetch(request, { cache: 'no-cache' })
          .then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        event.waitUntil(fresh.catch(() => {}));
        return cached || fresh;
      }),
    ),
  );
});
