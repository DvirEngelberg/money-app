/* הכסף שלי – מסכים ולוגיקת ממשק */
'use strict';

const State = {
  tab: 'today',
  month: curMonth(),
  catFilter: null,
  search: '',
  shopFilter: 'all',
  docsFilter: 'all',
  sub: null, q: '', year: null, anMode: 'month', docFilter: 'all', docCat: '', cpUsed: false,
};

/* ================= ניווט ================= */
function go(tab) {
  State.tab = tab;
  $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  $('#fab').hidden = !['home', 'analysis'].includes(tab);
  render(); window.scrollTo(0, 0);
}
function render() {
  const v = $('#view');
  const views = { home: viewHome, analysis: viewAnalysis, assets: viewAssets, shopping: viewShopping, more: viewMore };
  v.innerHTML = views[State.tab]();
  bindView(v); bindExtra(v); updateBadge();
}
function monthNav() {
  const next = addMonths(State.month, 1);
  return `<div class="month-nav">
    <button class="icon-btn" data-month="${addMonths(State.month, -1)}" aria-label="חודש קודם">›</button>
    <label class="month-label"><span>${monthLabel(State.month)}</span><input type="month" id="monthPick" value="${State.month}" aria-label="בחירת חודש ושנה"></label>
    <button class="icon-btn" data-month="${next}" aria-label="חודש הבא">‹</button>
  </div>`;
}

/* ================= בית ================= */
function viewHome() {
  const s = Calc.month(State.month);
  const prevB = Store.budgetsOfMonth(addMonths(State.month, -1)).length;
  let hero;
  if (s.budget == null) {
    hero = `<section class="card hero">
      <div class="hero-label">סך הוצאות החודש</div>
      <div class="hero-num">${money(s.total)}</div>
      ${s.oneTime ? `<div class="sub">ללא חד-פעמיים: ${money(s.regular)}</div>` : ''}
      <div class="notice">לא הוגדר תקציב ל${monthLabel(State.month)}.
        <div class="row-btns"><button class="btn primary sm" data-act="budget">הגדרת תקציב</button>
        ${prevB ? '<button class="btn ghost sm" data-act="copyBudget">העתקה מהחודש הקודם</button>' : ''}</div></div>
    </section>`;
  } else {
    const ratio = s.budget ? s.total / s.budget : 0, paceRatio = s.budget ? s.expected / s.budget : 0;
    const diff = s.total - s.expected;
    let pace = '';
    if (s.state === 'current') {
      pace = Math.abs(diff) < s.budget * 0.02 ? '<span class="tag">בקצב מדויק להיום</span>'
        : diff < 0 ? `<span class="tag ok">✓ מתחת לקצב להיום ב-${money(-diff)}</span>`
          : `<span class="tag bad">▲ מעל הקצב להיום ב-${money(diff)}</span>`;
    } else if (s.state === 'past') pace = '<span class="tag">חודש סגור</span>';
    hero = `<section class="card hero">
      <div class="hero-top"><div><div class="hero-label">סך הוצאות החודש</div><div class="hero-num">${money(s.total)}</div>
        <div class="sub">מתוך ${money(s.budget)} · ${s.left >= 0 ? `נותרו ${money(s.left)}` : `<b class="neg">חריגה של ${money(-s.left)}</b>`}</div></div>
        <button class="icon-btn" data-act="budget" aria-label="עריכת תקציב">✎</button></div>
      <div class="pace ${ratio > 1 ? 'over' : ''}">${UI.bar(ratio)}${s.state === 'current' ? `<span class="today" style="right:${Math.min(100, paceRatio * 100)}%" title="הקצב הצפוי להיום"></span>` : ''}</div>
      <div class="pace-row">${pace}${s.state === 'current' ? `<span class="mut">נוצל ${pct(ratio)} · עברו ${pct(s.day / s.dim)} מהחודש</span>` : `<span class="mut">נוצל ${pct(ratio)}</span>`}</div>
      ${s.oneTime ? `<div class="sub">מתוכם חד-פעמיים: ${money(s.oneTime)} · ללא חד-פעמיים: ${money(s.regular)}</div>` : ''}
    </section>`;
  }
  const stats = `<section class="stats">
    <div class="stat"><span>הכנסות</span><b>${money(s.income)}</b></div>
    <div class="stat"><span>יתרה</span><b class="${s.income - s.total < 0 ? 'neg' : 'pos'}">${money(s.income - s.total)}</b></div>
    <div class="stat"><span>שיעור חיסכון</span><b>${s.savingRate == null ? '—' : pct(s.savingRate)}</b></div>
    <div class="stat"><span>ממוצע ליום</span><b>${money(s.perDay)}</b></div>
    ${s.state === 'current' ? `<div class="stat"><span>צפי סוף חודש <small>(הערכה)</small></span><b>${money(s.forecast)}</b></div>` : ''}
    <div class="stat"><span>שוטף ללא דיור</span><b>${money(s.regular - sum(s.exp.filter(r => r.category === HOUSING_CATEGORY && !r.oneTime)))}</b></div>
  </section>`;

  const cats = s.cats.length ? `<section class="card"><h3>לפי קטגוריה</h3><ul class="cats">${s.cats.map(c => {
    const r = c.budget ? c.spent / c.budget : null;
    const status = c.budget == null ? '' : r > 1 ? `<span class="neg">חריגה ${money(c.spent - c.budget)}</span>` : `<span class="mut">נותרו ${money(c.budget - c.spent)}</span>`;
    return `<li class="${State.catFilter === c.name ? 'sel' : ''}" data-cat="${esc(c.name)}"><span class="ci">${c.icon}</span>
      <div class="cb"><div class="cl"><span>${esc(c.name)}</span><b>${money(c.spent)}${c.budget != null ? `<small> / ${money(c.budget)}</small>` : ''}</b></div>
      ${c.budget != null ? UI.bar(r, r > 1 ? 'over' : r > 0.85 ? 'warn' : '') : ''}<div class="cs">${status}</div></div></li>`;
  }).join('')}</ul></section>` : '';

  let list = [...s.exp.map(r => ({ ...r, _t: 'expenses' })), ...s.inc.map(r => ({ ...r, _t: 'income' }))];
  if (State.catFilter) list = list.filter(r => r._t === 'expenses' && (r.category || 'שונות') === State.catFilter);
  if (State.search) { const q = State.search.toLowerCase(); list = list.filter(r => `${r.desc} ${r.note} ${r.category} ${r.type} ${r.amount}`.toLowerCase().includes(q)); }
  list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const groups = {};
  list.forEach(r => (groups[r.date] = groups[r.date] || []).push(r));
  const tx = `<section class="card"><div class="tx-head"><h3>פעולות ${State.catFilter ? `· ${esc(State.catFilter)} <button class="link" data-act="clearCat">הצג הכל</button>` : ''}</h3>
    <input type="search" id="txSearch" placeholder="חיפוש..." value="${esc(State.search)}"></div>
    ${list.length ? Object.entries(groups).map(([d, rows]) => `<div class="day"><div class="day-h">${fmtDate(d)}<span>${(t => t ? money(t) : '')(sum(rows.filter(r => r._t === 'expenses')))}</span></div>
      ${rows.map(r => `<button class="tx" data-edit="${r._t}:${r.id}">
        <span class="ci">${r._t === 'income' ? '💰' : catIcon(r.category)}</span>
        <span class="tx-b"><span class="tx-d">${esc(r.desc || r.category || r.type || 'ללא תיאור')}</span>
        <span class="tx-m">${esc(r._t === 'income' ? r.type || 'הכנסה' : r.category || 'שונות')}${r.method ? ' · ' + esc(r.method) : ''}${r.oneTime ? ' · <span class="badge">חד-פעמי</span>' : ''}${r.receipt || (r._t === 'expenses' && Receipts.isPending(Receipts.key('expenses', r.id))) ? ' · 🧾' : ''}${r._dirty ? ' · <span class="mut" title="ממתין לסנכרון">⟳</span>' : ''}</span></span>
        <b class="${r._t === 'income' ? 'pos' : ''}">${r._t === 'income' ? '+' : ''}${money(r.amount, true)}</b></button>`).join('')}</div>`).join('')
      : `<p class="empty">${s.exp.length + s.inc.length ? 'לא נמצאו פעולות' : 'עדיין אין פעולות בחודש הזה. לחצו על + כדי להוסיף.'}</p>`}
    <button class="btn ghost sm copy-btn" data-act="copyMonth">📋 העתקת הוצאות קבועות מחודש אחר</button>
  </section>`;
  const welcome = !Store.all('expenses').length && !Store.all('income').length && !localStorage.getItem(K('welcomed')) ? `<section class="card welcome">
    <h3>ברוכים הבאים ל"הכסף שלי" 👋</h3>
    <p>אפליקציה אישית למעקב הוצאות, הכנסות ותקציב חודשי. כל מה שמזינים נשמר בטלפון, ועובד גם בלי אינטרנט.</p>
    <ul class="small"><li>לחצו על <b>+</b> כדי להוסיף הוצאה או הכנסה.</li><li>הגדירו תקציב חודשי כללי ותת-תקציב לכל קטגוריה.</li><li>גיבוי לקובץ אקסל בגוגל דרייב הוא אופציונלי, ומופעל מלשונית "עוד".</li></ul>
    <p class="small"><a href="privacy.html">מדיניות פרטיות</a> · <a href="https://github.com/DvirEngelberg/money-app" target="_blank" rel="noopener">קוד המקור</a></p>
    <button class="btn ghost sm" data-act="welcomed">הבנתי</button></section>` : '';
  const al = State.month === curMonth() ? Calc.alerts().filter(a => a.lvl !== 'info') : [];
  const alertsHtml = al.length ? `<section class="card alerts"><div class="tx-head"><h3>🔔 התראות</h3>${al.length > 2 ? `<button class="link" data-goalerts>כל ה-${al.length}</button>` : ''}</div>${alertsList(al.slice(0, 2))}</section>` : '';
  return welcome + monthNav() + alertsHtml + hero + stats + cats + tx;
}

