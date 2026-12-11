// Keeps a copy of the app on the phone so it opens with no internet.
const CACHE = "cng-purchase-log-421be19616";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png",
               "./icon-maskable-512.png", "./apple-touch-icon.png", "./favicon-32.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("cng-purchase-log-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Another app on this web address can clear this app's stored copy, so a missing file is fetched and stored again.
const OWN = new Set(FILES.map(f => new URL(f, self.location).pathname));
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const nav = req.mode === "navigate", key = nav ? "./index.html" : req;
  event.respondWith(caches.open(CACHE).then(c => c.match(key, {ignoreSearch: true}).then(hit => hit || fetch(req).then(res => {
    if (res.ok && (nav || OWN.has(url.pathname))) c.put(key, res.clone());
    return res;
  }))));
});
