/* הכסף שלי 2.0 – מחשבון מחיר ליחידה (ברירת מחדל: ל-100 גרם), השוואה בין מוצרים והיסטוריית מחירים */
'use strict';

const UNITS = { 'גרם': ['w', 1], 'ק"ג': ['w', 1000], 'מ"ל': ['v', 1], 'ליטר': ['v', 1000], "יח'": ['c', 1] };
const BASIS = { w: [['100', '100 גרם'], ['1000', '1 ק"ג']], v: [['100', '100 מ"ל'], ['1000', '1 ליטר']], c: [['1', 'ליחידה']] };
const Unit = {
  basis() { return localStorage.getItem(K('unitBasis')) || '100'; },
  /* מחיר לבסיס (100 גרם / ק"ג / יחידה) */
  per(price, qty, unit, basis = this.basis()) {
    const u = UNITS[unit]; const p = Number(normNum(price)), q = Number(normNum(qty));
    if (!u || !(p > 0) || !(q > 0)) return null;
    const base = q * u[1], b = u[0] === 'c' ? 1 : Number(basis);
    return { fam: u[0], v: p / base * b, label: (BASIS[u[0]].find(x => x[0] === String(b)) || BASIS[u[0]][0])[1] };
  },
  products() {
    const by = {};
    for (const r of Store.all('prices')) { const k = (r.product || '').trim(); if (!k) continue; (by[k] = by[k] || []).push(r); }
    return Object.entries(by).map(([name, rows]) => {
      rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const per = rows.map(r => ({ r, p: this.per(r.price, r.qty, r.unit) })).filter(x => x.p);
      const fam = per[0] && per[0].p.fam, same = per.filter(x => x.p.fam === fam);
      const min = same.reduce((m, x) => (!m || x.p.v < m.p.v ? x : m), null);
      const avg = same.length ? same.reduce((s, x) => s + x.p.v, 0) / same.length : null;
      return { name, rows, last: per[0], min, avg, fam };
    }).sort((a, b) => (b.rows[0].date || '').localeCompare(a.rows[0].date || ''));
  },
};
const fmtPer = v => v == null ? '—' : '₪' + (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));

/* המחשבון הוא לשונית בתוך "קניות" */
const _viewShoppingUnit = viewShopping;
viewShopping = function () {
  const mode = State.shopMode || 'list';
  return UI.chips('shopMode', [['list', '🛒 רשימת קניות'], ['unit', '⚖️ מחיר ליחידה']], mode, 'seg') + (mode === 'unit' ? viewUnit() : _viewShoppingUnit());
};

