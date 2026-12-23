/* הכסף שלי 2.1 – סגירת קנייה לארכיון והשוואה ל"קו האפס" (רמי לוי אונליין).
   פריטים שנקנו נשמרים עם התאריך, המחיר ששולם ומחיר רמי לוי אונליין באותו יום. */
'use strict';

const Trips = {
  all() { return Store.all('trips').sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.updatedAt).localeCompare(String(a.updatedAt))); },
  items(id) { return Store.all('shopping').filter(r => r.trip === id); },
  /* ההפרש מול אונליין: רק על פריטים שיש להם מחיר אונליין וגם מחיר ששולם.
     חיובי = שילמתי יותר מאונליין (הפסד), שלילי = חסכתי. */
  diff(t) {
    const its = this.items(t.id).filter(r => Number(r.refprice) > 0 && Number(r.price) > 0);
    if (its.length) {
      const paid = sum(its, r => Number(r.price) * (Number(r.qty) || 1)), ref = sum(its, r => Number(r.refprice) * (Number(r.qty) || 1));
      return { paid, ref, d: paid - ref, n: its.length };
    }
    const all = this.items(t.id);
    if (all.length && all.every(r => Number(r.refprice) > 0) && Number(t.paid) > 0) return { paid: Number(t.paid), ref: Number(t.baseline), d: Number(t.paid) - Number(t.baseline), n: all.length };
    return null;
  },
  /* פריטים שהיה עדיף לקנות באונליין (לפי ליחידה) */
  betterOnline(rows) {
    return rows.filter(r => Number(r.refprice) > 0 && Number(r.price) > Number(r.refprice) + 0.005)
      .map(r => ({ name: r.name, save: (Number(r.price) - Number(r.refprice)) * (Number(r.qty) || 1) }))
      .sort((a, b) => b.save - a.save);
  },
  ofMonth(m) { return this.all().filter(t => String(t.date).slice(0, 7) === m); },
};

const _dLabel = d => d == null ? '' : `<span class="${d.d > 0.005 ? 'neg' : 'pos'}">${d.d > 0.005 ? `+${money(d.d, true)} מאונליין` : d.d < -0.005 ? `חסכת ${money(-d.d, true)} מול אונליין` : 'כמו אונליין'}</span>`;

function viewTrips() {
  const ts = Trips.all();
  if (!ts.length) return '';
  const shown = ts.slice(0, State.tripsMore ? 50 : 5);
  return `<section class="card"><h3>🗂️ קניות קודמות</h3>
    <ul class="plain trips">${shown.map(t => {
      const d = Trips.diff(t);
      return `<li><button class="pc-hit" data-trip="${t.id}"><span><b>${fmtDate(t.date)}</b>${t.store ? ` · ${esc(t.store)}` : ''}<br><small class="mut">${Number(t.items) || Trips.items(t.id).length} פריטים${d ? ' · ' + _dLabel(d) : ''}</small></span>
        <span class="r"><b>${Number(t.paid) ? money(Number(t.paid), true) : '—'}</b>${Number(t.baseline) ? `<br><small class="mut">🌐 ${money(Number(t.baseline), true)}</small>` : ''}</span></button></li>`;
    }).join('')}</ul>
    ${ts.length > shown.length ? `<button class="btn ghost sm" data-act="tripsMore">הצג עוד ${ts.length - shown.length}</button>` : ''}</section>`;
}

