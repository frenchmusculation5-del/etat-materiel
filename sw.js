/* Service worker : rend l'application utilisable sans réseau en salle de formation. */
const CACHE = 'etat-materiel-v27';
const LOCAL = ['./', 'index.html', 'styles.css', 'app.js', 'pdf.js', 'ai.js', 'stock.js', 'pdf2.js', 'incidents.js', 'centre.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const CDN = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all([...LOCAL, ...CDN].map(u => c.add(u).catch(() => null)));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Le catalogue vient toujours du réseau : c'est la source mise à jour en ligne.
  if (url.pathname.endsWith('catalogue.json')) return;

  // Bibliothèques : cache d'abord, elles ne changent jamais (version figée).
  if (url.origin !== location.origin) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    })());
    return;
  }

  // Fichiers de l'application : réseau d'abord (toujours à jour), cache en secours hors ligne.
  e.respondWith((async () => {
    try {
      // 'no-cache' oblige le navigateur à vérifier auprès du serveur : une mise à jour arrive tout de suite.
      const res = await fetch(req.url, { cache: 'no-cache' });
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('index.html');
      throw err;
    }
  })());
});
