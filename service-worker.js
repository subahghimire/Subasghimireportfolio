/* SG Portfolio service worker — network-first pages, safe offline cache, no API/private caching. */
const CACHE_NAME = "sg-portfolio-v106";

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
  "./assets/sg-newsroom-portfolio.css",
  "./assets/sg-newsroom-portfolio.js",
  "./assets/sg-portfolio-upgrade.css",
  "./assets/sg-portfolio-upgrade.js",
  "./site.webmanifest",
  "./icon.svg",
  "./icon-maskable.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./assets/site.css"
];

const PRIVATE_OR_DYNAMIC = [
  /^\/api(?:\/|$)/,
  /^\/(?:admin|members|signup|visitor-dashboard|analytics-center)(?:\.html)?(?:\/|$)/,
  /^\/(?:login|logout|auth)(?:\/|$)/
];

function isPrivateOrDynamic(pathname) {
  return PRIVATE_OR_DYNAMIC.some(pattern => pattern.test(pathname));
}

function isCacheableResponse(response) {
  return response && response.ok && response.type === "basic";
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CORE.map(async path => {
      try {
        const response = await fetch(new Request(path, { cache: "reload" }));
        if (isCacheableResponse(response)) await cache.put(path, response);
      } catch (_) {
        // One missing/offline asset must not prevent the rest of the app from installing.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("sg-portfolio-") && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isPrivateOrDynamic(url.pathname)) return;

  const isPage = request.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith(".html");
  const isSmallAsset = /\.(?:css|js|svg|webmanifest|png|jpe?g|webp|avif|woff2?)$/i.test(url.pathname);
  if (!isPage && !isSmallAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    if (isPage) {
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (isCacheableResponse(response)) {
          event.waitUntil(cache.put(request, response.clone()));
        }
        return response;
      } catch (_) {
        return (await cache.match(request)) || (await cache.match("./index.html")) ||
          new Response("You are offline. Reconnect to open this page.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
      }
    }

    const cached = await cache.match(request);
    const networkUpdate = fetch(request, { cache: "no-cache" }).then(response => {
      if (isCacheableResponse(response)) {
        const size = Number(response.headers.get("content-length") || 0);
        // Avoid filling device storage with unusually large image assets.
        if (!size || size <= 8 * 1024 * 1024) {
          event.waitUntil(cache.put(request, response.clone()));
        }
      }
      return response;
    });

    if (cached) {
      event.waitUntil(networkUpdate.catch(() => {}));
      return cached;
    }
    try {
      return await networkUpdate;
    } catch (_) {
      return new Response("", { status: 504, statusText: "Offline asset unavailable" });
    }
  })());
});
