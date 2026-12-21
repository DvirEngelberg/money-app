/* הכסף שלי – אחסון מקומי, בניית/קריאת אקסל ומיזוג תלת-כיווני מול הדרייב */
'use strict';

const LS_KEY = K('data.v1');

const Store = {
  data: null, // { tables:{t:{id:row}}, base:{t:{id:hash}}, meta:{} }
  listeners: new Set(),

  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || !d.tables) d = { tables: {}, base: {}, meta: {} };
    for (const t of Object.keys(TABLES)) { d.tables[t] = d.tables[t] || {}; d.base[t] = d.base[t] || {}; }
    d.meta = d.meta || {};
    this.data = d;
  },
  save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(this.data)); }
    catch (e) { console.error('save failed', e); UI && UI.toast && UI.toast('שגיאה בשמירה מקומית – הזיכרון מלא?'); }
  },
  onChange(fn) { this.listeners.add(fn); },
  emit(reason) { this.listeners.forEach(fn => { try { fn(reason); } catch (e) { console.error(e); } }); },

  /* ---- CRUD ---- */
  all(table) { return Object.values(this.data.tables[table]).filter(r => !r._del); },
  get(table, id) { const r = this.data.tables[table][id]; return r && !r._del ? r : null; },
  put(table, row) {
    const r = normRow(table, row);
    if (!r.id) r.id = uid();
    r.updatedAt = nowStamp();
    r._dirty = true;
    this.data.tables[table][r.id] = r;
    this.save(); this.emit('local'); return r;
  },
  remove(table, id) {
    const r = this.data.tables[table][id];
    if (!r) return;
    if (this.data.base[table][id] === undefined) delete this.data.tables[table][id]; // מעולם לא סונכרן
    else { r._del = true; r._dirty = true; r.updatedAt = nowStamp(); }
    this.save(); this.emit('local');
  },
  dirtyCount() { let n = 0; for (const t of Object.keys(TABLES)) for (const r of Object.values(this.data.tables[t])) if (r._dirty) n++; return n; },

  /* ---- תקציבים ---- */
  budgetFor(month, category) { const r = this.get('budgets', `${month}|${category}`); return r && r.amount !== '' ? Number(r.amount) : null; },
  setBudget(month, category, amount) {
    const id = `${month}|${category}`;
    if (amount === '' || amount === null || isNaN(Number(amount))) { if (this.data.tables.budgets[id]) this.remove('budgets', id); return; }
    this.put('budgets', { id, month, category, amount: Number(amount) });
  },
  budgetsOfMonth(month) { return this.all('budgets').filter(b => b.month === month); },
};