function viewUnit() {
  const rows = State.unitRows || (State.unitRows = [{ unit: 'גרם' }, { unit: 'גרם' }]);
  const b = Unit.basis();
  const q = (State.unitQ || '').trim().toLowerCase();
  const prods = Unit.products().filter(p => !q || p.name.toLowerCase().includes(q));
  const row = (r, i) => `<div class="u-row" data-u="${i}">
      <label class="u-nl"><span>שם המוצר ${i + 1} <small>(צריך כדי לשמור)</small></span><input class="u-name" data-f="name" placeholder="למשל: קפה עלית 200 גרם" value="${esc(r.name || '')}" list="uProducts" autocomplete="off"></label>
      <div class="u-in"><label><span>מחיר ₪</span><input data-f="price" inputmode="decimal" value="${esc(r.price || '')}" placeholder="${i === 0 ? '35' : ''}"></label>
        <label><span>כמות</span><input data-f="qty" inputmode="decimal" value="${esc(r.qty || '')}" placeholder="${i === 0 ? '240' : ''}"></label>
        <label><span>יחידה</span><select data-f="unit">${Object.keys(UNITS).map(u => `<option${u === r.unit ? ' selected' : ''}>${u}</option>`).join('')}</select></label></div>
      <div class="u-res"><span class="u-v" id="uv${i}">—</span><span class="u-cmp" id="uc${i}"></span>
        <button type="button" class="btn ghost sm" data-usave="${i}">💾 שמירה</button>${rows.length > 1 ? `<button type="button" class="icon-btn sm" data-urm="${i}" aria-label="הסרה">✕</button>` : ''}</div>
      <div class="u-hist small" id="uh${i}"></div></div>`;
  return `<section class="card"><div class="tx-head"><h3>⚖️ כמה זה עולה באמת?</h3></div>
      ${UI.chips('uBasis', [['100', 'ל-100 גרם / מ"ל'], ['1000', 'לק"ג / ליטר']], b)}
      <datalist id="uProducts">${Unit.products().map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>
      <div id="uRows">${rows.map(row).join('')}</div>
      <div class="row-btns"><button class="btn ghost sm" data-act="uAdd">+ מוצר להשוואה</button><button class="btn ghost sm" data-act="uClear">ניקוי</button></div></section>
    <section class="card"><div class="tx-head"><h3>מחירים ששמרתי</h3></div>
      ${Unit.products().length > 4 ? `<input type="search" id="uSearch" placeholder="🔍 חיפוש מוצר" value="${esc(State.unitQ || '')}">` : ''}
      ${prods.length ? `<ul class="plain u-prods">${prods.map(p => `<li data-uprod="${esc(p.name)}"><span><b>${esc(p.name)}</b><br><small class="mut">${p.rows.length} מחירים · אחרון ${fmtDate(p.rows[0].date)}${p.rows[0].store ? ' ב' + esc(p.rows[0].store) : ''}</small></span>
        <span class="r"><b>${fmtPer(p.last && p.last.p.v)}</b><br><small class="mut">${p.last ? p.last.p.label : ''}${p.min && p.rows.length > 1 ? ` · הכי זול ${fmtPer(p.min.p.v)}` : ''}</small></span></li>`).join('')}</ul>`
      : '<p class="empty small">עוד לא נשמרו מחירים. שמירה של מוצר מאפשרת לדעת בפעם הבאה אם המבצע באמת משתלם.</p>'}</section>`;
}

