/* הכסף שלי 2.0 – הבית: כתובות, מונים (חשמל/מים/גז), כספת פרטים, רכב */
'use strict';

/* ================= כתובות ================= */
const Addr = {
  list(all) { return Store.all('addresses').filter(a => all || !a.archived).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he')); },
  name(id) { const a = id && Store.get('addresses', id); return a ? a.name : 'כללי'; },
  /* הכתובת הראשונה נוצרת אוטומטית בפעם הראשונה שצריך אותה */
  ensure() { const l = this.list(); return l.length ? l[0].id : Store.put('addresses', { name: 'הדירה בצפת', kind: 'שכירות' }).id; },
  select(name, value, withGeneral) {
    const l = this.list();
    return `<select name="${name}">${withGeneral ? `<option value=""${!value ? ' selected' : ''}>כללי / אישי</option>` : ''}${l.map(a => `<option value="${a.id}"${a.id === value ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`;
  },
};
SUBS.addresses = { icon: '🏠', title: 'כתובות', view: () => viewAddresses() };
ROW_TITLES.addresses = 'כתובת'; ADD_TITLES.addresses = 'כתובת חדשה';
/* כרטיס כתובת: פרטים, פריטים בכספת ומונים – עם הוספה ישירה */
function openAddress(a) {
  if (!a) return UI.editRow('addresses', { kind: 'שכירות' }, 'כתובת חדשה', render);
  const items = Store.all('vault').filter(x => x.addressId === a.id).sort((p, q) => (p.name || '').localeCompare(q.name || '', 'he'));
  const ms = Store.all('meters').filter(m => m.addressId === a.id && !m.archived);
  UI.openSheet(`<h2>🏠 ${esc(a.name)}</h2>
    <p class="mut">${esc([a.address, a.kind].filter(Boolean).join(' · '))}${a.archived ? ' · בארכיון' : ''}</p>
    <div class="row-btns"><button class="btn ghost sm" data-aedit>✏️ עריכת פרטי הכתובת</button></div>
    <div class="tx-head"><h3>🔐 בכספת</h3><button class="btn primary sm" data-avault>+ פריט</button></div>
    ${items.length ? `<ul class="plain vault-l">${items.map(x => `<li data-avitem="${x.id}"><span><b>${esc(x.name)}</b><br><small class="mut">${esc(x.group || '')}</small></span>${x.value ? `<span class="v-val">${esc(x.value)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="mut small">עוד אין פריטים לכתובת הזו.</p>'}
    <div class="tx-head"><h3>📟 מונים</h3><button class="btn ghost sm" data-ameter>+ הזנה למונה</button></div>
    ${ms.length ? `<ul class="plain small">${ms.map(m => { const e = Meters.entries(m.id)[0]; return `<li><span>${(METER_TYPES[m.type] || {}).icon} ${esc(m.type)}${m.number ? ` · ${esc(m.number)}` : ''}</span><span class="mut">${e ? fmtDate(e.date) : ''}</span></li>`; }).join('')}</ul>` : '<p class="mut small">אין מונים.</p>'}
    <div class="form-actions"><button class="btn ghost" data-close>סגירה</button></div>`, root => {
    $('[data-aedit]', root).addEventListener('click', () => UI.editRow('addresses', Store.get('addresses', a.id), 'עריכת כתובת', render));
    $('[data-avault]', root).addEventListener('click', () => openVault(null, null, { addressId: a.id, group: 'דירה' }));
    $$('[data-avitem]', root).forEach(li => li.addEventListener('click', () => openVault(Store.get('vault', li.dataset.avitem))));
    $('[data-ameter]', root).addEventListener('click', () => openReading(null, null, null, { addr: a.id }));
  });
}
ROW_EDITORS.addresses = row => openAddress(row);
UI.OPTIONS['addresses.kind'] = ADDRESS_KINDS;
function viewAddresses() {
  const l = Addr.list(true);
  return `<section class="card"><div class="tx-head"><h3>הבתים שלי</h3><button class="btn primary sm" data-add="addresses">+ כתובת</button></div>
    ${l.length ? `<ul class="plain clickable">${l.map(a => { const m = Store.all('meters').filter(x => x.addressId === a.id).length, v = Store.all('vault').filter(x => x.addressId === a.id).length;
      return `<li data-row="addresses:${a.id}" class="${a.archived ? 'mut' : ''}"><span><b>${esc(a.name)}</b>${a.archived ? ' <span class="badge">בארכיון</span>' : ''}<br><small class="mut">${esc(a.address || a.kind || '')}</small></span><small class="mut">${m} מונים · ${v} פריטים בכספת</small></li>`; }).join('')}</ul>`
      : '<p class="empty small">עוד אין כתובות. הכתובת הראשונה ("הדירה בצפת") תיווצר אוטומטית כשתוסיף מונה או פריט לכספת.</p>'}
    <p class="mut small">כתובת שעזבת אפשר לסמן "בארכיון": ההיסטוריה שלה נשמרת, והיא לא תופיע ברשימות.</p></section>`;
}

/* ================= מונים ================= */
const Meters = {
  active() { return Store.all('meters').filter(m => !m.archived && !(m.addressId && Store.get('addresses', m.addressId) && Store.get('addresses', m.addressId).archived)); },
  label(m) { return `${(METER_TYPES[m.type] || {}).icon || '📟'} ${m.type}${Addr.list().length > 1 ? ' · ' + Addr.name(m.addressId) : ''}`; },
  /* קריאות מונה (המספר המצטבר) – אחת לכל תאריך */
  readings(id) { return Store.all('readings').filter(r => r.meterId === id && r.kind !== 'צריכה' && r.date && r.value !== '').sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || '').localeCompare(b.updatedAt || '')); },
  /* צריכה שהוזנה ישירות (לפי חודש / חשבון) */
  usage(id) { return Store.all('readings').filter(r => r.meterId === id && r.kind === 'צריכה' && r.date && r.value !== '').sort((a, b) => a.date.localeCompare(b.date)); },
  entries(id) { return Store.all('readings').filter(r => r.meterId === id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || '')); },
  userTariffs() { try { return JSON.parse(Settings.get('tariffs_user') || '[]') || []; } catch (e) { return []; } },
  tariff(type, date) {
    const list = [...(TARIFFS[type] || []), ...this.userTariffs().filter(t => t.type === type)].sort((a, b) => a.from.localeCompare(b.from));
    let cur = list[0] || null; for (const t of list) if (t.from <= date) cur = t;
    return cur;
  },
  /* עלות משוערת לתקופה (כולל מע"מ) */
  cost(m, cons, days, date) {
    const t = this.tariff(m.type, date); if (!t || !(cons >= 0)) return null;
    const months = days / 30.4375;
    if (m.type === 'חשמל') return cons * t.rate * (1 - (Number(m.discount) || 0) / 100) + (Number(Settings.get('el_fixed')) || 0) * months;
    if (m.type === 'מים') {
      const allot = Math.max(WATER_ALLOT.perPerson * (Number(m.people) || 1), WATER_ALLOT.minPerHome) * months;
      return Math.min(cons, allot) * t.low + Math.max(0, cons - allot) * t.high;
    }
    return t.rate != null ? cons * t.rate : null;
  },
  periods(m) {
    const out = [], mk = (from, to, cons, src, incl) => { const days = Math.max(1, Math.round((new Date(to) - new Date(from)) / 864e5) + (incl ? 1 : 0)); /* בצריכה לפי חשבון – כולל יום הסיום */ out.push({ from, to, days, cons, perDay: cons / days, cost: this.cost(m, cons, days, addDays(from, Math.floor(days / 2))), src }); };
    // מקריאות: בין כל שתי קריאות בתאריכים שונים (אם יש כמה באותו יום – האחרונה)
    const byDate = {}; for (const r of this.readings(m.id)) byDate[r.date] = r;
    const rs = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < rs.length; i++) { const cons = Number(rs[i].value) - Number(rs[i - 1].value); if (cons >= 0) mk(rs[i - 1].date, rs[i].date, cons, 'reading'); }
    // מצריכה שהוזנה ישירות
    for (const u of this.usage(m.id)) if (u.fromDate && u.fromDate < u.date) mk(u.fromDate, u.date, Number(u.value) || 0, 'usage', true);
    return out.sort((a, b) => a.to.localeCompare(b.to));
  },
  /* צריכה יומית ממוצעת לאחרונה: תקופות מ-90 הימים האחרונים, לפחות שבוע בסך הכול */
  recent(m) {
    const per = this.periods(m).filter(p => p.to >= addDays(todayISO(), -90)); const days = sum(per, p => p.days);
    if (days < 7) return null; const cons = sum(per, p => p.cons); return { perDay: cons / days, days };
  },
  /* צריכה חריגה: התקופה האחרונה גבוהה ב-40% מהחציון של עד 3 התקופות שלפניה */
  abnormal(m) {
    const p = this.periods(m).filter(x => x.days >= 7); if (p.length < 3) return null;
    const last = p[p.length - 1], prev = p.slice(-4, -1).map(x => x.perDay).sort((a, b) => a - b), med = prev[Math.floor(prev.length / 2)];
    return med > 0 && last.perDay > med * 1.4 ? { pct: Math.round((last.perDay / med - 1) * 100), last } : null;
  },
  due(m) { const rs = this.entries(m.id); if (!rs.length) return false; return -daysUntil(rs[0].date) >= 35; },
};
const unitOf = m => (METER_TYPES[m.type] || {}).unit || '';
const fmtQ = v => v >= 100 ? Math.round(v).toLocaleString('he-IL') : v >= 1 ? (Math.round(v * 10) / 10).toLocaleString('he-IL') : (Math.round(v * 100) / 100).toLocaleString('he-IL');
/* צריכה יומית: במים – בליטרים (150 ליטר ליום מובן יותר מ-0.15 קוב) */
const dayUnit = m => m.type === 'מים' ? 'ליטר' : unitOf(m);
const dayVal = (m, v) => m.type === 'מים' ? v * 1000 : v;

