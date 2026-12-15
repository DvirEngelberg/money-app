/* הכסף שלי 2.0 – מנויים והוראות קבע: הוצאה מוכנה לאישור ביום החיוב, תזכורות לפני סוף ניסיון וחידוש שנתי */
'use strict';

const addMonthsDate = (iso, n) => { const mk = addMonths(monthOf(iso), n); return shiftDate(iso, mk); };
const Subs = {
  active() { return Store.all('subs').filter(s => !s.cancelled); },
  months(s) { return SUB_CYCLES[s.cycle] || 1; },
  monthly(s) { return (Number(s.amount) || 0) / this.months(s); },
  /* חיובים שהגיע מועדם ועוד לא נרשמו */
  pending() { const t = todayISO(); return this.active().filter(s => s.nextDate && s.nextDate <= t && Number(s.amount) > 0).map(s => ({ s, date: s.nextDate })); },
  confirm(id, record = true) {
    const s = Store.get('subs', id); if (!s || !s.nextDate) return;
    if (record) Store.put('expenses', { date: s.nextDate, amount: s.amount, desc: s.name, category: s.category || 'תקשורת', method: s.method || 'אשראי', ref: 'sub:' + s.id, note: 'מנוי' });
    Store.put('subs', { ...s, nextDate: addMonthsDate(s.nextDate, this.months(s)) });
  },
};

SUBS.subs = { icon: '🔁', title: 'מנויים והוראות קבע', view: () => viewSubs() };
HUB_BADGES.subs = () => { const p = Subs.pending().length; if (p) return `${p} לאישור`; const a = Subs.active(); return a.length ? money(sum(a, s => Subs.monthly(s))) + '/ח׳' : ''; };
UI.OPTIONS['subs.cycle'] = Object.keys(SUB_CYCLES);
UI.OPTIONS['subs.category'] = CATEGORIES.map(c => c.name);
UI.OPTIONS['subs.method'] = PAY_METHODS;
UI.HIDE.subs = ['cancelled'];
ROW_TITLES.subs = 'מנוי'; ADD_TITLES.subs = 'מנוי חדש';
ADD_DEFAULTS.subs = () => ({ cycle: 'חודשי', category: 'תקשורת', method: 'אשראי', nextDate: todayISO() });

function viewSubs() {
  const act = Subs.active().sort((a, b) => (a.nextDate || '9999').localeCompare(b.nextDate || '9999')), canc = Store.all('subs').filter(s => s.cancelled);
  const pend = Subs.pending(), mon = sum(act, s => Subs.monthly(s));
  const li = s => {
    const tn = daysUntil(s.trialEnd), nn = daysUntil(s.nextDate);
    const trial = s.trialEnd && tn >= 0 ? `<span class="badge ${tn <= 7 ? 'warn' : ''}">⏳ ניסיון עד ${fmtDate(s.trialEnd)}</span>` : '';
    return `<li data-row="subs:${s.id}"><span><b>${esc(s.name)}</b> ${trial}<br><small class="mut">${esc(s.cycle || 'חודשי')} · ${s.nextDate ? `החיוב הבא ${nn === 0 ? 'היום' : nn === 1 ? 'מחר' : fmtDate(s.nextDate)}` : 'בלי תאריך חיוב'}</small></span>
      <span class="r"><b>${money(s.amount, true)}</b>${s.cycle && s.cycle !== 'חודשי' ? `<br><small class="mut">${money(Subs.monthly(s), true)} לחודש</small>` : ''}</span></li>`;
  };
  return `<section class="stats two"><div class="stat"><span>בחודש</span><b>${money(mon)}</b></div><div class="stat"><span>בשנה</span><b>${money(mon * 12)}</b></div></section>
    ${pend.length ? `<section class="card att"><h3>חיובים לאישור</h3><ul class="plain att-l">${pend.map(p => `<li class="al-warn"><span class="ai">🔁</span><span class="at"><b>${esc(p.s.name)}</b> – ${money(p.s.amount, true)}<br><small class="mut">${fmtDate(p.date)}</small></span>
      <span class="ab"><button class="btn primary sm" data-subok="${p.s.id}">✓ לרשום</button><button class="btn ghost sm" data-subskip="${p.s.id}">דילוג</button></span></li>`).join('')}</ul>
      <p class="mut small">"לרשום" מוסיף הוצאה ומקדם את החיוב הבא. "דילוג" מקדם בלי לרשום (למשל אם כבר הזנת ידנית).</p></section>` : ''}
    <section class="card"><div class="tx-head"><h3>פעילים</h3><button class="btn primary sm" data-add="subs">+ מנוי</button></div>
      ${act.length ? `<ul class="plain subs-l">${act.map(li).join('')}</ul>` : '<p class="empty small">אין מנויים. אפשר להוסיף נטפליקס, ספוטיפיי, סלולר, חדר כושר וכו׳.</p>'}</section>
    ${canc.length ? `<section class="card"><h3 class="mut">שבוטלו</h3><ul class="plain subs-l mut">${canc.map(s => `<li data-row="subs:${s.id}"><span>${esc(s.name)}</span><button class="btn ghost sm" data-subre="${s.id}">החזרה</button></li>`).join('')}</ul></section>` : ''}
    <p class="mut small">ביומן: תזכורת ביום החיוב, שבוע לפני סוף תקופת ניסיון ושבועיים לפני חידוש שנתי.</p>`;
}

