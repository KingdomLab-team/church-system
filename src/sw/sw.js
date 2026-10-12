/* Church app service worker.
 *
 * Hand-written on purpose (no vite-plugin-pwa). Served at /sw.js by
 * src/routes/sw[.]js.ts, which replaces __SW_VERSION__ with the build id so
 * every deploy gets a new cache name and the old one is deleted on activate.
 *
 * Strategy:
 *   - App shell (/app, /app/offline, manifest) is precached.
 *   - Network-first for anything under /api, /_serverFn, or any other origin
 *     (Supabase). Those responses are never cached.
 *   - Navigations under /app: network-first, offline fallback to /app/offline.
 *   - Static assets (/assets, images, fonts): stale-while-revalidate.
 *   - JSON responses and non-GET requests are never cached, so authenticated
 *     data never lands in the cache.
 *   - Updates wait for the user: the page shows "Update available" and posts
 *     SKIP_WAITING when they tap reload (see ServiceWorkerManager.tsx).
 */
const VERSION = "__SW_VERSION__";
const CACHE = "church-app-" + VERSION;
const SCOPE = "/app";
const OFFLINE_URL = "/app/offline";
const PRECACHE = [SCOPE, OFFLINE_URL, "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .catch(() => undefined),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("church-app-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

function isNetworkOnly(url) {
  if (url.origin !== self.location.origin) return true;
  return url.pathname.startsWith("/api/") || url.pathname.startsWith("/_serverFn");
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/app-icon/") ||
    /\.(?:js|css|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf)$/.test(url.pathname)
  );
}

function cacheable(response) {
  if (!response || response.status !== 200 || response.type !== "basic") return false;
  const ct = response.headers.get("content-type") || "";
  if (ct.includes("application/json")) return false;
  const cc = response.headers.get("cache-control") || "";
  if (/no-store|private/.test(cc)) return false;
  return true;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (isNetworkOnly(url)) return; // let the browser handle it, never cache

  if (request.mode === "navigate") {
    if (!url.pathname.startsWith(SCOPE)) return;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (cacheable(response)) {
            const copy = response.clone();
            caches
              .open(CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || (await caches.match(OFFLINE_URL)) || Response.error();
        }),
    );
    return;
  }

  if (isStaticAsset(url) || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (cacheable(response)) cache.put(request, response.clone()).catch(() => undefined);
            return response;
          })
          .catch(() => undefined);
        return cached || (await network) || Response.error();
      }),
    );
  }
});

/* ---------------------------- Web Push ---------------------------- */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "New message";
  const options = {
    body: data.body || "",
    icon: data.icon || "/app-icon/192",
    badge: data.badge || "/app-icon/192",
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    data: { url: data.url || SCOPE },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || SCOPE;
  const absolute = new URL(target, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin + SCOPE) && "focus" in client) {
          if ("navigate" in client && client.url !== absolute) {
            return client.navigate(absolute).then((c) => (c ? c.focus() : undefined));
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(absolute);
    }),
  );
});
