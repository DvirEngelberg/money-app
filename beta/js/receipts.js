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
      const r = indexedDB.open(ENV.beta ? 'money-beta-receipts' : 'money-receipts', 1);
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
      const path = filePath(table, row);
      let sub = await this.ensurePath(folderId, path), r;
      try { r = await Drive.uploadBlob(it.blob, this.fileName(table, row, it.type), sub); }
      catch (e) { if (e.auth) throw e; this.clearCache(); sub = await this.ensurePath(folderId, path); r = await Drive.uploadBlob(it.blob, this.fileName(table, row, it.type), sub); }
      row[field] = r.webViewLink || `https://drive.google.com/file/d/${r.id}/view`;
      (Store.data.meta.placed = Store.data.meta.placed || {})[r.id] = sub;
      row.updatedAt = nowStamp(); row._dirty = true;
      await this.del(it.id); n++;
    }
    if (n) Store.save();
    return n;
  },
  clearCache() { Store.data.meta.folderCache = {}; Store.save(); },
  /* מוצא/יוצר שרשרת תיקיות מתחת לתיקיית האפליקציה, עם זיכרון של המזהים */
  async ensurePath(root, parts) {
    const meta = Store.data.meta, cache = meta.folderCache = meta.folderCache || {};
    let parent = root;
    for (let i = 0; i < parts.length; i++) {
      const key = parts.slice(0, i + 1).join('/');
      if (cache[key]) { parent = cache[key]; continue; }
      const q = encodeURIComponent(`name='${Drive.q(parts[i])}' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      const list = await (await Drive.api(`/files?q=${q}&fields=files(id)`)).json();
      if (list.files && list.files.length) parent = list.files[0].id;
      else parent = (await (await Drive.api('/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: parts[i], mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) })).json()).id;
      cache[key] = parent;
    }
    Store.save(); return parent;
  },
  fileIdOf(link) { const m = String(link || '').match(/\/d\/([\w-]{10,})/) || String(link || '').match(/[?&]id=([\w-]{10,})/); return m ? m[1] : null; },

  /* סידור: מעביר כל קובץ מצורף לתיקייה שלו (לפי תאריך/קטגוריה). רץ בכל סנכרון, עד 25 קבצים בכל פעם */
  async organize(root) {
    const meta = Store.data.meta, placed = meta.placed = meta.placed || {};
    let moved = 0, budget = 25;
    for (const [table, field] of Object.entries(FILE_FIELDS)) {
      for (const row of Object.values(Store.data.tables[table] || {})) {
        if (row._del || budget <= 0) continue;
        const id = this.fileIdOf(row[field]); if (!id) continue;
        const path = filePath(table, row), cached = (meta.folderCache || {})[path.join('/')];
        if (placed[id] === 'x' || (cached && placed[id] === cached)) continue;
        budget--;
        try {
          const f = await (await Drive.api(`/files/${id}?fields=parents`)).json();
          const parents = f.parents || [], target = await this.ensurePath(root, path);
          if (!parents.includes(target)) {
            await Drive.api(`/files/${id}?addParents=${target}&removeParents=${parents.join(',')}&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            moved++;
          }
          placed[id] = target;
        } catch (e) { if (e.auth) throw e; if (/http 404|forbidden/.test(e.message)) placed[id] = 'x'; } // קובץ שנמחק / לא של האפליקציה – מדלגים
      }
    }
    Store.save(); return moved;
  },

  /* עותק גיבוי חודשי של קובץ האקסל בתיקייה "גיבויים" */
  async monthlyBackup(root, fileId) {
    const meta = Store.data.meta, mk = curMonth();
    if (!fileId || meta.backupMonth === mk) return false;
    const g = await this.ensurePath(root, [BACKUP_FOLDER]);
    await Drive.api(`/files/${fileId}/copy?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `הכסף שלי - גיבוי ${mk}.xlsx`, parents: [g] }) });
    meta.backupMonth = mk; Store.save(); return true;
  },
};

/* ווידג'ט צירוף קובץ לטופס: צילום / גלריה / פתיחה / החלפה / הסרה */
function attachWidget(box, { link, key, camera = true, label = 'קבלה', preset = null }) {
  const st = { blob: null, url: null, remove: false, local: null };
  if (preset) { st.blob = preset; st.url = preset.type && preset.type.startsWith('image/') ? URL.createObjectURL(preset) : null; } // קובץ שהגיע משיתוף
  const draw = () => {
    const img = st.url ? `<img src="${st.url}" alt="תצוגה מקדימה">` : '';
    if (st.blob || st.local) {
      box.innerHTML = `${img || '<span class="rc-file">📄 קובץ</span>'}<div class="rc-side"><span class="mut small">${st.blob ? 'יישמר בדרייב בשמירה' : 'ממתין להעלאה לדרייב'}</span>
        <button type="button" class="btn ghost sm" data-rc="remove">הסרה</button></div>`;
    } else if (link && !st.remove) {
      box.innerHTML = `<a class="btn ghost sm" href="${esc(safeUrl(link))}" target="_blank" rel="noopener noreferrer">📎 פתיחת ה${label}</a>
        <label class="btn ghost sm">החלפה<input type="file" accept="image/*,application/pdf" data-rc="pick" hidden></label>
        <button type="button" class="btn ghost sm" data-rc="remove">הסרה</button>`;
    } else {
      box.innerHTML = `${camera ? `<label class="btn ghost sm">📷 צילום ${label}<input type="file" accept="image/*" capture="environment" data-rc="pick" hidden></label>` : ''}
        <label class="btn ghost sm">🖼️ מהגלריה / קובץ<input type="file" accept="image/*,application/pdf" data-rc="pick" hidden></label>`;
    }
    $$('[data-rc="pick"]', box).forEach(inp => inp.addEventListener('change', async () => {
      const file = inp.files[0]; if (!file) return;
      if (!FILE_OK(file)) { UI.toast('אפשר לצרף רק תמונה (JPG/PNG/HEIC) או PDF, עד 25MB'); inp.value = ''; return; }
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
