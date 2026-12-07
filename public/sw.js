/* Chillwave Road service worker:
 *  - HTML navigations: network-first (fresh index.html wins; cache is only
 *    the offline fallback), so a new deploy reaches users without bumping
 *    CACHE.
 *  - Same-origin assets: cache-first with runtime caching, so hashed build
 *    assets stay immutable and the screensaver keeps running offline.
 * Bump CACHE only to force-drop the asset cache (e.g. after a structural
 * change); ordinary deploys no longer need it. */
const CACHE = 'chillwave-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(['./', './index.html', './manifest.webmanifest']))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;

  const put = async (res) => {
    const copy = res.clone();
    caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
    return res;
  };

  // Navigations: network-first. A stale cached index.html would pin users
  // to an old build indefinitely, so always try the network and refresh
  // the cache; fall back to the cached shell only when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(put)
        .catch(async () => (await caches.match(req)) || (await caches.match('./index.html'))),
    );
    return;
  }

  // Assets: cache-first (hashed filenames make hits safe).
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req)
          .then(put)
          .catch(() => caches.match('./index.html')),
    ),
  );
});
