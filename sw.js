/* Service worker – עבודה גם בלי אינטרנט */
const CACHE = 'money-v1.8.0';
const SHELL = ['./', 'index.html', 'style.css', 'config.js', 'manifest.json', 'privacy.html', 'vendor/xlsx.full.min.js',
  'js/schema.js', 'js/store.js', 'js/drive.js', 'js/receipts.js', 'js/calendar.js', 'js/calc.js', 'js/ui.js', 'js/app.js', 'js/extra.js', 'js/books.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/googleapis\.com$|accounts\.google\.com$/.test(u.hostname) && !u.hostname.startsWith('fonts')) return; // דרייב והתחברות – תמיד מהרשת
  if (u.origin === location.origin) {
    // קבצי האפליקציה: רשת קודם (לעדכונים), מטמון כגיבוי
    e.respondWith(fetch(u.href, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return res; })));
  }
});
