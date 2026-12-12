const APP_CACHE = "separador-app-v14";
const RUNTIME_CACHE = "separador-pyodide-v1";

const APP_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=13",
  "./app.js?v=13",
  "./worker.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-inverted.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/og-icon-192.png",
  "./vendor/separador_expediente.py",
];

const RUNTIME_HOSTS = new Set([
  "cdn.jsdelivr.net",
  "pypi.org",
  "files.pythonhosted.org",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(APP_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== APP_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Cache-first for Pyodide, PyPI wheels, and web fonts so subsequent runs work offline.
  if (RUNTIME_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok || response.type === "opaque") {
          cache.put(request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // Same-origin app shell: network-first with cache fallback for offline support.
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});
