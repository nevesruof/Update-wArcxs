const VERSION = "take-v24";
const SHELL = ["/", "/assets/stage.js?v=20", "/assets/kit.js?v=20", "/assets/hall.js?v=20", "/assets/cut.js?v=20", "/assets/vendor/three-r170.js?v=20", "/assets/vendor/lenis-1.1.13.js", "/assets/mark.svg", "/assets/mark-180.png", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== VERSION).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && url.pathname === "/") {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(() => caches.match("/").then((saved) => saved || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.open(VERSION).then((cache) =>
      cache.match(request).then((saved) => {
        if (saved && url.pathname.startsWith("/assets/") &&
            (url.searchParams.has("v") || url.pathname.startsWith("/assets/vendor/"))) return saved;
        const fresh = fetch(request)
          .then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => saved || Response.error());
        return saved || fresh;
      })
    )
  );
});