/* ================= ניתוח ================= */
function viewAnalysis() {
  const modes = UI.chips('anMode', [['month', 'חודשי'], ['year', 'שנתי']], State.anMode, 'seg');
  if (State.anMode === 'year') return modes + viewYearly();
  return modes + viewAnalysisMonth() + forecastCard();
}
function viewAnalysisMonth() {
  const ser = Calc.series(State.month, 6);
  const withData = ser.filter(s => s.hasData);
  const withSalary = ser.filter(s => s.salary > 0);
  const avgSal = withSalary.length ? sum(withSalary, s => s.salary) / withSalary.length : 0;
  const avgExp = withData.length ? sum(withData, s => s.exp) / withData.length : 0;
  const avgInc = withData.length ? sum(withData, s => s.inc) / withData.length : 0;
  const rate = avgInc ? (avgInc - avgExp) / avgInc : null;
  if (!withData.length) return monthNav() + `<section class="card"><p class="empty">אין נתוני הוצאות לניתוח. הוסיפו הוצאות והכנסות ונתחיל לראות תמונה.</p></section>`;

  const top = `<section class="card"><h3>חצי שנה אחרונה</h3>
    <div class="stats in">
      <div class="stat"><span>שיעור חיסכון</span><b>${rate == null ? '—' : pct(rate)}</b></div>
      <div class="stat"><span>משכורת ממוצעת</span><b>${money(avgSal)}</b><small>${withSalary.length} מתוך 6 חודשים עם משכורת</small></div>
      <div class="stat"><span>הוצאות ממוצעות</span><b>${money(avgExp)}</b></div>
      <div class="stat"><span>נחסך בממוצע</span><b class="${avgInc - avgExp < 0 ? 'neg' : 'pos'}">${money(avgInc - avgExp)}</b></div>
    </div>${barChart(ser)}
    <details class="tbl"><summary>הצגה כטבלה</summary><table><tr><th>חודש</th><th>הכנסות</th><th>הוצאות</th><th>יתרה</th></tr>
      ${ser.slice().reverse().map(s => `<tr><td>${monthLabel(s.m, true)}</td><td>${money(s.inc)}</td><td>${money(s.exp)}</td><td>${money(s.inc - s.exp)}</td></tr>`).join('')}</table></details>
  </section>`;

  const fv = Calc.fixedVariable(State.month);
  const fvHtml = fv ? `<section class="card"><h3>קבועות מול משתנות · ${monthLabel(State.month)}</h3>
    <p class="mut small">הוצאות שחוזרות כמעט כל חודש (אותו תיאור ואותה קטגוריה) נחשבות קבועות.</p>
    <div class="split"><i style="flex:${fv.fixed || 0.0001}" class="s-fixed"></i><i style="flex:${fv.variable || 0.0001}" class="s-var"></i></div>
    <div class="legend"><span><i class="k s-fixed"></i>קבועות ${money(fv.fixed)}</span><span><i class="k s-var"></i>משתנות ${money(fv.variable)}</span></div>
    ${fv.items.length ? `<ul class="plain">${fv.items.slice(0, 8).map(([d, v]) => `<li><span>${esc(d)}</span><b>${money(v)}</b></li>`).join('')}</ul>` : ''}
  </section>` : `<section class="card"><h3>קבועות מול משתנות</h3><p class="mut small">נדרשים לפחות 3 חודשי נתונים לזיהוי הוצאות קבועות.</p></section>`;

  const cv = Calc.catVsAvg(State.month);
  const maxV = Math.max(1, ...cv.map(c => Math.max(c.spent, c.avg || 0)));
  const cvHtml = cv.length ? `<section class="card"><h3>קטגוריות מול ממוצע 3 חודשים</h3><ul class="hbars">${cv.map(c => {
    const d = c.avg ? (c.spent - c.avg) / c.avg : null;
    return `<li><div class="cl"><span>${c.icon} ${esc(c.name)}</span><b>${money(c.spent)}</b></div>
      <div class="hb"><i style="width:${c.spent / maxV * 100}%"></i>${c.avg ? `<s style="right:${c.avg / maxV * 100}%" title="ממוצע"></s>` : ''}</div>
      ${d == null ? '' : `<div class="cs ${d > 0.1 ? 'neg' : d < -0.1 ? 'pos' : 'mut'}">${d > 0 ? '▲' : '▼'} ${pct(Math.abs(d))} ${d > 0 ? 'יותר' : 'פחות'} מהממוצע (${money(c.avg)})</div>`}</li>`;
  }).join('')}</ul><p class="mut small">הקו האנכי מסמן את הממוצע של 3 החודשים הקודמים.</p></section>` : '';

  const tr = Calc.trends(State.month);
  const trHtml = `<section class="card"><h3>מגמות שקטות</h3>${tr == null ? '<p class="mut small">נדרשים לפחות 4 חודשי נתונים לזיהוי מגמות.</p>'
    : tr.length ? `<ul class="plain">${tr.map(t => `<li><span>${t.icon} ${esc(t.name)}</span><b class="${t.up ? 'neg' : 'pos'}">${t.up ? '▲' : '▼'} ${money(t.from)} ← ${money(t.to)}</b></li>`).join('')}</ul><p class="mut small">ממוצע 3 החודשים האחרונים מול 3 החודשים שלפניהם.</p>`
      : '<p class="mut small">אין שינויים משמעותיים בקטגוריות ב-3 החודשים האחרונים.</p>'}</section>`;

  return monthNav() + top + fvHtml + cvHtml + trHtml;
}

