/* הכסף שלי 2.0 – מסך "היום שלי" */
'use strict';

const Today = {
  /* שיעורים + משמרות ליום מסוים, לפי שעה */
  agenda(d) {
    const cls = classOccurrences(d, d).map(({ c }) => ({ a: c.start, b: c.end, t: c.name, k: c.kind && !['הרצאה', 'מפגש'].includes(c.kind) ? c.kind : '', loc: c.location || '' }));
    const sh = Store.all('shifts').filter(s => s.date === d && s.start).map(s => ({ a: s.start, b: s.end, t: 'משמרת', k: s.type && s.type !== 'רגילה' ? s.type : '', loc: '', shift: true }));
    return [...cls, ...sh].sort((x, y) => (x.a || '').localeCompare(y.a || ''));
  },
  nextClass(from) {
    const occ = classOccurrences(addDays(from, 2), addDays(from, 75)).sort((a, b) => a.d.localeCompare(b.d) || (a.c.start || '').localeCompare(b.c.start || ''));
    return occ[0] || null;
  },
  /* מה דורש טיפול: חיובים לאישור, התראות דחופות, סיכום חודשי */
  attention() {
    const out = [];
    if (typeof Subs !== 'undefined') for (const p of Subs.pending()) out.push({ lvl: 'warn', icon: '🔁', html: `<b>${esc(p.s.name)}</b> – ${money(p.s.amount, true)} ב-${fmtDate(p.date)}<br><small class="mut">חיוב מנוי ממתין לאישור</small>`,
      btns: `<button class="btn primary sm" data-subok="${p.s.id}">✓ לרשום</button><button class="btn ghost sm" data-subskip="${p.s.id}">דילוג</button>` });
    const pm = addMonths(curMonth(), -1);
    if (Number(todayISO().slice(8)) <= 7 && localStorage.getItem(K('sumSeen')) !== pm && (Calc.expenses(pm).length || Calc.income(pm).length))
      out.push({ lvl: 'info', icon: '📋', html: `הסיכום של <b>${monthLabel(pm)}</b> מוכן`, go: 'summary' });
    for (const a of Calc.alerts().filter(a => a.lvl !== 'info')) out.push({ lvl: a.lvl, icon: a.icon, html: esc(a.text), goJson: JSON.stringify(a.go) });
    return out;
  },
};