/* עריכה: הטופס הגנרי + כפתור ביטול מנוי */
const _editRowSubs = UI.editRow.bind(UI);
UI.editRow = function (table, row, title, after, opts) {
  _editRowSubs(table, row, title, after, opts);
  if (table === 'subs' && row && row.id) {
    const fa = $('#gform .form-actions');
    if (fa) { fa.insertAdjacentHTML('afterend', `<button class="btn ghost sm split-btn" type="button" data-subcancel>${row.cancelled ? '↩️ החזרת המנוי' : '🚫 ביטלתי את המנוי'}</button>`);
      $('[data-subcancel]').addEventListener('click', () => { Store.put('subs', { ...Store.get('subs', row.id), cancelled: !row.cancelled }); UI.closeSheet(); render(); }); }
  }
};

const _alertsSubs = Calc.alerts.bind(Calc);
Calc.alerts = function () {
  const out = _alertsSubs();
  if (!Nav.isHidden('subs')) for (const s of Subs.active()) {
    const n = daysUntil(s.trialEnd);
    if (n != null && n >= 0 && n <= 7) out.push({ lvl: 'warn', icon: '⏳', text: `תקופת הניסיון של ${s.name} מסתיימת ${n === 0 ? 'היום' : `בעוד ${n} ימים`}`, go: ['more', 'subs'] });
  }
  const order = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
};
SEARCH_SPEC.push(['subs', '🔁 מנויים', r => r.name, r => money(r.amount, true), ['name', 'note']]);

/* יומן */
const _desiredSubs = Cal.desired.bind(Cal);
Cal.desired = function () {
  const ev = _desiredSubs();
  if (Settings.get('cal_subs') === '0' || Nav.isHidden('subs')) return ev;
  const t = todayISO(), keep = d => d && d >= addDays(t, -1) && d <= addDays(t, 400);
  const allDay = (date, title, desc) => ({ cal: 'reminders', body: { summary: title, description: desc || '', start: { date }, end: { date: addDays(date, 1) }, transparency: 'transparent',
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 * 60 }] } } });
  for (const s of Subs.active()) {
    if (keep(s.nextDate)) ev[`sub:${s.id}:${s.nextDate}`] = allDay(s.nextDate, `🔁 ${s.name} – ${money(s.amount, true)}`, 'חיוב מנוי. אפשר לאשר את ההוצאה באפליקציה.');
    const tr = s.trialEnd && addDays(s.trialEnd, -7);
    if (keep(tr)) ev[`subt:${s.id}`] = allDay(tr, `⏳ הניסיון של ${s.name} נגמר בעוד שבוע`, `סוף תקופת הניסיון: ${fmtDate(s.trialEnd)}. זה הזמן לבטל אם לא צריך.`);
    if (Subs.months(s) >= 12) { const pre = s.nextDate && addDays(s.nextDate, -14); if (keep(pre)) ev[`suby:${s.id}:${s.nextDate}`] = allDay(pre, `🔁 חידוש שנתי של ${s.name} בעוד שבועיים`, `${money(s.amount, true)} ב-${fmtDate(s.nextDate)}`); }
  }
  return ev;
};

const _bindExtraSubs = bindExtra;
bindExtra = function (v) {
  _bindExtraSubs(v);
  $$('[data-subok]', v).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const s = Store.get('subs', b.dataset.subok); Subs.confirm(s.id, true); UI.toast(`נרשמה הוצאה: ${s.name} ${money(s.amount, true)}`); render(); }));
  $$('[data-subskip]', v).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); Subs.confirm(b.dataset.subskip, false); render(); }));
  $$('[data-subre]', v).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const s = Store.get('subs', b.dataset.subre); Store.put('subs', { ...s, cancelled: false }); render(); }));
};