function openTrip(id) {
  const t = Store.get('trips', id); if (!t) return;
  const its = Trips.items(id), d = Trips.diff(t), better = Trips.betterOnline(its);
  UI.openSheet(`<h3>🧾 קנייה ${fmtDate(t.date)}${t.store ? ` · ${esc(t.store)}` : ''}</h3>
    <div class="stats two in-card"><div class="stat"><span>שולם</span><b>${Number(t.paid) ? money(Number(t.paid), true) : '—'}</b></div>
      <div class="stat"><span>רמי לוי אונליין</span><b>${Number(t.baseline) ? money(Number(t.baseline), true) : '—'}</b>${Number(t.covered) && Number(t.covered) < its.length ? '' : ''}</div></div>
    ${d ? `<p class="small">${_dLabel(d)} <small class="mut">(על ${d.n} פריטים שיש להם מחיר אונליין)</small></p>` : '<p class="small mut">אין מספיק מחירים כדי להשוות לאונליין.</p>'}
    <ul class="plain pc-items">${its.map(r => `<li><span>${esc(r.name)}${Number(r.qty) > 1 ? ` <small>×${r.qty}</small>` : ''}</span>
      <span class="r">${Number(r.price) ? money(Number(r.price) * (Number(r.qty) || 1), true) : '—'}${Number(r.refprice) ? `<br><small class="mut">🌐 ${money(Number(r.refprice) * (Number(r.qty) || 1), true)}</small>` : ''}</span></li>`).join('')}</ul>
    ${better.length ? `<p class="small">🌐 היה עדיף באונליין: ${better.slice(0, 6).map(b => `${esc(b.name)} (${money(b.save, true)})`).join(', ')}</p>` : ''}
    ${t.note ? `<p class="small mut">${esc(t.note)}</p>` : ''}
    <div class="row-btns"><button class="btn ghost sm" id="tripRe">↩️ להחזיר את הפריטים לרשימה</button><button class="btn ghost sm danger" id="tripDel">🗑️ מחיקה</button></div>`, root => {
    $('#tripRe', root).addEventListener('click', () => {
      its.forEach(r => Store.put('shopping', { ...r, trip: '', bought: false }));
      Store.remove('trips', id); UI.closeSheet(); UI.toast('הפריטים חזרו לרשימה'); render();
    });
    $('#tripDel', root).addEventListener('click', () => {
      if (!confirm('למחוק את הקנייה הזו מהארכיון, כולל הפריטים שלה?')) return;
      its.forEach(r => Store.remove('shopping', r.id)); Store.remove('trips', id); UI.closeSheet(); render();
    });
  });
}

/* סגירת הקנייה: הפריטים שסומנו כנקנו עוברים לארכיון עם התאריך */
async function closeTrip() {
  const rows = Store.all('shopping').filter(r => r.bought && !r.trip);
  if (!rows.length) return;
  const refs = {};
  const paintRefs = () => rows.forEach(r => { const el = $(`[data-tref="${r.id}"]`); if (el) el.textContent = refs[r.id] ? `🌐 ${money(refs[r.id], true)}` : ''; });
  const chains = typeof Prices !== 'undefined' && Prices.index ? Object.values(Prices.index.chains) : [];
  UI.openSheet(`<h3>📦 סגירת קנייה</h3>
    <form id="tripForm" class="form">
      <label>תאריך<input type="date" name="date" value="${todayISO()}" required></label>
      <label>כמה שילמת בסך הכל<input name="paid" inputmode="decimal" placeholder="₪"></label>
      <label>איפה קנית<input name="store" list="tripStores" placeholder="למשל: שופרסל דיל באר שבע" autocomplete="off"><datalist id="tripStores">${chains.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <div class="lbl">מחיר ששולם ליחידה (לא חובה, משפר את ההשוואה לאונליין)</div>
      <ul class="plain pc-items">${rows.map(r => `<li><span>${esc(r.name)}${Number(r.qty) > 1 ? ` <small>×${r.qty}</small>` : ''}<br><small class="mut" data-tref="${r.id}"></small></span>
        <input class="w-s" name="p_${r.id}" inputmode="decimal" value="${r.price === '' || r.price == null ? '' : esc(String(r.price))}" placeholder="₪"></li>`).join('')}</ul>
      <label class="row-check"><input type="checkbox" name="asExpense"> לרשום גם כהוצאה (מזון וסופר)</label>
      <label>הערה<input name="note" autocomplete="off"></label>
      <p class="small mut" id="tripRefMsg">${rows.some(r => Prices.codesOf(r).length) ? 'טוען מחירי רמי לוי אונליין…' : 'אין פריטים מקושרים, לכן לא תהיה השוואה לאונליין.'}</p>
      <div class="form-actions"><button class="btn primary" type="submit">שמירה בארכיון</button></div>
    </form>`, root => {
    $('#tripForm', root).addEventListener('submit', e => {
      e.preventDefault();
      const f = e.target, date = normDate(f.date.value) || todayISO(), paid = Number(normNum(f.paid.value)) || 0;
      let baseline = 0, covered = 0;
      const trip = Store.put('trips', { date, paid: paid || '', store: f.store.value.trim(), note: f.note.value.trim(), items: rows.length });
      rows.forEach(r => {
        const pv = f[`p_${r.id}`].value.trim(), price = pv === '' ? '' : Number(normNum(pv)) || '';
        const ref = refs[r.id] || '', q = Number(r.qty) || 1;
        if (ref) { baseline += ref * q; if (price) covered++; }
        Store.put('shopping', { ...r, price, refprice: ref, trip: trip.id });
      });
      const upd = { ...trip, baseline: baseline ? Math.round(baseline * 100) / 100 : '', covered };
      if (f.asExpense.checked && paid) {
        const ex = Store.put('expenses', { date, amount: paid, category: 'מזון וסופר', desc: f.store.value.trim() ? `קנייה ב${f.store.value.trim()}` : 'קנייה בסופר', ref: `trip:${trip.id}` });
        upd.expense = ex.id;
      }
      Store.put('trips', upd);
      UI.closeSheet(); UI.toast('הקנייה נשמרה בארכיון'); render();
    });
  });
  /* מחירי רמי לוי אונליין להיום, למוצרים המקושרים */
  const linked = rows.filter(r => Prices.codesOf(r).length);
  if (!linked.length || !Drive.connected()) return;
  try {
    await Prices.load();
    const msg = $('#tripRefMsg');
    if (!Prices.refStores().length) { if (msg) msg.textContent = 'אין עדיין מחירי רמי לוי אונליין בנתונים (מתעדכן מהמחשב).'; return; }
    const shards = await Prices.shardsFor([...new Set(linked.flatMap(r => Prices.codesOf(r)))]);
    for (const r of linked) {
      const v = Prices.codesOf(r).map(c => Prices.refPrice(shards[c])).filter(x => x != null);
      if (v.length) refs[r.id] = Math.min(...v) / 100;
    }
    paintRefs();
    if (msg) msg.textContent = Object.keys(refs).length ? `נמצא מחיר אונליין ל-${Object.keys(refs).length} מתוך ${rows.length} פריטים.` : 'לא נמצאו מחירי אונליין לפריטים האלה.';
  } catch (e) {
    const msg = $('#tripRefMsg'); if (msg) msg.textContent = 'לא הצלחתי לטעון מחירי אונליין (אפשר לשמור בכל זאת).';
  }
}

