/* הכסף שלי 2.0 – מצב הצגה: טשטוש כל הסכומים והאחוזים, כדי להראות את האפליקציה למישהו בלי לחשוף מספרים.
   כל סכום בש"ח ואחוז שמופיע על המסך נעטף אוטומטית, והטשטוש עצמו נעשה ב-CSS – כך שההחלפה מיידית ונשמרת במכשיר */
'use strict';

const Privacy = {
  RX: /(?:[-−~]\s?)?₪\s?\d[\d.,]*|\d[\d.,]*\s?%/g,
  on() { return localStorage.getItem(K('blur')) === '1'; },
  set(v) {
    localStorage.setItem(K('blur'), v ? '1' : '0');
    this.apply(); UI.toast(v ? '🙈 מצב הצגה: הסכומים מוסתרים' : '👁️ הסכומים מוצגים');
  },
  apply() {
    const on = this.on();
    document.documentElement.classList.toggle('blur', on);
    const b = $('#blurBtn'); if (b) { b.textContent = on ? '🙈' : '👁️'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.title = on ? 'הצגת הסכומים' : 'הסתרת הסכומים (מצב הצגה)'; }
  },
  /* עוטף כל סכום/אחוז בטקסט בתוך <span class="mb"> (ב-SVG: מסמן את אלמנט הטקסט כולו) */
  wrap(root) {
    if (!root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => {
      const p = n.parentNode; if (!p || !n.nodeValue || !/\d/.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
      if (p.closest && p.closest('.mb, script, style, textarea')) return NodeFilter.FILTER_REJECT;
      this.RX.lastIndex = 0; return this.RX.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    } });
    const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    for (const n of nodes) {
      const p = n.parentNode;
      if (p.namespaceURI === 'http://www.w3.org/2000/svg') { p.classList.add('mb'); continue; }
      const frag = document.createDocumentFragment(), s = n.nodeValue; let last = 0; this.RX.lastIndex = 0; let m;
      while ((m = this.RX.exec(s))) {
        if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
        const sp = document.createElement('span'); sp.className = 'mb'; sp.textContent = m[0]; frag.appendChild(sp); last = m.index + m[0].length;
      }
      if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
      p.replaceChild(frag, n);
    }
  },
  init() {
    const head = $('.top-actions');
    if (head && !$('#blurBtn')) { head.insertAdjacentHTML('afterbegin', '<button id="blurBtn" class="icon-btn" type="button" aria-label="מצב הצגה – טשטוש סכומים">👁️</button>'); $('#blurBtn').addEventListener('click', () => this.set(!this.on())); }
    this.apply();
    // כשהאפליקציה עוברת לרקע – מטשטשים, כדי שתמונת המסך ב"אפליקציות אחרונות" לא תציג סכומים
    document.addEventListener('visibilitychange', () => { if (document.hidden) document.documentElement.classList.add('blur'); else this.apply(); });
    let pending = false;
    const scan = () => { pending = false; ['#view', '#sheetBody', '#toast', '#tip', '.tabs'].forEach(s => this.wrap($(s))); };
    new MutationObserver(() => { if (!pending) { pending = true; requestAnimationFrame(scan); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
    scan();
  },
};
document.addEventListener('DOMContentLoaded', () => Privacy.init());

/* יומן: אם כובו "סכומים בתזכורות" – מסירים סכומים מהכותרות ומהתיאורים של האירועים */
const _desiredPrivacy = Cal.desired.bind(Cal);
Cal.desired = function () {
  const ev = _desiredPrivacy();
  if (String(Settings.get('cal_amounts')) !== '0') return ev;
  const strip = s => String(s || '').replace(/\s*[–-]?\s*[-~]?₪\s?\d[\d.,]*/g, '').replace(/\(\s*\)/g, '').trim();
  for (const e of Object.values(ev)) { e.body.summary = strip(e.body.summary); if (e.body.description) e.body.description = strip(e.body.description); }
  return ev;
};

/* מחיקת כל הנתונים מהמכשיר הזה (למשל לפני מסירת טלפון). הדרייב לא נפגע */
actions.wipeDevice = async () => {
  const dirty = Store.dirtyCount();
  if (dirty && !UI.confirm(`יש ${dirty} שינויים שעוד לא עלו לדרייב ויאבדו. להמשיך בכל זאת?`)) return;
  if (!UI.confirm('למחוק מהמכשיר הזה את כל הנתונים, הקבלות שממתינות וההתחברות לגוגל? הקובץ והתיקייה בדרייב לא נמחקים, ואפשר להתחבר שוב ולקבל הכל בחזרה.')) return;
  try { Drive.disconnect(); } catch (e) { }
  Object.keys(localStorage).filter(k => k.startsWith(ENV.ns)).forEach(k => localStorage.removeItem(k));
  try { indexedDB.deleteDatabase(ENV.beta ? 'money-beta-receipts' : 'money-receipts'); } catch (e) { }
  try { for (const k of await caches.keys()) if (/share/.test(k)) await caches.delete(k); } catch (e) { }
  sessionStorage.clear();
  location.replace(location.pathname);
};
