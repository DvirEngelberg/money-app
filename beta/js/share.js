/* הכסף שלי 2.0 – קבלת קבצים משיתוף: "שתף" מהגלריה/וואטסאפ/מייל ← הכסף שלי ← בחירת יעד */
'use strict';

const Share = {
  queue: [], total: 0, busy: false,
  async receive(n) {
    const name = (ENV.beta ? 'money-beta' : 'money') + '-share';
    try {
      const c = await caches.open(name);
      for (let i = 0; i < n; i++) {
        const r = await c.match(`shared/${i}`); if (!r) continue;
        const blob = await r.blob(), fname = decodeURIComponent(r.headers.get('X-Name') || '');
        const typed = new Blob([blob], { type: r.headers.get('Content-Type') || blob.type });
        if (!FILE_OK(typed)) { this.rejected = (this.rejected || 0) + 1; continue; }
        this.queue.push({ blob: new Blob([blob], { type: r.headers.get('Content-Type') || blob.type }), name: fname });
      }
      for (const k of await c.keys()) await c.delete(k);
    } catch (e) { console.warn('share read failed', e); }
    this.total = this.queue.length;
    if (this.rejected) UI.toast(`${this.rejected} קבצים לא נקלטו – אפשר לשתף רק תמונה או PDF עד 25MB`);
    if (!this.total) return this.rejected ? null : UI.toast('לא התקבל קובץ. אפשר לשתף תמונה או PDF.');
    this.next();
  },
  async next() {
    const it = this.queue.shift();
    if (!it) { this.busy = false; return; }
    this.busy = true;
    const blob = await Receipts.compress(it.blob);
    const idx = this.total - this.queue.length;
    const isImg = (blob.type || '').startsWith('image/');
    const url = isImg ? URL.createObjectURL(blob) : null;
    const recent = Store.all('expenses').filter(r => !r.receipt && !Receipts.isPending(Receipts.key('expenses', r.id)) && daysUntil(r.date) >= -60)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 12);
    const dest = [
      ['expense', '🧾', 'הוצאה חדשה', 'עם הקובץ כקבלה'],
      recent.length ? ['attach', '📎', 'צירוף להוצאה קיימת', 'שאין לה עדיין קבלה'] : null,
      ['document', '📁', 'מסמך', 'עם תאריך תוקף ותזכורת'],
      ['coupon', '🎟️', 'קופון / שובר', 'סכום ותוקף'],
      ['warranty', '🛡️', 'אחריות למוצר', 'מתי האחריות נגמרת'],
      ['vault', '🔐', 'כספת פרטים', 'למשל מדבקת דגם'],
      typeof Meters !== 'undefined' && Meters.active().length ? ['meter', '📟', 'צילום מונה', 'עם קריאה'] : null,
      ['book', '📚', 'כריכת ספר', 'ספר חדש בספרייה'],
    ].filter(Boolean);
    UI.openSheet(`<h2>📤 לאן להכניס?</h2>
      ${this.total > 1 ? `<p class="mut small">קובץ ${idx} מתוך ${this.total}</p>` : ''}
      <div class="share-prev">${url ? `<img src="${url}" alt="תצוגה מקדימה">` : `<span class="rc-file">📄 ${esc(it.name || 'קובץ PDF')}</span>`}</div>
      <div class="share-grid">${dest.map(([k, i, t, s]) => `<button class="hub-card" data-dest="${k}"><span class="hc-i">${i}</span><b>${t}</b><small class="mut">${s}</small></button>`).join('')}</div>
      <div id="shRecent"></div>
      <div class="form-actions"><button class="btn ghost" type="button" data-skip>${this.queue.length ? 'דילוג לקובץ הבא' : 'ביטול'}</button></div>`, root => {
      $('[data-skip]', root).addEventListener('click', () => { UI.closeSheet(); });
      $$('[data-dest]', root).forEach(b => b.addEventListener('click', () => {
        const k = b.dataset.dest, opts = { preset: blob };
        if (k === 'attach') {
          $('#shRecent', root).innerHTML = `<div class="lbl">לאיזו הוצאה?</div><ul class="plain clickable">${recent.map(r => `<li data-rec="${r.id}"><span>${catIcon(r.category)} ${esc(r.desc || r.category)}<br><small class="mut">${fmtDate(r.date)}</small></span><b>${money(r.amount, true)}</b></li>`).join('')}</ul>`;
          $$('[data-rec]', root).forEach(li => li.addEventListener('click', () => this.open(() => openEntry('expenses', Store.get('expenses', li.dataset.rec), opts))));
          return;
        }
        this.open(() => ({
          expense: () => openEntry('expenses', null, opts),
          document: () => UI.editRow('documents', {}, 'מסמך חדש', render, opts),
          coupon: () => UI.editRow('coupons', { type: 'קופון' }, 'קופון / שובר / גיפטקארד', render, opts),
          warranty: () => UI.editRow('docs', { date: todayISO() }, 'מוצר / אחריות', render, opts),
          vault: () => openVault(null, blob),
          meter: () => openReading(null, null, blob),
          book: () => UI.editRow('books', {}, 'ספר חדש', render, opts),
        })[k]());
      }));
    });
  },
  /* פותח את טופס היעד במקום מסך הבחירה. כשהטופס נסגר – עוברים לקובץ הבא */
  open(fn) { fn(); }, // הטופס נפתח במקום מסך הבחירה (באותו גיליון)
};

/* כשגיליון נסגר באמצע תור שיתוף – ממשיכים לקובץ הבא */
const _closeSheetShare = UI.closeSheet.bind(UI);
UI.closeSheet = function (...a) {
  const r = _closeSheetShare(...a);
  if (Share.busy) setTimeout(() => { if ($('#sheetWrap').hidden) Share.next(); }, 350);
  return r;
};

document.addEventListener('DOMContentLoaded', () => {
  const sp = new URLSearchParams(location.search);
  if (sp.has('share')) {
    const n = Number(sp.get('share')) || 0;
    history.replaceState(null, '', location.pathname);
    setTimeout(() => Share.receive(n), 300);
  }
  if (sp.get('do') === 'reading') setTimeout(() => openReading(), 300);
});
