/* הכסף שלי 2.0 – חובות: מי חייב לי ולמי אני חייב, כולל "שילמתי על כמה אנשים" */
'use strict';

const Debts = {
  people() {
    const by = {};
    for (const r of Store.all('debts')) {
      const p = (r.person || '?').trim();
      (by[p] = by[p] || []).push(r);
    }
    return Object.entries(by).map(([name, rows]) => {
      rows.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.updatedAt || '').localeCompare(b.updatedAt || ''));
      let bal = 0, since = null;
      for (const r of rows) {
        const prev = bal; bal = Math.round((bal + (DEBT_SIGN[r.kind] || 0) * (Number(r.amount) || 0)) * 100) / 100;
        if (prev === 0 && bal !== 0) since = r.date; // מתי החוב הנוכחי נפתח
        if (bal === 0) since = null;
      }
      return { name, rows, bal, since, last: rows.length ? rows[rows.length - 1].date : '' };
    }).sort((a, b) => (Math.abs(b.bal) > 0) - (Math.abs(a.bal) > 0) || Math.abs(b.bal) - Math.abs(a.bal) || (b.last || '').localeCompare(a.last || ''));
  },
  names() { return [...new Set([...Store.all('debts').map(r => r.person), ...Store.all('loans').map(l => l.borrower)].filter(Boolean))]; },
  totals() { const p = this.people(); return { owedToMe: sum(p.filter(x => x.bal > 0), x => x.bal), iOwe: sum(p.filter(x => x.bal < 0), x => -x.bal) }; },
  old() { const lim = Number(Settings.get('debt_days')) || 30; return this.people().filter(p => p.bal !== 0 && p.since && daysUntil(p.since) <= -lim); },
};
const balText = b => b > 0 ? `<b class="pos">חייב לך ${money(b, true)}</b>` : b < 0 ? `<b class="neg">אתה חייב ${money(-b, true)}</b>` : '<span class="mut">מאוזן ✓</span>';

SUBS.debts = { icon: '🤝', title: 'חובות', view: () => viewDebts() };
HUB_BADGES.debts = () => { const t = Debts.totals(); return t.owedToMe || t.iOwe ? money(t.owedToMe - t.iOwe) : ''; };

function viewDebts() {
  const ppl = Debts.people(), t = Debts.totals(), open = ppl.filter(p => p.bal !== 0), closed = ppl.filter(p => p.bal === 0);
  const lim = Number(Settings.get('debt_days')) || 30;
  const li = p => { const age = p.since ? -daysUntil(p.since) : 0; return `<li data-person="${esc(p.name)}"><span><b>${esc(p.name)}</b><br><small class="mut">${p.bal && p.since ? `פתוח ${age === 0 ? 'מהיום' : `${age} ימים`}${age >= lim ? ' ⏰' : ''}` : `עודכן ${fmtDate(p.last)}`}</small></span>${balText(p.bal)}</li>`; };
  return `<section class="stats two"><div class="stat"><span>חייבים לך</span><b class="pos">${money(t.owedToMe)}</b></div><div class="stat"><span>אתה חייב</span><b class="${t.iOwe ? 'neg' : ''}">${money(t.iOwe)}</b></div></section>
    <section class="card"><div class="row-btns"><button class="btn primary sm" data-act="debtShared">👥 שילמתי על אחרים</button><button class="btn ghost sm" data-act="debtLent">הלוויתי</button><button class="btn ghost sm" data-act="debtBorrowed">לוויתי</button></div>
      ${open.length ? `<ul class="plain debt-l">${open.map(li).join('')}</ul>` : '<p class="empty small">אין חובות פתוחים 👌</p>'}</section>
    ${closed.length ? `<section class="card"><button class="link" data-act="toggleDebtHist">${State.debtHist ? 'הסתרת' : 'הצגת'} חובות שנסגרו (${closed.length})</button>${State.debtHist ? `<ul class="plain debt-l">${closed.map(li).join('')}</ul>` : ''}</section>` : ''}
    <p class="mut small">כשמישהו מחזיר לך, החוב נסגר בלי לרשום הכנסה. בהוצאה משותפת נרשם כהוצאה רק החלק שלך.</p>`;
}