/* ================= נכסים ================= */
function viewAssets() {
  const a = Calc.assets();
  const sec = (title, table, rows, line, totals, addLabel) => `<section class="card"><div class="tx-head"><h3>${title}</h3><button class="btn ghost sm" data-add="${table}">+ ${addLabel}</button></div>
    ${totals || ''}${rows.length ? `<ul class="plain clickable">${rows.map(r => `<li data-row="${table}:${r.id}">${line(r)}</li>`).join('')}</ul>` : '<p class="empty small">אין נתונים עדיין.</p>'}</section>`;
  return `<section class="card hero"><div class="hero-label">שווי נקי משוער</div><div class="hero-num">${money(a.netWorth)}</div>
      <div class="sub">השקעות אחרי מס + פנסיה וחסכונות − משכנתא</div></section>`
    + sec('תיק השקעות', 'investments', a.inv, r => {
      const p = (Number(r.value) || 0) - (Number(r.cost) || 0);
      return `<span>${esc(r.name)}${r.symbol ? ` <small class="mut">${esc(r.symbol)}</small>` : ''}${r.account ? `<br><small class="mut">${esc(r.account)}</small>` : ''}</span><b>${money(r.value)}<br><small class="${p >= 0 ? 'pos' : 'neg'}">${p >= 0 ? '+' : ''}${money(p)}</small></b>`;
    }, a.inv.length ? `<div class="stats in">
        <div class="stat"><span>שווי נוכחי</span><b>${money(a.invValue)}</b></div>
        <div class="stat"><span>עלות רכישה</span><b>${money(a.invCost)}</b></div>
        <div class="stat"><span>${a.profit >= 0 ? 'רווח' : 'הפסד'}</span><b class="${a.profit >= 0 ? 'pos' : 'neg'}">${money(a.profit)}${a.invCost ? ` <small>(${pct(a.profit / a.invCost, 1)})</small>` : ''}</b></div>
        <div class="stat"><span>שווי לאחר מס</span><b>${money(a.afterTax)}</b><small>מס משוער ${money(a.tax)}</small></div></div>
        <p class="mut small">הערכה בלבד: מס 25% על הרווח הכולל, בלי הצמדה למדד ובלי עמלות.</p>` : '', 'נייר')
    + sec('פנסיה וחסכונות', 'savings', a.sav, r => `<span>${esc(r.type || '')}${r.provider ? ` · ${esc(r.provider)}` : ''}${r.valueDate ? `<br><small class="mut">עודכן ${fmtDate(r.valueDate)}</small>` : ''}</span><b>${money(r.balance)}${r.monthly ? `<br><small class="mut">${money(r.monthly)} לחודש</small>` : ''}</b>`,
      a.sav.length ? `<div class="stats in"><div class="stat"><span>סה״כ</span><b>${money(a.savTotal)}</b></div><div class="stat"><span>הפקדות חודשיות</span><b>${money(a.savMonthly)}</b></div></div>` : '', 'חיסכון')
    + sec('משכנתא', 'mortgage', a.mort, r => `<span>${esc(r.track || 'מסלול')}${r.rate !== '' ? ` · ${r.rate}%` : ''}${r.endDate ? `<br><small class="mut">עד ${fmtDate(r.endDate)}</small>` : ''}</span><b>${money(r.balance)}${r.payment ? `<br><small class="mut">${money(r.payment)} לחודש</small>` : ''}</b>`,
      a.mort.length ? `<div class="stats in"><div class="stat"><span>יתרה לסילוק</span><b>${money(a.mortTotal)}</b></div><div class="stat"><span>החזר חודשי</span><b>${money(a.mortPayment)}</b></div></div>` : '', 'מסלול')
    + sec('ביטוחים', 'insurance', a.ins, r => `<span>${esc(r.type || '')}${r.company ? ` · ${esc(r.company)}` : ''}${r.renewal ? `<br><small class="mut">חידוש ${fmtDate(r.renewal)}</small>` : ''}</span><b>${money(r.premium, true)}<br><small class="mut">לחודש</small></b>`,
      a.ins.length ? `<div class="stats in"><div class="stat"><span>פרמיות חודשיות</span><b>${money(a.insMonthly)}</b></div><div class="stat"><span>פרמיות שנתיות</span><b>${money(a.insMonthly * 12)}</b></div></div>` : '', 'ביטוח');
}