Object.assign(actions, {
  closeTrip() { closeTrip(); },
  tripsMore() { State.tripsMore = true; render(); },
});

const _bindExtraTrips = bindExtra;
bindExtra = function (v) {
  _bindExtraTrips(v);
  v.querySelectorAll('[data-trip]').forEach(b => b.addEventListener('click', () => openTrip(b.dataset.trip)));
};

/* בסיכום החודשי: הקניות בסופר מול אונליין */
const _viewSummaryTrips = viewSummary;
viewSummary = function () {
  const html = _viewSummaryTrips();
  const m = State.sumMonth || addMonths(curMonth(), -1);
  const ts = Trips.ofMonth(m);
  if (!ts.length) return html;
  const diffs = ts.map(t => Trips.diff(t)).filter(Boolean);
  const tot = sum(diffs, d => d.d), paid = sum(ts, t => Number(t.paid) || 0);
  const better = {};
  ts.forEach(t => Trips.betterOnline(Trips.items(t.id)).forEach(b => { better[b.name] = (better[b.name] || 0) + b.save; }));
  const top = Object.entries(better).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const sec = `<section class="card"><h3>🛒 קניות בסופר מול רמי לוי אונליין</h3>
    <p class="small">${ts.length} קניות${paid ? `, שולמו ${money(paid)}` : ''}.${diffs.length ? ` ${tot > 0.005 ? `<b class="neg">שילמת ${money(tot, true)} יותר</b> מאשר באונליין` : tot < -0.005 ? `<b class="pos">חסכת ${money(-tot, true)}</b> מול אונליין` : 'יצא כמו באונליין'} <small class="mut">(על הפריטים שיש להם מחיר אונליין)</small>` : ''}</p>
    ${top.length ? `<p class="small">🌐 היה עדיף להזמין באונליין: ${top.map(([n, s]) => `${esc(n)} (${money(s, true)})`).join(', ')}</p>` : ''}</section>`;
  const at = html.indexOf('<section class="card"><h3>🔮');
  return at < 0 ? html + sec : html.slice(0, at) + sec + html.slice(at);
};
