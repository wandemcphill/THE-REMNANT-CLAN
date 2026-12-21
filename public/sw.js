const CACHE_NAME = "trc-pwa-v5";

// Production Next chunks are content-addressed (`0-k053bru64u5.js`). Dev chunks keep
// stable names (`page.js`, `webpack.js`). Caching those serves yesterday's client
// against today's server HTML and breaks hydration.
function isImmutableNextAsset(pathname) {
  const file = pathname.split("/").pop() || "";
  const base = file.replace(/\.[^.]+$/, "");
  return base.length >= 8 && /\d/.test(base);
}
const CORE_ASSETS = [
  "/",
  "/download",
  "/manifest.webmanifest",
  "/brand/trc-emblem.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/") && isImmutableNextAsset(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(event.request, copy))
                .catch(() => {});
            }
            return response;
          })
      )
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Warm the offline shell for navigations so reconnects still open TRC.
        if (
          response &&
          response.ok &&
          event.request.mode === "navigate"
        ) {
          const copy = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(event.request, copy))
            .catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches
          .match(event.request)
          .then(
            (res) =>
              res ||
              caches.match("/download") ||
              caches.match("/")
          )
      )
  );
});

self.addEventListener("message", (event) => {
  const payload = event.data;
  if (!payload || payload.type !== "SHOW_TRC_LIVE_NOTIFICATION") return;

  const title = payload.title || "🔴 MUMCY IMISI IS LIVE NOW!";
  const options = {
    body:
      payload.body ||
      "Join @mumcyimisiioluwa LIVE on TikTok for Box Battles & Giveaways!",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: payload.tag || "trc-live-now",
    renotify: true,
    silent: false,
    data: {
      url: payload.url || "/live",
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "🔴 MUMCY IMISI IS LIVE NOW!";
  event.waitUntil(
    self.registration.showNotification(title, {
      body:
        data.body ||
        "Tap to join @mumcyimisiioluwa LIVE on TikTok & TRC Arena!",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || data.event_type || "trc-web-push",
      renotify: true,
      silent: false,
      data: {
        url: data.url || "/live",
      },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawTarget =
    (event.notification.data && event.notification.data.url) || "/live";
  const targetUrl = (() => {
    try {
      return new URL(rawTarget, self.location.origin).href;
    } catch {
      return new URL("/live", self.location.origin).href;
    }
  })();

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const isSameOrigin = targetUrl.startsWith(self.location.origin);
        for (const client of clientList) {
          if ("focus" in client && client.url.includes(self.location.origin)) {
            if (isSameOrigin && "navigate" in client) {
              return client
                .navigate(targetUrl)
                .then(() => client.focus())
                .catch(() => client.focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
