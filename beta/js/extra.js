/* הכסף שלי – מרכז "עוד": מסמכים, קופונים, יעדים, שכר ומשמרות, אחריות, חיפוש, התראות; תחזית וסיכום שנתי */
'use strict';

/* ================= חישובים ================= */
const toMin = t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

Object.assign(Calc, {
  shift(sh) {
    const a = toMin(sh.start), b = toMin(sh.end);
    if (a == null || b == null) return { hours: 0, pay: 0, h1: 0, h2: 0, h3: 0 };
    let mins = b - a; if (mins <= 0) mins += 1440;
    mins -= Number(sh.breakMin) || 0;
    const hours = Math.max(0, mins / 60), reg = Number(Settings.get('regHours')) || 8;
    const rate = Number(sh.rate) || Number(Settings.get('hourlyWage')) || 0;
    const weekend = sh.type === 'שבת' || sh.type === 'חג';
    const [r1, r2, r3] = weekend ? [1.5, 1.75, 2] : [1, 1.25, 1.5];
    const h1 = Math.min(hours, reg), h2 = Math.min(Math.max(hours - reg, 0), 2), h3 = Math.max(hours - reg - 2, 0);
    return { hours, h1, h2, h3, rate, pay: rate * (h1 * r1 + h2 * r2 + h3 * r3) };
  },
  incomeTax(gross) {
    let tax = 0, prev = 0;
    for (const [top, rate] of TAX_2026.brackets) { if (gross > prev) tax += (Math.min(gross, top) - prev) * rate; prev = top; }
    if (gross > TAX_2026.surtaxFrom) tax += (gross - TAX_2026.surtaxFrom) * TAX_2026.surtax;
    return tax;
  },
  salary(mk) {
    const shifts = Store.all('shifts').filter(s => monthOf(s.date) === mk).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const rows = shifts.map(s => ({ ...s, ...this.shift(s) }));
    const work = sum(rows, r => r.pay), hours = sum(rows, r => r.hours), extra = sum(rows, r => r.h2 + r.h3);
    const days = new Set(rows.map(r => r.date)).size;
    const travel = days * (Number(Settings.get('travelPerDay')) || 0);
    const gross = work + travel;
    const pension = work * (Number(Settings.get('pensionPct')) || 0) / 100;
    const study = work * (Number(Settings.get('studyFundPct')) || 0) / 100;
    const T = TAX_2026, g = Math.min(gross, T.niMax);
    const ni = Math.min(g, T.niReducedCap) * T.niReduced + Math.max(0, g - T.niReducedCap) * T.niFull;
    const credits = (Number(Settings.get('creditPoints')) || 0) * T.creditPoint;
    const pensionCredit = 0.35 * Math.min(pension, work * 0.07);
    const tax = Math.max(0, this.incomeTax(gross) - credits - pensionCredit);
    return { rows, hours, extra, days, work, travel, gross, pension, study, ni, tax, net: gross - tax - ni - pension - study };
  },

  alerts() {
    const out = [], cm = curMonth(), s = this.month(cm);
    if (s.budget == null && (s.exp.length || Store.budgetsOfMonth(addMonths(cm, -1)).length)) out.push({ lvl: 'info', icon: '🎯', text: `לא הוגדר תקציב ל${monthLabel(cm)}`, go: ['home'] });
    if (s.budget != null) {
      if (s.total > s.budget) out.push({ lvl: 'bad', icon: '⛔', text: `חריגה מהתקציב החודשי ב-${money(s.total - s.budget)}`, go: ['home'] });
      else if (s.state === 'current' && s.expected && s.total > s.expected * 1.1) out.push({ lvl: 'warn', icon: '📈', text: `ההוצאות מעל הקצב להיום ב-${money(s.total - s.expected)}`, go: ['home'] });
    }
    for (const c of s.cats) {
      if (c.budget == null || !c.budget) continue;
      const r = c.spent / c.budget;
      if (r > 1) out.push({ lvl: 'bad', icon: c.icon, text: `${c.name}: חריגה של ${money(c.spent - c.budget)} מהתקציב`, go: ['home'] });
      else if (r >= 0.9) out.push({ lvl: 'warn', icon: c.icon, text: `${c.name}: נוצלו ${pct(r)} מהתקציב`, go: ['home'] });
    }
    for (const d of Store.all('documents')) {
      const n = daysUntil(d.expiry); if (n == null) continue;
      if (n < 0) out.push({ lvl: 'bad', icon: '📁', text: `${d.name}${d.person ? ' (' + d.person + ')' : ''}: פג תוקף לפני ${-n} ימים`, go: ['more', 'documents'] });
      else if (n <= 60) out.push({ lvl: 'warn', icon: '📁', text: `${d.name}${d.person ? ' (' + d.person + ')' : ''}: התוקף פג בעוד ${n} ימים`, go: ['more', 'documents'] });
    }
    for (const c of Store.all('coupons')) {
      if (c.used || !(Number(c.balance) > 0)) continue;
      const n = daysUntil(c.expiry); if (n == null) continue;
      if (n < 0) out.push({ lvl: 'warn', icon: '🎟️', text: `${c.name}: פג תוקף עם יתרה של ${money(c.balance, true)}`, go: ['more', 'coupons'] });
      else if (n <= 14) out.push({ lvl: 'warn', icon: '🎟️', text: `${c.name}: ${money(c.balance, true)} – פג בעוד ${n} ימים`, go: ['more', 'coupons'] });
    }
    for (const d of Store.all('docs')) {
      const n = daysUntil(d.warrantyEnd);
      if (n != null && n >= 0 && n <= 30) out.push({ lvl: 'info', icon: '🧾', text: `האחריות על ${d.name} מסתיימת בעוד ${n} ימים`, go: ['more', 'warranty'] });
    }
    for (const g of Store.all('goals')) {
      if (g.done || !(Number(g.target) > 0)) continue;
      const n = daysUntil(g.due), left = Number(g.target) - (Number(g.saved) || 0);
      if (left <= 0) out.push({ lvl: 'info', icon: '🎉', text: `הגעת ליעד "${g.name}"! אפשר לסמן כהושג`, go: ['more', 'goals'] });
      else if (n != null && n >= 0 && n <= 30) out.push({ lvl: 'warn', icon: '🎯', text: `"${g.name}": חסרים ${money(left)} ונשארו ${n} ימים`, go: ['more', 'goals'] });
    }
    const pend = (Store.data.meta.pendingReceipts || []).length;
    if (pend && !Drive.connected()) out.push({ lvl: 'info', icon: '☁️', text: `${pend} קבצים שמורים רק בטלפון – חברו גיבוי לדרייב`, go: ['more', 'settings'] });
    if (Drive.status === 'auth') out.push({ lvl: 'info', icon: '🔑', text: 'החיבור לדרייב פג – לחצו לסנכרון', go: ['sync'] });
    const order = { bad: 0, warn: 1, info: 2 };
    return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
  },

  forecast() {
    const cm = curMonth();
    const full = [1, 2, 3, 4, 5, 6].map(i => addMonths(cm, -i)).filter(m => this.expenses(m).length || this.income(m).length).slice(0, 3);
    if (!full.length) return null;
    const avgInc = full.reduce((a, m) => a + sum(this.income(m)), 0) / full.length;
    const avgExp = full.reduce((a, m) => a + sum(this.expenses(m).filter(r => !r.oneTime)), 0) / full.length;
    const net = avgInc - avgExp, bal = Settings.get('bankBalance');
    const hasBal = bal !== '' && bal != null && isFinite(Number(bal));
    const A = this.assets();
    const start = Math.max(0, A.afterTax + A.savTotal), target = avgExp * 12 * 25;
    let months = null;
    if (target > 0 && start >= target) months = 0;
    else if (net > 0 && target > 0) { let v = start; for (let i = 1; i <= 1200; i++) { v = v * (1 + 0.04 / 12) + net; if (v >= target) { months = i; break; } } }
    return { n: full.length, avgInc, avgExp, net, hasBal, bal: Number(bal), points: [30, 60, 90].map(d => ({ d, v: net * d / 30 })), fi: { target, start, months } };
  },

  yearly(y) {
    const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`);
    const ser = months.map(m => ({ m, inc: sum(this.income(m)), exp: sum(this.expenses(m)), hasData: true }));
    const exp = Store.all('expenses').filter(r => (r.date || '').startsWith(y + '-'));
    const inc = Store.all('income').filter(r => (r.date || '').startsWith(y + '-'));
    const byCat = {};
    exp.forEach(r => { const c = r.category || 'שונות'; byCat[c] = (byCat[c] || 0) + (Number(r.amount) || 0); });
    const tExp = sum(exp), tInc = sum(inc);
    const pExp = sum(Store.all('expenses').filter(r => (r.date || '').startsWith((y - 1) + '-')));
    const pInc = sum(Store.all('income').filter(r => (r.date || '').startsWith((y - 1) + '-')));
    const active = ser.filter(s => s.inc || s.exp).length;
    return { y, ser, tExp, tInc, pExp, pInc, active, oneTime: sum(exp.filter(r => r.oneTime)),
      cats: Object.entries(byCat).sort((a, b) => b[1] - a[1]), rate: tInc ? (tInc - tExp) / tInc : null };
  },
});

/* ================= מרכז "עוד" ================= */
const SUBS = {
  documents: { icon: '📁', title: 'מסמכים ותוקפים', view: () => viewDocuments() },
  coupons: { icon: '🎟️', title: 'קופונים ושוברים', view: () => viewCoupons() },
  goals: { icon: '🎯', title: 'יעדים ורכישות', view: () => viewGoals() },
  salary: { icon: '🧮', title: 'מחשבון שכר ומשמרות', view: () => viewSalary() },
  warranty: { icon: '🧾', title: 'אחריות וקבלות', view: () => viewWarranty() },
  search: { icon: '🔍', title: 'חיפוש כללי', view: () => viewSearch() },
  calendar: { icon: '📅', title: 'יומן ומערכת שעות', view: () => viewCalendar() },
  alerts: { icon: '🔔', title: 'התראות', view: () => viewAlerts() },
  settings: { icon: '⚙️', title: 'סנכרון והגדרות', view: () => viewSyncSettings() },
};

function viewMore() {
  if (State.sub && SUBS[State.sub]) {
    const S = SUBS[State.sub];
    return `<div class="sub-head"><button class="icon-btn" data-sub="" aria-label="חזרה">→</button><h2>${S.icon} ${S.title}</h2></div>` + S.view();
  }
  const al = Calc.alerts();
  const docs = Store.all('documents'), soon = docs.filter(d => { const n = daysUntil(d.expiry); return n != null && n <= 60; }).length;
  const cps = Store.all('coupons').filter(c => !c.used && Number(c.balance) > 0 && !(daysUntil(c.expiry) < 0));
  const goals = Store.all('goals').filter(g => !g.done);
  const sal = Calc.salary(curMonth());
  const card = (id, sub, badge, wide) => `<button class="hub-card${wide ? ' wide' : ''}" data-sub="${id}"><span class="hc-i">${SUBS[id].icon}</span><b>${SUBS[id].title}</b><small class="mut">${sub}</small>${badge ? `<span class="hc-b">${badge}</span>` : ''}</button>`;
  return `<form class="card add-line" id="hubSearch"><input name="q" type="search" placeholder="🔍 חיפוש בכל האפליקציה..." value="${esc(State.q || '')}"></form>
    ${al.length ? `<section class="card alerts"><div class="tx-head"><h3>🔔 התראות</h3>${al.length > 3 ? '<button class="link" data-sub="alerts">הכל</button>' : ''}</div>${alertsList(al.slice(0, 3))}</section>` : ''}
    <div class="hub">
      ${card('documents', 'דרכון, רישיון, ביטוחים ותוקפים', soon ? `${soon} ⚠` : docs.length || '')}
      ${card('coupons', 'יתרות, קודים וניצול', cps.length ? money(sum(cps, c => c.balance)) : '')}
      ${card('goals', 'חיסכון ורכישות מתוכננות', goals.length || '')}
      ${card('salary', 'משמרות והערכת נטו', sal.rows.length ? money(sal.net) : '')}
      ${card('warranty', 'קבלות ותוקף אחריות', Store.all('docs').length || '')}
      ${card('calendar', 'סנכרון ליומן Google + לימודים', Cal.enabled() ? (Cal.granted() ? '✓' : '!') : '')}
      ${card('alerts', 'תקציב, תוקפים ויעדים', al.length || '')}
      ${card('settings', 'גיבוי לדרייב, מראה, ייצוא', '', true)}
    </div>`;
}
function alertsList(list) {
  return `<ul class="alerts-l">${list.map((a, i) => `<li class="al-${a.lvl}" data-go="${esc(JSON.stringify(a.go))}"><span>${a.icon}</span><span>${esc(a.text)}</span></li>`).join('')}</ul>`;
}
function viewAlerts() {
  const al = Calc.alerts();
  return `<section class="card">${al.length ? alertsList(al) : '<p class="empty">אין התראות. הכל בסדר 👌</p>'}
    <p class="mut small">ההתראות מתעדכנות בכל פתיחה: חריגות תקציב, מסמכים שפג תוקפם בתוך 60 יום, קופונים שפגים בתוך 14 יום, אחריות שמסתיימת ויעדים שמתקרבים.</p></section>`;
}

/* ---------- מסמכים ותוקפים ---------- */
function viewDocuments() {
  const all = Store.all('documents');
  const f = State.docFilter || 'all', cat = State.docCat || '';
  const list = all.filter(d => {
    const n = daysUntil(d.expiry);
    if (f === 'soon' && !(n != null && n >= 0 && n <= 60)) return false;
    if (f === 'expired' && !(n != null && n < 0)) return false;
    return !cat || d.category === cat;
  }).sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  const cnt = k => all.filter(d => { const n = daysUntil(d.expiry); return k === 'soon' ? n != null && n >= 0 && n <= 60 : n != null && n < 0; }).length;
  const cats = [...new Set(all.map(d => d.category).filter(Boolean))];
  return `<section class="card">
    ${UI.chips('docFilter', [['all', `הכל (${all.length})`], ['soon', `עומד לפוג (${cnt('soon')})`], ['expired', `פג תוקף (${cnt('expired')})`]], f)}
    ${cats.length > 1 ? UI.chips('docCat', [['', 'כל הקטגוריות'], ...cats.map(c => [c, c])], cat, 'scroll') : ''}
    ${list.length ? `<ul class="plain clickable">${list.map(d => {
      const n = daysUntil(d.expiry);
      const st = n == null ? '<small class="mut">ללא תוקף</small>' : n < 0 ? `<small class="neg">פג לפני ${-n} ימים</small>` : n <= 60 ? `<small class="neg">פג בעוד ${n} ימים ⚠</small>` : `<small class="pos">בתוקף עד ${fmtDate(d.expiry)}</small>`;
      const num = d.number ? (d.sensitive ? `<span class="masked" dir="ltr" data-reveal="${esc(d.number)}">••••${esc(String(d.number).slice(-2))} 👁</span>` : esc(d.number)) : '';
      return `<li data-row="documents:${d.id}"><span>${d.sensitive ? '🔒 ' : ''}${esc(d.name)}${d.file ? ' 📎' : ''}<br><small class="mut">${esc([d.category, d.person].filter(Boolean).join(' · '))}${num ? ' · ' + num : ''}</small></span><b>${st}</b></li>`;
    }).join('')}</ul>` : `<p class="empty small">${all.length ? 'אין מסמכים שמתאימים לסינון.' : 'עדיין אין מסמכים. הוסיפו דרכון, רישיון נהיגה, רישיון רכב, ביטוחים וכו\'.'}</p>`}
    <button class="btn primary sm" data-add="documents">+ מסמך</button>
    <p class="mut small">אפשר לצרף צילום או סריקה של המסמך – הוא נשמר בתיקייה "מסמכים" בדרייב. מסמך שסומן "רגיש" מציג את המספר רק בלחיצה.</p></section>`;
}

/* ---------- קופונים ושוברים ---------- */
function viewCoupons() {
  const all = Store.all('coupons'), showUsed = State.cpUsed;
  const active = all.filter(c => !c.used && !(daysUntil(c.expiry) < 0)).sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  const old = all.filter(c => !active.includes(c));
  const total = sum(active, c => c.balance);
  const cardHtml = c => {
    const n = daysUntil(c.expiry), dead = c.used || (n != null && n < 0);
    const exp = n == null ? '' : n < 0 ? `פג ב-${fmtDate(c.expiry)}` : n <= 14 ? `<span class="neg">פג בעוד ${n} ימים</span>` : `בתוקף עד ${fmtDate(c.expiry)}`;
    const orig = Number(c.original) || 0, bal = Number(c.balance) || 0;
    return `<div class="coupon${dead ? ' dead' : ''}">
      <div class="cp-top" data-row="coupons:${c.id}"><div><b>${esc(c.name)}</b><br><small class="mut">${esc(c.type || 'קופון')}${exp ? ' · ' + exp : ''}${c.used ? ' · נוצל' : ''}</small></div>
        <div class="cp-bal">${money(bal, true)}${orig > bal ? `<small class="mut"> / ${money(orig, true)}</small>` : ''}</div></div>
      ${orig > 0 ? UI.bar(bal / orig) : ''}
      ${c.code ? `<div class="cp-code"><code dir="ltr">${esc(c.code)}</code></div>` : ''}
      <div class="row-btns">
        ${c.code ? `<button class="btn ghost sm" data-copy="${esc(c.code)}">📋 העתקת קוד</button>` : ''}
        ${safeUrl(c.link) ? `<a class="btn ghost sm" href="${esc(safeUrl(c.link))}" target="_blank" rel="noopener noreferrer">🔗 למימוש</a>` : ''}
        ${safeUrl(c.file) ? `<a class="btn ghost sm" href="${esc(safeUrl(c.file))}" target="_blank" rel="noopener noreferrer">🖼️ תמונה</a>` : ''}
        ${!dead ? `<button class="btn ghost sm" data-use="${c.id}">ניצול</button>` : `<button class="btn ghost sm" data-unuse="${c.id}">החזרה לפעילים</button>`}
      </div></div>`;
  };
  return `<section class="card hero"><div class="hero-label">יתרה זמינה בקופונים</div><div class="hero-num">${money(total, true)}</div><div class="sub">${active.length} קופונים פעילים</div></section>
    <section class="card">${active.length ? active.map(cardHtml).join('') : '<p class="empty small">אין קופונים פעילים.</p>'}
      <button class="btn primary sm" data-add="coupons">+ קופון / שובר / גיפטקארד</button></section>
    ${old.length ? `<section class="card"><button class="link" data-act="toggleUsed">${showUsed ? 'הסתרת' : 'הצגת'} מנוצלים ופגי תוקף (${old.length})</button>${showUsed ? old.map(cardHtml).join('') : ''}</section>` : ''}`;
}
function openCouponUse(c) {
  UI.openSheet(`<h2>ניצול – ${esc(c.name)}</h2><p class="mut">יתרה נוכחית: <b>${money(c.balance, true)}</b></p>
    <form class="form" id="useForm"><label>כמה נוצל עכשיו?<input class="amount" name="amt" inputmode="decimal" placeholder="₪0"></label>
    <label class="row-check"><input type="checkbox" name="log"> לרשום גם כהוצאה</label>
    <div class="form-actions"><button class="btn primary" type="submit">עדכון יתרה</button><button class="btn ghost" type="button" data-full>נוצל במלואו</button></div></form>`, root => {
    const f = $('#useForm', root); setTimeout(() => f.amt.focus(), 100);
    const done = (amt, full) => {
      const bal = Math.max(0, Math.round(((Number(c.balance) || 0) - amt) * 100) / 100);
      Store.put('coupons', { ...c, balance: full ? 0 : bal, used: full || bal <= 0 });
      if (f.log.checked && amt > 0) Store.put('expenses', { date: todayISO(), amount: amt, desc: `${c.name} (${c.type || 'קופון'})`, category: guessCategory(c.name) || 'שונות', method: c.type || 'קופון' });
      UI.closeSheet(); UI.toast(full || bal <= 0 ? 'הקופון סומן כנוצל במלואו 🎉' : `נותרו ${money(bal, true)}`); render();
    };
    f.addEventListener('submit', e => { e.preventDefault(); const a = Number(normNum(f.amt.value)) || 0; if (a <= 0) return UI.toast('נא להזין סכום'); done(a, false); });
    $('[data-full]', root).addEventListener('click', () => done(Number(c.balance) || 0, true));
  });
}

/* ---------- יעדים ורכישות ---------- */
function viewGoals() {
  const all = Store.all('goals').sort((a, b) => (a.done - b.done) || (a.due || '9999').localeCompare(b.due || '9999'));
  const fc = Calc.forecast();
  return `<section class="card">${all.length ? all.map(g => {
    const t = Number(g.target) || 0, s = Number(g.saved) || 0, left = Math.max(0, t - s), n = daysUntil(g.due);
    const monthsLeft = n != null && n > 0 ? Math.max(1, n / 30.4) : null, perMonth = monthsLeft ? left / monthsLeft : null;
    return `<div class="goal${g.done ? ' dead' : ''}"><div class="cp-top" data-row="goals:${g.id}"><div><b>${g.done ? '✅ ' : ''}${esc(g.name)}</b><br><small class="mut">${esc(g.kind || '')}${g.due ? ` · עד ${fmtDate(g.due)}` : ''}</small></div>
      <div class="cp-bal">${money(s)}<small class="mut"> / ${money(t)}</small></div></div>
      ${UI.bar(t ? s / t : 0, s >= t && t ? '' : '')}
      <div class="pace-row"><span class="mut small">${t ? pct(s / t) : ''}${left && !g.done ? ` · חסרים ${money(left)}` : ''}</span>${perMonth && !g.done && left ? `<span class="small">צריך ${money(perMonth)} לחודש${fc && fc.net > 0 && perMonth > fc.net ? ' <span class="neg">(יותר מהחיסכון הממוצע)</span>' : ''}</span>` : ''}</div>
      ${g.done ? '' : `<div class="row-btns"><button class="btn ghost sm" data-deposit="${g.id}">+ הפקדה</button>${s >= t && t ? `<button class="btn ghost sm" data-goaldone="${g.id}">סימון כהושג 🎉</button>` : ''}</div>`}</div>`;
  }).join('') : '<p class="empty small">אין עדיין יעדים. למשל: קרן חירום, חופשה, רכב, מחשב חדש.</p>'}
  <button class="btn primary sm" data-add="goals">+ יעד חדש</button></section>`;
}
function openDeposit(g) {
  UI.openSheet(`<h2>הפקדה – ${esc(g.name)}</h2><form class="form" id="depForm"><input class="amount" name="amt" inputmode="decimal" placeholder="₪0">
    <div class="form-actions"><button class="btn primary" type="submit">הוספה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>`, root => {
    const f = $('#depForm', root); setTimeout(() => f.amt.focus(), 100);
    f.addEventListener('submit', e => {
      e.preventDefault(); const a = Number(normNum(f.amt.value)) || 0; if (!a) return;
      const saved = (Number(g.saved) || 0) + a; Store.put('goals', { ...g, saved });
      UI.closeSheet(); UI.toast(saved >= Number(g.target) ? 'הגעת ליעד! 🎉' : `נחסכו ${money(saved)}`); render();
    });
  });
}

/* ---------- שכר ומשמרות ---------- */
function viewSalary() {
  const mk = State.month, s = Calc.salary(mk);
  const line = (l, v, cls = '') => `<li><span>${l}</span><b class="${cls}">${v}</b></li>`;
  return monthNav() + `<section class="card hero"><div class="hero-label">נטו משוער ל${monthLabel(mk)}</div><div class="hero-num">${money(s.net)}</div>
      <div class="sub">${s.rows.length} משמרות · ${s.hours.toFixed(1)} שעות${s.extra ? ` (מתוכן ${s.extra.toFixed(1)} נוספות)` : ''} · ברוטו ${money(s.gross)}</div>
      ${s.rows.length ? `<div class="row-btns"><button class="btn ghost sm" data-act="salaryToIncome">רישום כהכנסה (משכורת)</button></div>` : ''}</section>
    <section class="card"><div class="tx-head"><h3>משמרות</h3><button class="btn primary sm" data-add="shifts">+ משמרת</button></div>
      ${s.rows.length ? `<ul class="plain clickable">${s.rows.map(r => `<li data-row="shifts:${r.id}"><span>${fmtDate(r.date)} · ${esc(r.start || '')}–${esc(r.end || '')}${r.type && r.type !== 'רגילה' ? ` <span class="badge">${esc(r.type)}</span>` : ''}<br><small class="mut">${r.hours.toFixed(2)} שעות${r.h2 + r.h3 ? ` · ${(r.h2 + r.h3).toFixed(2)} נוספות` : ''}${r.breakMin ? ` · הפסקה ${r.breakMin} ד׳` : ''}</small></span><b>${money(r.pay)}</b></li>`).join('')}</ul>` : '<p class="empty small">אין משמרות בחודש הזה.</p>'}</section>
    ${s.rows.length ? `<section class="card"><h3>פירוט משוער</h3><ul class="plain">
      ${line('שכר עבודה', money(s.work))}${s.travel ? line('נסיעות', money(s.travel)) : ''}${line('ברוטו', money(s.gross))}
      ${line('מס הכנסה', '-' + money(s.tax), 'neg')}${line('ביטוח לאומי ובריאות', '-' + money(s.ni), 'neg')}
      ${s.pension ? line('פנסיה (עובד)', '-' + money(s.pension), 'neg') : ''}${s.study ? line('קרן השתלמות (עובד)', '-' + money(s.study), 'neg') : ''}
      ${line('<b>נטו משוער</b>', money(s.net), 'pos')}</ul>
      <p class="mut small">הערכה בלבד, לפי מדרגות המס ודמי הביטוח הלאומי של 2026. לא כולל זיכויים מיוחדים, תיאומי מס, הבראה או רכיבי שכר נוספים.</p></section>` : ''}
    <section class="card"><h3>הגדרות שכר</h3><form class="form" id="salForm"><div class="bud-grid">
      ${[['hourlyWage', 'שכר לשעה (₪)'], ['regHours', 'שעות רגילות ביום'], ['creditPoints', 'נקודות זיכוי'], ['pensionPct', 'פנסיה עובד (%)'], ['studyFundPct', 'השתלמות עובד (%)'], ['travelPerDay', 'נסיעות ליום (₪)']]
      .map(([k, l]) => `<label><span>${l}</span><input name="${k}" inputmode="decimal" value="${esc(Settings.get(k))}"></label>`).join('')}
      </div><button class="btn ghost sm" type="submit">שמירת הגדרות</button></form>
      <p class="mut small">שעות נוספות: 125% לשעתיים הראשונות ו-150% מעבר להן. שבת/חג: 150%, ונוספות בשבת 175%/200%.</p></section>`;
}

/* ---------- אחריות וקבלות (הטבלה הקיימת) ---------- */
function viewWarranty() {
  const docs = Store.all('docs').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const today = todayISO(), soon = isoDate(new Date(Date.now() + 30 * 864e5));
  const flt = docs.filter(d => State.docsFilter === 'all' || (State.docsFilter === 'active' ? d.warrantyEnd >= today : State.docsFilter === 'soon' ? d.warrantyEnd >= today && d.warrantyEnd <= soon : d.category === State.docsFilter));
  return `<section class="card">
    ${UI.chips('docsFilter', [['all', 'הכל'], ['active', 'באחריות'], ['soon', 'פג בחודש הקרוב'], ...DOC_CATEGORIES.map(c => [c, c])], State.docsFilter, 'scroll')}
    ${flt.length ? `<ul class="plain clickable">${flt.map(d => {
      const st = !d.warrantyEnd ? '' : d.warrantyEnd < today ? '<small class="mut">האחריות הסתיימה</small>' : d.warrantyEnd <= soon ? `<small class="neg">אחריות עד ${fmtDate(d.warrantyEnd)} ⚠</small>` : `<small class="pos">באחריות עד ${fmtDate(d.warrantyEnd)}</small>`;
      return `<li data-row="docs:${d.id}"><span>${esc(d.name)}${d.link ? ' 📎' : ''}<br><small class="mut">${esc(d.category || '')}${d.store ? ' · ' + esc(d.store) : ''}${d.date ? ' · ' + fmtDate(d.date) : ''}</small></span><b>${d.amount ? money(d.amount) : ''}<br>${st}</b></li>`;
    }).join('')}</ul>` : '<p class="empty small">אין מוצרים.</p>'}
    <button class="btn primary sm" data-add="docs">+ מוצר / תעודת אחריות</button>
    <p class="mut small">אפשר לצלם את הקבלה או תעודת האחריות – הן נשמרות בתיקייה "אחריות וקבלות" בדרייב.</p></section>`;
}

/* ---------- חיפוש כללי ---------- */
const SEARCH_SPEC = [
  ['expenses', '💸 הוצאות', r => `${r.desc || r.category} · ${fmtDate(r.date)}`, r => money(r.amount, true), ['desc', 'note', 'category', 'method', 'amount']],
  ['income', '💰 הכנסות', r => `${r.desc || r.type} · ${fmtDate(r.date)}`, r => money(r.amount, true), ['desc', 'note', 'type', 'amount']],
  ['documents', '📁 מסמכים', r => `${r.name}${r.person ? ' · ' + r.person : ''}`, r => r.expiry ? fmtDate(r.expiry) : '', ['name', 'category', 'person', 'note']],
  ['coupons', '🎟️ קופונים', r => `${r.name} · ${r.type || ''}`, r => money(r.balance, true), ['name', 'type', 'note', 'code']],
  ['goals', '🎯 יעדים', r => r.name, r => money(r.target), ['name', 'kind', 'note']],
  ['docs', '🧾 אחריות', r => `${r.name}${r.store ? ' · ' + r.store : ''}`, r => r.amount ? money(r.amount) : '', ['name', 'store', 'category', 'note']],
  ['shopping', '🛒 קניות', r => r.name, r => r.trip ? 'בארכיון' : r.bought ? 'נקנה' : '', ['name']],
  ['investments', '📈 השקעות', r => r.name, r => money(r.value), ['name', 'symbol', 'account']],
];
function viewSearch() {
  const q = (State.q || '').trim().toLowerCase();
  let body = '<p class="mut small">חיפוש בהוצאות, הכנסות, מסמכים, קופונים, יעדים, אחריות, קניות והשקעות.</p>';
  if (q) {
    let total = 0;
    body = SEARCH_SPEC.map(([t, title, line, val, keys]) => {
      const hits = Store.all(t).filter(r => keys.some(k => String(r[k] ?? '').toLowerCase().includes(q))).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 30);
      total += hits.length;
      return hits.length ? `<h3 class="res-h">${title} (${hits.length})</h3><ul class="plain clickable">${hits.map(r => `<li ${t === 'expenses' || t === 'income' ? `data-edit="${t}:${r.id}"` : `data-row="${t}:${r.id}"`}><span>${esc(line(r))}</span><b>${esc(val(r))}</b></li>`).join('')}</ul>` : '';
    }).join('') || '';
    if (!total) body = '<p class="empty">לא נמצאו תוצאות.</p>';
  }
  return `<form class="card add-line" id="hubSearch"><input name="q" type="search" placeholder="מה לחפש?" value="${esc(State.q || '')}" autofocus></form><section class="card">${body}</section>`;
}

/* ---------- ניתוח: תחזית ושנתי ---------- */
function forecastCard() {
  const f = Calc.forecast();
  if (!f) return '';
  const yrs = f.fi.months == null ? null : f.fi.months / 12;
  return `<section class="card"><h3>תזרים צפוי</h3>
    <p class="mut small">לפי ממוצע ${f.n} החודשים האחרונים: הכנסה ${money(f.avgInc)}, הוצאות שוטפות ${money(f.avgExp)} (בלי חד-פעמיות).</p>
    <div class="stats in">${f.points.map(p => `<div class="stat"><span>בעוד ${p.d} יום</span><b class="${p.v < 0 ? 'neg' : 'pos'}">${p.v >= 0 ? '+' : ''}${money(p.v)}</b>${f.hasBal ? `<small>יתרה: ${money(f.bal + p.v)}</small>` : ''}</div>`).join('')}</div>
    <div class="row-btns"><button class="btn ghost sm" data-act="setBalance">${f.hasBal ? `יתרה בבנק: ${money(f.bal)} ✎` : 'הזנת יתרה נוכחית בבנק'}</button></div>
    <h3 style="margin-top:14px">תחזית לחופש כלכלי</h3>
    ${f.fi.target ? `<p class="small">יעד (25 × הוצאות שנתיות): <b>${money(f.fi.target)}</b> · יש כיום: <b>${money(f.fi.start)}</b></p>
      <p>${yrs == null ? '<span class="mut">בקצב החיסכון הנוכחי לא ניתן להגיע ליעד – צריך חיסכון חודשי חיובי.</span>' : yrs === 0 ? '🎉 כבר הגעת ליעד!' : `בקצב הנוכחי (${money(f.net)} לחודש, תשואה ריאלית 4%): <b>כ-${yrs.toFixed(1)} שנים</b>`}</p>
      ${UI.bar(f.fi.start / f.fi.target)}` : '<p class="mut small">אין מספיק נתונים.</p>'}
    <p class="mut small">הערכה בלבד, לא ייעוץ פיננסי. השווי הנוכחי נלקח מלשונית "נכסים" (השקעות אחרי מס + פנסיה וחסכונות).</p></section>`;
}
function viewYearly() {
  const y = State.year || Number(curMonth().slice(0, 4)), Y = Calc.yearly(y);
  const delta = (a, b) => b ? `<small class="${a > b ? 'neg' : 'pos'}">${a > b ? '▲' : '▼'} ${pct(Math.abs(a - b) / b)} מ-${y - 1}</small>` : '';
  const deltaInc = (a, b) => b ? `<small class="${a >= b ? 'pos' : 'neg'}">${a >= b ? '▲' : '▼'} ${pct(Math.abs(a - b) / b)} מ-${y - 1}</small>` : '';
  const top = Y.cats.slice(0, 6), maxC = Math.max(1, ...top.map(c => c[1]));
  return `<div class="month-nav"><button class="icon-btn" data-year="${y - 1}" aria-label="שנה קודמת">›</button><span class="month-label">${y}</span><button class="icon-btn" data-year="${y + 1}" aria-label="שנה הבאה">‹</button></div>
    ${!Y.active ? '<section class="card"><p class="empty">אין נתונים לשנה הזו.</p></section>' : `
    <section class="card"><h3>סיכום ${y}</h3><div class="stats in">
      <div class="stat"><span>הכנסות</span><b>${money(Y.tInc)}</b>${deltaInc(Y.tInc, Y.pInc)}</div>
      <div class="stat"><span>הוצאות</span><b>${money(Y.tExp)}</b>${delta(Y.tExp, Y.pExp)}</div>
      <div class="stat"><span>נחסך</span><b class="${Y.tInc - Y.tExp < 0 ? 'neg' : 'pos'}">${money(Y.tInc - Y.tExp)}</b></div>
      <div class="stat"><span>שיעור חיסכון</span><b>${Y.rate == null ? '—' : pct(Y.rate)}</b></div>
      <div class="stat"><span>ממוצע הוצאות לחודש</span><b>${money(Y.tExp / Y.active)}</b><small>${Y.active} חודשים עם נתונים</small></div>
      <div class="stat"><span>חד-פעמיות</span><b>${money(Y.oneTime)}</b></div></div>
      ${barChart12(Y.ser)}
      <details class="tbl"><summary>הצגה כטבלה</summary><table><tr><th>חודש</th><th>הכנסות</th><th>הוצאות</th><th>יתרה</th></tr>
        ${Y.ser.filter(s => s.inc || s.exp).map(s => `<tr><td>${monthLabel(s.m, true)}</td><td>${money(s.inc)}</td><td>${money(s.exp)}</td><td>${money(s.inc - s.exp)}</td></tr>`).join('')}</table></details></section>
    <section class="card"><h3>לאן הלך הכסף ב-${y}</h3><ul class="hbars">${top.map(([n, v]) => `<li><div class="cl"><span>${catIcon(n)} ${esc(n)}</span><b>${money(v)} <small class="mut">${pct(v / Y.tExp)}</small></b></div><div class="hb"><i style="width:${v / maxC * 100}%"></i></div></li>`).join('')}</ul></section>`}`;
}
function barChart12(ser) {
  // משתמש באותו תרשים, אבל עם 12 חודשים: מציג רק חודשים מתחילת השנה עד החודש האחרון עם נתונים
  const idx = ser.map((s, i) => (s.inc || s.exp ? i : -1)).filter(i => i >= 0);
  return barChart(ser.slice(idx[0] || 0, (idx[idx.length - 1] || 0) + 1));
}

/* ================= אירועים של המסכים החדשים ================= */
function bindExtra(v) {
  v.querySelectorAll('[data-sub]').forEach(b => b.addEventListener('click', () => { State.sub = b.dataset.sub || null; render(); window.scrollTo(0, 0); }));
  v.querySelectorAll('[data-go]').forEach(li => li.addEventListener('click', () => {
    const g = JSON.parse(li.dataset.go);
    if (g[0] === 'sync') return Drive.sync({ interactive: true });
    if (g[1]) openPage(g[1]); else { State.sub = null; go(g[0]); }
  }));
  const hs = $('#hubSearch', v);
  if (hs) {
    hs.addEventListener('submit', e => { e.preventDefault(); State.q = hs.q.value; State.sub = 'search'; render(); });
    if (State.sub === 'search') hs.q.addEventListener('input', () => { State.q = hs.q.value; clearTimeout(hs._t); hs._t = setTimeout(() => { const p = hs.q.selectionStart; render(); const n = $('#hubSearch input'); n.focus(); n.setSelectionRange(p, p); }, 250); });
  }
  v.querySelectorAll('[data-reveal]').forEach(s => s.addEventListener('click', e => { e.stopPropagation(); s.textContent = s.dataset.reveal; }));
  v.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); UI.toast('הקוד הועתק ✓'); }
    catch (e) { const t = document.createElement('textarea'); t.value = b.dataset.copy; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); UI.toast('הקוד הועתק ✓'); }
  }));
  v.querySelectorAll('[data-use]').forEach(b => b.addEventListener('click', () => openCouponUse(Store.get('coupons', b.dataset.use))));
  v.querySelectorAll('[data-unuse]').forEach(b => b.addEventListener('click', () => { const c = Store.get('coupons', b.dataset.unuse); Store.put('coupons', { ...c, used: false }); render(); }));
  v.querySelectorAll('[data-deposit]').forEach(b => b.addEventListener('click', () => openDeposit(Store.get('goals', b.dataset.deposit))));
  v.querySelectorAll('[data-goaldone]').forEach(b => b.addEventListener('click', () => { const g = Store.get('goals', b.dataset.goaldone); Store.put('goals', { ...g, done: true }); UI.toast('כל הכבוד! 🎉'); render(); }));
  v.querySelectorAll('[data-year]').forEach(b => b.addEventListener('click', () => { State.year = Number(b.dataset.year); render(); }));
  const sf = $('#salForm', v);
  if (sf) sf.addEventListener('submit', e => { e.preventDefault(); [...new FormData(sf)].forEach(([k, val]) => { if (String(Settings.get(k)) !== String(normNum(val))) Settings.set(k, normNum(val)); }); UI.toast('נשמר'); render(); });
  UI.bindChips(v, (name, val) => {
    if (name === 'docFilter') { State.docFilter = val; render(); }
    if (name === 'docCat') { State.docCat = val; render(); }
    if (name === 'anMode') { State.anMode = val; render(); }
  });
}
Object.assign(actions, {
  toggleUsed() { State.cpUsed = !State.cpUsed; render(); },
  salaryToIncome() {
    const s = Calc.salary(State.month), date = `${addMonths(State.month, 1)}-10`;
    if (!UI.confirm(`לרשום הכנסה (משכורת) של ${money(s.net)} בתאריך ${fmtDate(date)}?`)) return;
    Store.put('income', { date, amount: Math.round(s.net), type: 'משכורת', desc: `משכורת ${monthLabel(State.month)} (הערכה)` });
    UI.toast('נרשם בהכנסות');
  },
  setBalance() {
    const v = prompt('יתרה נוכחית בחשבון הבנק (₪):', Settings.get('bankBalance') || '');
    if (v === null) return; Settings.set('bankBalance', normNum(v)); render();
  },
});

/* ================= יומן ומערכת שעות ================= */
/* מופעים של שיעורים בטווח תאריכים (לבדיקת התנגשויות) */
function classOccurrences(from, to) {
  const out = [], skip = noClassDates();
  for (const c of Store.all('classes')) {
    if (!c.start || !c.end) continue;
    const dates = String(c.dates || '').split(/[,\s;]+/).map(x => normDate(x)).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
    if (dates.length) { dates.filter(d => d >= from && d <= to).forEach(d => out.push({ c, d })); continue; }
    const rng = semesterRange(c.semester), wd = WD[String(c.day || '').replace(/['׳]/g, '').trim()];
    if (!rng || wd == null) continue;
    for (let d = rng[0] > from ? rng[0] : from; d <= to && d <= rng[1]; d = addDays(d, 1)) if (weekday(d) === wd && !skip.has(d)) out.push({ c, d });
  }
  return out;
}
function conflicts(days = 60) {
  const from = todayISO(), to = addDays(from, days);
  const items = classOccurrences(from, to).map(({ c, d }) => ({ d, a: toMin(c.start), b: toMin(c.end), t: c.name }))
    .concat(Store.all('shifts').filter(s => s.date >= from && s.date <= to && s.start && s.end).map(s => {
      const a = toMin(s.start); let b = toMin(s.end); if (b <= a) b = 1440; return { d: s.date, a, b, t: 'משמרת' };
    }));
  const res = [];
  items.sort((x, y) => x.d.localeCompare(y.d) || x.a - y.a);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length && items[j].d === items[i].d; j++) {
    if (items[j].a < items[i].b && items[j].t !== items[i].t) res.push([items[i], items[j]]);
  }
  return res;
}
function viewCalendar() {
  const hm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  let status;
  if (!Drive.connected()) status = '<p class="mut small">קודם צריך לחבר גיבוי לגוגל דרייב (ב"סנכרון והגדרות").</p>';
  else if (!Cal.enabled()) status = `<p class="small">האפליקציה תיצור ביומן Google שלך שני יומנים נפרדים, ותקבל גישה <b>רק אליהם</b>:</p>
      <ul class="small"><li><b>הכסף שלי – תזכורות</b>: תוקף מסמכים, קופונים, תשלומים קבועים, יעדים, אחריות ומשמרות – עם התראה.</li><li><b>מערכת שעות</b>: השיעורים שלך – בלי התראות.</li></ul>
      <button class="btn primary" data-act="calOn">הפעלת סנכרון ליומן</button>`;
  else if (!Cal.granted()) status = `<p class="small neg">צריך לאשר לאפליקציה גישה ליומנים שהיא יוצרת.</p><button class="btn primary" data-act="calGrant">אישור גישה ליומן</button>`;
  else status = `<p class="small">✓ מסונכרן. ${esc(Cal.msg || '')}${Cal.status === 'error' ? ' <span class="neg">שגיאה בסנכרון היומן</span>' : ''}</p>
      <div class="set-row"><span class="small">מה נכנס ליומן:</span></div>
      <div class="chips">${[['docs', 'מסמכים'], ['coupons', 'קופונים'], ['payments', 'תשלומים קבועים'], ['goals', 'יעדים'], ['warranty', 'אחריות'], ['shifts', 'משמרות'], ['loans', 'השאלות ספרים'], ['classes', 'מערכת שעות'], ['subs', 'מנויים'], ['summary', 'סיכום חודשי'], ['car', 'רכב'], ['amounts', '₪ סכומים בתזכורות']]
        .map(([k, l]) => `<button class="chip${Settings.get('cal_' + k) !== '0' && Settings.get('cal_' + k) !== 0 ? ' on' : ''}" data-caltog="${k}">${l}</button>`).join('')}</div>
      <p class="mut small">התזכורות מופיעות גם במסך הנעילה של הטלפון. כיבוי "סכומים בתזכורות" מסתיר מהן את הסכומים.</p>
      <div class="row-btns"><button class="btn ghost sm" data-act="sync">סנכרון עכשיו</button><a class="btn ghost sm" href="https://calendar.google.com/" target="_blank" rel="noopener">פתיחת היומן</a><button class="btn ghost sm" data-act="calOff">כיבוי</button></div>`;
  const cf = conflicts(60);
  const cfHtml = Store.all('classes').length ? `<section class="card"><h3>התנגשויות ב-60 הימים הקרובים</h3>${cf.length
    ? `<ul class="plain">${cf.slice(0, 20).map(([x, y]) => `<li><span>⚠️ ${fmtDate(x.d)} – ${esc(x.t)} (${hm(x.a)}–${hm(x.b)}) מול ${esc(y.t)} (${hm(y.a)}–${hm(y.b)})</span></li>`).join('')}</ul>`
    : '<p class="mut small">אין התנגשויות בין שיעורים למשמרות. 👌</p>'}</section>` : '';
  const order = d => WEEKDAYS.indexOf(String(d || '').replace(/['׳]/g, ''));
  const bySem = {};
  Store.all('classes').forEach(c => (bySem[c.semester || 'א'] = bySem[c.semester || 'א'] || []).push(c));
  const list = Object.keys(bySem).sort().map(sem => `<h3 class="res-h">סמסטר ${esc(sem)}</h3><ul class="plain clickable">${bySem[sem]
    .sort((a, b) => (order(a.day) - order(b.day)) || String(a.start).localeCompare(String(b.start)) || String(a.dates || '').localeCompare(String(b.dates || '')))
    .map(c => `<li data-row="classes:${c.id}"><span>${c.dates ? '📌' : `יום ${esc(c.day)}׳`} · ${esc(c.start)}–${esc(c.end)} · <b>${esc(c.name)}</b>${c.kind && c.kind !== 'הרצאה' ? ` <span class="badge">${esc(c.kind)}</span>` : ''}<br><small class="mut">${esc([c.lecturer, c.dates ? 'בתאריכים: ' + c.dates.split(/[,\s]+/).filter(Boolean).map(fmtDate).join(', ') : ''].filter(Boolean).join(' · '))}</small></span></li>`).join('')}</ul>`).join('');
  const dates = [['semA_start', 'תחילת סמסטר א׳'], ['semA_end', 'סיום סמסטר א׳'], ['semB_start', 'תחילת סמסטר ב׳'], ['semB_end', 'סיום סמסטר ב׳']];
  return `<section class="card"><h3>📅 סנכרון ליומן Google</h3>${status}</section>${cfHtml}
    <section class="card"><div class="tx-head"><h3>מערכת שעות</h3><button class="btn primary sm" data-add="classes">+ שיעור</button></div>
      ${list || '<p class="empty small">אין עדיין שיעורים.</p>'}
      <p class="mut small">שיעור שבועי חוזר כל שבוע לאורך הסמסטר, חוץ מימים ללא לימודים. שיעור עם "תאריכים מסוימים" נכנס רק בתאריכים האלה.</p></section>
    <section class="card"><h3>תאריכי סמסטר וימים ללא לימודים</h3><form class="form" id="semForm"><div class="bud-grid">
      ${dates.map(([k, l]) => `<label><span>${l}</span><input type="date" name="${k}" value="${esc(Settings.get(k))}"></label>`).join('')}</div>
      <label>ימים ללא לימודים (תאריך או טווח, מופרדים בפסיק)<textarea name="noClass" rows="3" placeholder="2026-12-04..2026-12-07, 2026-12-20">${esc(Settings.get('noClass'))}</textarea></label>
      <button class="btn ghost sm" type="submit">שמירה</button></form></section>`;
}
Object.assign(actions, {
  calOn() { Settings.set('cal_enabled', '1'); Drive.wantCal = true; Drive.sync({ interactive: true }).then(() => render()); render(); },
  calGrant() { Drive.wantCal = true; localStorage.removeItem(TOKEN_KEY); Drive.sync({ interactive: true }).then(() => render()); },
  calOff() { if (UI.confirm('לכבות את הסנכרון ליומן? האירועים שכבר נוצרו יישארו ביומן (אפשר למחוק את היומנים מתוך Google Calendar).')) { Settings.set('cal_enabled', ''); render(); } },
});
const _bindExtraCal = bindExtra;
bindExtra = function (v) {
  _bindExtraCal(v);
  v.querySelectorAll('[data-caltog]').forEach(b => b.addEventListener('click', () => { const k = 'cal_' + b.dataset.caltog; Settings.set(k, Settings.get(k) === '0' || Settings.get(k) === 0 ? '1' : '0'); render(); Drive.schedule(1500); }));
  const sf = $('#semForm', v);
  if (sf) sf.addEventListener('submit', e => { e.preventDefault(); [...new FormData(sf)].forEach(([k, val]) => { if (String(Settings.get(k)) !== String(val)) Settings.set(k, val); }); UI.toast('נשמר'); render(); });
};
