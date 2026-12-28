const CACHE_NAME = "hkdse-studio-v4-0-1"; // 之後每次改版都記得再遞增
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./js/app.js",
  "./js/bank-manager.js",
  "./js/calculator.js",
  "./js/canvas.js",
  "./js/config.js",
  "./js/firebase-sync.js",
  "./js/i18n.js",
  "./js/quiz.js",
  "./js/reference-sheets.js",
  "./js/state.js",
  "./js/stats.js",
  "./js/utils.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Never cache Firebase Auth / Firestore / Analytics API traffic
  if (
    url.hostname.includes("firestore.googleapis.com") ||
    url.hostname.includes("identitytoolkit.googleapis.com") ||
    url.hostname.includes("securetoken.googleapis.com") ||
    url.hostname.includes("firebaseinstallations.googleapis.com") ||
    url.hostname.includes("google-analytics.com")
  ) {
    return;
  }

  // Question banks: network-first
  if (url.pathname.includes("/banks/")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req.url.split("?")[0], copy));
          }
          return res;
        })
        .catch(() => caches.match(req.url.split("?")[0]))
    );
    return;
  }

  // App shell (same-origin): network-first so updates show up immediately, offline falls back to cache
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((c) => c || (req.mode === "navigate" ? caches.match("./index.html") : undefined))
        )
    );
    return;
  }

  // External CDN assets (Tailwind, KaTeX, Fonts): stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && (res.type === "basic" || res.type === "cors")) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