/* ================= קניות ================= */
function viewShopping() {
  const all = Store.all('shopping').filter(r => !r.trip).sort((a, b) => (a.bought - b.bought) || String(a.name).localeCompare(String(b.name), 'he'));
  const total = sum(all, r => (Number(r.price) || 0) * (Number(r.qty) || 1));
  const left = sum(all.filter(r => !r.bought), r => (Number(r.price) || 0) * (Number(r.qty) || 1));
  const done = all.filter(r => r.bought).length;
  const list = all.filter(r => State.shopFilter === 'all' || (State.shopFilter === 'open' ? !r.bought : r.bought));
  return `<section class="card hero"><div class="hero-top"><div><div class="hero-label">רשימת קניות</div><div class="hero-num">${all.length - done}<small> פריטים נשאר לאסוף</small></div></div></div>
      ${UI.bar(all.length ? done / all.length : 0)}<div class="pace-row"><span class="mut">התקדמות ${done}/${all.length}</span><span class="mut">סה״כ עגלה ${money(total)}</span></div></section>
    <form class="card add-line" id="shopAdd"><input name="name" placeholder="הקלידו פריט להוספה..." autocomplete="off" list="shopHist"><input name="qty" inputmode="decimal" placeholder="כמות" class="w-s"><button class="btn primary" type="submit">הוסף</button>
      <datalist id="shopHist">${[...new Set(Store.all('shopping').map(r => r.name))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></form>
    <section class="card">${UI.chips('shopFilter', [['all', 'הכל'], ['open', 'לא נקנה'], ['done', 'נקנה']], State.shopFilter)}
      ${list.length ? `<ul class="shop">${list.map(r => `<li class="${r.bought ? 'done' : ''}">
        <button class="check" data-toggle="${r.id}" aria-label="סימון כנקנה">${r.bought ? '✓' : ''}</button>
        <button class="sname" data-row="shopping:${r.id}">${esc(r.name)}${Number(r.qty) > 1 ? ` <small>×${r.qty}</small>` : ''}</button>
        <span class="mut">${r.price ? money((Number(r.price) || 0) * (Number(r.qty) || 1), true) : ''}</span></li>`).join('')}</ul>` : '<p class="empty">הרשימה ריקה.</p>'}
      <div class="row-btns"><button class="btn ghost sm" data-act="shareShop">שתף רשימה</button><button class="btn primary sm" data-act="closeTrip" ${done ? '' : 'disabled'}>📦 סגירת קנייה</button><button class="btn ghost sm" data-act="clearBought" ${done ? '' : 'disabled'}>נקה שנקנו</button></div>
      <div class="pace-row"><span>נותר לשלם: <b>${money(left)}</b></span><span>סה״כ: <b>${money(total)}</b></span></div>
    </section>`;
}

/* ================= עוד ================= */
function viewSyncSettings() {
  const m = Store.data.meta;
  const syncBox = Drive.connected()
    ? `<p>מחובר כ-<b dir="ltr">${esc(m.email || '')}</b></p>
       <p class="mut small">סנכרון אחרון: ${m.lastSync ? new Date(m.lastSync).toLocaleString('he-IL') : 'עדיין לא'} · ממתינים: ${Store.dirtyCount()}${(m.pendingReceipts || []).length ? ` · קבצים: ${(m.pendingReceipts || []).length}` : ''}</p>
       <div class="row-btns"><button class="btn primary sm" data-act="sync">סנכרן עכשיו</button>
       ${Drive.folderUrl() ? `<a class="btn ghost sm" href="${Drive.folderUrl()}" target="_blank" rel="noopener">פתח את התיקייה בדרייב</a>` : ''}
       <button class="btn ghost sm" data-act="disconnect">ניתוק</button></div>`
    : `<p class="mut small">הנתונים שמורים כרגע רק בטלפון. בחיבור לגוגל האפליקציה תיצור בדרייב תיקייה בשם "${APP.folderName}" עם קובץ האקסל, ותקבל גישה רק לה.</p>
       <button class="btn primary" data-act="connect">גיבוי וסנכרון לגוגל דרייב</button>
       <p class="mut small"><a href="privacy.html">מה האפליקציה עושה עם ההרשאה?</a></p>`;
  return `    ${isStandalone() ? '' : `<section class="card"><h3>התקנה כאפליקציה</h3>
      ${installEvt ? '<button class="btn primary" data-act="install">📲 התקנת האפליקציה בטלפון</button>'
        : '<p class="mut small">בכרום: תפריט ⋮ ← "הוספה למסך הבית" / "התקנת אפליקציה". האפשרות לא קיימת בכרטיסיית גלישה בסתר (אינקוגניטו) ולא בדפדפן פנימי של אפליקציה אחרת.</p>'}</section>`}
    <section class="card"><h3>סנכרון עם Google Drive</h3>${syncBox}</section>
    <section class="card"><h3>הגדרות</h3>
      <div class="set-row"><span>מראה</span>${UI.chips('theme', [['auto', 'אוטומטי'], ['light', 'בהיר'], ['dark', 'כהה']], localStorage.getItem(K('theme')) || 'auto')}</div>
      <div class="row-btns"><button class="btn ghost sm" data-act="budget">תקציב ${monthLabel(State.month)}</button>
      <button class="btn primary sm" data-act="exportAll">📦 ייצוא מלא (ZIP)</button>
      <button class="btn ghost sm" data-act="export">הורדת קובץ אקסל בלבד</button>
      ${ENV.beta ? '<a class="btn ghost sm" href="../">↩️ חזרה לגרסה הרגילה</a>' : '<a class="btn ghost sm" href="beta/">🧪 גרסת הבדיקה</a>'}
      <label class="btn ghost sm">ייבוא מקובץ אקסל<input type="file" id="importFile" accept=".xlsx,.xls" hidden></label></div>
      <button class="btn ghost sm" data-act="whatsNew">✨ מה חדש בגרסה 2.0</button>
      <button class="btn ghost sm danger-t" data-act="wipeDevice">🧹 מחיקת הנתונים מהמכשיר הזה</button>
      <p class="mut small">גרסה ${APP.version}${ENV.label}</p></section>`;
}