/* ================= אקסל ================= */
const XL = {
  headers(table) { return ['מזהה', ...TABLES[table].fields.map(f => f[1]), ...COMMON_FIELDS.map(f => f[1])]; },
  keys(table) { return ['id', ...TABLES[table].fields.map(f => f[0]), ...COMMON_FIELDS.map(f => f[0])]; },
  types(table) { return ['str', ...TABLES[table].fields.map(f => f[2]), ...COMMON_FIELDS.map(f => f[2])]; },

  /* קריאת הקובץ -> { tables:{t:{id:row}}, hadMissingIds } */
  parse(buf) {
    const wb = XLSX.read(buf, { type: 'array', cellDates: false });
    const res = { tables: {}, hadMissingIds: false, foundSheets: 0, schema: 0, extra: [] };
    const known = new Set([...Object.values(TABLES).map(t => t.sheet), 'הסבר', 'סיכום חודשי']);
    const hs = wb.Sheets['הסבר'];
    if (hs) for (const row of XLSX.utils.sheet_to_json(hs, { header: 1, defval: '' })) if (String(row[0]).trim() === 'גרסת מבנה') res.schema = Number(row[1]) || 0;
    for (const n of wb.SheetNames) if (!known.has(n)) res.extra.push([n, wb.Sheets[n]]); // גיליונות שלא מוכרים לגרסה הזו – נשמרים כמו שהם
    for (const t of Object.keys(TABLES)) {
      res.tables[t] = {};
      const ws = wb.Sheets[TABLES[t].sheet];
      if (!ws) continue;
      res.foundSheets++;
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      if (!rows.length) continue;
      const hdr = rows[0].map(h => String(h).trim());
      const heads = this.headers(t), keys = this.keys(t);
      const colKey = hdr.map(h => { const i = heads.indexOf(h); return i >= 0 ? keys[i] : null; });
      for (let i = 1; i < rows.length; i++) {
        const raw = {};
        let any = false;
        rows[i].forEach((v, c) => { const k = colKey[c]; if (k) { raw[k] = v; if (v !== '' && v !== null && k !== 'id') any = true; } });
        if (!any) continue;
        if (t === 'budgets' && typeof raw.month === 'number') raw.month = excelSerialToISO(raw.month).slice(0, 7);
        const r = normRow(t, raw);
        if (r.id && (/^(__proto__|constructor|prototype)$/.test(String(r.id)) || !/^[^\u0000-\u001f<>"'`]{1,80}$/.test(String(r.id)))) r.id = ''; // מזהה מסוכן/לא תקין מהקובץ – מקבל מזהה חדש
        if (!r.id) { r.id = uid(); res.hadMissingIds = true; }
        if (res.tables[t][r.id]) { r.id = uid(); res.hadMissingIds = true; } // מזהה כפול (שורה שהועתקה)
        res.tables[t][r.id] = r;
      }
    }
    return res;
  },

  build(tables, extra = []) {
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    // גיליון הסבר
    const help = [
      ['הכסף שלי – קובץ נתונים'],
      ['הקובץ מתעדכן אוטומטית מהאפליקציה בטלפון. מותר לערוך אותו גם ידנית (או דרך Claude):'],
      ['• להוספת שורה – השאירו את עמודת "מזהה" ריקה. האפליקציה תשלים מזהה בסנכרון הבא.'],
      ['• לעריכת שורה – שנו את הערכים, אבל אל תשנו את ה"מזהה".'],
      ['• למחיקת שורה – מחקו את השורה כולה.'],
      ['• תאריכים – כתאריך של אקסל או בפורמט 2026-12-31. חד-פעמי / נקנה – "כן" או ריק.'],
      ['• תקציבים – חודש בפורמט 2026-12, קטגוריה "כללי" לתקציב הכולל.'],
      ['• הגיליון "סיכום חודשי" נבנה מחדש בכל סנכרון – אין טעם לערוך אותו.'],
      ['• תיקיות בדרייב: קבלות/שנה/חודש, מסמכים/קטגוריה, קופונים, אחריות, גיבויים (עותק חודשי של הקובץ). האפליקציה מסדרת אותן לבד.'],
      ['• אין לשנות שמות גיליונות או כותרות עמודות.'],
      [],
      ['גרסת מבנה', APP.schema],
    ];
    const hws = XLSX.utils.aoa_to_sheet(help); hws['!cols'] = [{ wch: 90 }];
    XLSX.utils.book_append_sheet(wb, hws, 'הסבר');

    for (const t of Object.keys(TABLES)) {
      const keys = this.keys(t), types = this.types(t);
      const aoa = [this.headers(t)];
      const rows = Object.values(tables[t] || {}).filter(r => !r._del)
        .sort((a, b) => String(b.date || b.month || '').localeCompare(String(a.date || a.month || '')));
      for (const r of rows) aoa.push(keys.map((k, i) => {
        const v = r[k];
        if (types[i] === 'bool') return v ? 'כן' : '';
        if (types[i] === 'date' && v && /^\d{4}-\d{2}-\d{2}$/.test(v)) return { t: 'n', v: isoToExcelSerial(v), z: 'dd/mm/yyyy' };
        if ((types[i] === 'file' || k === 'link') && safeUrl(v)) return { t: 's', v, l: { Target: v, Tooltip: 'פתיחה' } };
        return v === undefined ? '' : v;
      }));
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = keys.map((k, i) => ({ wch: types[i] === 'file' || k === 'link' ? 30 : k === 'id' ? 12 : types[i] === 'date' ? 12 : k === 'desc' || k === 'note' || k === 'name' ? 26 : 14 }));
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(aoa.length - 1, 1), c: keys.length - 1 } }) };
      XLSX.utils.book_append_sheet(wb, ws, TABLES[t].sheet);
    }
    XLSX.utils.book_append_sheet(wb, this.summarySheet(tables), 'סיכום חודשי');
    for (const [n, ws] of extra) if (!wb.Sheets[n]) XLSX.utils.book_append_sheet(wb, ws, n);
    return XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  },

  summarySheet(tables) {
    const exp = Object.values(tables.expenses || {}).filter(r => !r._del && r.date);
    const inc = Object.values(tables.income || {}).filter(r => !r._del && r.date);
    const bud = Object.values(tables.budgets || {}).filter(r => !r._del);
    const months = [...new Set([...exp, ...inc].map(r => monthOf(r.date)))].sort().reverse();
    const cats = CATEGORIES.map(c => c.name);
    const aoa = [['חודש', 'הכנסות', 'הוצאות', 'מתוכן חד-פעמי', 'יתרה', 'שיעור חיסכון', 'תקציב כללי', ...cats]];
    for (const m of months) {
      const e = exp.filter(r => monthOf(r.date) === m), i = inc.filter(r => monthOf(r.date) === m);
      const te = e.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const ti = i.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const one = e.filter(r => r.oneTime).reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const b = bud.find(x => x.month === m && x.category === TOTAL_BUDGET);
      aoa.push([m, ti, te, one, ti - te, ti ? Math.round((ti - te) / ti * 1000) / 1000 : '', b ? b.amount : '',
        ...cats.map(c => e.filter(r => (r.category || 'שונות') === c).reduce((s, r) => s + (Number(r.amount) || 0), 0) || '')]);
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = aoa[0].map((h, i) => ({ wch: i === 0 ? 10 : 12 }));
    for (let r = 1; r < aoa.length; r++) { const ref = XLSX.utils.encode_cell({ r, c: 5 }); if (ws[ref] && ws[ref].t === 'n') ws[ref].z = '0.0%'; }
    return ws;
  },
};

