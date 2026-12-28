const CACHE_NAME = 'kicklab-local-v9';
const shell = [
  'index.html', 'main.js', 'arcade.js', 'medals.js', 'wheel.js', 'wheel.css', 'arena.html', 'arena.js', 'vendor/qrcode.js', 'firebase-config.js', 'public.html', 'manifest.json',
  'attached_assets/icon-512.png', 'attached_assets/gradient_background.PNG',
  'attached_assets/tile_livescore.png', 'attached_assets/tile_reaktionstest.png',
  'attached_assets/tile_sparkraknare.png', 'attached_assets/tile_sparring.png',
  'attached_assets/tile_tavling.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all(['kicklab-local-v2', 'kicklab-local-v3', 'kicklab-local-v4', 'kicklab-local-v5', 'kicklab-local-v6', 'kicklab-local-v7', 'kicklab-local-v8', 'kicklab-local-v8-1'].map(name => caches.delete(name))));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  url.search = '';
  if (!shell.includes(url.href.slice(self.registration.scope.length))) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(url.href);
    const controller = new AbortController();
    const timeout = cached && setTimeout(() => controller.abort(), 1800);
    try {
      const response = await fetch(request, {signal: controller.signal});
      if (!response.ok) return cached || response;
      if (!new URL(request.url).search) {
        await cache.put(url.href, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  })());
});
