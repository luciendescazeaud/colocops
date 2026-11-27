// Installation sans cache. Les notifications choisies ouvrent l’écran concerné.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (typeof data?.title !== "string" || typeof data.body !== "string") return;
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body, icon: "/icon-192.png", data: { url: data.url }, tag: "vitrine-rappels"
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const path = event.notification.data?.url;
  const url = new URL(typeof path === "string" && path.startsWith("/#") ? path : "/#semaine", self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const current = windows.find(client => new URL(client.url).origin === url.origin);
    if (current) {
      const active = await current.navigate(url.href);
      if (active) return active.focus();
    }
    return self.clients.openWindow(url.href);
  })());
});
