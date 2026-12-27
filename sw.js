/* Service worker: makes the site installable, keeps the app shell
   available offline, and shows a "No signal" page when offline.
   Bump VERSION whenever the shell files change. */
const VERSION = "suite-v88";
const SHELL = [
  "./", "index.html", "login.html", "portal.html", "catalog.html", "setup.html", "offline.html", "billing.html", "invoice.html", "store.html",
  "assets/site.css", "assets/site.js", "assets/config.js", "assets/people.js", "assets/company.js", "assets/catalog-admin.js", "assets/storefront-admin.js", "assets/billing.js", "assets/sales-desk.js", "assets/tally-books.js", "assets/xlsx.js", "assets/qr.js", "assets/install.js", "assets/map.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/favicon-64.png", "icons/brand-96.png", "assets/logo-full.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;            // backends and modules always go to the network

  if (req.mode === "navigate") {                          // pages: fresh when online, cached or "No signal" when not
    e.respondWith(fetch(req).then(function (res) {
      const copy = res.clone();
      caches.open(VERSION).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match("offline.html"); });
    }));
    return;
  }

  // scripts and styles: fresh when online (so a page never pairs with last version's styles), the saved copy
  // when offline or if the network takes more than 3 seconds (Billing must open fast on weak signal)
  if (/\.(js|css)$/.test(url.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
      const net = fetch(req).then(function (res) {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
      if (!hit) return net;
      const slow = new Promise(function (ok) { setTimeout(function () { ok(hit); }, 3000); });
      return Promise.race([net.catch(function () { return hit; }), slow]);
    }));
    return;
  }

  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {   // images and the rest: cached first, refreshed in the background
    const net = fetch(req).then(function (res) {
      const copy = res.clone();
      caches.open(VERSION).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
