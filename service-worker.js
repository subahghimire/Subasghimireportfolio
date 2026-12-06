const CACHE_NAME = "sg-portfolio-v105";
const CORE = [
  "./",
  "./index.html",
  "./subas-ghimire.html",
  "./hi.html",
  "./pro-workspace.html",
  "./launchpad.html",
  "./studio.html",
  "./creator-tools.html",
  "./creative-workspace.html",
  "./newsroom-graphics-studio.html",
  "./news-thumbnail-maker.html",
  "./effects.html",
  "./cv.html",
  "./work.html",
  "./project-request.html",
  "./analytics-center.html",
  "./visitor-dashboard.html",
  "./assets/sg-newsroom-portfolio.css",
  "./assets/sg-newsroom-portfolio.js",
  "./assets/sg-portfolio-upgrade.css",
  "./assets/sg-portfolio-upgrade.js",
  "./site.webmanifest",
  "./icon.svg",
  "./icon-maskable.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./assets/site.css",
  "./assets/studio.css",
  "./assets/newsroom-design.css",
  "./assets/kinetic-motion-v4.css",
  "./assets/kinetic-motion-v4.js",
  "./assets/motion-graphics-v6.css",
  "./assets/motion-graphics-v6.js",
  "./assets/motion-graphics-v7.css",
  "./assets/motion-graphics-v7.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE.map(url => new Request(url, { cache: "reload" }))).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  const url = new URL(req.url);
  const isPage = req.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith(".html");
  const isAsset = /\.(css|js|svg|webmanifest)$/.test(url.pathname);

  if (isPage) {
    event.respondWith(
      fetch(req, { cache: "no-store" }).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return response;
      }).catch(() => caches.match(req).then(cached => cached || caches.match("./index.html")))
    );
    return;
  }

  if (isAsset) {
    event.respondWith(
      fetch(req, { cache: "no-cache" }).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return response;
      }).catch(() => caches.match(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        }
        return response;
      });
    })
  );
});