/* ================= אירועים ================= */
function bindView(v) {
  v.querySelectorAll('[data-month]').forEach(b => b.addEventListener('click', () => { State.month = b.dataset.month; State.catFilter = null; render(); }));
  const mp = $('#monthPick', v); if (mp) mp.addEventListener('change', () => { if (mp.value) { State.month = mp.value; State.catFilter = null; render(); } });
  v.querySelectorAll('[data-cat]').forEach(li => li.addEventListener('click', () => { State.catFilter = State.catFilter === li.dataset.cat ? null : li.dataset.cat; render(); }));
  v.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => { const [t, id] = b.dataset.edit.split(':'); openEntry(t, Store.get(t, id)); }));
  v.querySelectorAll('[data-row]').forEach(li => li.addEventListener('click', () => {
    const [t, id] = li.dataset.row.split(':');
    if (ROW_EDITORS[t]) return ROW_EDITORS[t](Store.get(t, id));
    UI.editRow(t, Store.get(t, id), ROW_TITLES[t], render);
  }));
  v.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
    const t = b.dataset.add; const titles = ADD_TITLES;
    if (ROW_EDITORS[t]) return ROW_EDITORS[t](null);
    const lastShift = Store.all('shifts').sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
    const defaults = { docs: { date: todayISO() }, investments: { valueDate: todayISO() }, savings: { valueDate: todayISO() }, coupons: { type: 'קופון' }, goals: { kind: 'חיסכון', saved: 0 },
      shifts: { date: State.month === curMonth() ? todayISO() : `${State.month}-01`, type: 'רגילה', start: lastShift ? lastShift.start : '09:00', end: lastShift ? lastShift.end : '17:00', breakMin: lastShift ? lastShift.breakMin : 30 } };
    UI.editRow(t, { ...(defaults[t] || {}), ...(ADD_DEFAULTS[t] ? ADD_DEFAULTS[t]() : {}) }, titles[t], render);
  }));
  const ga = $('[data-goalerts]', v); if (ga) ga.addEventListener('click', () => { State.sub = 'alerts'; go('more'); });
  const ts = $('#txSearch', v);
  if (ts) ts.addEventListener('input', () => { State.search = ts.value; clearTimeout(ts._t); ts._t = setTimeout(() => { const pos = ts.selectionStart; render(); const n = $('#txSearch'); n.focus(); n.setSelectionRange(pos, pos); }, 250); });
  v.querySelectorAll('.col[data-tip]').forEach(g => g.addEventListener('click', () => UI.tip(g, g.dataset.tip)));
  UI.bindChips(v, (name, val) => {
    if (name === 'shopFilter') { State.shopFilter = val; render(); }
    if (name === 'docsFilter') { State.docsFilter = val; render(); }
    if (name === 'theme') setTheme(val);
  });
  const sa = $('#shopAdd', v);
  if (sa) sa.addEventListener('submit', e => {
    e.preventDefault(); const name = sa.name.value.trim(); if (!name) return;
    /* פריט שכבר קנינו בעבר: לוקחים ממנו מחיר וקישור למוצר (העדכני ביותר) */
    const prev = Store.all('shopping').filter(r => r.name === name).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
    Store.put('shopping', { name, qty: sa.qty.value || 1, price: prev ? (prev.refprice || prev.price) : '', codes: prev ? prev.codes || '' : '', bought: false }); render(); $('#shopAdd input').focus();
  });
  v.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => { const r = Store.get('shopping', b.dataset.toggle); Store.put('shopping', { ...r, bought: !r.bought }); render(); }));
  const imp = $('#importFile', v); if (imp) imp.addEventListener('change', () => importXlsx(imp.files[0]));
  v.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => actions[b.dataset.act] && actions[b.dataset.act]()));
}

let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; updateInstallBanner(); if (State.tab === 'more') render(); });
window.addEventListener('appinstalled', () => { installEvt = null; updateInstallBanner(); UI.toast('האפליקציה הותקנה'); });
function updateInstallBanner() {
  let b = $('#installBanner');
  if (!installEvt || isStandalone() || localStorage.getItem(K('hideInstall'))) { if (b) b.remove(); return; }
  if (b) return;
  b = document.createElement('div'); b.id = 'installBanner'; b.className = 'install-banner';
  b.innerHTML = '<span>📲 להתקין את "הכסף שלי" כאפליקציה?</span><button class="btn primary sm" data-i="go">התקנה</button><button class="icon-btn" data-i="x" aria-label="סגירה">✕</button>';
  b.addEventListener('click', e => { const a = e.target.closest('[data-i]'); if (!a) return; if (a.dataset.i === 'go') actions.install(); else { localStorage.setItem(K('hideInstall'), '1'); b.remove(); } });
  document.body.appendChild(b);
}

const actions = {
  copyMonth: () => openCopyMonth(addMonths(State.month, -1), State.month),
  welcomed() { localStorage.setItem(K('welcomed'), '1'); render(); },
  async install() {
    if (!installEvt) { UI.toast('בתפריט ⋮ של כרום בחרו "הוספה למסך הבית"'); return; }
    installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; updateInstallBanner(); render();
    if (r.outcome === 'accepted') UI.toast('מתקין...');
  },
  budget: () => openBudget(State.month),
  copyBudget() {
    const prev = Store.budgetsOfMonth(addMonths(State.month, -1));
    prev.forEach(b => Store.setBudget(State.month, b.category, b.amount));
    UI.toast(`התקציב הועתק ל${monthLabel(State.month)}`); render();
  },
  clearCat() { State.catFilter = null; render(); },
  connect: () => Drive.connect(),
  sync: () => Drive.sync({ interactive: true }),
  disconnect() { if (UI.confirm('לנתק את החיבור לגוגל? הנתונים יישארו בטלפון ובדרייב.')) { Drive.disconnect(); render(); } },
  export() {
    const buf = XL.build(Store.data.tables);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: XLSX_MIME }));
    a.download = APP.fileName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },
  clearBought() { Store.all('shopping').filter(r => r.bought && !r.trip).forEach(r => Store.remove('shopping', r.id)); render(); },
  async shareShop() {
    const items = Store.all('shopping').filter(r => !r.bought && !r.trip);
    const text = 'רשימת קניות:\n' + items.map(r => `• ${r.name}${Number(r.qty) > 1 ? ' ×' + r.qty : ''}`).join('\n');
    try { if (navigator.share) await navigator.share({ title: 'רשימת קניות', text }); else { await navigator.clipboard.writeText(text); UI.toast('הרשימה הועתקה'); } } catch (e) { }
  },
};

async function importXlsx(file) {
  if (!file) return;
  try {
    const parsed = XL.parse(await file.arrayBuffer());
    if (!parsed.foundSheets) { UI.toast('לא נמצאו בקובץ גיליונות במבנה של האפליקציה'); return; }
    let n = 0;
    for (const t of Object.keys(TABLES)) for (const r of Object.values(parsed.tables[t])) { if (!Store.data.tables[t][r.id]) { Store.put(t, r); n++; } }
    UI.toast(`יובאו ${n} רשומות חדשות`); render(); Drive.schedule(500);
  } catch (e) { console.error(e); UI.toast('שגיאה בפענוח קובץ אקסל'); }
}

/* כותרות טפסים וברירות מחדל – מודולים יכולים להוסיף כאן */
const ROW_TITLES = { investments: 'נייר ערך', savings: 'חיסכון', mortgage: 'מסלול משכנתא', insurance: 'ביטוח', docs: 'מוצר / אחריות', shopping: 'פריט', documents: 'מסמך', coupons: 'קופון / שובר', goals: 'יעד', shifts: 'משמרת', classes: 'שיעור', books: 'ספר', loans: 'השאלה' };
const ADD_TITLES = { investments: 'נייר ערך חדש', savings: 'חיסכון חדש', mortgage: 'מסלול משכנתא', insurance: 'ביטוח חדש', docs: 'מוצר / אחריות', documents: 'מסמך חדש', coupons: 'קופון / שובר / גיפטקארד', goals: 'יעד חדש', shifts: 'משמרת חדשה', classes: 'שיעור חדש', books: 'ספר חדש' };
const ADD_DEFAULTS = {}; // table -> () => row
const ROW_EDITORS = {}; // table -> row => פתיחת טופס מותאם (במקום הטופס הגנרי)

