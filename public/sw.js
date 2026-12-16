// Minimal service worker: makes the app installable. No caching, since every
// screen shows live task state; requests go straight to the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