function bindUnit(v) {
  const box = $('#uRows', v); if (!box) return;
  const rows = State.unitRows;
  const calc = () => {
    const res = rows.map(r => Unit.per(r.price, r.qty, r.unit));
    const fams = res.filter(Boolean).map(x => x.fam), fam = fams[0];
    const comparable = res.filter(x => x && x.fam === fam);
    const best = comparable.length > 1 ? Math.min(...comparable.map(x => x.v)) : null;
    res.forEach((x, i) => {
      $('#uv' + i).innerHTML = x ? `<b>${fmtPer(x.v)}</b> <small>${x.label}</small>` : '<span class="mut">—</span>';
      const c = $('#uc' + i);
      if (!x || best == null || x.fam !== fam) c.innerHTML = x && best != null && x.fam !== fam ? '<small class="mut">יחידה אחרת – לא ניתן להשוות</small>' : '';
      else c.innerHTML = Math.abs(x.v - best) < 1e-9 ? '<span class="badge ok">🏆 הכי משתלם</span>' : `<small class="neg">יקר ב-${Math.round((x.v / best - 1) * 100)}%</small>`;
      /* מול ההיסטוריה */
      const h = $('#uh' + i), name = (rows[i].name || '').trim(), p = name && Unit.products().find(pp => pp.name === name);
      if (h) h.innerHTML = x && p && p.avg && p.fam === x.fam ? (x.v <= p.min.p.v + 1e-9 ? '✨ המחיר הכי נמוך שראית למוצר הזה' : `ממוצע קודם ${fmtPer(p.avg)} · הכי זול שראית ${fmtPer(p.min.p.v)}${p.min.r.store ? ' ב' + esc(p.min.r.store) : ''}`) : '';
    });
  };
  $$('[data-u]', box).forEach(el => {
    const i = Number(el.dataset.u);
    $$('[data-f]', el).forEach(inp => inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', () => {
      rows[i][inp.dataset.f] = inp.value;
      if (inp.dataset.f === 'name') { // מוצר שמור: מילוי יחידה וכמות אחרונות
        const p = Unit.products().find(pp => pp.name === inp.value.trim());
        if (p && !rows[i].qty) { rows[i].qty = p.rows[0].qty; rows[i].unit = p.rows[0].unit; $('[data-f=qty]', el).value = p.rows[0].qty; $('[data-f=unit]', el).value = p.rows[0].unit; }
      }
      calc();
    }));
  });
  $$('[data-usave]', v).forEach(bt => bt.addEventListener('click', () => {
    const r = rows[Number(bt.dataset.usave)];
    if (!Unit.per(r.price, r.qty, r.unit)) return UI.toast('נא למלא מחיר וכמות');
    if (!(r.name || '').trim()) return UI.toast('כדי לשמור צריך שם למוצר');
    const store = window.prompt('באיזו חנות? (לא חובה)', localStorage.getItem(K('lastStore')) || '');
    if (store === null) return;
    if (store.trim()) localStorage.setItem(K('lastStore'), store.trim());
    Store.put('prices', { date: todayISO(), product: r.name.trim(), store: store.trim(), price: normNum(r.price), qty: normNum(r.qty), unit: r.unit });
    UI.toast('נשמר בהיסטוריה'); render();
  }));
  $$('[data-urm]', v).forEach(bt => bt.addEventListener('click', () => { rows.splice(Number(bt.dataset.urm), 1); render(); }));
  const us = $('#uSearch', v);
  if (us) us.addEventListener('input', () => { State.unitQ = us.value; clearTimeout(us._t); us._t = setTimeout(() => { render(); const n = $('#uSearch'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); });
  $$('[data-uprod]', v).forEach(li => li.addEventListener('click', () => openProduct(li.dataset.uprod)));
  calc();
}

function openProduct(name) {
  const p = Unit.products().find(x => x.name === name); if (!p) return;
  UI.openSheet(`<h2>⚖️ ${esc(name)}</h2>
    <ul class="plain u-hist-l">${p.rows.map(r => { const x = Unit.per(r.price, r.qty, r.unit); return `<li data-prow="${r.id}"><span>${fmtDate(r.date)}${r.store ? ' · ' + esc(r.store) : ''}<br><small class="mut">${money(r.price, true)} ל-${r.qty} ${esc(r.unit)}</small></span>
      <b class="${p.min && p.min.r.id === r.id ? 'pos' : ''}">${x ? fmtPer(x.v) : '—'}<br><small class="mut">${x ? x.label : ''}</small></b></li>`; }).join('')}</ul>
    <p class="mut small">לחיצה על שורה לעריכה או מחיקה.</p>
    <div class="form-actions"><button class="btn primary" data-uuse>השוואה במחשבון</button><button class="btn ghost" data-close>סגירה</button></div>`, root => {
    $$('[data-prow]', root).forEach(li => li.addEventListener('click', () => UI.editRow('prices', Store.get('prices', li.dataset.prow), 'מחיר', () => render())));
    $('[data-uuse]', root).addEventListener('click', () => { const r = p.rows[0]; State.unitRows = [{ name, qty: r.qty, unit: r.unit }, { unit: r.unit }]; UI.closeSheet(); render(); });
  });
}

ROW_TITLES.prices = 'מחיר מוצר';
UI.OPTIONS['prices.unit'] = Object.keys(UNITS);
Object.assign(actions, {
  uAdd() { State.unitRows.push({ unit: (State.unitRows[State.unitRows.length - 1] || {}).unit || 'גרם' }); render(); },
  uClear() { State.unitRows = [{ unit: 'גרם' }, { unit: 'גרם' }]; render(); },
});
SEARCH_SPEC.push(['prices', '⚖️ מחירים', r => `${r.product}${r.store ? ' · ' + r.store : ''}`, r => money(r.price, true), ['product', 'store', 'note']]);

const _bindExtraUnit = bindExtra;
bindExtra = function (v) {
  _bindExtraUnit(v);
  bindUnit(v);
  UI.bindChips(v, (n, val) => { if (n === 'uBasis') { localStorage.setItem(K('unitBasis'), val); render(); } if (n === 'shopMode') { State.shopMode = val; render(); } });
};