/* ================= הוספת/עריכת הוצאה או הכנסה ================= */
function openEntry(table = 'expenses', row = null, opts = {}) {
  const isEdit = !!(row && row.id);
  row = { date: todayISO(), method: localStorage.getItem(K('lastMethod')) || 'אשראי', ...(row || {}) };
  let kind = table, catTouched = isEdit;
  let rc = null; // מצב הקבלה בטופס
  const descs = [...new Set(Store.all('expenses').map(r => r.desc).filter(Boolean))].slice(-300);
  const html = () => `<h2>${isEdit ? 'עריכה' : 'הוספה'}</h2>
    ${isEdit ? '' : UI.chips('kind', [['expenses', 'הוצאה'], ['income', 'הכנסה']], kind, 'seg')}
    <form class="form" id="entry">
      <input class="amount" name="amount" inputmode="decimal" placeholder="₪0" value="${esc(row.amount ?? '')}" aria-label="סכום" required>
      <label>תיאור<input name="desc" list="descList" value="${esc(row.desc || '')}" autocomplete="off" placeholder="${kind === 'expenses' ? 'למשל: סופר, דלק, ארנונה' : 'למשל: משכורת דצמבר'}"></label>
      <datalist id="descList">${descs.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
      ${kind === 'expenses' ? '<div class="receipt" id="rcpt"></div>' : ''}
      ${kind === 'expenses'
    ? `<div class="lbl">קטגוריה</div>${UI.chips('category', CATEGORIES.map(c => [c.name, `${c.icon} ${c.name}`]), row.category || '', 'grid')}
         <div class="lbl">אמצעי תשלום</div>${UI.chips('method', PAY_METHODS, row.method || '')}
         <label class="row-check"><input type="checkbox" name="oneTime" ${row.oneTime ? 'checked' : ''}> הוצאה חד-פעמית (לא חלק מהשוטף)</label>`
    : `<div class="lbl">סוג</div>${UI.chips('type', INCOME_TYPES, row.type || 'משכורת')}`}
      <label>תאריך<input type="date" name="date" value="${esc(row.date || todayISO())}" required></label>
      <label>הערה<input name="note" value="${esc(row.note || '')}"></label>
      <div class="form-actions"><button class="btn primary" type="submit">שמירה</button>
        ${isEdit ? '<button class="btn danger" type="button" data-del>מחיקה</button>' : ''}<button class="btn ghost" type="button" data-close>ביטול</button></div>
      ${!isEdit && kind === 'expenses' ? '<button class="btn ghost sm split-btn" type="button" data-shared>👥 שילמתי גם על אחרים (רק החלק שלי ייחשב כהוצאה)</button>' : ''}
      ${row.ref && /^debt:/.test(row.ref) ? '<p class="mut small">🤝 זה החלק שלך בהוצאה משותפת. החובות של האחרים בעמוד "חובות".</p>' : ''}
      ${row.ref && /^sub:/.test(row.ref) ? '<p class="mut small">🔁 נרשם ממנוי.</p>' : ''}
      ${isEdit && table === 'expenses' ? '<button class="btn ghost sm split-btn" type="button" data-split>✂️ פיצול ההוצאה (למשל: חלק מהקנייה הוא ציוד לבית)</button>' : ''}
      ${isEdit ? `<button class="btn ghost sm split-btn" type="button" data-dup>📋 העתקה לחודש הבא (${monthLabel(addMonths(monthOf(row.date) || State.month, 1))})</button>` : ''}
    </form>`;
  const mount = root => {
    const f = $('#entry', root);
    const rbox = $('#rcpt', root);
    if (rbox) { const prev = rc; rc = attachWidget(rbox, { link: row.receipt, key: row.id ? Receipts.key('expenses', row.id) : null, preset: prev ? null : opts.preset }); if (prev && (prev.blob || prev.remove)) { Object.assign(rc, { blob: prev.blob, url: prev.url, remove: prev.remove }); rc.redraw(); } }
    if (!isEdit) setTimeout(() => f.amount.focus(), 120);
    UI.bindChips(root, (name, val) => {
      if (name === 'kind') { kind = val; row = { ...row, amount: f.amount.value, desc: f.desc.value, date: f.date.value }; $('#sheetBody').innerHTML = html(); mount($('#sheetBody')); }
      if (name === 'category') catTouched = true;
    });
    f.desc.addEventListener('input', () => {
      if (kind !== 'expenses' || catTouched) return;
      const d = f.desc.value.trim();
      const prev = Store.all('expenses').filter(r => r.desc === d).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
      const c = prev ? prev.category : guessCategory(d);
      if (c) $$('[data-chips="category"] .chip', root).forEach(ch => ch.classList.toggle('on', ch.dataset.val === c));
      if (prev && prev.method) $$('[data-chips="method"] .chip', root).forEach(ch => ch.classList.toggle('on', ch.dataset.val === prev.method));
    });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const amount = normNum(f.amount.value);
      if (amount === '' || amount <= 0) { UI.toast('נא להזין סכום'); f.amount.focus(); return; }
      const out = { ...row, amount, desc: f.desc.value.trim(), date: f.date.value, note: f.note.value.trim() };
      if (kind === 'expenses') {
        out.category = UI.chipVal(root, 'category') || guessCategory(out.desc) || 'שונות';
        out.method = UI.chipVal(root, 'method'); out.oneTime = f.oneTime.checked;
        if (out.method) localStorage.setItem(K('lastMethod'), out.method);
      } else out.type = UI.chipVal(root, 'type') || 'אחר';
      if (isEdit && table !== kind) { Store.remove(table, row.id); Receipts.del(Receipts.key(table, row.id)).catch(() => { }); delete out.id; out.receipt = ''; }
      if (!out.id) out.id = uid();
      if (kind === 'expenses') commitAttach(rc, 'expenses', out);
      Store.put(kind, out);
      UI.closeSheet(); UI.toast(isEdit ? 'עודכן' : `נוסף: ${money(amount, true)}`);
      if (monthOf(out.date) !== State.month && !isEdit) State.month = monthOf(out.date);
      render();
    });
    const dup = $('[data-dup]', root);
    if (dup) dup.addEventListener('click', () => {
      const src = Store.get(table, row.id), to = addMonths(monthOf(src.date), 1);
      const n = copyRows([{ t: table, r: src }], to);
      UI.closeSheet(); UI.toast(`הועתק ל${monthLabel(to)}`); State.month = to; render();
    });
    const shb = $('[data-shared]', root);
    if (shb) shb.addEventListener('click', () => openShared({ total: f.amount.value, desc: f.desc.value, date: f.date.value, category: UI.chipVal(root, 'category') || undefined }));
    const sp = $('[data-split]', root);
    if (sp) sp.addEventListener('click', () => openSplit(Store.get('expenses', row.id)));
    const del = $('[data-del]', root);
    if (del) del.addEventListener('click', () => { if (UI.confirm('למחוק את הפעולה?')) { Store.remove(table, row.id); Receipts.del(Receipts.key(table, row.id)).catch(() => { }); UI.closeSheet(); render(); } });
  };
  UI.openSheet(html(), mount);
}

