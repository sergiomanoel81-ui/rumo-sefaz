const CACHE = "rumo-sefaz-v14";
const CORE = [
  "./",
  "index.html",
  "styles.css?v=14",
  "data.js?v=14",
  "receita.js?v=14",
  "app.js?v=14",
  "nuvem.js?v=14",
  "vendor/Sortable.min.js?v=14",
  "vendor/ts-fsrs.umd.js?v=14",
  "fonts/fonts.css",
  "fonts/caveat-600.woff2",
  "fonts/nunito.woff2",
  "fonts/patrick-hand-400.woff2",
  "fonts/permanent-marker-400.woff2",
  "questoes/cesgranrio.json?v=14",
  "questoes/leiseca.json?v=14",
  "leis/cf.json?v=14",
  "leis/ctn.json?v=14",
  "leis/lei7014.json?v=14",
  "leis/lc87.json?v=14",
  "leis/lc123.json?v=14",
  "img/capa.jpg",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("index.html"));
    })
  );
});
