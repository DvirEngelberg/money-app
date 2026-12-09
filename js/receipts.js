/* הכסף שלי – צילום קבלות: כיווץ, שמירה זמנית בטלפון (IndexedDB) והעלאה לתיקיית "קבלות" בדרייב */
'use strict';

const Receipts = {
  _db: null,
  db() {
    if (this._db) return this._db;
    this._db = new Promise((res, rej) => {
      const r = indexedDB.open('money-receipts', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('pending', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return this._db;
  },
  async tx(mode, fn) {
    const db = await this.db();
    return new Promise((res, rej) => {
      const t = db.transaction('pending', mode), st = t.objectStore('pending');
      const out = fn(st); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error);
    });
  },
  _mark(id, on) {
    const m = Store.data.meta, set = new Set(m.pendingReceipts || []);
    on ? set.add(id) : set.delete(id); m.pendingReceipts = [...set]; Store.save();
  },
  isPending(id) { return (Store.data.meta.pendingReceipts || []).includes(id); },
  async put(id, blob, name) { await this.tx('readwrite', st => st.put({ id, blob, name, type: blob.type, at: Date.now() })); this._mark(id, true); },
  get(id) { return this.tx('readonly', st => st.get(id)); },
  async del(id) { await this.tx('readwrite', st => st.delete(id)); this._mark(id, false); },
  all() { return this.tx('readonly', st => st.getAll()); },
  async count() { try { return (await this.all()).length; } catch (e) { return 0; } },

  /* כיווץ תמונה ל-1600px לכל היותר, JPEG – קבלה נשארת קריאה ושוקלת ~200-400KB */
  async compress(file) {
    if (!file.type.startsWith('image/')) return file; // PDF וכו' – כמו שהוא
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const max = 1600, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
      return blob && blob.size < file.size ? blob : file;
    } catch (e) { console.warn('compress failed', e); return file; }
  },

  fileName(row, type) {
    const ext = type === 'application/pdf' ? 'pdf' : type === 'image/png' ? 'png' : 'jpg';
    const desc = String(row.desc || row.category || 'קבלה').replace(/[\\/:*?"<>|#%&{}$!'@+`=]/g, '').trim().slice(0, 30);
    return `${row.date || todayISO()}_${row.amount || 0}_${desc}_${row.id.slice(-5)}.${ext}`;
  },

  /* העלאת כל הקבלות שממתינות. נקרא מתוך הסנכרון, לפני בניית קובץ האקסל */
  async uploadPending(folderId) {
    let items; try { items = await this.all(); } catch (e) { return 0; }
    let n = 0;
    for (const it of items) {
      const row = Store.data.tables.expenses[it.id];
      if (!row || row._del) { await this.del(it.id); continue; }
      const sub = await this.ensureFolder(folderId);
      const r = await Drive.uploadBlob(it.blob, this.fileName(row, it.type), sub);
      row.receipt = r.webViewLink || `https://drive.google.com/file/d/${r.id}/view`;
      row.updatedAt = nowStamp(); row._dirty = true;
      await this.del(it.id); n++;
    }
    if (n) Store.save();
    return n;
  },
  async ensureFolder(parent) {
    const meta = Store.data.meta;
    if (meta.receiptsFolderId) return meta.receiptsFolderId;
    const q = encodeURIComponent(`name='קבלות' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const list = await (await Drive.api(`/files?q=${q}&fields=files(id)`)).json();
    if (list.files && list.files.length) meta.receiptsFolderId = list.files[0].id;
    else {
      const r = await (await Drive.api('/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'קבלות', mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) })).json();
      meta.receiptsFolderId = r.id;
    }
    Store.save(); return meta.receiptsFolderId;
  },
};