/* ================= העתקת הוצאות בין חודשים ================= */
const RECURRING_CATS = ['דיור', 'חשבונות', 'תקשורת', 'חינוך ולימודים', 'ביטוח', 'בנק ועמלות', 'ילדים'];
const sameKey = r => `${(r.desc || '').trim().toLowerCase()}|${r.category || r.type || ''}`;
function shiftDate(iso, toMonth) {
  const day = Math.min(Number((iso || '').slice(8, 10)) || 1, daysInMonth(toMonth));
  return `${toMonth}-${pad(day)}`;
}
function copyRows(items, toMonth) {
  items.forEach(({ t, r, amount }) => {
    const { id, updatedAt, receipt, _dirty, _del, ...rest } = r;
    Store.put(t, { ...rest, amount: amount ?? r.amount, date: shiftDate(r.date, toMonth), receipt: '', note: r.note && !/^הועתק מ/.test(r.note) ? r.note : `הועתק מ${monthLabel(monthOf(r.date))}` });
  });
  return items.length;
}
function openCopyMonth(from, to) {
  const rows = [...Store.all('expenses').filter(r => monthOf(r.date) === from).map(r => ({ t: 'expenses', r })),
    ...Store.all('income').filter(r => monthOf(r.date) === from).map(r => ({ t: 'income', r }))]
    .sort((a, b) => (a.t === b.t ? 0 : a.t === 'income' ? 1 : -1) || (a.r.date || '').localeCompare(b.r.date || ''));
  const existing = new Set([...Store.all('expenses'), ...Store.all('income')].filter(r => monthOf(r.date) === to).map(sameKey));
  const fixedDesc = new Set(((Calc.fixedVariable(from) || {}).items || []).map(([d]) => d));
  const pre = x => !existing.has(sameKey(x.r)) && !x.r.oneTime && (x.t === 'expenses' ? (RECURRING_CATS.includes(x.r.category) || fixedDesc.has(x.r.desc)) : false);
  const months = [...new Set([...Store.all('expenses'), ...Store.all('income')].map(r => monthOf(r.date)).filter(m => m && m !== to))].sort().reverse();
  if (!months.includes(from)) months.unshift(from);
  const html = `<h2>📋 העתקה ל${monthLabel(to)}</h2>
    <label class="form">מאיזה חודש להעתיק?<select id="cpFrom">${months.map(m => `<option value="${m}"${m === from ? ' selected' : ''}>${monthLabel(m)}</option>`).join('')}</select></label>
    ${rows.length ? `<p class="mut small">סימנתי מראש הוצאות שנראות קבועות (דיור, חשבונות, תקשורת, לימודים, ביטוח). אפשר לשנות סכום לפני ההעתקה. היום בחודש נשמר.</p>
    <div class="row-btns"><button class="btn ghost sm" type="button" data-all="1">סימון הכל</button><button class="btn ghost sm" type="button" data-all="0">ניקוי</button></div>
    <ul class="copy-list">${rows.map((x, i) => { const dup = existing.has(sameKey(x.r)); return `<li class="${dup ? 'dup' : ''}">
      <label class="row-check"><input type="checkbox" data-i="${i}"${pre(x) ? ' checked' : ''}>
        <span>${x.t === 'income' ? '💰' : catIcon(x.r.category)} ${esc(x.r.desc || x.r.category || x.r.type || 'ללא תיאור')}<br><small class="mut">${fmtDate(x.r.date)} → ${fmtDate(shiftDate(x.r.date, to))}${x.r.oneTime ? ' · חד-פעמי' : ''}${dup ? ' · <b>כבר קיים ב' + monthLabel(to) + '</b>' : ''}</small></span></label>
      <input class="cp-amt" inputmode="decimal" data-amt="${i}" value="${x.r.amount}"></li>`; }).join('')}</ul>
    <div class="form-actions"><button class="btn primary" type="button" data-go-copy>העתקה (<span id="cpN">0</span>)</button><button class="btn ghost" type="button" data-close>ביטול</button></div>`
    : `<p class="empty">אין פעולות ב${monthLabel(from)}.</p>`}`;
  UI.openSheet(html, root => {
    $('#cpFrom', root).addEventListener('change', e => openCopyMonth(e.target.value, to));
    const boxes = $$('[data-i]', root), cnt = () => { const n = boxes.filter(b => b.checked).length; const el = $('#cpN', root); if (el) el.textContent = n; };
    boxes.forEach(b => b.addEventListener('change', cnt)); cnt();
    $$('[data-all]', root).forEach(b => b.addEventListener('click', () => { boxes.forEach(x => { x.checked = b.dataset.all === '1'; }); cnt(); }));
    const go = $('[data-go-copy]', root);
    if (go) go.addEventListener('click', () => {
      const sel = boxes.filter(b => b.checked).map(b => { const i = Number(b.dataset.i); return { ...rows[i], amount: normNum($(`[data-amt="${i}"]`, root).value) || rows[i].r.amount }; });
      if (!sel.length) return UI.toast('לא נבחרו פעולות');
      copyRows(sel, to); UI.closeSheet(); UI.toast(`הועתקו ${sel.length} פעולות ל${monthLabel(to)}`); State.month = to; render();
    });
  });
}

/* ================= פיצול הוצאה ================= */
function openSplit(row) {
  if (!row) return;
  const total = Number(row.amount) || 0;
  const html = `<h2>✂️ פיצול הוצאה</h2>
    <p class="mut">${esc(row.desc || row.category)} · ${fmtDate(row.date)} · סה"כ <b>${money(total, true)}</b></p>
    <form class="form" id="splitForm">
      <label>כמה מתוך הסכום להעביר לחלק נפרד?<input class="amount" name="amt" inputmode="decimal" placeholder="₪0"></label>
      <p class="small" id="splitLeft"></p>
      <label>תיאור לחלק החדש<input name="desc" placeholder="למשל: סט סירים, צלחות"></label>
      <div class="lbl">קטגוריה לחלק החדש</div>${UI.chips('category', CATEGORIES.map(c => [c.name, `${c.icon} ${c.name}`]), 'ציוד לבית', 'grid')}
      <label class="row-check"><input type="checkbox" name="oneTime" checked> חד-פעמי (לא חלק מהמחייה השוטפת)</label>
      <div class="form-actions"><button class="btn primary" type="submit">פיצול</button><button class="btn ghost" type="button" data-close>ביטול</button></div>
    </form>
    <p class="mut small">ההוצאה המקורית תקטן בסכום הזה, וייווצר חלק חדש באותו תאריך, עם אותו אמצעי תשלום ואותה קבלה. אפשר לפצל שוב כמה פעמים שצריך.</p>`;
  UI.openSheet(html, root => {
    const f = $('#splitForm', root); UI.bindChips(root);
    const upd = () => { const a = Number(normNum(f.amt.value)) || 0; $('#splitLeft', root).innerHTML = a ? (a < total ? `ב"${esc(row.desc || row.category)}" יישארו <b>${money(total - a, true)}</b>` : '<span class="neg">הסכום חייב להיות קטן מסכום ההוצאה</span>') : ''; };
    f.amt.addEventListener('input', upd); setTimeout(() => f.amt.focus(), 100);
    f.desc.addEventListener('input', () => { const c = guessCategory(f.desc.value); if (c) $$('[data-chips="category"] .chip', root).forEach(ch => ch.classList.toggle('on', ch.dataset.val === c)); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const a = Math.round((Number(normNum(f.amt.value)) || 0) * 100) / 100;
      if (!(a > 0 && a < total)) { UI.toast('נא להזין סכום קטן מסכום ההוצאה'); return; }
      Store.put('expenses', { ...row, amount: Math.round((total - a) * 100) / 100 });
      Store.put('expenses', { date: row.date, amount: a, desc: f.desc.value.trim() || `חלק מ-${row.desc || row.category}`, category: UI.chipVal(root, 'category') || 'שונות',
        method: row.method, oneTime: f.oneTime.checked, receipt: row.receipt || '', note: `פוצל מ-${row.desc || row.category} (${money(total, true)})` });
      UI.closeSheet(); UI.toast(`פוצל: ${money(a, true)} הועבר לחלק נפרד`); render();
    });
  });
}