/* משימות קטנות להיום: מה שלא בוצע עובר אוטומטית ליום הבא עד שמסמנים */
const Tasks = {
  open(d) { return Store.all('tasks').filter(t => !t.status && t.date && t.date <= d); },
  closedOn(d) { return Store.all('tasks').filter(t => t.status && t.date === d); },
  on(d) { return Store.all('tasks').filter(t => !t.status && t.date === d); },
};
function tasksCard(t, real = todayISO()) {
  const past = t < real, future = t > real;
  const open = (t === real ? Tasks.open(t) : Tasks.on(t)).sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.updatedAt || '').localeCompare(b.updatedAt || ''));
  const closed = Tasks.closedOn(t), tm = Tasks.on(addDays(t, 1));
  const li = x => `<li data-task="${x.id}" class="${x.status === 'בוצע' ? 'done' : x.status === 'בוטל' ? 'cancel' : ''}"><span class="tk-b">${x.status === 'בוצע' ? '✓' : x.status === 'בוטל' ? '✕' : ''}</span>
    <span class="tk-t">${esc(x.title)}${!x.status && x.date < t ? ` <small class="mut">(מ-${fmtDate(x.date)})</small>` : ''}${past && !x.status ? ' <small class="mut">(עברה להיום)</small>' : ''}</span></li>`;
  const title = t === real ? 'להיום' : future ? `ל${t === addDays(real, 1) ? 'מחר' : fmtDate(t)}` : t === addDays(real, -1) ? 'אתמול' : `ב-${fmtDate(t)}`;
  return `<section class="card tasks"><div class="tx-head"><h3>✅ ${title}</h3>${open.length && !past ? `<small class="mut">${open.length} פתוחות</small>` : ''}</div>
    ${past ? '' : `<form class="tk-add" id="taskAdd" data-date="${t}"><input name="t" placeholder="${future ? 'משימה ליום הזה' : 'משימה קטנה – למשל: לשטוף את הבית'}" autocomplete="off"><button class="btn primary sm" type="submit">+</button></form>`}
    ${open.length || closed.length ? `<ul class="plain tk-l">${open.map(li).join('')}${closed.map(li).join('')}</ul>` : `<p class="mut small">${past ? 'אין משימות מהיום הזה.' : future ? 'אין משימות ליום הזה.' : 'אין משימות להיום. מה שלא יבוצע יעבור אוטומטית למחר.'}</p>`}
    ${tm.length && t === real ? `<p class="mut small">למחר: ${tm.map(x => esc(x.title)).join(' · ')}</p>` : ''}</section>`;
}
function openTask(x) {
  UI.openSheet(`<h2>${esc(x.title)}</h2>
    <div class="tk-acts">
      <button class="btn primary" data-ta="done">✓ בוצע</button>
      <button class="btn ghost" data-ta="tomorrow">⏭️ נדחה למחר</button>
      <button class="btn ghost" data-ta="cancel">✕ בוטל</button>
      ${x.status ? '<button class="btn ghost" data-ta="reopen">↩️ החזרה לרשימה</button>' : ''}
    </div>
    <form class="form" id="tkEdit"><label>עריכת הטקסט<input name="t" value="${esc(x.title)}"></label></form>
    <div class="form-actions"><button class="btn danger" data-ta="del">מחיקה</button><button class="btn ghost" data-close>סגירה</button></div>`, root => {
    const f = $('#tkEdit', root);
    const save = patch => { Store.put('tasks', { ...Store.get('tasks', x.id), title: f.t.value.trim() || x.title, ...patch }); UI.closeSheet(); render(); };
    $$('[data-ta]', root).forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.ta;
      if (a === 'done') save({ status: 'בוצע', date: todayISO() });
      if (a === 'cancel') save({ status: 'בוטל', date: todayISO() });
      if (a === 'tomorrow') { save({ status: '', date: addDays(todayISO(), 1) }); UI.toast('עבר למחר'); }
      if (a === 'reopen') save({ status: '', date: todayISO() });
      if (a === 'del') { Store.remove('tasks', x.id); UI.closeSheet(); render(); }
    }));
    f.addEventListener('submit', e => { e.preventDefault(); save({}); });
  });
}

