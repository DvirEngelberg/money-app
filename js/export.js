/* הכסף שלי 2.0 – ייצוא מלא: קובץ האקסל + כל הקבלות, המסמכים והצילומים, בקובץ ZIP אחד, באותו מבנה תיקיות כמו בדרייב */
'use strict';

const Exporter = {
  running: false,
  /* רשימת כל הקבצים: מהדרייב (קישור) או שממתינים בטלפון */
  items() {
    const out = [];
    for (const [table, field] of Object.entries(FILE_FIELDS)) for (const row of Store.all(table)) {
      const key = Receipts.key(table, row.id), id = Receipts.fileIdOf(row[field]);
      if (Receipts.isPending(key)) out.push({ table, row, key, local: true });
      else if (id) out.push({ table, row, id });
    }
    return out;
  },
  async run(onProgress) {
    if (this.running) return; this.running = true;
    const zip = new JSZip(), root = zip.folder(APP.folderName), failed = [];
    try {
      root.file(APP.fileName, XL.build(Store.data.tables));
      const items = this.items(); let done = 0;
      const canDrive = Drive.connected() && navigator.onLine;
      for (const it of items) {
        onProgress && onProgress(done, items.length);
        try {
          let blob;
          if (it.local) { const p = await Receipts.get(it.key); blob = p && p.blob; }
          else if (canDrive) {
            if (!Drive.token()) await Drive.requestToken(true);
            blob = await (await Drive.api(`/files/${it.id}?alt=media`)).blob();
          }
          if (!blob) throw new Error(canDrive ? 'לא נמצא' : 'אין חיבור לדרייב');
          const path = filePath(it.table, it.row).join('/'), name = Receipts.fileName(it.table, it.row, blob.type);
          root.file(`${path}/${name}`, blob);
        } catch (e) { failed.push({ it, err: e.message }); }
        done++;
      }
      onProgress && onProgress(done, items.length, true);
      root.file('קרא אותי.txt', `ייצוא מלא של "הכסף שלי" – ${fmtDate(todayISO())}\n\n` +
        `• ${APP.fileName} – כל הנתונים (אפשר לפתוח באקסל או בגוגל שיטס, ואפשר לייבא חזרה לאפליקציה מההגדרות).\n` +
        `• התיקיות – הקבלות, המסמכים והצילומים, באותו מבנה כמו בדרייב.\n` +
        (failed.length ? `\nלא הורדו ${failed.length} קבצים (למשל קובץ שנמחק מהדרייב):\n${failed.map(f => `- ${FILE_FOLDERS[f.it.table]}: ${f.it.row.name || f.it.row.desc || f.it.row.title || f.it.row.id} (${f.err})`).join('\n')}\n` : ''));
      const out = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = `הכסף שלי - ייצוא ${todayISO()}.zip`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      return { total: items.length, failed: failed.length, size: out.size };
    } finally { this.running = false; }
  },
};

function openExport() {
  const items = Exporter.items(), local = items.filter(i => i.local).length, remote = items.length - local;
  UI.openSheet(`<h2>📦 ייצוא מלא</h2>
    <p>קובץ ZIP אחד עם <b>קובץ האקסל</b> ו<b>כל הקבצים</b> (${items.length}): קבלות, מסמכים, קופונים, צילומי מונים ועוד, באותו מבנה תיקיות כמו בדרייב.</p>
    ${remote && !Drive.connected() ? `<p class="notice">${remote} קבצים נמצאים בדרייב, וצריך חיבור לדרייב כדי להוריד אותם. בלי חיבור יורדו רק האקסל ו-${local} הקבצים שבטלפון.</p>` : ''}
    <div id="exProg" class="small mut"></div>
    <div class="form-actions"><button class="btn primary" id="exGo">הורדה</button><button class="btn ghost" data-close>סגירה</button></div>
    <p class="mut small">כדאי לשמור את הקובץ במקום נוסף (מחשב, דיסק און קי) – גיבוי שלא תלוי בגוגל.</p>`, root => {
    const btn = $('#exGo', root), prog = $('#exProg', root);
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = 'מכין...';
      try {
        const r = await Exporter.run((d, n, fin) => { prog.innerHTML = fin ? 'אורז...' : `מוריד קבצים: ${d} מתוך ${n}`; });
        if (r) prog.innerHTML = `✓ הקובץ ירד (${(r.size / 1048576).toFixed(1)}MB)${r.failed ? ` · ${r.failed} קבצים לא הורדו – הפירוט בקובץ "קרא אותי"` : ''}`;
      } catch (e) { prog.innerHTML = `<span class="neg">הייצוא נכשל: ${esc(e.message)}</span>`; }
      btn.disabled = false; btn.textContent = 'הורדה שוב';
    });
  });
}
actions.exportAll = () => openExport();