SUBS.meters = { icon: '📟', title: 'מונים', view: () => viewMeters() };
HUB_BADGES.meters = () => { const a = Meters.active(); if (a.some(m => Meters.abnormal(m))) return '⚠'; if (a.some(m => Meters.due(m))) return 'לקרוא'; return ''; };

function meterChart(m, periods) {
  const ser = periods.slice(-12).reverse().map(p => ({ ...p, dv: dayVal(m, p.perDay) })); if (ser.length < 2) return ''; // הכי חדשה מימין
  const W = 340, H = 150, padB = 22, padT = 16, padL = 40;
  const max = Math.max(...ser.map(p => p.dv)) || 1;
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const n = Math.ceil(max / p * 2) / 2 * p; return n || 1; })();
  const y = v => padT + (H - padB - padT) * (1 - v / nice), gw = (W - padL) / ser.length, bw = Math.min(22, gw * 0.6);
  const grid = [0, 0.5, 1].map(f => `<line x1="${padL - 4}" x2="${W}" y1="${y(nice * f)}" y2="${y(nice * f)}" class="grid"/><text x="2" y="${y(nice * f) - 3}" class="axis" text-anchor="start">${fmtQ(nice * f)}</text>`).join('');
  const bars = ser.map((p, i) => {
    const cx = W - (i + 0.5) * gw, x = cx - bw / 2, top = y(p.dv), hgt = Math.max(2, H - padB - top), r = Math.min(4, hgt, bw / 2);
    const tip = `<b>${fmtDate(p.from)} – ${fmtDate(p.to)}</b><br>${fmtQ(p.cons)} ${unitOf(m)} ב-${p.days} ימים<br>${fmtQ(p.dv)} ${dayUnit(m)} ליום${p.cost != null ? `<br>עלות משוערת ${money(p.cost)}` : ''}`;
    const d = `M${x},${H - padB} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${H - padB} Z`;
    const mLabel = HEB_MONTHS[Number(p.to.slice(5, 7)) - 1].slice(0, 3) + '׳';
    return `<g class="col" data-tip="${esc(tip)}"><rect class="hit" x="${cx - gw / 2}" y="0" width="${gw}" height="${H}"/><path class="s-inc" d="${d}"/>
      ${i === 0 ? `<text x="${cx}" y="${top - 4}" class="axis val" text-anchor="middle">${fmtQ(p.dv)}</text>` : ''}
      <text x="${cx}" y="${H - 6}" class="axis" text-anchor="middle">${mLabel}</text></g>`;
  }).join('');
  return `<div class="chart"><div class="legend"><span class="mut small">${dayUnit(m)} ליום, לפי תקופה (מימין: האחרונה)</span></div>
    <svg viewBox="0 0 ${W} ${H}" direction="ltr" style="direction:ltr" role="img" aria-label="צריכה יומית ממוצעת לפי תקופה">${grid}${bars}</svg></div>`;
}

