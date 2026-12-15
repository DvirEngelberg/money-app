/* הכסף שלי – התחברות לגוגל וסנכרון מול תיקייה אחת בדרייב (הרשאת drive.file בלבד) */
'use strict';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TOKEN_KEY = K('token.v1');

const Drive = {
  tokenClient: null,
  gisLoading: null,
  status: 'local', // local | idle | syncing | ok | offline | auth | error
  statusMsg: '',
  syncing: false,
  pending: false,
  timer: null,

  configured() { return typeof CONFIG !== 'undefined' && /\.apps\.googleusercontent\.com$/.test(CONFIG.GOOGLE_CLIENT_ID || ''); },
  connected() { return !!Store.data.meta.connected; },

  token() {
    try { const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'); if (t && t.exp > Date.now() + 60e3) return t.access; } catch (e) { }
    return null;
  },
  /* הקובץ נכתב בגרסה חדשה יותר – לא נוגעים בו. מנסים לטעון את הגרסה החדשה פעם אחת */
  needsUpdate() {
    this.setStatus('error', 'יש גרסה חדשה של האפליקציה – סגרו ופתחו אותה מחדש');
    const k = K('updReload');
    if (Date.now() - Number(sessionStorage.getItem(k) || 0) > 60000) {
      sessionStorage.setItem(k, Date.now());
      (navigator.serviceWorker ? navigator.serviceWorker.getRegistration().then(r => r && r.update()) : Promise.resolve()).catch(() => { }).finally(() => setTimeout(() => location.reload(), 800));
    }
  },
  setStatus(s, msg) { this.status = s; this.statusMsg = msg || ''; Store.emit('status'); },

  loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (this.gisLoading) return this.gisLoading;
    this.gisLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => { this.gisLoading = null; rej(new Error('לא ניתן לטעון את רכיב ההתחברות של גוגל')); };
      document.head.appendChild(s);
    });
    return this.gisLoading;
  },

  /* מבקש טוקן. interactive=true רק אחרי לחיצה של המשתמש (חלון קופץ) */
  async requestToken(interactive) {
    await this.loadGis();
    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        scope: Settings.get('cal_enabled') === '1' || this.wantCal ? `${SCOPE} ${CAL_SCOPE}` : SCOPE,
        include_granted_scopes: true,
        hint: Store.data.meta.email || undefined,
        callback: (resp) => {
          if (resp.error) return reject(new Error(resp.error));
          localStorage.setItem(TOKEN_KEY, JSON.stringify({ access: resp.access_token, exp: Date.now() + (resp.expires_in || 3600) * 1000, scope: resp.scope || '' }));
          resolve(resp.access_token);
        },
        error_callback: (err) => reject(new Error(err && err.type === 'popup_closed' ? 'החלון נסגר' : (err && err.type) || 'auth_error')),
      });
      client.requestAccessToken({ prompt: interactive && !Store.data.meta.connected ? 'consent' : '' });
    });
  },

  async api(path, opts = {}, base = API) {
    const tok = this.token();
    if (!tok) { const e = new Error('auth'); e.auth = true; throw e; }
    const res = await fetch(base + path, { ...opts, headers: { Authorization: 'Bearer ' + tok, ...(opts.headers || {}) } });
    if (res.status === 401) { localStorage.removeItem(TOKEN_KEY); const e = new Error('auth'); e.auth = true; throw e; }
    if (res.status === 403 || res.status === 429) { const body = await res.text(); const e = new Error(/rate|quota/i.test(body) ? 'rate' : 'forbidden'); e.detail = body; throw e; }
    if (!res.ok) { const e = new Error('http ' + res.status); e.detail = await res.text(); throw e; }
    return res;
  },
  q(s) { return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'"); },

  async ensureFolder() {
    const meta = Store.data.meta;
    if (meta.folderId) {
      try {
        const r = await (await this.api(`/files/${meta.folderId}?fields=id,trashed`)).json();
        if (!r.trashed) return meta.folderId;
      } catch (e) { if (e.auth) throw e; }
    }
    const q = encodeURIComponent(`name='${this.q(APP.folderName)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const list = await (await this.api(`/files?q=${q}&fields=files(id,name)&spaces=drive`)).json();
    if (list.files && list.files.length) meta.folderId = list.files[0].id;
    else {
      const r = await (await this.api('/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: APP.folderName, mimeType: 'application/vnd.google-apps.folder' }) })).json();
      meta.folderId = r.id;
    }
    Store.save();
    return meta.folderId;
  },

  async findFile(folderId) {
    const meta = Store.data.meta;
    if (meta.fileId) {
      try {
        const r = await (await this.api(`/files/${meta.fileId}?fields=id,trashed,modifiedTime`)).json();
        if (!r.trashed) return r;
      } catch (e) { if (e.auth) throw e; }
    }
    const q = encodeURIComponent(`name='${this.q(APP.fileName)}' and '${folderId}' in parents and trashed=false`);
    const list = await (await this.api(`/files?q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`)).json();
    if (list.files && list.files.length) { meta.fileId = list.files[0].id; Store.save(); return list.files[0]; }
    meta.fileId = null; Store.save();
    return null;
  },

  async upload(buf, fileId, folderId) {
    if (fileId) {
      return (await this.api(`/files/${fileId}?uploadType=media&fields=id,modifiedTime`, { method: 'PATCH', headers: { 'Content-Type': XLSX_MIME }, body: buf }, UPLOAD)).json();
    }
    const boundary = 'money' + uid();
    const metaPart = JSON.stringify({ name: APP.fileName, parents: [folderId], mimeType: XLSX_MIME });
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaPart}\r\n--${boundary}\r\nContent-Type: ${XLSX_MIME}\r\n\r\n`,
      buf, `\r\n--${boundary}--`]);
    return (await this.api('/files?uploadType=multipart&fields=id,modifiedTime', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }, UPLOAD)).json();
  },

  async uploadBlob(blob, name, folderId) {
    const boundary = 'money' + uid();
    const metaPart = JSON.stringify({ name, parents: [folderId] });
    const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaPart}\r\n--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`, blob, `\r\n--${boundary}--`]);
    return (await this.api('/files?uploadType=multipart&fields=id,webViewLink', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }, UPLOAD)).json();
  },

  /* חיבור ראשון – אחרי לחיצה */
  async connect() {
    if (!this.configured()) { UI.toast('חסר מזהה Google ב-config.js – ראו את מדריך ההתקנה'); return; }
    try {
      this.setStatus('syncing', 'מתחבר...');
      await this.requestToken(true);
      try {
        const about = await (await this.api('/about?fields=user(emailAddress,displayName)')).json();
        Store.data.meta.email = about.user.emailAddress; Store.data.meta.name = about.user.displayName;
      } catch (e) { }
      Store.data.meta.connected = true; Store.save();
      await this.sync({ interactive: true });
    } catch (e) {
      console.error(e); this.setStatus('error', 'ההתחברות לא הושלמה'); UI.toast('ההתחברות לא הושלמה: ' + e.message);
    }
  },
  disconnect() {
    const tok = this.token();
    if (tok && window.google && google.accounts) try { google.accounts.oauth2.revoke(tok); } catch (e) { }
    localStorage.removeItem(TOKEN_KEY);
    const m = Store.data.meta;
    m.connected = false; m.fileId = null; m.folderId = null; m.receiptsFolderId = null; m.folderCache = {}; m.placed = {}; m.email = null; m.lastSync = null;
    // הנתונים נשארים בטלפון; בחיבור הבא יתמזגו כחדשים
    for (const t of Object.keys(TABLES)) { Store.data.base[t] = {}; for (const r of Object.values(Store.data.tables[t])) { if (r._del) delete Store.data.tables[t][r.id]; else r._dirty = true; } }
    Store.save(); this.setStatus('local'); Store.emit('remote');
  },

  schedule(ms = 3000) {
    if (!this.connected()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), ms);
  },

  async sync({ interactive = false } = {}) {
    if (!this.connected()) { this.setStatus('local'); return; }
    if (!navigator.onLine) { this.setStatus('offline', 'אין חיבור – הנתונים נשמרים בטלפון'); return; }
    if (this.syncing) { this.pending = true; return; }
    this.syncing = true;
    this.setStatus('syncing', 'מסנכרן...');
    try {
      if (!this.token()) {
        if (!interactive) { this.setStatus('auth', 'החיבור פג – לחצו לסנכרון'); return; }
        await this.requestToken(true);
      }
      const folderId = await this.ensureFolder();
      try { const n = await Receipts.uploadPending(folderId); if (n) this.setStatus('syncing', `הועלו ${n} קבלות`); }
      catch (e) { if (e.auth) throw e; console.warn('receipt upload failed', e); }
      const file = await this.findFile(folderId);
      let remote = {}, base = Store.data.base, forceUpload = !file, extra = [];
      if (file) {
        const buf = await (await this.api(`/files/${file.id}?alt=media`)).arrayBuffer();
        const parsed = XL.parse(buf);
        if (!parsed.foundSheets) throw new Error('הקובץ בדרייב לא במבנה הצפוי – הסנכרון נעצר כדי לא לדרוס אותו');
        if (parsed.schema > APP.schema) { this.needsUpdate(); return; }
        remote = parsed.tables; forceUpload = parsed.hadMissingIds || parsed.schema < APP.schema; extra = parsed.extra; // קובץ במבנה ישן – משדרגים מיד
      } else {
        base = {}; // קובץ חדש – לא למחוק שום דבר מקומי
      }
      const snapshot = JSON.parse(JSON.stringify(Store.data.tables));
      const { merged, newBase, remoteNeedsUpdate } = mergeTables(snapshot, remote, base);
      if (remoteNeedsUpdate || forceUpload) {
        const out = XL.build(merged, extra);
        const r = await this.upload(out, file && file.id, folderId);
        Store.data.meta.fileId = r.id;
      }
      // שמירת שינויים מקומיים שנוספו בזמן הסנכרון
      let editedMeanwhile = false;
      for (const t of Object.keys(TABLES)) for (const r of Object.values(Store.data.tables[t])) {
        const s = snapshot[t][r.id];
        if (r._dirty && (!s || s.updatedAt !== r.updatedAt || !!s._del !== !!r._del)) {
          merged[t][r.id] = r; // נשאר _dirty (או מחיקה ממתינה) – יעלה בסנכרון הבא
          editedMeanwhile = true;
        }
      }
      if (editedMeanwhile) this.pending = true;
      Store.data.tables = merged; Store.data.base = newBase;
      Store.data.meta.lastSync = Date.now();
      Store.save();
      try { if (typeof Migrations !== 'undefined' && Migrations.run()) { this.pending = true; Store.save(); } } catch (e) { console.warn('migration failed', e); }
      try {
        if (ENV.beta) throw Object.assign(new Error('skip'), { skip: true }); // בגרסת הבדיקות לא מזיזים קבצים בדרייב
        const n = await Receipts.organize(folderId);
        if (n) console.log(`organized ${n} files`);
        await Receipts.monthlyBackup(folderId, Store.data.meta.fileId);
      } catch (e) { if (e.auth) throw e; if (!e.skip) console.warn('organize/backup failed', e); }
      try { await Cal.sync(); } catch (e) { if (e.auth) throw e; Cal.status = 'error'; Cal.msg = e.message; console.warn('calendar sync failed', e); }
      this.setStatus('ok');
      Store.emit('remote');
    } catch (e) {
      console.error(e);
      if (e.auth) this.setStatus('auth', 'החיבור פג – לחצו לסנכרון');
      else if (e.message === 'rate') this.setStatus('error', 'גוגל מגביל זמנית את קצב הבקשות, נסו שוב בעוד רגע');
      else if (e.message === 'forbidden') this.setStatus('error', 'אין הרשאה לקובץ. לחצו לסנכרון לאישור מחדש');
      else if (!navigator.onLine || e instanceof TypeError) this.setStatus('offline', 'אין חיבור – הנתונים נשמרים בטלפון');
      else this.setStatus('error', e.message);
    } finally {
      this.syncing = false;
      if (this.pending) { this.pending = false; this.schedule(500); }
    }
  },

  folderUrl() { return Store.data.meta.folderId ? `https://drive.google.com/drive/folders/${Store.data.meta.folderId}` : null; },
};
