/* הכסף שלי – קבצים מצורפים (קבלות, מסמכים, קופונים, אחריות):
   כיווץ, שמירה זמנית בטלפון (IndexedDB) והעלאה לתת-תיקייה בדרייב */
'use strict';

const Receipts = {
  _db: null,
  key(table, id) { return `${table}:${id}`; },
  parse(key) { const i = key.indexOf(':'); return i < 0 ? ['expenses', key] : [key.slice(0, i), key.slice(i + 1)]; },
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
  _mark(key, on) {
    const m = Store.data.meta, set = new Set(m.pendingReceipts || []);
    on ? set.add(key) : set.delete(key); m.pendingReceipts = [...set]; Store.save();
  },
  isPending(key) { return (Store.data.meta.pendingReceipts || []).includes(key); },
  async put(key, blob) { await this.tx('readwrite', st => st.put({ id: key, blob, type: blob.type, at: Date.now() })); this._mark(key, true); },
  get(key) { return this.tx('readonly', st => st.get(key)); },
  async del(key) { await this.tx('readwrite', st => st.delete(key)); this._mark(key, false); },
  all() { return this.tx('readonly', st => st.getAll()); },

  /* כיווץ תמונה ל-1600px לכל היותר, JPEG – נשאר קריא ושוקל ~200-400KB */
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

  fileName(table, row, type) {
    const ext = type === 'application/pdf' ? 'pdf' : type === 'image/png' ? 'png' : 'jpg';
    const clean = s => String(s || '').replace(/[\\/:*?"<>|#%&{}$!'@+`=]/g, '').trim().slice(0, 30);
    const tail = `${row.id.slice(-5)}.${ext}`;
    if (table === 'expenses') return `${row.date || todayISO()}_${row.amount || 0}_${clean(row.desc || row.category || 'קבלה')}_${tail}`;
    return `${clean(row.name || row.desc || FILE_FOLDERS[table])}_${row.date || row.expiry || todayISO()}_${tail}`;
  },

  /* העלאת כל הקבצים שממתינים. נקרא מתוך הסנכרון, לפני בניית קובץ האקסל */
  async uploadPending(folderId) {
    let items; try { items = await this.all(); } catch (e) { return 0; }
    let n = 0;
    for (const it of items) {
      const [table, id] = this.parse(it.id);
      const row = Store.data.tables[table] && Store.data.tables[table][id];
      const field = FILE_FIELDS[table];
      if (!row || row._del || !field) { await this.del(it.id); continue; }
      const sub = await this.ensureFolder(folderId, FILE_FOLDERS[table]);
      const r = await Drive.uploadBlob(it.blob, this.fileName(table, row, it.type), sub);
      row[field] = r.webViewLink || `https://drive.google.com/file/d/${r.id}/view`;
      row.updatedAt = nowStamp(); row._dirty = true;
      await this.del(it.id); n++;
    }
    if (n) Store.save();
    return n;
  },
  async ensureFolder(parent, name) {
    const meta = Store.data.meta;
    meta.subFolders = meta.subFolders || {};
    if (meta.receiptsFolderId && !meta.subFolders['קבלות']) meta.subFolders['קבלות'] = meta.receiptsFolderId;
    if (meta.subFolders[name]) return meta.subFolders[name];
    const q = encodeURIComponent(`name='${Drive.q(name)}' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const list = await (await Drive.api(`/files?q=${q}&fields=files(id)`)).json();
    if (list.files && list.files.length) meta.subFolders[name] = list.files[0].id;
    else {
      const r = await (await Drive.api('/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) })).json();
      meta.subFolders[name] = r.id;
    }
    Store.save(); return meta.subFolders[name];
  },
};

/* ווידג'ט צירוף קובץ לטופס: צילום / גלריה / פתיחה / החלפה / הסרה */
function attachWidget(box, { link, key, camera = true, label = 'קבלה' }) {
  const st = { blob: null, url: null, remove: false, local: null };
  const draw = () => {
    const img = st.url ? `<img src="${st.url}" alt="תצוגה מקדימה">` : '';
    if (st.blob || st.local) {
      box.innerHTML = `${img || '<span class="rc-file">📄 קובץ</span>'}<div class="rc-side"><span class="mut small">${st.blob ? 'יישמר בדרייב בשמירה' : 'ממתין להעלאה לדרייב'}</span>
        <button type="button" class="btn ghost sm" data-rc="remove">הסרה</button></div>`;
    } else if (link && !st.remove) {
      box.innerHTML = `<a class="btn ghost sm" href="${esc(link)}" target="_blank" rel="noopener">📎 פתיחת ה${label}</a>
        <label class="btn ghost sm">החלפה<input type="file" accept="image/*,application/pdf" data-rc="pick" hidden></label>
        <button type="button" class="btn ghost sm" data-rc="remove">הסרה</button>`;
    } else {
      box.innerHTML = `${camera ? `<label class="btn ghost sm">📷 צילום ${label}<input type="file" accept="image/*" capture="environment" data-rc="pick" hidden></label>` : ''}
        <label class="btn ghost sm">🖼️ מהגלריה / קובץ<input type="file" accept="image/*,application/pdf" data-rc="pick" hidden></label>`;
    }
    $$('[data-rc="pick"]', box).forEach(inp => inp.addEventListener('change', async () => {
      const file = inp.files[0]; if (!file) return;
      box.innerHTML = '<span class="mut small">מעבד...</span>';
      st.blob = await Receipts.compress(file); st.remove = false;
      if (st.url) URL.revokeObjectURL(st.url);
      st.url = st.blob.type.startsWith('image/') ? URL.createObjectURL(st.blob) : null;
      draw();
    }));
    const rm = $('[data-rc="remove"]', box);
    if (rm) rm.addEventListener('click', () => { st.blob = null; st.local = null; st.remove = true; if (st.url) URL.revokeObjectURL(st.url); st.url = null; draw(); });
  };
  st.redraw = draw;
  if (key && Receipts.isPending(key)) {
    Receipts.get(key).then(it => { if (it && !st.blob && !st.remove) { st.local = it; st.url = it.type.startsWith('image/') ? URL.createObjectURL(it.blob) : null; draw(); } }).catch(() => { });
  }
  draw();
  return st;
}
/* לפני Store.put: מעדכן את שדה הקובץ ושומר את הקובץ החדש להעלאה */
function commitAttach(st, table, out) {
  if (!st) return;
  const field = FILE_FIELDS[table], key = Receipts.key(table, out.id);
  if (st.remove) { out[field] = ''; Receipts.del(key).catch(() => { }); }
  if (st.blob) { out[field] = ''; Receipts.put(key, st.blob).then(() => Drive.schedule(1500)).catch(e => UI.toast('שמירת הקובץ נכשלה: ' + e.message)); }
  if (st.url) URL.revokeObjectURL(st.url);
}
