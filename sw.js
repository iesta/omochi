const V = 'omochi-v4';
const SHELL = ['./', './index.html', './styles.css', './app.js', './icon.svg', './manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(V)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* le code doit toujours être frais : réseau d'abord, cache seulement hors ligne */
const fresh = (req, fallback) =>
  fetch(req)
    .then((r) => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(V).then((c) => c.put(req, copy));
      }
      return r;
    })
    .catch(() => caches.match(req).then((hit) => hit || fallback()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(fresh(req, () => caches.match('./index.html')));
    return;
  }

  const isCode = /\.(js|css|webmanifest)$/.test(url.pathname) ||
    ['script', 'style', 'worker'].includes(req.destination);
  if (isCode) {
    e.respondWith(fresh(req, () => Response.error()));
    return;
  }

  /* images, icônes : cache d'abord, mise à jour en arrière-plan */
  e.respondWith(
    caches.open(V).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req)
        .then((r) => {
          if (r.ok) c.put(req, r.clone());
          return r;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
