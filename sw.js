// RatnaOS service worker — production-safe, network-first.
// - Precaches only files that exist in the production build (Vite hashes
//   JS/CSS into /assets, so /src.js and /style.css are NOT precached).
// - Never caches /api responses (avoids serving stale financial data offline).
// - Network-first with cache fallback so updates are picked up immediately.

const CACHE = 'ratnaos-v2';

// Shell files that are guaranteed to exist in dist/. Each put is individually
// guarded so a single missing file can never abort the install.
const SHELL = ['/', '/index.html', '/icon.svg', '/manifest.webmanifest', '/reliability.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(SHELL.map((url) => c.add(url).catch(() => null)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Never intercept API calls — always live, never stale.
  if (url.pathname.startsWith('/api')) return;

  e.respondWith(
    fetch(req)
      .then((r) => {
        if (r.ok) {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return r;
      })
      .catch(() => caches.match(req))
  );
});