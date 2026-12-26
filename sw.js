const cacheName = "localnotes-v5";
self.addEventListener("activate", event => {
    event.waitUntil(Promise.all(["localnotes-v2", "localnotes-v3", "localnotes-v4"].map(name => caches.delete(name))));
});
const files = ["./", "./index.html", "./index.css", "./index.js", "./assets/favicon.png", "./manifest.json"];
for (const size of [48, 72, 96, 144, 192, 512]) {
    files.push(`./icons/android-launchericon-${size}-${size}.png`);
}

self.addEventListener("install", event => {
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)));
});

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
    event.respondWith(fetch(request).catch(async () => {
        const cache = await caches.open(cacheName);
        return await cache.match(request, { ignoreSearch: true }) || Response.error();
    }));
});