function viewToday() {
  const now = new Date(), h = now.getHours(), real = todayISO();
  const t = State.todayDate && State.todayDate !== real ? State.todayDate : real, isToday = t === real, tm = addDays(t, 1), dObj = new Date(t + 'T12:00:00');
  const greet = h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
  let heb = ''; try { heb = new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long' }).format(dObj); } catch (e) { }
  const greg = dObj.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
  const rel = d => { const n = daysUntil(d); return n === 0 ? 'היום' : n === -1 ? 'אתמול' : n === 1 ? 'מחר' : n === -2 ? 'שלשום' : n === 2 ? 'מחרתיים' : new Date(d + 'T12:00:00').toLocaleDateString('he-IL', { weekday: 'long' }); };
  const head = `<section class="today-head"><div class="day-nav">
      <button class="icon-btn" data-tday="${addDays(t, -1)}" aria-label="יום קודם">›</button>
      <label class="day-label"><h2>${isToday ? greet + ' 👋' : rel(t)}</h2><input type="date" id="dayPick" value="${t}" aria-label="בחירת יום"></label>
      <button class="icon-btn" data-tday="${tm}" aria-label="יום הבא">‹</button></div>
    <p class="mut center">${greg}${heb ? ' · ' + heb : ''}${isToday ? '' : ` · <button class="link" data-tday="">חזרה להיום</button>`}</p></section>`;

  /* דורש טיפול */
  const att = Today.attention();
  const attHtml = !isToday ? '' : att.length ? `<section class="card att"><div class="tx-head"><h3>דורש טיפול</h3>${att.length > 4 ? `<button class="link" data-open="alerts">הכל (${att.length})</button>` : ''}</div>
    <ul class="plain att-l">${att.slice(0, 4).map(a => `<li class="al-${a.lvl}" ${a.go ? `data-open="${a.go}"` : a.goJson ? `data-go="${esc(a.goJson)}"` : ''}><span class="ai">${a.icon}</span><span class="at">${a.html}</span>${a.btns ? `<span class="ab">${a.btns}</span>` : ''}</li>`).join('')}</ul></section>`
    : `<section class="card att ok"><p>✓ אין שום דבר דחוף. יום טוב!</p></section>`;

  /* לימודים ומשמרות */
  let agenda = '';
  const hasClasses = Store.all('classes').length || Store.all('shifts').some(s => s.date >= t);
  if (hasClasses) {
    const day = (d, label) => {
      const items = Today.agenda(d);
      const cur = d === real ? `${pad(h)}:${pad(now.getMinutes())}` : '';
      return `<div class="ag-day"><div class="ag-h">${label}</div>${items.length ? `<ul class="plain ag-l">${items.map(x => {
        const past = cur && x.b && x.b <= cur, live = cur && x.a <= cur && (!x.b || x.b > cur);
        return `<li class="${past ? 'past' : ''}${live ? ' live' : ''}${x.shift ? ' shift' : ''}"><span class="ag-t">${esc(x.a || '')}${x.b ? '–' + esc(x.b) : ''}</span><span><b>${esc(x.t)}</b>${x.k ? ` <small class="mut">${esc(x.k)}</small>` : ''}${x.loc ? `<br><small class="mut">📍 ${esc(x.loc)}</small>` : ''}</span>${live ? '<span class="badge ok">עכשיו</span>' : ''}</li>`;
      }).join('')}</ul>` : '<p class="mut small">אין שיעורים</p>'}</div>`;
    };
    let next = '';
    if (!Today.agenda(t).length && !Today.agenda(tm).length) {
      const n = Today.nextClass(t);
      if (n) next = `<p class="small">⏭️ השיעור הבא: <b>${esc(n.c.name)}</b> · ${fmtDayLabel(n.d)} ${esc(n.c.start)}</p>`;
    }
    agenda = `<section class="card"><div class="tx-head"><h3>📚 לימודים</h3><button class="link" data-open="calendar">מערכת שעות</button></div>
      ${next || `<div class="ag-grid">${day(t, rel(t))}${day(tm, rel(tm))}</div>`}</section>`;
  }

  /* תקציב */
  const s = Calc.month(curMonth());
  let bud = '';
  if (isToday) {
  if (s.budget == null) bud = `<section class="card bud-mini" data-open="home"><div class="tx-head"><h3>💰 החודש</h3><span class="mut small">לכל ההוצאות ←</span></div>
    <p>הוצאת עד עכשיו <b>${money(s.total)}</b>. לא הוגדר תקציב לחודש הזה.</p></section>`;
  else {
    const ratio = s.budget ? s.total / s.budget : 0, daysLeft = Math.max(1, s.dim - s.day + 1);
    bud = `<section class="card bud-mini" data-open="home"><div class="tx-head"><h3>💰 ${monthLabel(curMonth())}</h3><span class="mut small">לפרטים ←</span></div>
      <div class="bm-row"><span>הוצאת <b>${money(s.total)}</b> מתוך ${money(s.budget)}</span>${s.left >= 0 ? `<b class="pos">נשארו ${money(s.left)}</b>` : `<b class="neg">חריגה ${money(-s.left)}</b>`}</div>
      <div class="pace ${ratio > 1 ? 'over' : ''}">${UI.bar(ratio)}<span class="today" style="right:${Math.min(100, (s.expected / s.budget) * 100)}%"></span></div>
      ${s.left > 0 ? `<p class="mut small">אפשר להוציא בערך ${money(s.left / daysLeft)} ליום עד סוף החודש</p>` : ''}</section>`;
  }
  }

  /* קיצורי דרך */
  const sc = splitList(Settings.get('ui_short')).filter(k => SHORTCUTS[k]);
  const shortcuts = sc.length ? `<section class="shortcuts">${sc.map(k => `<button class="sc" data-short="${k}"><span>${SHORTCUTS[k][0]}</span><small>${SHORTCUTS[k][1]}</small></button>`).join('')}
    <button class="sc edit" data-open="custom" aria-label="עריכת קיצורי הדרך"><span>✎</span><small>עריכה</small></button></section>` : '';

  const beta = ENV.beta ? `<section class="card beta-bn"><b>🧪 גרסת בדיקות</b> – הנתונים כאן נפרדים מהאפליקציה הרגילה.${betaEmpty() ? ' <button class="btn primary sm" data-act="betaWelcome">טעינת הנתונים האמיתיים</button>' : ''}</section>` : '';
  /* הוצאות היום + קישור לסיכום החודשי האחרון */
  const te = Store.all('expenses').filter(r => r.date === t).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const pmk = addMonths(curMonth(), -1);
  const todayExp = `<section class="card"><div class="tx-head"><h3>💸 ${isToday ? 'הוצאות היום' : `הוצאות ${rel(t) === 'אתמול' || rel(t) === 'מחר' ? rel(t) : 'ב-' + fmtDate(t)}`}</h3>${te.length ? `<b>${money(sum(te))}</b>` : ''}</div>
    ${te.length ? `<ul class="plain small te-l">${te.map(r => `<li data-edit="expenses:${r.id}"><span>${catIcon(r.category)} ${esc(r.desc || r.category)}</span><b>${money(r.amount, true)}</b></li>`).join('')}</ul>` : `<p class="mut small">${isToday ? 'עוד לא נרשמו הוצאות היום.' : 'לא נרשמו הוצאות ביום הזה.'}</p>`}
    <div class="row-btns"><button class="btn ghost sm" data-expday="${t}">+ הוצאה${isToday ? '' : ' ליום הזה'}</button><button class="btn ghost sm" data-open="summary">📋 הסיכום של ${monthLabel(pmk)}</button></div></section>`;
  return beta + head + (isToday ? shortcuts : '') + tasksCard(t, real) + attHtml + agenda + bud + todayExp;
}
function fmtDayLabel(d) {
  const n = daysUntil(d);
  if (n === 0) return 'היום'; if (n === 1) return 'מחר';
  return new Date(d + 'T12:00:00').toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' });
}

const _bindExtraToday = bindExtra;
bindExtra = function (v) {
  _bindExtraToday(v);
  $$('[data-short]', v).forEach(b => b.addEventListener('click', () => SHORTCUTS[b.dataset.short][2]()));
  const ta = $('#taskAdd', v);
  if (ta) ta.addEventListener('submit', e => { e.preventDefault(); const t = ta.t.value.trim(); if (!t) return; Store.put('tasks', { date: ta.dataset.date || todayISO(), title: t, status: '' }); render(); setTimeout(() => { const n = $('#taskAdd input'); if (n) n.focus(); }, 50); });
  $$('[data-tday]', v).forEach(b => b.addEventListener('click', () => { State.todayDate = b.dataset.tday || null; render(); window.scrollTo(0, 0); }));
  const dp = $('#dayPick', v); if (dp) dp.addEventListener('change', () => { if (dp.value) { State.todayDate = dp.value; render(); } });
  $$('[data-expday]', v).forEach(b => b.addEventListener('click', () => openEntry('expenses', { date: b.dataset.expday })));
  $$('[data-task]', v).forEach(li => li.addEventListener('click', () => openTask(Store.get('tasks', li.dataset.task))));
};
