/* הכסף שלי 2.0 – סיכום חודשי: מה היה בחודש שעבר ומה צפוי בחודש הבא. תזכורת ביומן ב-1 לחודש ב-09:00 */
'use strict';

SUBS.summary = { icon: '📋', title: 'סיכום חודשי', view: () => viewSummary() };

const Summary = {
  /* הוצאות קבועות צפויות בחודש m: מנויים + הוצאות "קבועות" מהחודש הקודם שעוד לא נרשמו */
  upcomingFixed(m) {
    const out = [];
    for (const s of (typeof Subs !== 'undefined' ? Subs.active() : [])) {
      let d = s.nextDate; for (let i = 0; d && monthOf(d) < m && i < 24; i++) d = addMonthsDate(d, Subs.months(s));
      if (d && monthOf(d) === m) out.push({ icon: '🔁', name: s.name, amount: Number(s.amount) || 0, date: d });
    }
    const prev = addMonths(m, -1), have = new Set(Calc.expenses(m).map(sameKey));
    for (const r of Calc.expenses(prev).filter(r => !r.oneTime && RECURRING_CATS.includes(r.category) && !/^sub:/.test(r.ref || ''))) {
      if (have.has(sameKey(r))) continue;
      out.push({ icon: catIcon(r.category), name: r.desc || r.category, amount: Number(r.amount) || 0, date: shiftDate(r.date, m) });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  },
  meterLines(m) {
    if (typeof Meters === 'undefined') return [];
    const a = `${m}-01`, b = `${m}-${pad(daysInMonth(m))}`;
    return Meters.active().map(mt => {
      const per = Meters.periods(mt);
      // צריכה יומית ממוצעת של התקופות שחופפות לחודש, כפול מספר הימים החופפים
      let cons = 0, cost = 0, covered = 0;
      for (const p of per) {
        const from = p.from > a ? p.from : a, to = p.to < b ? p.to : b;
        const days = Math.round((new Date(to) - new Date(from)) / 864e5); if (days <= 0) continue;
        cons += p.perDay * days; covered += days; if (p.cost != null) cost += p.cost * days / p.days;
      }
      return covered ? { m: mt, cons, cost, covered } : null;
    }).filter(Boolean);
  },
};

function viewSummary() {
  const cm = curMonth(), m = State.sumMonth || addMonths(cm, -1), next = addMonths(m, 1);
  localStorage.setItem(K('sumSeen'), addMonths(cm, -1));
  const s = Calc.month(m), p = Calc.month(addMonths(m, -1));
  const diff = p.total ? (s.total - p.total) / p.total : null;
  const over = s.cats.filter(c => c.budget != null && c.budget > 0 && c.spent > c.budget);
  const top = [...s.cats].sort((a, b) => b.spent - a.spent).slice(0, 3);
  const mtr = Summary.meterLines(m);
  const nav = `<div class="month-nav"><button class="icon-btn" data-summ="${addMonths(m, -1)}" aria-label="חודש קודם">›</button><span class="month-label"><span>${monthLabel(m)}</span></span>
    <button class="icon-btn" data-summ="${next}" ${next >= cm ? 'disabled' : ''} aria-label="חודש הבא">‹</button></div>`;
  const was = `<section class="card"><h3>📊 מה היה ב${HEB_MONTHS[Number(m.slice(5)) - 1]}</h3>
    <div class="stats two in-card"><div class="stat"><span>הוצאות</span><b>${money(s.total)}</b>${diff != null ? `<small class="${diff > 0 ? 'neg' : 'pos'}">${diff > 0 ? '▲' : '▼'} ${pct(Math.abs(diff))} מהחודש הקודם</small>` : ''}</div>
      <div class="stat"><span>הכנסות</span><b>${money(s.income)}</b></div>
      <div class="stat"><span>${s.income - s.total >= 0 ? 'נחסך' : 'גירעון'}</span><b class="${s.income - s.total >= 0 ? 'pos' : 'neg'}">${money(Math.abs(s.income - s.total))}</b></div>
      <div class="stat"><span>תקציב</span><b>${s.budget == null ? '—' : s.total <= s.budget ? `<span class="pos">✓ עמדת ביעד</span>` : `<span class="neg">חריגה ${money(s.total - s.budget)}</span>`}</b></div></div>
    ${top.length ? `<p class="small">הכי הרבה הלך על: ${top.map(c => `${c.icon} ${esc(c.name)} ${money(c.spent)}`).join(' · ')}</p>` : ''}
    ${over.length ? `<p class="small neg">⛔ חריגה ב: ${over.map(c => `${esc(c.name)} (${money(c.spent - c.budget)})`).join(', ')}</p>` : ''}
    ${s.oneTime ? `<p class="mut small">מתוכן חד-פעמיות: ${money(s.oneTime)}</p>` : ''}
    ${mtr.length ? `<p class="small">${mtr.map(x => `${(METER_TYPES[x.m.type] || {}).icon || '📟'} ${esc(x.m.type)}: ${fmtQ(x.cons)} ${unitOf(x.m)}${x.cost ? ` (~${money(x.cost)})` : ''}`).join(' · ')}</p>` : ''}</section>`;

  /* מה צפוי – תמיד לחודש שאחרי החודש המוצג */
  const fixed = Summary.upcomingFixed(next);
  const a = `${next}-01`, b = `${next}-${pad(daysInMonth(next))}`, inM = d => d && d >= a && d <= b;
  const docs = Store.all('documents').filter(d => d.expiry && d.expiry <= addDays(b, 30) && d.expiry >= addDays(a, -30));
  const cps = Store.all('coupons').filter(c => !c.used && Number(c.balance) > 0 && c.expiry && c.expiry >= a && c.expiry <= addDays(b, 14));
  const loans = Store.all('loans').filter(l => !l.returned && inM(l.remindDate));
  const debts = typeof Debts !== 'undefined' ? Debts.people().filter(p => p.bal !== 0) : [];
  const goals = Store.all('goals').filter(g => !g.done && inM(g.due));
  const items = [
    ...docs.map(d => `📁 ${esc(d.name)} – תוקף עד ${fmtDate(d.expiry)}`),
    ...cps.map(c => `🎟️ ${esc(c.name)} (${money(c.balance, true)}) – פג ב-${fmtDate(c.expiry)}`),
    ...loans.map(l => `📚 "${esc(l.title)}" – ${Books.isIn(l) ? 'להחזיר ל' : 'להזכיר ל'}${esc(l.borrower || '')} ב-${fmtDate(l.remindDate)}`),
    ...goals.map(g => `🎯 ${esc(g.name)} – יעד ב-${fmtDate(g.due)}`),
    ...debts.map(p => `🤝 ${esc(p.name)}: ${p.bal > 0 ? `חייב לך ${money(p.bal, true)}` : `אתה חייב ${money(-p.bal, true)}`}`),
  ];
  const nb = Store.budgetsOfMonth(next).length, cb = Store.budgetsOfMonth(m).length;
  const meterDue = typeof Meters !== 'undefined' && Meters.active().length;
  const will = `<section class="card"><h3>🔮 מה צפוי ב${HEB_MONTHS[Number(next.slice(5)) - 1]}</h3>
    ${fixed.length ? `<div class="lbl">הוצאות קבועות · סה"כ ${money(sum(fixed, x => x.amount))}</div><ul class="plain small">${fixed.map(x => `<li><span>${x.icon} ${esc(x.name)} <small class="mut">${fmtDate(x.date)}</small></span><b>${money(x.amount, true)}</b></li>`).join('')}</ul>` : '<p class="mut small">אין הוצאות קבועות צפויות.</p>'}
    ${items.length ? `<div class="lbl">לשים לב</div><ul class="plain small sum-l">${items.map(t => `<li>${t}</li>`).join('')}</ul>` : ''}</section>
    <section class="card"><h3>✅ משימות לתחילת החודש</h3><div class="row-btns">
      ${!nb && cb ? `<button class="btn primary sm" data-sumbudget="${next}">העתקת התקציב ל${HEB_MONTHS[Number(next.slice(5)) - 1]}</button>` : nb ? '<span class="badge ok">✓ יש תקציב לחודש</span>' : ''}
      ${meterDue ? '<button class="btn ghost sm" data-short="meter">📟 קריאת מונים</button>' : ''}
      ${fixed.some(x => x.icon !== '🔁') ? `<button class="btn ghost sm" data-sumcopy="${next}">📋 העתקת הוצאות קבועות</button>` : ''}</div></section>`;
  return nav + was + will;
}

/* אירוע ביומן: ב-1 לכל חודש ב-09:00, עם תקציר */
const _desiredSum = Cal.desired.bind(Cal);
Cal.desired = function () {
  const ev = _desiredSum();
  if (Settings.get('cal_summary') === '0' || Nav.isHidden('summary')) return ev;
  const nm = addMonths(curMonth(), 1), d = `${nm}-01`, cm = curMonth();
  const fixed = Summary.upcomingFixed(nm);
  const url = `${location.origin}${location.pathname}?page=summary`;
  ev[`sum:${nm}`] = { cal: 'reminders', body: { summary: `📋 הסיכום של ${monthLabel(cm)} מוכן`,
    description: `מה היה ב${monthLabel(cm)} ומה צפוי ב${monthLabel(nm)}.\nהוצאות קבועות צפויות: ${money(sum(fixed, x => x.amount))}.\nזה גם הזמן לקרוא את המונים ולהגדיר תקציב.\n\nלפתיחת הסיכום: ${url}`,
    start: { dateTime: `${d}T09:00:00`, timeZone: TZ }, end: { dateTime: `${d}T09:15:00`, timeZone: TZ },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] } } };
  return ev;
};

const _bindExtraSum = bindExtra;
bindExtra = function (v) {
  _bindExtraSum(v);
  $$('[data-summ]', v).forEach(b => b.addEventListener('click', () => { State.sumMonth = b.dataset.summ; render(); }));
  $$('[data-sumbudget]', v).forEach(b => b.addEventListener('click', () => {
    const to = b.dataset.sumbudget, from = Store.budgetsOfMonth(addMonths(to, -1)).length ? addMonths(to, -1) : State.sumMonth;
    Store.budgetsOfMonth(from).forEach(x => Store.setBudget(to, x.category, x.amount)); UI.toast(`התקציב הועתק ל${monthLabel(to)}`); render();
  }));
  $$('[data-sumcopy]', v).forEach(b => b.addEventListener('click', () => openCopyMonth(addMonths(b.dataset.sumcopy, -1), b.dataset.sumcopy)));
};
