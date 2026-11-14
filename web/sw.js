// Service worker de la version web : après une première visite, Tableau Libre s'ouvre sans connexion.
// Les deux valeurs ci-dessous sont remplies à la compilation (web/plugin.mjs).
const VERSION = "__VERSION__";
const FILES = "__FILES__";
const PREFIX = "tableau-libre-";
const CACHE = PREFIX + VERSION;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

// Une nouvelle version ne prend la main qu'une fois les onglets de l'ancienne fermés : un tableau ouvert
// garde jusqu'au bout les fichiers avec lesquels il a démarré.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // vidéos en ligne, lecteurs : jamais mis en cache

  // La page : d'abord le réseau, pour recevoir les mises à jour ; sans connexion, la copie gardée
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put("./", copy)));
          }
          return response;
        })
        .catch(() => caches.match("./", { cacheName: CACHE }).then((hit) => hit ?? Response.error())),
    );
    return;
  }

  // Le reste : la copie gardée si elle existe ; les fichiers du dossier assets ne changent jamais
  // (leur nom porte une empreinte), ils sont gardés à leur premier usage.
  event.respondWith(
    caches.match(request, { cacheName: CACHE }).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response.ok && url.pathname.includes("/assets/")) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      });
    }),
  );
});