/* כרטיס אדם: היסטוריה + החזר */
function openPerson(name) {
  const p = Debts.people().find(x => x.name === name) || { name, rows: [], bal: 0 };
  const rows = [...p.rows].reverse();
  UI.openSheet(`<h2>🤝 ${esc(name)}</h2><p>${balText(p.bal)}</p>
    ${p.bal !== 0 ? `<form class="form" id="repay"><label>${p.bal > 0 ? `${esc(name)} החזיר לך` : `החזרת ל${esc(name)}`}<input class="amount" name="amt" inputmode="decimal" value="${Math.abs(p.bal)}"></label>
      <label>תאריך<input type="date" name="date" value="${todayISO()}"></label>
      <div class="form-actions"><button class="btn primary" type="submit">✓ ${p.bal > 0 ? 'קיבלתי' : 'החזרתי'}</button></div></form>` : ''}
    <div class="row-btns"><button class="btn ghost sm" data-more="${DEBT_KINDS.owesMe}">+ חייב לי עוד</button><button class="btn ghost sm" data-more="${DEBT_KINDS.iOwe}">+ אני חייב לו</button></div>
    <h3>היסטוריה</h3><ul class="plain debt-h">${rows.map(r => `<li data-drow="${r.id}"><span>${esc(r.kind)}${r.desc ? ` · ${esc(r.desc)}` : ''}<br><small class="mut">${fmtDate(r.date)}</small></span><b class="${DEBT_SIGN[r.kind] > 0 ? 'pos' : 'neg'}">${money(r.amount, true)}</b></li>`).join('') || '<li class="mut">אין רשומות</li>'}</ul>
    <p class="mut small">לחיצה על שורה פותחת אותה לעריכה או מחיקה.</p>`, root => {
    const f = $('#repay', root);
    if (f) f.addEventListener('submit', e => {
      e.preventDefault(); const a = Number(normNum(f.amt.value)); if (!(a > 0)) return UI.toast('נא להזין סכום');
      Store.put('debts', { date: f.date.value || todayISO(), person: name, kind: p.bal > 0 ? DEBT_KINDS.repaidMe : DEBT_KINDS.iRepaid, amount: a, desc: 'החזר' });
      UI.closeSheet(); UI.toast(a >= Math.abs(p.bal) ? `✓ החשבון עם ${name} סגור` : `נרשם החזר של ${money(a, true)}`); render();
    });
    $$('[data-more]', root).forEach(b => b.addEventListener('click', () => openDebt(b.dataset.more, name)));
    $$('[data-drow]', root).forEach(li => li.addEventListener('click', () => UI.editRow('debts', Store.get('debts', li.dataset.drow), 'עריכת רשומה', () => render())));
  });
}

/* חוב פשוט: הלוויתי / לוויתי */
function openDebt(kind, person = '') {
  const names = Debts.names();
  UI.openSheet(`<h2>${kind === DEBT_KINDS.owesMe ? '💸 הלוויתי / חייבים לי' : '📥 לוויתי / אני חייב'}</h2><form class="form" id="debtForm">
    <input class="amount" name="amt" inputmode="decimal" placeholder="₪0" required>
    <label>${kind === DEBT_KINDS.owesMe ? 'מי חייב לך?' : 'למי אתה חייב?'}<input name="person" list="debtPeople" value="${esc(person)}" required autocomplete="off"></label>
    <datalist id="debtPeople">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <label>על מה?<input name="desc" placeholder="למשל: כרטיס להופעה"></label>
    <label>תאריך<input type="date" name="date" value="${todayISO()}"></label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>`, root => {
    const f = $('#debtForm', root); setTimeout(() => f.amt.focus(), 100);
    f.addEventListener('submit', e => {
      e.preventDefault(); const a = Number(normNum(f.amt.value)); if (!(a > 0)) return UI.toast('נא להזין סכום');
      Store.put('debts', { date: f.date.value, person: f.person.value.trim(), kind, amount: a, desc: f.desc.value.trim() });
      UI.closeSheet(); UI.toast('נשמר'); render();
    });
  });
}

