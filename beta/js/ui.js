/* הכסף שלי – רכיבי ממשק משותפים */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const UI = {
  toast(msg, ms = 2600) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(this._tt); this._tt = setTimeout(() => { t.hidden = true; }, ms);
  },

  openSheet(html, mount) {
    const w = $('#sheetWrap'); $('#sheetBody').innerHTML = html; w.hidden = false;
    document.body.classList.add('locked');
    requestAnimationFrame(() => w.classList.add('open'));
    if (mount) mount($('#sheetBody'));
    if (!history.state || !history.state.sheet) history.pushState({ sheet: true }, '');
  },
  closeSheet(fromPop) {
    const w = $('#sheetWrap'); if (w.hidden) return;
    w.classList.remove('open'); document.body.classList.remove('locked');
    setTimeout(() => { w.hidden = true; $('#sheetBody').innerHTML = ''; }, 180);
    if (!fromPop && history.state && history.state.sheet) history.back();
  },

  tip(el, html) {
    const t = $('#tip'); t.innerHTML = html; t.hidden = false;
    const r = el.getBoundingClientRect(), tw = t.offsetWidth;
    let x = r.left + r.width / 2 - tw / 2; x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
    t.style.left = x + 'px'; t.style.top = Math.max(8, r.top - t.offsetHeight - 8 + window.scrollY) + 'px';
    clearTimeout(this._tipT); this._tipT = setTimeout(() => { t.hidden = true; }, 3500);
  },
  hideTip() { $('#tip').hidden = true; },

  confirm(msg) { return window.confirm(msg); }, // דיאלוג מערכת – מספיק לאישור מחיקה

  chips(name, options, value, extraCls = '') {
    return `<div class="chips ${extraCls}" data-chips="${name}">${options.map(o => {
      const [val, label] = Array.isArray(o) ? o : [o, o];
      return `<button type="button" class="chip${val === value ? ' on' : ''}" data-val="${esc(val)}">${esc(label)}</button>`; // גם התווית מסוננת – יכולה להגיע מהנתונים
    }).join('')}</div>`;
  },
  bindChips(root, onPick) {
    $$('[data-chips]', root).forEach(g => g.addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return;
      $$('.chip', g).forEach(c => c.classList.toggle('on', c === b));
      onPick && onPick(g.dataset.chips, b.dataset.val);
    }));
  },
  /* בחירה מרובה: צ'יפים שנדלקים/נכבים + תחום חופשי. הערך נשמר כ-"א, ב, ג" */
  multi(name, options, value) {
    const sel = splitList(value), all = [...new Set([...options, ...sel])];
    return `<div class="chips multi" data-multi="${name}">${all.map(o => `<button type="button" class="chip${sel.includes(o) ? ' on' : ''}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>
      <input class="multi-add" data-multi-add="${name}" placeholder="+ תחום אחר (Enter להוספה)">`;
  },
  bindMulti(root) {
    $$('[data-multi]', root).forEach(g => g.addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) b.classList.toggle('on'); }));
    $$('[data-multi-add]', root).forEach(inp => inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return; e.preventDefault();
      const v = inp.value.trim(); if (!v) return;
      const g = $(`[data-multi="${inp.dataset.multiAdd}"]`, root);
      let b = [...$$('.chip', g)].find(c => c.dataset.val === v);
      if (!b) { g.insertAdjacentHTML('beforeend', `<button type="button" class="chip on" data-val="${esc(v)}">${esc(v)}</button>`); } else b.classList.add('on');
      inp.value = '';
    }));
  },
  multiVal(root, name) {
    const vals = [...$$(`[data-multi="${name}"] .chip.on`, root)].map(b => b.dataset.val);
    const inp = $(`[data-multi-add="${name}"]`, root); if (inp && inp.value.trim()) vals.push(inp.value.trim());
    return [...new Set(vals)].join(', ');
  },
  MULTI: {},
  chipVal(root, name) { const b = $(`[data-chips="${name}"] .chip.on`, root); return b ? b.dataset.val : ''; },

  bar(ratio, cls = '') {
    const w = Math.max(0, Math.min(1, ratio || 0)) * 100;
    return `<div class="bar ${cls}"><i style="width:${w}%"></i></div>`;
  },

  /* טופס גנרי לטבלאות נכסים / מסמכים */
  OPTIONS: { 'savings.type': SAVINGS_TYPES, 'insurance.type': INSURANCE_TYPES, 'docs.category': DOC_CATEGORIES,
    'documents.category': DOCUMENT_CATEGORIES, 'coupons.type': COUPON_TYPES, 'goals.kind': GOAL_KINDS, 'shifts.type': SHIFT_TYPES,
    'classes.kind': CLASS_KINDS, 'classes.semester': SEMESTERS, 'classes.day': WEEKDAYS },
  HIDE: { shopping: ['bought', 'codes', 'trip', 'refprice'], coupons: ['used'], goals: ['done'] },
  editRow(table, row, title, after, opts = {}) {
    row = row || {};
    const hide = this.HIDE[table] || [];
    const f = TABLES[table].fields.filter(([k]) => !hide.includes(k));
    let att = null;
    const html = `<h2>${title}</h2><form class="form" id="gform">
      ${f.map(([k, label, type]) => {
        const v = row[k] ?? ''; const opts = this.OPTIONS[`${table}.${k}`];
        const mo = this.MULTI[`${table}.${k}`];
        if (mo) return `<div class="lbl">${label} <small class="mut">(אפשר לבחור כמה)</small></div>${this.multi(k, mo, v)}`;
        if (opts) return `<label>${label}<select name="${k}"><option value=""></option>${opts.map(o => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`;
        if (type === 'bool') return `<label class="row-check"><input type="checkbox" name="${k}"${v ? ' checked' : ''}> ${label}</label>`;
        if (type === 'file') return `<div class="lbl">${label}</div><div class="receipt" data-attach="${k}"></div>`;
        const it = type === 'num' ? 'type="text" inputmode="decimal"' : type === 'date' ? 'type="date"' : type === 'time' ? 'type="time"' : k === 'link' ? 'type="url"' : 'type="text"';
        return `<label>${label}<input ${it} name="${k}" value="${esc(v)}"></label>`;
      }).join('')}
      <div class="form-actions">
        <button class="btn primary" type="submit">שמירה</button>
        ${row.id ? '<button class="btn danger" type="button" data-del>מחיקה</button>' : ''}
        <button class="btn ghost" type="button" data-close>ביטול</button>
      </div></form>`;
    this.openSheet(html, root => {
      const ab = $('[data-attach]', root);
      this.bindMulti(root);
      if (ab) att = attachWidget(ab, { link: row[ab.dataset.attach], key: row.id ? Receipts.key(table, row.id) : null, label: table === 'coupons' ? 'תמונה' : table === 'documents' ? 'סריקה' : table === 'books' ? 'כריכה' : 'קבלה', preset: opts.preset });
      $('#gform', root).addEventListener('submit', e => {
        e.preventDefault();
        const fd = new FormData(e.target), out = { ...row };
        f.forEach(([k, , type]) => { if (type === 'file') return; if (this.MULTI[`${table}.${k}`]) { out[k] = this.multiVal(root, k); return; } out[k] = type === 'bool' ? fd.get(k) === 'on' : (fd.get(k) || '').toString(); });
        if (!out.id) out.id = uid();
        if (att) commitAttach(att, table, out);
        Store.put(table, out); this.closeSheet(); after && after(); this.toast('נשמר');
      });
      const del = $('[data-del]', root);
      if (del) del.addEventListener('click', () => { if (this.confirm('למחוק את הרשומה?')) { Store.remove(table, row.id); Receipts.del(Receipts.key(table, row.id)).catch(() => { }); this.closeSheet(); after && after(); } });
    });
  },
};

/* תרשים עמודות כפול (הכנסות מול הוצאות) – SVG עם טולטיפ בנגיעה */
function barChart(series) {
  const W = 340, H = 170, padB = 22, padT = 10;
  const max = Math.max(1, ...series.flatMap(s => [s.inc, s.exp]));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); return Math.ceil(max / p) * p; })();
  const padL = 48, gw = (W - padL) / series.length, bw = Math.min(16, gw / 3.2);
  const y = v => padT + (H - padB - padT) * (1 - v / nice);
  const grid = [0, 0.5, 1].map(f => `<line x1="${padL - 4}" x2="${W}" y1="${y(nice * f)}" y2="${y(nice * f)}" class="grid"/><text x="2" y="${y(nice * f) - 3}" class="axis" text-anchor="start">${money(nice * f)}</text>`).join('');
  const bars = series.map((s, i) => {
    // RTL: החודש האחרון מימין
    const cx = W - (i + 0.5) * gw;
    const mk = (v, x, cls) => { const h = Math.max(v > 0 ? 2 : 0, (H - padB) - y(v)); return `<path class="${cls}" d="M${x},${H - padB} v${-Math.max(0, h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${Math.max(0, h - 4)} z"/>`; };
    const tip = `<b>${monthLabel(s.m)}</b><br>הכנסות ${money(s.inc)}<br>הוצאות ${money(s.exp)}<br>יתרה ${money(s.inc - s.exp)}`;
    return `<g class="col" data-tip="${esc(tip)}"><rect class="hit" x="${cx - gw / 2}" y="0" width="${gw}" height="${H}"/>
      ${mk(s.inc, cx + 1, 's-inc')}${mk(s.exp, cx - bw - 1, 's-exp')}
      <text x="${cx}" y="${H - 6}" class="axis" text-anchor="middle">${series.length > 7 ? HEB_MONTHS[Number(s.m.slice(5)) - 1].slice(0, 3) + '׳' : monthLabel(s.m, true)}</text></g>`;
  }).join('');
  return `<div class="chart"><div class="legend"><span><i class="k s-inc"></i>הכנסות</span><span><i class="k s-exp"></i>הוצאות</span></div>
    <svg viewBox="0 0 ${W} ${H}" direction="ltr" style="direction:ltr" role="img" aria-label="הכנסות מול הוצאות בחצי השנה האחרונה">${grid}${bars}</svg></div>`;
}