/* ================= מיזוג תלת-כיווני =================
   local: מה שבטלפון (עם _dirty / _del), remote: מה שבקובץ, base: גיבוב השורה כפי שהייתה בסנכרון האחרון.
   - שינוי רק בטלפון -> הטלפון גובר. שינוי רק בקובץ -> הקובץ גובר (כולל מחיקה).
   - שינוי בשני הצדדים -> לפי "עודכן" המאוחר יותר. */
function mergeTables(local, remote, base) {
  const merged = {}, newBase = {};
  let remoteNeedsUpdate = false, localChanged = false;
  for (const t of Object.keys(TABLES)) {
    merged[t] = {}; newBase[t] = {};
    const L = local[t] || {}, R = remote[t] || {}, B = base[t] || {};
    const ids = new Set([...Object.keys(L), ...Object.keys(R), ...Object.keys(B)]);
    for (const id of ids) {
      const l = L[id], r = R[id], b = B[id];
      const rHash = r ? rowHash(t, r) : undefined;
      const rChanged = rHash !== b;
      const lDirty = !!(l && l._dirty);
      let pick; // row | null
      if (lDirty && rChanged && r) {
        pick = String(l.updatedAt || '') >= String(r.updatedAt || '') ? l : r;
        if (pick === l && l._del) pick = null;
      } else if (lDirty) {
        pick = l._del ? null : l;
      } else if (rChanged) {
        pick = r || null;
      } else {
        pick = l && !l._del ? l : (r || null);
      }
      if (pick) {
        const clean = normRow(t, pick);
        clean.updatedAt = pick.updatedAt || '';
        merged[t][id] = clean;
        const h = rowHash(t, clean);
        newBase[t][id] = h;
        if (h !== rHash) remoteNeedsUpdate = true;
        if (!l || l._dirty || rowHash(t, l) !== h) localChanged = true;
      } else {
        if (r) remoteNeedsUpdate = true;
        if (l) localChanged = true;
      }
    }
  }
  return { merged, newBase, remoteNeedsUpdate, localChanged };
}
