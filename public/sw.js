// MedMate service worker. Kept deliberately small: it makes the app installable and shows notifications.
// It does NOT cache pages or data, so prices, stock and orders are always fresh from the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// A pass-through fetch handler, which some browsers still look for before offering "Install".
self.addEventListener("fetch", () => {});
// Order updates sent by the server (needs the push setup; until then nothing arrives here).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "MedMate", { body: d.body || "", icon: "/icons/any-192.png", badge: "/icons/any-192.png", tag: d.tag, data: { url: d.url || "/orders" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => "focus" in c);
    return open ? open.navigate(url).then((c) => c && c.focus()) : self.clients.openWindow(url);
  }));
});
