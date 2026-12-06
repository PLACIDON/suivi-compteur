// Mode hors ligne : réseau d'abord, cache en secours.
const CACHE = 'suivi-compteur-v29b';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'manifest.json', 'lecteur.js', 'pdf.js'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request, e.request.mode === 'navigate' ? { cache: 'no-cache' } : undefined).then(r => {
      const copie = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copie));
      return r;
    }).catch(() => caches.match(e.request))
  );
});

// Notifications (rappel de relevé, alerte crédit), envoyées par le serveur même application fermée.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (er) { d = { corps: e.data ? e.data.text() : '' }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.titre || 'Alerte Coupure 237', {
      body: d.corps || '', icon: 'icon-180.png', badge: 'icon-180.png', tag: d.tag || 'alerte', data: { url: d.url || './' }
    }),
    // si l'application est ouverte, elle affiche aussi le message (l'iPhone ne montre pas toujours de bannière dans ce cas)
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(L => L.forEach(c => c.postMessage({ type: 'notif', titre: d.titre || '', corps: d.corps || '' }))),
    // journal des notifications reçues, affiché dans l'application (Relevés > Notifications)
    caches.open('notifs').then(async c => {
      let L = []; try { const r = await c.match('notifs.json'); if (r) L = await r.json(); } catch (er) {}
      L.unshift({ t: new Date().toISOString(), titre: d.titre || '', tag: d.tag || '' });
      await c.put('notifs.json', new Response(JSON.stringify(L.slice(0, 30)), { headers: { 'Content-Type': 'application/json' } }));
    }).catch(() => {})
  ]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(L => {
    for (const c of L) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
