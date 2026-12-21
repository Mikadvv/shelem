/* Shelem Live Cache-First Asset Service Worker
 * Speeds up repeated image/card/texture/font loads dramatically on mobile WebView & browsers
 * while strictly bypassing /api/*, /healthz, and navigation HTML so server state is always fresh.
 */
const CACHE_NAME = 'shelem-assets-v1';

const IMMUTABLE_PREFIXES = ['/assets/', '/mediapipe/', '/models/'];
const IMMUTABLE_EXT_RE = /\.(png|jpe?g|webp|svg|gif|ico|woff2?|ttf|otf|wasm|task)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache dynamic API calls, health checks, or service worker itself
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/healthz' ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  const isImmutableAsset =
    IMMUTABLE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix)) &&
    IMMUTABLE_EXT_RE.test(url.pathname);

  if (!isImmutableAsset) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      if (cached) return cached;

      const networkResponse = await fetch(req);
      if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
        cache.put(req, networkResponse.clone()).catch(() => {});
      }
      return networkResponse;
    })
  );
});
