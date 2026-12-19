/**
 * Trevana Family service worker: makes the web app installable, quick to
 * open, and able to show browser notifications.
 *
 * Caching (same-origin GET requests only; the API is on another origin and
 * is never cached, so data is always live):
 *   - Pages (navigations): network first. Offline, the cached app shell
 *     (index.html) opens instead, and failing that, offline.html.
 *   - Hashed bundles (/_expo/static/), icons, and assets: cache first. Their
 *     names change when their content does, so a cached copy is never stale.
 *     The cache is trimmed to the newest MAX_ASSETS entries.
 *   - /landing/ (the landing page's video and screenshots) is left to the
 *     browser: the names stay the same when they're re-published, and a 6 MB
 *     video has no place in the cache.
 *
 * A new version is picked up when this file changes: it installs, takes over
 * at once, and drops older caches. Bump VERSION when the precache list or the
 * caching rules change.
 *
 * Notifications (Web Push): a push carries JSON { title, body, url?, tag? };
 * tapping the notification focuses an open Trevana window (or opens one) at
 * `url`, which is an app path such as /review or a one-tap link /go/<token>.
 */
const VERSION = "v2";
const SHELL_CACHE = `trevana-shell-${VERSION}`;
const ASSET_CACHE = `trevana-assets-${VERSION}`;
const SHELL = ["/", "/offline.html", "/manifest.webmanifest", "/icons/icon-192.png"];
const MAX_ASSETS = 80;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("trevana-") && key !== SHELL_CACHE && key !== ASSET_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const isAsset = (url) =>
  url.pathname.startsWith("/_expo/static/") ||
  url.pathname.startsWith("/icons/") ||
  url.pathname.startsWith("/assets/");

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // the API and anything else: untouched
  if (url.pathname === "/sw.js") return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  } else if (isAsset(url)) {
    event.respondWith(cacheFirstAsset(request));
  }
});

/**
 * Every route is the same single-page app, so offline any page opens the
 * shell. A 404 for a page does too (a host without the SPA fallback in
 * _redirects): the app routes itself and shows its own "not found" screen.
 */
async function networkFirstPage(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put("/", response.clone());
      return response;
    }
    if (response.status === 404) return (await cache.match("/")) ?? response;
    return response;
  } catch {
    return (await cache.match("/")) ?? (await cache.match("/offline.html")) ?? Response.error();
  }
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    await trim(cache);
  }
  return response;
}

/** Keeps the newest MAX_ASSETS entries (cache keys are in insertion order). */
async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)),
  );
}

// --- Notifications ---------------------------------------------------------

self.addEventListener("push", (event) => {
  let data;
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Trevana";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: "/icons/icon-192.png",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url: safePath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    safePath(event.notification.data && event.notification.data.url),
    self.location.origin,
  );
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === target.origin);
      if (open) return open.focus().then((w) => (w ? w.navigate(target.href) : undefined));
      return self.clients.openWindow(target.href);
    }),
  );
});

/** Only app paths ("/review", "/go/abc"): a push can't send someone to another site. */
function safePath(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/";
}