/* ================= תקציב ================= */
function openBudget(mk) {
  const total = Store.budgetFor(mk, TOTAL_BUDGET);
  const prevMonth = addMonths(mk, -1), prev = Store.budgetsOfMonth(prevMonth);
  const html = `<h2>תקציב · ${monthLabel(mk)}</h2>
    <p class="mut small">התקציב תקף לחודש הזה בלבד. בתחילת כל חודש צריך להגדיר אותו מחדש (אפשר להעתיק מהחודש הקודם).</p>
    <form class="form" id="budForm">
      <label class="big">תקציב כללי לחודש<input name="${TOTAL_BUDGET}" inputmode="decimal" value="${total ?? ''}" placeholder="למשל 9000"></label>
      <div class="lbl">תת-תקציב לכל קטגוריה <span class="mut" id="budSum"></span></div>
      <div class="bud-grid">${CATEGORIES.map(c => `<label><span>${c.icon} ${c.name}</span><input name="${c.name}" inputmode="decimal" value="${Store.budgetFor(mk, c.name) ?? ''}"></label>`).join('')}</div>
      <div class="form-actions"><button class="btn primary" type="submit">שמירה</button>
        ${prev.length ? '<button class="btn ghost" type="button" id="budCopy">מילוי מהחודש הקודם</button>' : ''}
        <button class="btn ghost" type="button" data-close>ביטול</button></div></form>`;
  UI.openSheet(html, root => {
    const f = $('#budForm', root);
    const upd = () => {
      const s = CATEGORIES.reduce((a, c) => a + (Number(normNum(f.elements[c.name].value)) || 0), 0);
      const t = Number(normNum(f.elements[TOTAL_BUDGET].value)) || 0;
      $('#budSum', root).textContent = s ? `(סה״כ ${money(s)}${t ? (s > t ? ` · ${money(s - t)} מעל הכללי` : ` · ${money(t - s)} לא מוקצה`) : ''})` : '';
    };
    f.addEventListener('input', upd); upd();
    const cp = $('#budCopy', root);
    if (cp) cp.addEventListener('click', () => { prev.forEach(b => { const el = f.elements[b.category]; if (el) el.value = b.amount; }); upd(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      [TOTAL_BUDGET, ...CATEGORIES.map(c => c.name)].forEach(n => {
        const v = normNum(f.elements[n].value), cur = Store.budgetFor(mk, n);
        if (v === '' ? cur != null : v !== cur) Store.setBudget(mk, n, v);
      });
      UI.closeSheet(); UI.toast('התקציב נשמר'); render();
    });
  });
}

/* ================= סנכרון, נושא, אתחול ================= */
function updateBadge() {
  const n = Calc.alerts().filter(a => a.lvl !== 'info').length, b = $('.tabs [data-tab="more"]');
  let el = $('.tab-badge', b); if (!n) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('i'); el.className = 'tab-badge'; b.appendChild(el); } el.textContent = n;
}
function updatePill() {
  const p = $('#syncPill'), labels = {
    local: 'מקומי בלבד', idle: 'מחובר', syncing: 'מסנכרן...', offline: 'מצב אופליין', auth: 'לחצו לסנכרון', error: 'שגיאת סנכרון',
  };
  let txt = labels[Drive.status] || '';
  if (Drive.status === 'ok') {
    const d = Store.dirtyCount(), ls = Store.data.meta.lastSync;
    const mins = ls ? Math.floor((Date.now() - ls) / 60000) : null;
    txt = d ? `${d} ממתינים` : mins == null ? 'מחובר' : mins < 1 ? 'עודכן עכשיו' : mins < 60 ? `לפני ${mins} דק׳` : 'מסונכרן';
  }
  if (Drive.status === 'local' && Drive.connected()) txt = 'מחובר';
  p.className = 'pill st-' + Drive.status; $('.txt', p).textContent = txt; p.title = Drive.statusMsg || txt;
}
function setTheme(t) {
  if (t === 'auto') { localStorage.removeItem(K('theme')); delete document.documentElement.dataset.theme; }
  else { localStorage.setItem(K('theme'), t); document.documentElement.dataset.theme = t; }
}

function init() {
  Store.load();
  Store.onChange(reason => {
    updatePill();
    if (reason === 'local') Drive.schedule(3000);
    if (reason === 'remote' && $('#sheetWrap').hidden) render();
  });
  $('#fab').addEventListener('click', () => openEntry('expenses'));
  $('#syncPill').addEventListener('click', () => { if (Drive.connected()) Drive.sync({ interactive: true }); else go('more'); });
  $('#themeBtn').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    setTheme(dark ? 'light' : 'dark'); if (State.tab === 'more') render();
  });
  $('#sheetWrap').addEventListener('click', e => { if (e.target.closest('[data-close]')) UI.closeSheet(); });
  window.addEventListener('popstate', () => UI.closeSheet(true));
  document.addEventListener('click', e => { if (!e.target.closest('.col')) UI.hideTip(); });
  window.addEventListener('online', () => Drive.schedule(500));
  window.addEventListener('offline', () => Drive.setStatus('offline', 'אין חיבור'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { Drive.schedule(800); if (State.month < curMonth() && State.tab === 'home') { /* נשאר בחודש שנבחר */ } } });
  setInterval(updatePill, 30000);
  if (Drive.connected()) Drive.setStatus('idle');
  const qp = new URLSearchParams(location.search).get('page');
  if (qp) { history.replaceState(null, '', location.pathname); openPage(qp); } else go(Nav.tabs()[0]);
  updatePill(); setTimeout(() => whatsNew(), 600);
  if (Drive.connected()) Drive.sync();
  if (/[?&]add=1/.test(location.search)) { history.replaceState(null, '', location.pathname); openEntry('expenses'); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
document.addEventListener('DOMContentLoaded', init);