/* שילמתי על כמה אנשים: רק החלק שלי נרשם כהוצאה, השאר כחוב של כל אחד */
function openShared(pre = {}) {
  const names = Debts.names();
  let people = pre.people || [];
  const html = () => `<h2>👥 שילמתי גם על אחרים</h2><form class="form" id="shForm">
    <label>כמה שילמת בסך הכול?<input class="amount" name="total" inputmode="decimal" placeholder="₪0" value="${esc(pre.total ?? '')}" required></label>
    <label>על מה?<input name="desc" value="${esc(pre.desc || '')}" placeholder="למשל: ארוחה במסעדה"></label>
    <div class="lbl">מי עוד השתתף?</div>
    <div class="sh-people">${people.map((p, i) => `<span class="chip on">${esc(p)} <button type="button" data-rmp="${i}" aria-label="הסרה">✕</button></span>`).join('')}</div>
    <div class="add-p"><input id="shName" list="shPeople" placeholder="שם ואז Enter" autocomplete="off"><button type="button" class="btn ghost sm" id="shAdd">הוספה</button></div>
    <datalist id="shPeople">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <label class="row-check"><input type="checkbox" name="meIn" ${pre.meIn === false ? '' : 'checked'}> גם אני השתתפתי (החלק שלי נרשם כהוצאה)</label>
    <div id="shSplit"></div>
    <div class="lbl">קטגוריה של החלק שלי</div>${UI.chips('category', CATEGORIES.map(c => [c.name, `${c.icon} ${c.name}`]), pre.category || 'מסעדות וקפה', 'grid')}
    <label>תאריך<input type="date" name="date" value="${esc(pre.date || todayISO())}"></label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>`;
  const mount = root => {
    const f = $('#shForm', root); UI.bindChips(root);
    const keep = () => { pre = { ...pre, total: f.total.value, desc: f.desc.value, date: f.date.value, meIn: f.meIn.checked, category: UI.chipVal(root, 'category'), people }; };
    const redraw = () => { keep(); $('#sheetBody').innerHTML = html(); mount($('#sheetBody')); };
    const add = () => { const n = $('#shName', root).value.trim(); if (n && !people.includes(n)) { people = [...people, n]; redraw(); setTimeout(() => $('#shName').focus(), 50); } };
    $('#shAdd', root).addEventListener('click', add);
    $('#shName', root).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    $$('[data-rmp]', root).forEach(b => b.addEventListener('click', () => { people = people.filter((_, i) => i !== Number(b.dataset.rmp)); redraw(); }));
    /* חלוקה: שווה כברירת מחדל, אפשר לשנות לכל אחד */
    const split = () => {
      const tot = Number(normNum(f.total.value)) || 0, parts = (f.meIn.checked ? 1 : 0) + people.length;
      const each = parts ? Math.round(tot / parts * 100) / 100 : 0;
      $('#shSplit', root).innerHTML = people.length ? `<div class="lbl">כמה כל אחד חייב לך</div><ul class="plain sh-l">${people.map((p, i) => `<li><span>${esc(p)}</span><input inputmode="decimal" data-share="${i}" value="${each}"></li>`).join('')}</ul>
        <p class="small" id="myShare"></p>` : '<p class="mut small">הוסיפו לפחות אדם אחד.</p>';
      const mine = () => { const others = $$('[data-share]', root).reduce((s, x) => s + (Number(normNum(x.value)) || 0), 0); const m = Math.round((tot - others) * 100) / 100; const el = $('#myShare', root); if (el) el.innerHTML = f.meIn.checked ? `החלק שלך: <b>${money(m, true)}</b> (יירשם כהוצאה)` : (Math.abs(m) > 0.01 ? `<span class="neg">נשארו ${money(m, true)} שלא חולקו</span>` : ''); return m; };
      $$('[data-share]', root).forEach(x => x.addEventListener('input', mine)); mine();
    };
    f.total.addEventListener('input', split); f.meIn.addEventListener('change', split); split();
    if (!pre.total) setTimeout(() => f.total.focus(), 100);
    f.addEventListener('submit', e => {
      e.preventDefault();
      const tot = Number(normNum(f.total.value)) || 0; if (!(tot > 0)) return UI.toast('נא להזין סכום');
      if (!people.length) return UI.toast('נא להוסיף לפחות אדם אחד');
      const shares = $$('[data-share]', root).map(x => Number(normNum(x.value)) || 0), others = shares.reduce((a, b) => a + b, 0);
      const mine = Math.round((tot - others) * 100) / 100;
      if (mine < -0.01) return UI.toast('סכום החלקים גדול מהסכום הכולל');
      const group = uid(), desc = f.desc.value.trim(), date = f.date.value || todayISO();
      if (f.meIn.checked && mine > 0) Store.put('expenses', { id: group, date, amount: mine, desc: desc || 'הוצאה משותפת', category: UI.chipVal(root, 'category') || 'שונות', method: localStorage.getItem(K('lastMethod')) || 'אשראי', ref: 'debt:' + group, note: `החלק שלי מתוך ${money(tot, true)} (${people.join(', ')})` });
      people.forEach((p, i) => { if (shares[i] > 0) Store.put('debts', { date, person: p, kind: DEBT_KINDS.owesMe, amount: shares[i], desc, group }); });
      UI.closeSheet(); UI.toast(`נרשם: ${people.length} חייבים לך ${money(others, true)}`); render();
    });
  };
  UI.openSheet(html(), mount);
}

Object.assign(actions, {
  debtShared: () => openShared(),
  debtLent: () => openDebt(DEBT_KINDS.owesMe),
  debtBorrowed: () => openDebt(DEBT_KINDS.iOwe),
  toggleDebtHist() { State.debtHist = !State.debtHist; render(); },
});
UI.OPTIONS['debts.kind'] = Object.values(DEBT_KINDS);
UI.HIDE.debts = ['group'];
ROW_TITLES.debts = 'רשומת חוב';

const _alertsDebts = Calc.alerts.bind(Calc);
Calc.alerts = function () {
  const out = _alertsDebts();
  if (!Nav.isHidden('debts')) for (const p of Debts.old()) out.push({ lvl: 'warn', icon: '🤝', text: p.bal > 0 ? `${p.name} חייב לך ${money(p.bal, true)} כבר ${-daysUntil(p.since)} ימים` : `אתה חייב ל${p.name} ${money(-p.bal, true)} כבר ${-daysUntil(p.since)} ימים`, go: ['more', 'debts'] });
  const order = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
};
SEARCH_SPEC.push(['debts', '🤝 חובות', r => `${r.person} · ${r.kind}`, r => money(r.amount, true), ['person', 'desc', 'note']]);

const _bindExtraDebts = bindExtra;
bindExtra = function (v) {
  _bindExtraDebts(v);
  $$('[data-person]', v).forEach(li => li.addEventListener('click', () => openPerson(li.dataset.person)));
};
