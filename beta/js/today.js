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

function viewToday() {
  const now = new Date(), h = now.getHours(), t = todayISO(), tm = addDays(t, 1);
  const greet = h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
  let heb = ''; try { heb = new Intl.DateTimeFormat('he-u-ca-hebrew', { day: 'numeric', month: 'long' }).format(now); } catch (e) { }
  const greg = now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
  const head = `<section class="today-head"><h2>${greet} 👋</h2><p class="mut">${greg}${heb ? ' · ' + heb : ''}</p></section>`;

  /* דורש טיפול */
  const att = Today.attention();
  const attHtml = att.length ? `<section class="card att"><div class="tx-head"><h3>דורש טיפול</h3>${att.length > 4 ? `<button class="link" data-open="alerts">הכל (${att.length})</button>` : ''}</div>
    <ul class="plain att-l">${att.slice(0, 4).map(a => `<li class="al-${a.lvl}" ${a.go ? `data-open="${a.go}"` : a.goJson ? `data-go="${esc(a.goJson)}"` : ''}><span class="ai">${a.icon}</span><span class="at">${a.html}</span>${a.btns ? `<span class="ab">${a.btns}</span>` : ''}</li>`).join('')}</ul></section>`
    : `<section class="card att ok"><p>✓ אין שום דבר דחוף. יום טוב!</p></section>`;

  /* לימודים ומשמרות */
  let agenda = '';
  const hasClasses = Store.all('classes').length || Store.all('shifts').some(s => s.date >= t);
  if (hasClasses) {
    const day = (d, label) => {
      const items = Today.agenda(d);
      const cur = d === t ? `${pad(h)}:${pad(now.getMinutes())}` : '';
      return `<div class="ag-day"><div class="ag-h">${label}</div>${items.length ? `<ul class="plain ag-l">${items.map(x => {
        const past = cur && x.b && x.b <= cur, live = cur && x.a <= cur && (!x.b || x.b > cur);
        return `<li class="${past ? 'past' : ''}${live ? ' live' : ''}${x.shift ? ' shift' : ''}"><span class="ag-t">${x.a || ''}${x.b ? '–' + x.b : ''}</span><span><b>${esc(x.t)}</b>${x.k ? ` <small class="mut">${esc(x.k)}</small>` : ''}${x.loc ? `<br><small class="mut">📍 ${esc(x.loc)}</small>` : ''}</span>${live ? '<span class="badge ok">עכשיו</span>' : ''}</li>`;
      }).join('')}</ul>` : '<p class="mut small">אין שיעורים</p>'}</div>`;
    };
    let next = '';
    if (!Today.agenda(t).length && !Today.agenda(tm).length) {
      const n = Today.nextClass(t);
      if (n) next = `<p class="small">⏭️ השיעור הבא: <b>${esc(n.c.name)}</b> · ${fmtDayLabel(n.d)} ${n.c.start}</p>`;
    }
    agenda = `<section class="card"><div class="tx-head"><h3>📚 לימודים</h3><button class="link" data-open="calendar">מערכת שעות</button></div>
      ${next || `<div class="ag-grid">${day(t, 'היום')}${day(tm, 'מחר')}</div>`}</section>`;
  }

  /* תקציב */
  const s = Calc.month(curMonth());
  let bud;
  if (s.budget == null) bud = `<section class="card bud-mini" data-open="home"><div class="tx-head"><h3>💰 החודש</h3><span class="mut small">לכל ההוצאות ←</span></div>
    <p>הוצאת עד עכשיו <b>${money(s.total)}</b>. לא הוגדר תקציב לחודש הזה.</p></section>`;
  else {
    const ratio = s.budget ? s.total / s.budget : 0, daysLeft = Math.max(1, s.dim - s.day + 1);
    bud = `<section class="card bud-mini" data-open="home"><div class="tx-head"><h3>💰 ${monthLabel(curMonth())}</h3><span class="mut small">לפרטים ←</span></div>
      <div class="bm-row"><span>הוצאת <b>${money(s.total)}</b> מתוך ${money(s.budget)}</span>${s.left >= 0 ? `<b class="pos">נשארו ${money(s.left)}</b>` : `<b class="neg">חריגה ${money(-s.left)}</b>`}</div>
      <div class="pace ${ratio > 1 ? 'over' : ''}">${UI.bar(ratio)}<span class="today" style="right:${Math.min(100, (s.expected / s.budget) * 100)}%"></span></div>
      ${s.left > 0 ? `<p class="mut small">אפשר להוציא בערך ${money(s.left / daysLeft)} ליום עד סוף החודש</p>` : ''}</section>`;
  }

  /* קיצורי דרך */
  const sc = splitList(Settings.get('ui_short')).filter(k => SHORTCUTS[k]);
  const shortcuts = sc.length ? `<section class="shortcuts">${sc.map(k => `<button class="sc" data-short="${k}"><span>${SHORTCUTS[k][0]}</span><small>${SHORTCUTS[k][1]}</small></button>`).join('')}
    <button class="sc edit" data-open="custom" aria-label="עריכת קיצורי הדרך"><span>✎</span><small>עריכה</small></button></section>` : '';

  const beta = ENV.beta ? `<section class="card beta-bn"><b>🧪 גרסת בדיקות</b> – הנתונים כאן נפרדים מהאפליקציה הרגילה.${betaEmpty() ? ' <button class="btn primary sm" data-act="betaWelcome">טעינת הנתונים האמיתיים</button>' : ''}</section>` : '';
  return beta + head + shortcuts + attHtml + agenda + bud;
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
};
