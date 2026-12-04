// Keeps every app file on the phone so the app opens with no internet.
const CACHE = 'mapar-search-v2';
const FILES = ['./', 'index.html', 'core.js', 'pdf.min.js', 'pdf.worker.min.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'standard_fonts/FoxitDingbats.pfb', 'standard_fonts/FoxitFixed.pfb', 'standard_fonts/FoxitFixedBold.pfb', 'standard_fonts/FoxitFixedBoldItalic.pfb', 'standard_fonts/FoxitFixedItalic.pfb', 'standard_fonts/FoxitSerif.pfb', 'standard_fonts/FoxitSerifBold.pfb', 'standard_fonts/FoxitSerifBoldItalic.pfb', 'standard_fonts/FoxitSerifItalic.pfb', 'standard_fonts/FoxitSymbol.pfb', 'standard_fonts/LiberationSans-Bold.ttf', 'standard_fonts/LiberationSans-BoldItalic.ttf', 'standard_fonts/LiberationSans-Italic.ttf', 'standard_fonts/LiberationSans-Regular.ttf'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
