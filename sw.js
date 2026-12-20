// يحفظ واجهة التطبيق على الجهاز ليفتح ويعمل بدون إنترنت.
// غيّر رقم الإصدار عند كل تحديث ليُحمَّل الجديد.
const VERSION = 'solar-shop-v13';
const ASSETS = ['./', 'index.html', 'manifest.json', 'css/fonts.css', 'css/invoice.css', 'css/tokens.css', 'css/ui.css', 'js/app.js', 'js/brand.js', 'js/core.js', 'js/session.js', 'js/ptr.js', 'js/demo.js', 'js/engineers.js', 'js/prices.js', 'js/cloud.js', 'js/config.js', 'js/features.js', 'js/home.js', 'js/import.js', 'js/money.js', 'js/purchases.js', 'js/reports.js', 'js/sales.js', 'js/stock.js', 'js/ui.js', 'fonts/plex-arabic-400.woff2', 'fonts/plex-arabic-500.woff2', 'fonts/plex-arabic-600.woff2', 'fonts/plex-arabic-700.woff2', 'fonts/plex-latin-400.woff2', 'fonts/plex-latin-500.woff2', 'fonts/plex-latin-600.woff2', 'fonts/plex-latin-700.woff2', 'fonts/readex-arabic-500.woff2', 'fonts/readex-arabic-700.woff2', 'fonts/readex-latin-700.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
const LAZY = ['js/vendor/xlsx.full.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // الصفحة: من الشبكة أولاً لتصل التحديثات، ومن الذاكرة عند انقطاع الإنترنت
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put('index.html', c)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  // بقية الملفات: من الذاكرة أولاً، وتُحفظ عند أول تحميل
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); } return r; })));
});