function viewMeters() {
  const addrs = Addr.list(), af = State.mAddr && addrs.some(a => a.id === State.mAddr) ? State.mAddr : '';
  const ms = Meters.active().filter(m => !af || m.addressId === af);
  const card = m => {
    const rs = Meters.readings(m.id), last = rs[rs.length - 1], per = Meters.periods(m), lp = per[per.length - 1], ab = Meters.abnormal(m), all = Meters.entries(m.id);
    const rc = Meters.recent(m), est = rc ? { cons: rc.perDay * 30.4375, cost: Meters.cost(m, rc.perDay * 30.4375, 30.4375, todayISO()) } : null;
    const entryLi = r => `<li data-rdedit="${r.id}"><span>${r.kind === 'צריכה' ? `🧾 צריכה ${fmtDate(r.fromDate)}–${fmtDate(r.date)}` : `📟 קריאה ${fmtDate(r.date)}`}${r.photo ? ' 📷' : ''}${r.note ? ` <small class="mut">${esc(r.note)}</small>` : ''}</span><b>${fmtQ(Number(r.value))}${r.kind === 'צריכה' ? ' ' + unitOf(m) : ''}</b></li>`;
    return `<section class="card meter"><div class="tx-head"><h3>${esc(Meters.label(m))}</h3><button class="btn primary sm" data-reading="${m.id}">+ קריאה</button></div>
      ${m.number ? `<p class="mut small">מונה מס׳ <button class="link" data-copyval="${esc(m.number)}">${esc(m.number)}</button> · <button class="link" data-meteredit="${m.id}">עריכה</button></p>` : `<p class="mut small"><button class="link" data-meteredit="${m.id}">עריכת המונה</button></p>`}
      ${ab ? `<div class="notice warn">⚠ הצריכה בתקופה האחרונה גבוהה ב-${ab.pct}% מהרגיל. כדאי לבדוק${m.type === 'מים' ? ' אם יש דליפה' : ' מה נשאר דולק'}.</div>` : ''}
      ${all.length ? `<div class="stats two in-card">
        ${last ? `<div class="stat"><span>קריאה אחרונה</span><b>${fmtQ(Number(last.value))}</b><small class="mut">${fmtDate(last.date)}${Meters.due(m) ? ' · ⏰ הגיע הזמן לקרוא' : ''}</small></div>` : ''}
        ${lp ? `<div class="stat"><span>תקופה אחרונה</span><b>${fmtQ(lp.cons)} ${unitOf(m)}</b><small class="mut">${lp.days} ימים${lp.cost != null ? ' · ~' + money(lp.cost) : ''}</small></div>` : '<div class="stat"><span>תקופה אחרונה</span><b>—</b><small class="mut">צריך עוד קריאה</small></div>'}
        ${est ? `<div class="stat"><span>ממוצע ליום</span><b>${fmtQ(dayVal(m, rc.perDay))} ${dayUnit(m)}</b></div><div class="stat"><span>צפי לחודש</span><b>${est.cost != null ? '~' + money(est.cost) : fmtQ(est.cons) + ' ' + unitOf(m)}</b><small class="mut">${fmtQ(est.cons)} ${unitOf(m)}</small></div>` : ''}
      </div>
      ${!est && per.length ? '<p class="mut small">לצפי חודשי צריך לפחות שבוע בין קריאות.</p>' : ''}
      <ul class="plain clickable small m-last">${all.slice(0, 3).map(entryLi).join('')}</ul>`
      : '<p class="empty small">עוד אין נתונים. אפשר להזין את המספר שעל המונה עכשיו, או כמה צרכת בחודש מסוים (למשל מהחשבון).</p>'}
      ${meterChart(m, per)}
      ${all.length > 3 ? `<button class="link" data-mhist="${m.id}">${State.mHist === m.id ? 'הסתרה' : `הצגת הכל (${all.length})`}</button>
        ${State.mHist === m.id ? `<ul class="plain clickable small">${all.slice(3).map(entryLi).join('')}</ul>` : ''}` : ''}</section>`;
  };
  const tEl = Meters.tariff('חשמל', todayISO()), tW = Meters.tariff('מים', todayISO()), tWn = Meters.tariff('מים', '2099-01-01'), tEn = Meters.tariff('חשמל', '2099-01-01');
  return `${addrs.length > 1 ? UI.chips('mAddr', [['', 'הכל'], ...addrs.map(a => [a.id, a.name])], af, 'scroll') : ''}
    ${ms.length ? ms.map(card).join('') : `<section class="card"><p>כאן עוקבים אחרי צריכת החשמל והמים לאורך זמן: מזינים את המספר שעל המונה, ומקבלים צריכה, עלות משוערת והתראה על צריכה חריגה.</p></section>`}
    <div class="row-btns"><button class="btn ghost sm" data-act="meterNew">+ מונה חדש</button></div>
    <section class="card"><h3>תעריפים (כולל מע"מ)</h3>
      <ul class="plain small">
        <li><span>💡 חשמל</span><span>${tEl ? `₪${tEl.rate} לקוט"ש` : '—'}${tEn && tEn !== tEl ? ` · מ-${fmtDate(tEn.from)}: ₪${tEn.rate}` : ''}</span></li>
        <li><span>💡 תשלום קבוע לחודש</span><span>₪${Settings.get('el_fixed')}</span></li>
        <li><span>💧 מים</span><span>${tW ? `₪${tW.low} / ₪${tW.high} לקוב` : '—'}${tWn && tWn !== tW ? ` · מ-${fmtDate(tWn.from)}: ₪${tWn.low} / ₪${tWn.high}` : ''}</span></li></ul>
      <p class="mut small">במים: ${WATER_ALLOT.perPerson} קוב לנפש בחודש (ולפחות ${WATER_ALLOT.minPerHome} לדירה) בתעריף הנמוך, והשאר בגבוה. העלות היא הערכה, והחשבון האמיתי קובע.</p>
      <button class="btn ghost sm" data-act="tariffEdit">עדכון תעריף</button></section>`;
}

function openMeter(m) {
  const isNew = !m; m = m || { type: 'חשמל', people: 1, discount: 0, addressId: Addr.list()[0] ? Addr.list()[0].id : '' };
  UI.openSheet(`<h2>${isNew ? 'מונה חדש' : 'עריכת מונה'}</h2><form class="form" id="mForm">
    <div class="lbl">סוג</div>${UI.chips('mType', Object.keys(METER_TYPES).map(t => [t, METER_TYPES[t].icon + ' ' + t]), m.type)}
    ${Addr.list().length ? `<label>כתובת${Addr.select('addressId', m.addressId)}</label>` : '<p class="mut small">המונה יישמר תחת "הדירה בצפת" (אפשר לשנות שם בעמוד הכתובות).</p>'}
    <label>מספר מונה (לא חובה)<input name="number" value="${esc(m.number || '')}" inputmode="numeric"></label>
    <label class="m-water">כמה נפשות רשומות בחשבון המים?<input name="people" inputmode="numeric" value="${esc(m.people || 1)}"></label>
    <label class="m-el">הנחה מספק חשמל פרטי (%)<input name="discount" inputmode="decimal" value="${esc(m.discount || 0)}"></label>
    <label>הערה<input name="note" value="${esc(m.note || '')}"></label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button>${isNew ? '' : '<button class="btn danger" type="button" data-del>מחיקה</button>'}<button class="btn ghost" type="button" data-close>ביטול</button></div></form>`, root => {
    const f = $('#mForm', root);
    const vis = t => { $('.m-water', root).hidden = t !== 'מים'; $('.m-el', root).hidden = t !== 'חשמל'; };
    UI.bindChips(root, (n, v) => { if (n === 'mType') vis(v); }); vis(m.type);
    f.addEventListener('submit', e => {
      e.preventDefault();
      const out = { ...m, type: UI.chipVal(root, 'mType') || 'חשמל', addressId: f.addressId ? f.addressId.value : Addr.ensure(), number: f.number.value.trim(), people: normNum(f.people.value) || 1, discount: normNum(f.discount.value) || 0, note: f.note.value.trim() };
      const saved = Store.put('meters', out); UI.closeSheet(); render();
      if (isNew) setTimeout(() => openReading(saved.id), 250);
    });
    const del = $('[data-del]', root);
    if (del) del.addEventListener('click', () => { if (UI.confirm('למחוק את המונה ואת כל הקריאות שלו?')) { Meters.entries(m.id).forEach(r => Store.remove('readings', r.id)); Store.remove('meters', m.id); UI.closeSheet(); render(); } });
  });
}

/* הזנה למונה: כתובת (ברירת מחדל + אפשר לשנות) ← סוג ← מספר מונה (מתמלא לבד, אפשר לערוך) ← המספר שעל המונה / צריכה בתקופה.
   אם אין עדיין מונה כזה בכתובת – הוא נוצר בשמירה */
function openReading(meterId, row, preset, opts = {}) {
  const m0 = (row && Store.get('meters', row.meterId)) || (meterId && Store.get('meters', meterId)) || null;
  const lastAddr = localStorage.getItem(K('lastAddr'));
  const st = {
    mode: row && row.kind === 'צריכה' ? 'usage' : 'reading',
    addr: m0 ? m0.addressId : opts.addr ? opts.addr : (Addr.list().some(a => a.id === lastAddr) ? lastAddr : (Addr.list()[0] || {}).id || ''),
    type: m0 ? m0.type : (localStorage.getItem(K('lastMType')) || 'חשמל'),
  };
  const r = row || { date: todayISO() };
  const pm = addMonths(curMonth(), -1);
  let att = null;
  const meterFor = (addr, type) => Store.all('meters').find(m => !m.archived && m.addressId === addr && m.type === type) || null;
  const html = () => {
    const addrs = Addr.list(), m = meterFor(st.addr, st.type);
    return `<h2>${row ? 'עריכה' : '📟 הזנה למונה'}</h2>
    ${row ? '' : UI.chips('rMode', [['reading', '📟 המספר שעל המונה'], ['usage', '🧾 כמה צרכתי בתקופה']], st.mode, 'seg')}
    <form class="form" id="rForm">
      <div class="lbl">כתובת</div>
      ${UI.chips('rAddr', [...addrs.map(a => [a.id, a.name]), ...(addrs.length ? [] : [['', 'הדירה בצפת']]), ['__new', '+ כתובת אחרת']], st.addr, 'scroll')}
      <div class="lbl">סוג</div>${UI.chips('rType', Object.keys(METER_TYPES).map(t => [t, METER_TYPES[t].icon + ' ' + t]), st.type)}
      <label>מספר המונה ${m ? '' : '<small class="mut">(מונה חדש – יישמר בכתובת הזו)</small>'}<input name="number" inputmode="numeric" value="${esc(m ? m.number || '' : '')}" placeholder="לא חובה – מופיע על המונה / בחשבון"></label>
      ${st.type === 'מים' ? `<label>כמה נפשות רשומות בחשבון המים?<input name="people" inputmode="numeric" value="${esc(m ? m.people || 1 : 1)}"></label>` : ''}
      ${st.mode === 'reading' ? `
        <label>מה כתוב על המונה עכשיו?<input class="amount" name="value" inputmode="decimal" placeholder="המספר שעל המונה" value="${esc(row && row.kind !== 'צריכה' ? row.value ?? '' : '')}" required></label>
        <p class="small mut" id="rPrev"></p>
        <label>מתי נקרא המונה?<input type="date" name="date" value="${esc(r.date)}"></label>
        <div class="lbl">צילום המונה (לא חובה)</div><div class="receipt" id="rPhoto"></div>`
      : `
        <p class="mut small">למשל מתוך החשבון: כמה צרכת בתקופה.</p>
        ${row ? '' : UI.chips('rMonth', [[pm, monthLabel(pm)], [curMonth(), monthLabel(curMonth())], ['custom', 'תקופה אחרת']], pm)}
        <div class="bud-grid"><label><span>מתאריך</span><input type="date" name="fromDate" value="${esc(r.fromDate || pm + '-01')}"></label>
          <label><span>עד תאריך</span><input type="date" name="toDate" value="${esc(row && row.kind === 'צריכה' ? row.date : addDays(addMonths(pm, 1) + '-01', -1))}"></label></div>
        <label>כמה ${unitOf({ type: st.type })}?<input class="amount" name="value" inputmode="decimal" placeholder="כמות" value="${esc(row && row.kind === 'צריכה' ? row.value ?? '' : '')}" required></label>`}
      <label>הערה<input name="note" value="${esc(r.note || '')}"></label>
      <div class="form-actions"><button class="btn primary" type="submit">שמירה</button>${row ? '<button class="btn danger" type="button" data-del>מחיקה</button>' : ''}<button class="btn ghost" type="button" data-close>ביטול</button></div></form>`;
  };
  const prevOf = (mid, date) => { const rs = Meters.readings(mid).filter(x => x.id !== r.id && x.date < (date || todayISO())); return rs[rs.length - 1]; };
  const keepInputs = root => { const f = $('#rForm', root); if (!f) return; ['value', 'date', 'note', 'number'].forEach(k => { if (f[k]) r['_' + k] = f[k].value; }); };
  const restore = f => { ['value', 'date', 'note'].forEach(k => { if (f[k] && r['_' + k] != null && r['_' + k] !== '') f[k].value = r['_' + k]; }); };
  const mount = root => {
    const f = $('#rForm', root); restore(f);
    if (st.mode === 'reading') att = attachWidget($('#rPhoto', root), { link: r.photo, key: r.id ? Receipts.key('readings', r.id) : null, label: 'מונה', preset: att ? null : preset });
    const info = () => { const el = $('#rPrev', root); if (!el) return; const m = meterFor(st.addr, st.type), p = m && prevOf(m.id, f.date.value); el.innerHTML = p ? `הקריאה הקודמת: <b>${fmtQ(Number(p.value))}</b> (${fmtDate(p.date)})` : 'זו הקריאה הראשונה של המונה הזה'; };
    const redraw = () => { keepInputs(root); $('#sheetBody').innerHTML = html(); mount($('#sheetBody')); };
    UI.bindChips(root, (n, v) => {
      if (n === 'rMode') { st.mode = v; redraw(); }
      if (n === 'rType') { st.type = v; redraw(); }
      if (n === 'rAddr') {
        if (v === '__new') { const name = window.prompt('שם הכתובת (למשל: בית ההורים)'); if (name && name.trim()) st.addr = Store.put('addresses', { name: name.trim(), kind: 'אחר' }).id; redraw(); return; }
        st.addr = v; redraw();
      }
      if (n === 'rMonth' && v !== 'custom') { f.fromDate.value = v + '-01'; f.toDate.value = addDays(addMonths(v, 1) + '-01', -1); }
    });
    if (f.date) f.date.addEventListener('change', info);
    info(); if (!row) setTimeout(() => f.value.focus(), 120);
    f.addEventListener('submit', e => {
      e.preventDefault();
      const v = normNum(f.value.value); if (v === '') return UI.toast('נא להזין מספר');
      // הכתובת והמונה (נוצרים אם צריך)
      const addressId = st.addr || Addr.ensure();
      let m = meterFor(addressId, st.type);
      const number = f.number.value.trim(), people = f.people ? normNum(f.people.value) || 1 : undefined;
      if (!m) m = Store.put('meters', { addressId, type: st.type, number, people: people || 1, discount: 0 });
      else if (number !== (m.number || '') || (people && people !== m.people)) m = Store.put('meters', { ...m, number, ...(people ? { people } : {}) });
      localStorage.setItem(K('lastAddr'), addressId); localStorage.setItem(K('lastMType'), st.type);
      let out;
      if (st.mode === 'reading') {
        const date = f.date.value || todayISO(), p = prevOf(m.id, date);
        if (p && v < Number(p.value) && !UI.confirm(`המספר קטן מהקריאה הקודמת (${p.value}). המונה הוחלף? לשמור בכל זאת?`)) return;
        const same = !row && Meters.readings(m.id).find(x => x.date === date);
        if (same && !UI.confirm(`כבר יש קריאה מ-${fmtDate(date)} (${fmtQ(Number(same.value))}). לעדכן אותה ל-${fmtQ(v)}?`)) return;
        out = { ...(same || r), meterId: m.id, kind: '', fromDate: '', value: v, date, note: f.note.value.trim() || (same ? same.note : '') };
      } else {
        const from = f.fromDate.value, to = f.toDate.value;
        if (!from || !to || from >= to) return UI.toast('נא לבחור תקופה תקינה');
        const same = !row && Meters.usage(m.id).find(x => x.fromDate === from && x.date === to);
        out = { ...(same || r), meterId: m.id, kind: 'צריכה', fromDate: from, date: to, value: v, photo: '', note: f.note.value.trim() };
      }
      Object.keys(out).filter(k => k.startsWith('_')).forEach(k => delete out[k]);
      if (!out.id) out.id = uid();
      if (st.mode === 'reading') commitAttach(att, 'readings', out);
      Store.put('readings', out); UI.closeSheet();
      const lp = Meters.periods(m).filter(x => x.to === out.date).pop();
      UI.toast(lp ? `${fmtQ(lp.cons)} ${unitOf(m)} ב-${lp.days} ימים${lp.cost != null ? ' · ~' + money(lp.cost) : ''}` : 'נשמר'); render();
    });
    const del = $('[data-del]', root);
    if (del) del.addEventListener('click', () => { if (UI.confirm('למחוק?')) { Store.remove('readings', r.id); Receipts.del(Receipts.key('readings', r.id)).catch(() => { }); UI.closeSheet(); render(); } });
  };
  UI.openSheet(html(), mount);
}

function openTariff() {
  UI.openSheet(`<h2>עדכון תעריף</h2><form class="form" id="tForm">
    <p class="mut small">כשהתעריף משתנה (בדרך כלל בינואר וביולי), מוסיפים כאן את החדש עם התאריך שממנו הוא בתוקף. תקופות קודמות ימשיכו להיות מחושבות לפי התעריף הישן.</p>
    <div class="lbl">סוג</div>${UI.chips('tType', [['חשמל', '💡 חשמל'], ['מים', '💧 מים'], ['גז', '🔥 גז']], 'חשמל')}
    <label>בתוקף מ-<input type="date" name="from" value="${todayISO()}"></label>
    <label class="t-one">מחיר ליחידה כולל מע"מ (₪)<input name="rate" inputmode="decimal"></label>
    <div class="bud-grid t-w" hidden><label><span>תעריף נמוך ₪</span><input name="low" inputmode="decimal"></label><label><span>תעריף גבוה ₪</span><input name="high" inputmode="decimal"></label></div>
    <label class="t-el">תשלום קבוע חודשי בחשמל (₪)<input name="fixed" inputmode="decimal" value="${Settings.get('el_fixed')}"></label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>
    ${Meters.userTariffs().length ? `<h3>תעריפים שהוספת</h3><ul class="plain small">${Meters.userTariffs().map((t, i) => `<li><span>${t.type} מ-${fmtDate(t.from)}: ${t.rate != null ? '₪' + t.rate : `₪${t.low} / ₪${t.high}`}</span><button class="icon-btn sm" data-trm="${i}" aria-label="מחיקה">✕</button></li>`).join('')}</ul>` : ''}`, root => {
    const f = $('#tForm', root);
    const vis = t => { $('.t-one', root).hidden = t === 'מים'; $('.t-w', root).hidden = t !== 'מים'; $('.t-el', root).hidden = t !== 'חשמל'; };
    UI.bindChips(root, (n, v) => { if (n === 'tType') vis(v); }); vis('חשמל');
    f.addEventListener('submit', e => {
      e.preventDefault();
      const type = UI.chipVal(root, 'tType'), list = Meters.userTariffs();
      const t = type === 'מים' ? { type, from: f.from.value, low: Number(normNum(f.low.value)), high: Number(normNum(f.high.value)) } : { type, from: f.from.value, rate: Number(normNum(f.rate.value)) };
      if (type === 'חשמל' && f.fixed.value !== '') Settings.set('el_fixed', normNum(f.fixed.value));
      const ok = type === 'מים' ? t.low > 0 && t.high > 0 : t.rate > 0;
      if (ok) { list.push(t); Settings.set('tariffs_user', JSON.stringify(list)); }
      else if (type !== 'חשמל') return UI.toast('נא למלא את התעריף');
      UI.closeSheet(); UI.toast('התעריף עודכן'); render();
    });
    $$('[data-trm]', root).forEach(b => b.addEventListener('click', () => { const l = Meters.userTariffs(); l.splice(Number(b.dataset.trm), 1); Settings.set('tariffs_user', JSON.stringify(l)); UI.closeSheet(); render(); }));
  });
}

/* ================= כספת פרטים ================= */
SUBS.vault = { icon: '🔐', title: 'כספת פרטים', view: () => viewVault() };
HUB_BADGES.vault = () => Store.all('vault').length || '';
function viewVault() {
  const addrs = Addr.list(), af = State.vAddr ?? 'all', q = (State.vQ || '').trim().toLowerCase();
  let items = Store.all('vault');
  if (af !== 'all') items = items.filter(x => (x.addressId || '') === af);
  if (q) items = items.filter(x => `${x.name} ${x.value} ${x.note} ${x.group}`.toLowerCase().includes(q));
  const groups = [...VAULT_GROUPS, ...new Set(items.map(x => x.group).filter(g => g && !VAULT_GROUPS.includes(g)))];
  const sec = g => { const l = items.filter(x => (x.group || 'כללי') === g).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he')); if (!l.length) return '';
    return `<h4 class="v-h">${esc(g)}</h4><ul class="plain vault-l">${l.map(x => `<li><span data-vedit="${x.id}"><b>${esc(x.name)}</b>${af === 'all' && addrs.length > 1 && x.addressId ? ` <small class="badge">${esc(Addr.name(x.addressId))}</small>` : ''}${x.note ? `<br><small class="mut">${esc(x.note)}</small>` : ''}</span>
      ${x.value ? `<button class="v-val" data-copyval="${esc(x.value)}" title="העתקה">${esc(x.value)} <span>⧉</span></button>` : ''}${safeUrl(x.photo) ? `<a class="icon-btn sm" href="${esc(safeUrl(x.photo))}" target="_blank" rel="noopener noreferrer" aria-label="צילום">📷</a>` : Receipts.isPending(Receipts.key('vault', x.id)) ? '<span class="mut small">📷⟳</span>' : ''}</li>`).join('')}</ul>`; };
  return `<form class="card add-line" id="vSearch"><input name="q" type="search" placeholder="🔍 חיפוש: מספר מונה, דגם, מידה..." value="${esc(State.vQ || '')}"></form>
    ${addrs.length > 1 || Store.all('vault').some(x => !x.addressId) && addrs.length ? UI.chips('vAddr', [['all', 'הכל'], ...addrs.map(a => [a.id, a.name]), ['', 'כללי / אישי']], af, 'scroll') : ''}
    <section class="card"><div class="tx-head"><h3>🔐 הפרטים שלי</h3><button class="btn primary sm" data-add="vault">+ פריט</button></div>
      ${items.length ? groups.map(sec).join('') : `<p class="empty small">${q ? 'לא נמצא.' : 'מקום למספרי מונים, מספר נכס בארנונה, דגמים של מכשירים, מידות ואנשי קשר לבית. הכי נוח: לצלם את מדבקת הדגם.'}</p>`}
      <p class="mut small">⚠️ לא לשמור כאן סיסמאות וקודים – הקובץ בדרייב לא מוצפן.</p></section>`;
}
function openVault(x, preset, defaults) {
  const isNew = !x || !x.id; x = (x && x.id) ? x : { ...(defaults || {}), ...(x || {}) }; if (isNew && !x.group) x = { group: 'דירה', addressId: State.vAddr && State.vAddr !== 'all' ? State.vAddr : (Addr.list()[0] || {}).id || '' };
  let att = null;
  UI.openSheet(`<h2>${isNew ? 'פריט חדש בכספת' : 'עריכת פריט'}</h2><form class="form" id="vForm">
    <label>מה זה?<input name="name" value="${esc(x.name || '')}" placeholder="למשל: מספר מונה חשמל, דגם מזגן" required></label>
    <label>הערך<input name="value" value="${esc(x.value || '')}" placeholder="המספר / הדגם / המידה"></label>
    <div class="lbl">קבוצה</div>${UI.chips('vGroup', VAULT_GROUPS, x.group || 'כללי')}
    <label>שייך ל${Addr.list().length ? Addr.select('addressId', x.addressId, true) : '<select name="addressId"><option value="">כללי / אישי</option><option value="__new">הדירה בצפת (חדשה)</option></select>'}</label>
    <div class="lbl">צילום</div><div class="receipt" id="vPhoto"></div>
    <label>הערה<input name="note" value="${esc(x.note || '')}"></label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button>${isNew ? '' : '<button class="btn danger" type="button" data-del>מחיקה</button>'}<button class="btn ghost" type="button" data-close>ביטול</button></div></form>`, root => {
    const f = $('#vForm', root); UI.bindChips(root);
    att = attachWidget($('#vPhoto', root), { link: x.photo, key: x.id ? Receipts.key('vault', x.id) : null, label: 'צילום', preset });
    if (isNew) setTimeout(() => f.name.focus(), 120);
    f.addEventListener('submit', e => {
      e.preventDefault();
      let addressId = f.addressId.value; if (addressId === '__new') addressId = Addr.ensure();
      const out = { ...x, name: f.name.value.trim(), value: f.value.value.trim(), group: UI.chipVal(root, 'vGroup') || 'כללי', addressId, note: f.note.value.trim() };
      if (!out.id) out.id = uid();
      commitAttach(att, 'vault', out); Store.put('vault', out); UI.closeSheet(); UI.toast('נשמר'); render();
    });
    const del = $('[data-del]', root);
    if (del) del.addEventListener('click', () => { if (UI.confirm('למחוק את הפריט?')) { Store.remove('vault', x.id); Receipts.del(Receipts.key('vault', x.id)).catch(() => { }); UI.closeSheet(); render(); } });
  });
}
ROW_EDITORS.vault = row => openVault(row);

/* ================= רכב (מוסתר עד שמפעילים) ================= */
SUBS.car = { icon: '🚗', title: 'רכב', view: () => viewCar() };
ROW_TITLES.vehicles = 'רכב'; ADD_TITLES.vehicles = 'רכב חדש';
UI.HIDE.vehicles = ['archived'];
const Car = {
  list() { return Store.all('vehicles').filter(v => !v.archived); },
  log(id) { return Store.all('carlog').filter(l => l.vehicleId === id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (Number(b.km) || 0) - (Number(a.km) || 0)); },
  lastKm(id) { return Math.max(0, ...this.log(id).map(l => Number(l.km) || 0)); },
  /* צריכת דלק: ק"מ בין שני תדלוקים חלקי הליטרים של התדלוק השני */
  kmPerL(id) {
    const f = this.log(id).filter(l => l.kind === 'דלק' && Number(l.km) > 0 && Number(l.liters) > 0).sort((a, b) => Number(a.km) - Number(b.km));
    if (f.length < 2) return null; let km = 0, l = 0;
    for (let i = 1; i < f.length; i++) { km += Number(f[i].km) - Number(f[i - 1].km); l += Number(f[i].liters); }
    return l ? km / l : null;
  },
};
function viewCar() {
  const vs = Car.list();
  const dateLine = (label, d) => { if (!d) return ''; const n = daysUntil(d); return `<li class="${n < 0 ? 'neg' : n <= 30 ? 'warn' : ''}"><span>${label}</span><span>${fmtDate(d)} ${n < 0 ? `(פג לפני ${-n} ימים)` : n <= 60 ? `(בעוד ${n} ימים)` : ''}</span></li>`; };
  return (vs.length ? vs.map(v => {
    const log = Car.log(v.id), kml = Car.kmPerL(v.id), km = Car.lastKm(v.id), m30 = sum(log.filter(l => daysUntil(l.date) >= -30), l => l.amount);
    return `<section class="card"><div class="tx-head"><h3>🚗 ${esc(v.name || v.model || 'רכב')}</h3><button class="btn primary sm" data-carlog="${v.id}">+ רישום</button></div>
      <p class="mut small">${esc([v.plate, v.model, v.year].filter(Boolean).join(' · '))} · <button class="link" data-row="vehicles:${v.id}">עריכה</button></p>
      <ul class="plain small dates-l">${dateLine('טסט', v.testDate)}${dateLine('ביטוח', v.insuranceDate)}${v.serviceKm ? `<li class="${km && km >= Number(v.serviceKm) - 500 ? 'warn' : ''}"><span>טיפול הבא</span><span>ב-${fmtQ(Number(v.serviceKm))} ק"מ${km ? ` (עכשיו ${fmtQ(km)})` : ''}</span></li>` : ''}</ul>
      <div class="stats two in-card"><div class="stat"><span>30 יום אחרונים</span><b>${money(m30)}</b></div><div class="stat"><span>צריכת דלק</span><b>${kml ? kml.toFixed(1) + ' ק"מ לליטר' : '—'}</b></div></div>
      ${log.length ? `<ul class="plain clickable small">${log.slice(0, 8).map(l => `<li data-carentry="${l.id}"><span>${esc(l.kind)}${l.note ? ' · ' + esc(l.note) : ''}<br><small class="mut">${fmtDate(l.date)}${l.km ? ` · ${fmtQ(Number(l.km))} ק"מ` : ''}${l.liters ? ` · ${l.liters} ל׳` : ''}</small></span><b>${l.amount ? money(l.amount, true) : ''}</b></li>`).join('')}</ul>` : '<p class="empty small">עוד אין רישומים.</p>'}</section>`;
  }).join('') : '<section class="card"><p class="empty">עוד אין רכב. מוסיפים רכב, ומקבלים תזכורות לטסט ולביטוח ומעקב אחרי דלק וטיפולים.</p></section>')
    + `<div class="row-btns"><button class="btn ghost sm" data-add="vehicles">+ רכב</button></div>`;
}
function openCarLog(vehicleId, l) {
  const isNew = !l; l = l || { vehicleId, date: todayISO(), kind: 'דלק' };
  const linked = !isNew && Store.all('expenses').find(e => e.ref === 'car:' + l.id);
  UI.openSheet(`<h2>🚗 ${isNew ? 'רישום חדש' : 'עריכת רישום'}</h2><form class="form" id="clForm">
    ${UI.chips('clKind', CAR_LOG_KINDS, l.kind)}
    <input class="amount" name="amount" inputmode="decimal" placeholder="₪0" value="${esc(l.amount ?? '')}">
    <div class="bud-grid"><label><span>ק"מ במונה</span><input name="km" inputmode="numeric" value="${esc(l.km || '')}" placeholder="${Car.lastKm(l.vehicleId) || ''}"></label>
      <label class="cl-l"><span>ליטרים</span><input name="liters" inputmode="decimal" value="${esc(l.liters || '')}"></label></div>
    <label>תאריך<input type="date" name="date" value="${esc(l.date)}"></label>
    <label>הערה<input name="note" value="${esc(l.note || '')}"></label>
    <label class="row-check"><input type="checkbox" name="asExp" ${isNew || linked ? 'checked' : ''}> לרשום גם כהוצאה (רכב ותחבורה)</label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button>${isNew ? '' : '<button class="btn danger" type="button" data-del>מחיקה</button>'}<button class="btn ghost" type="button" data-close>ביטול</button></div></form>`, root => {
    const f = $('#clForm', root);
    UI.bindChips(root, (n, v) => { if (n === 'clKind') $('.cl-l', root).hidden = v !== 'דלק'; }); $('.cl-l', root).hidden = l.kind !== 'דלק';
    f.addEventListener('submit', e => {
      e.preventDefault();
      const out = { ...l, kind: UI.chipVal(root, 'clKind') || 'אחר', amount: normNum(f.amount.value), km: normNum(f.km.value), liters: normNum(f.liters.value), date: f.date.value || todayISO(), note: f.note.value.trim() };
      if (!out.id) out.id = uid();
      Store.put('carlog', out);
      const v = Store.get('vehicles', out.vehicleId), exp = Store.all('expenses').find(x => x.ref === 'car:' + out.id);
      if (f.asExp.checked && Number(out.amount) > 0) Store.put('expenses', { ...(exp || {}), date: out.date, amount: out.amount, category: 'רכב ותחבורה', desc: `${out.kind}${v && v.name ? ' – ' + v.name : ''}`, method: (exp && exp.method) || localStorage.getItem(K('lastMethod')) || 'אשראי', ref: 'car:' + out.id, note: out.note });
      else if (exp) Store.remove('expenses', exp.id);
      UI.closeSheet(); UI.toast('נשמר'); render();
    });
    const del = $('[data-del]', root);
    if (del) del.addEventListener('click', () => { if (UI.confirm('למחוק את הרישום?' + (linked ? ' (גם ההוצאה המקושרת תימחק)' : ''))) { Store.remove('carlog', l.id); if (linked) Store.remove('expenses', linked.id); UI.closeSheet(); render(); } });
  });
}

/* ================= התראות, יומן, חיפוש, אירועים ================= */
const _alertsHome = Calc.alerts.bind(Calc);
Calc.alerts = function () {
  const out = _alertsHome();
  if (!Nav.isHidden('meters')) for (const m of Meters.active()) {
    const ab = Meters.abnormal(m);
    if (ab) out.push({ lvl: 'warn', icon: (METER_TYPES[m.type] || {}).icon || '📟', text: `צריכת ה${m.type} גבוהה ב-${ab.pct}% מהרגיל`, go: ['more', 'meters'] });
    else if (Meters.due(m)) out.push({ lvl: 'info', icon: '📟', text: `הגיע הזמן לקרוא את מונה ה${m.type}`, go: ['more', 'meters'] });
  }
  if (!Nav.isHidden('car')) for (const v of Car.list()) for (const [k, label] of [['testDate', 'הטסט'], ['insuranceDate', 'הביטוח']]) {
    const n = daysUntil(v[k]); if (n == null) continue;
    if (n < 0) out.push({ lvl: 'bad', icon: '🚗', text: `${label} של ${v.name || 'הרכב'} פג לפני ${-n} ימים`, go: ['more', 'car'] });
    else if (n <= 30) out.push({ lvl: 'warn', icon: '🚗', text: `${label} של ${v.name || 'הרכב'} פג בעוד ${n} ימים`, go: ['more', 'car'] });
  }
  const order = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
};
const _desiredHome = Cal.desired.bind(Cal);
Cal.desired = function () {
  const ev = _desiredHome();
  if (Settings.get('cal_car') === '0' || Nav.isHidden('car')) return ev;
  const t = todayISO(), keep = d => d && d >= addDays(t, -1) && d <= addDays(t, 400);
  const allDay = (date, title) => ({ cal: 'reminders', body: { summary: title, description: '', start: { date }, end: { date: addDays(date, 1) }, transparency: 'transparent', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 * 60 }] } } });
  for (const v of Car.list()) for (const [k, label] of [['testDate', 'טסט'], ['insuranceDate', 'ביטוח רכב']]) {
    const pre = v[k] && addDays(v[k], -30);
    if (keep(pre)) ev[`car:${v.id}:${k}`] = allDay(pre, `🚗 ${label}${v.name ? ' – ' + v.name : ''}: פג בעוד חודש (${fmtDate(v[k])})`);
  }
  return ev;
};
SEARCH_SPEC.push(['vault', '🔐 כספת', r => r.name, r => r.value || '', ['name', 'value', 'note', 'group']]);
SEARCH_SPEC.push(['meters', '📟 מונים', r => `${r.type} ${r.number || ''}`, () => '', ['type', 'number', 'note']]);

Object.assign(actions, { meterNew: () => openReading(), tariffEdit: () => openTariff() });
const _bindExtraHome = bindExtra;
bindExtra = function (v) {
  _bindExtraHome(v);
  $$('[data-reading]', v).forEach(b => b.addEventListener('click', () => openReading(b.dataset.reading)));
  $$('[data-meteredit]', v).forEach(b => b.addEventListener('click', () => openMeter(Store.get('meters', b.dataset.meteredit))));
  $$('[data-rdedit]', v).forEach(li => li.addEventListener('click', () => { const r = Store.get('readings', li.dataset.rdedit); openReading(r.meterId, r); }));
  $$('[data-mhist]', v).forEach(b => b.addEventListener('click', () => { State.mHist = State.mHist === b.dataset.mhist ? null : b.dataset.mhist; render(); }));
  $$('[data-vedit]', v).forEach(s => s.addEventListener('click', () => openVault(Store.get('vault', s.dataset.vedit))));
  $$('[data-carlog]', v).forEach(b => b.addEventListener('click', () => openCarLog(b.dataset.carlog)));
  $$('[data-carentry]', v).forEach(li => li.addEventListener('click', () => { const l = Store.get('carlog', li.dataset.carentry); openCarLog(l.vehicleId, l); }));
  $$('[data-copyval]', v).forEach(b => b.addEventListener('click', async e => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(b.dataset.copyval); } catch (err) { const t = document.createElement('textarea'); t.value = b.dataset.copyval; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    UI.toast('הועתק ✓ (יימחק מהלוח בעוד דקה)');
    clearTimeout(window._clipT); window._clipT = setTimeout(() => { try { if (document.hasFocus()) navigator.clipboard.writeText(''); } catch (err) { } }, 60000);
  }));
  UI.bindChips(v, (n, val) => { if (n === 'mAddr') { State.mAddr = val; render(); } if (n === 'vAddr') { State.vAddr = val; render(); } });
  const vs = $('#vSearch', v);
  if (vs) { vs.addEventListener('submit', e => e.preventDefault()); vs.q.addEventListener('input', () => { State.vQ = vs.q.value; clearTimeout(vs._t); vs._t = setTimeout(() => { render(); const n = $('#vSearch input'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); }); }
};
