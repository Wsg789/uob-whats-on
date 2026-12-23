// whatson service worker (scope "/"): makes uniwhatson.co.uk installable and usable offline.
//
// - App shell (pages, app.js, styles.css, icons) is pre-cached on install.
// - Listing data (events.js, nights.js, logos.js, corrections.json) is NETWORK-FIRST, so lists are
//   always fresh when online; the last copy is used offline.
// - Every other same-origin GET is STALE-WHILE-REVALIDATE: served from the cache, refreshed in the background.
// - Cross-origin requests (Google Fonts, GoatCounter) are left alone and never cached.
//
// When you raise a ?v= number in the pages, change it in SHELL below too and bump CACHE_VERSION,
// so phones drop the old cache.
"use strict";

var CACHE_VERSION = "v23";
var CACHE = "whatson-" + CACHE_VERSION;

var UNIS = ["aston", "bath", "birmingham", "bristol", "cardiff", "edinburgh", "exeter", "glasgow", "imperial", "kcl", "lancaster", "leeds", "liverpool", "loughborough", "lse", "manchester", "newcastle", "nottingham", "qmul", "sheffield", "southampton", "sussex", "ucl", "warwick", "york"];
var SHELL = [
  "/", "/about.html", "/privacy.html", "/nights", "/nights.html",
  "/styles.css?v=14", "/app.js?v=14", "/nights-app.js?v=8", "/logo-match.js?v=4",
  "/favicon.svg", "/manifest.webmanifest",
  "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/icons/apple-touch-icon.png"
].concat(UNIS.map(function (u) { return "/" + u + "/"; }));

// Data files that change every day or week.
var DATA = /\/(events|nights|logos)\.js$|\/corrections\.json$/;

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    // One by one, so a single missing file does not stop the whole install. "reload" skips the HTTP cache.
    return Promise.all(SHELL.map(function (url) {
      return cache.add(new Request(url, { cache: "reload" })).catch(function (err) {
        console.warn("whatson sw: could not pre-cache", url, err);
      });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("whatson-") === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Only complete, same-origin, successful responses go into the cache.
function cacheable(res) { return res && res.ok && res.type === "basic"; }
function save(request, res) {
  var copy = res.clone();
  return caches.open(CACHE).then(function (cache) { return cache.put(request, copy); });
}

function networkFirst(event) {
  var req = event.request;
  // "no-cache" makes the browser check with the server instead of using its own 10-minute copy.
  return fetch(new Request(req, { cache: "no-cache" })).then(function (res) {
    if (cacheable(res)) event.waitUntil(save(req, res));
    return res;
  }).catch(function () {
    return caches.match(req).then(function (hit) { return hit || Response.error(); });
  });
}

function staleWhileRevalidate(event) {
  var req = event.request, isPage = req.mode === "navigate";
  var network = fetch(req).then(function (res) {
    if (cacheable(res)) event.waitUntil(save(req, res));
    return res;
  });
  event.waitUntil(network.catch(function () {}));
  // Pages are looked up without their query string, so "/?source=pwa" finds the pre-cached "/".
  return caches.match(req, { ignoreSearch: isPage }).then(function (hit) {
    return hit || network.catch(function () {
      // Offline and never seen: show the cached home page for page loads.
      return (isPage ? caches.match("/") : Promise.resolve()).then(function (home) { return home || Response.error(); });
    });
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // cross-origin: browser default, never cached
  if (url.pathname === "/sw.js") return;
  event.respondWith(DATA.test(url.pathname) ? networkFirst(event) : staleWhileRevalidate(event));
});
