/* PréCR — service worker : app utilisable hors-ligne (l'IA nécessite le réseau). */
const VERSION = "precr-v1";
const SHELL = ["./", "index.html", "style.css?v=1", "app.js?v=1", "data/templates.js?v=1", "manifest.json", "assets/logo.svg", "assets/icon-192.png", "assets/icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // jamais le relais IA
  // Réseau d'abord (mises à jour immédiates), cache en secours hors-ligne.
  e.respondWith(
    fetch(e.request).then((r) => {
      const copy = r.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: false }).then((m) => m || caches.match("index.html")))
  );
});
