/* Service worker – עבודה גם בלי אינטרנט + קבלת קבצים משיתוף ("שתף" ← הכסף שלי) */
const BETA = /\/beta\//.test(self.location.pathname);
const PREFIX = BETA ? 'money-beta-' : 'money-v';
const CACHE = PREFIX + '2.2.0';
const SHARE_CACHE = (BETA ? 'money-beta' : 'money') + '-share';
const SHELL = ['./', 'index.html', 'js/boot.js', 'style.css', 'config.js', 'manifest.json', 'privacy.html', 'vendor/xlsx.full.min.js', 'vendor/jszip.min.js',
  'js/schema.js', 'js/store.js', 'js/drive.js', 'js/receipts.js', 'js/calendar.js', 'js/calc.js', 'js/ui.js', 'js/app.js', 'js/extra.js', 'js/books.js',
  'js/debts.js', 'js/subs.js', 'js/unit.js', 'js/prices.js', 'js/home.js', 'js/summary.js', 'js/trips.js', 'js/today.js', 'js/share.js', 'js/export.js', 'js/privacy.js', 'js/nav.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  // מוחקים רק מטמונים ישנים של אותה סביבה (לא של גרסת הבדיקות / הגרסה הרגילה)
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // קבצים ששותפו לאפליקציה: נשמרים זמנית, והאפליקציה נפתחת לבחירת יעד
  if (e.request.method === 'POST' && u.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData();
        // רק תמונות רגילות ו-PDF עד 25MB (SVG ואחרים נדחים)
        const files = fd.getAll('files').filter(f => f && f.size && f.size <= 25 * 1048576 && (/^image\/(jpeg|png|webp|gif|heic|heif|bmp)$/i.test(f.type || '') || f.type === 'application/pdf'));
        const c = await caches.open(SHARE_CACHE);
        for (const k of await c.keys()) await c.delete(k);
        let i = 0;
        for (const f of files.slice(0, 10)) await c.put(new Request(`shared/${i++}`), new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || '') } }));
        return Response.redirect(`./?share=${i}`, 303);
      } catch (err) { return Response.redirect('./?share=0', 303); }
    })());
    return;
  }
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
