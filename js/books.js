/* הכסף שלי – ספרים: הספרייה שלי + השאלות (עם תזכורת ביומן) */
'use strict';

const Books = {
  activeLoan(bookId) { return Store.all('loans').find(l => l.bookId === bookId && !l.returned && l.dir !== 'שאלתי'); },
  isIn: l => l.dir === 'שאלתי',
  byTitle(t) { const k = String(t || '').trim().toLowerCase(); return Store.all('books').find(b => b.title.trim().toLowerCase() === k); },
  label(b) { return b.series && b.volume ? `${b.title}` : b.title; },
  overdue() { const t = todayISO(); return Store.all('loans').filter(l => !l.returned && l.remindDate && l.remindDate <= t); },
  genres: b => splitList(b.genres),
  tags: list => list.length ? `<span class="genre-tags">${list.map(g => `<span class="gtag">${esc(g)}</span>`).join('')}</span>` : '',
  statusBadge(b) { return b.status === 'קראתי' ? ' <span class="badge ok">✓ קראתי</span>' : b.status === 'רוצה לקרוא' ? ' <span class="badge">🔖 רוצה לקרוא</span>' : ''; },
};

SUBS.books = { icon: '📚', title: 'ספרים והשאלות', view: () => viewBooks() };
UI.HIDE.loans = ['bookId', 'dir'];
UI.OPTIONS['books.status'] = READ_STATUS;
UI.MULTI['books.genres'] = GENRES;

function viewBooks() {
  const mode = State.bookMode || 'loans';
  const inMode = mode === 'in';
  const loans = Store.all('loans').filter(l => Books.isIn(l) === inMode), active = loans.filter(l => !l.returned).sort((a, b) => (a.remindDate || '9999').localeCompare(b.remindDate || '9999'));
  const cnt = d => Store.all('loans').filter(l => !l.returned && Books.isIn(l) === d).length;
  const seg = UI.chips('bookMode', [['loans', `השאלתי (${cnt(false)})`], ['in', `שאלתי (${cnt(true)})`], ['library', `הספרייה (${Store.all('books').length})`]], mode, 'seg three');
  if (mode === 'library') return seg + viewLibrary();
  const today = todayISO();
  const loanLi = l => {
    const n = daysUntil(l.remindDate), late = !l.returned && n != null && n <= 0;
    const st = l.returned ? `<small class="mut">הוחזר ${l.returnDate ? fmtDate(l.returnDate) : ''}</small>`
      : n == null ? '' : n < 0 ? `<small class="neg">⏰ איחור של ${-n} ימים</small>` : n === 0 ? `<small class="neg">⏰ ${inMode ? 'היום להחזיר' : 'היום להזכיר'}</small>` : `<small class="mut">${inMode ? 'להחזיר' : 'תזכורת'} בעוד ${n} ימים</small>`;
    return `<li class="${late ? 'late' : ''}"><span data-row="loans:${l.id}">📖 <b>${esc(l.title)}</b><br><small class="mut">${inMode ? 'מ' : 'ל'}${esc(l.borrower || '?')} · מ-${fmtDate(l.loanDate)}</small><br>${st}</span>
      ${l.returned ? `<button class="icon-btn" data-delloan="${l.id}" aria-label="מחיקה מההיסטוריה">🗑</button>` : `<button class="btn ghost sm" data-return="${l.id}">✓ ${inMode ? 'החזרתי' : 'הוחזר'}</button>`}</li>`;
  };
  const hist = loans.filter(l => l.returned).sort((a, b) => (b.returnDate || '').localeCompare(a.returnDate || ''));
  return seg + `<section class="card"><div class="tx-head"><h3>${inMode ? 'ספרים ששאלתי' : 'ספרים שהשאלתי'}</h3><button class="btn primary sm" data-act="${inMode ? 'newBorrow' : 'newLoan'}">+ ${inMode ? 'ספר ששאלתי' : 'השאלה'}</button></div>
      ${active.length ? `<ul class="plain loans">${active.map(loanLi).join('')}</ul>` : `<p class="empty small">${inMode ? 'אין ספרים שצריך להחזיר. 👌' : 'אף ספר לא מושאל כרגע. 📚'}</p>`}
      <p class="mut small">בתאריך התזכורת תקבל התראה ביומן (אם סנכרון היומן פעיל).</p></section>
    ${hist.length ? `<section class="card"><button class="link" data-act="toggleLoanHist">${State.loanHist ? 'הסתרת' : 'הצגת'} היסטוריה (${hist.length})</button>
      ${State.loanHist ? `<ul class="plain loans">${hist.map(loanLi).join('')}</ul>` : ''}</section>` : ''}`;
}

function viewLibrary() {
  const q = (State.bookQ || '').trim().toLowerCase();
  let books = Store.all('books');
  const rf = State.readF || 'all';
  if (rf !== 'all') books = books.filter(b => rf === 'none' ? !b.status : b.status === rf);
  const gf = State.genreF || [];
  if (gf.length) books = books.filter(b => { const g = Books.genres(b); return gf.every(x => g.includes(x)); });
  if (q) books = books.filter(b => `${b.title} ${b.author} ${b.series} ${b.genres || ''}`.toLowerCase().includes(q));
  const groups = {}, singles = [];
  books.forEach(b => b.series ? (groups[b.series] = groups[b.series] || []).push(b) : singles.push(b));
  const bookLi = b => {
    const loan = Books.activeLoan(b.id);
    return `<li><span data-row="books:${b.id}">${b.cover ? '🖼️ ' : ''}${b.series && b.volume ? `<small class="mut">${b.volume}.</small> ` : ''}<b>${esc(b.title)}</b>${Books.statusBadge(b)}${b.author && !b.series ? `<br><small class="mut">${esc(b.author)}</small>` : ''}${!b.series ? Books.tags(Books.genres(b)) : ''}</span>
      ${loan ? `<small class="neg">מושאל ל${esc(loan.borrower || '?')}</small>` : `<button class="btn ghost sm" data-lend="${b.id}">השאלה</button>`}</li>`;
  };
  const series = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'he')).map(name => {
    const list = groups[name].sort((a, b) => (Number(a.volume) || 0) - (Number(b.volume) || 0));
    const out = list.filter(b => Books.activeLoan(b.id)).length, read = list.filter(b => b.status === 'קראתי').length, open = State.openSeries === name || !!q || rf !== 'all' || gf.length > 0;
    const sg = [...new Set(list.flatMap(Books.genres))];
    return `<div class="series"><button class="series-h" data-series="${esc(name)}"><span>${open ? '▾' : '▸'} 📚 <b>${esc(name)}</b> <small class="mut">${esc(list[0].author || '')}</small>${Books.tags(sg)}</span>
      <small class="mut">${list.length} ספרים${read ? ` · ${read} נקראו` : ''}${out ? ` · ${out} מושאלים` : ''}</small></button>${open ? `<ul class="plain books-l">${list.map(bookLi).join('')}</ul><div class="series-tools"><button class="btn ghost sm" data-sgenre="${esc(name)}">🏷️ ${sg.length ? 'עריכת תחומים' : 'סיווג לפי תחום'}</button></div>` : ''}</div>`;
  }).join('');
  const all = Store.all('books');
  return `<form class="card add-line" id="bookSearch"><input name="q" type="search" placeholder="🔍 חיפוש ספר, סופר או סדרה" value="${esc(State.bookQ || '')}"></form>
    <section class="card"><div class="tx-head"><h3>הספרייה שלי</h3><div class="row-btns" style="margin:0"><button class="btn ghost sm" data-act="newSeries">+ סדרה</button><button class="btn primary sm" data-add="books">+ ספר</button></div></div>
      ${UI.chips('readF', [['all', 'הכל'], ['קראתי', `✓ קראתי (${all.filter(b => b.status === 'קראתי').length})`], ['רוצה לקרוא', `🔖 רוצה לקרוא (${all.filter(b => b.status === 'רוצה לקרוא').length})`], ['none', 'בלי סטטוס']], rf, 'scroll')}
      ${(() => { const cnt = {}; all.forEach(b => Books.genres(b).forEach(g => cnt[g] = (cnt[g] || 0) + 1));
        const used = Object.keys(cnt).sort((a, b) => (gf.includes(b) - gf.includes(a)) || cnt[b] - cnt[a]);
        return used.length ? `<div class="lbl genre-hint">🏷️ סינון לפי תחום <small class="mut">(אפשר לבחור כמה)</small></div><div class="chips scroll">${used.map(g => `<button type="button" class="chip${gf.includes(g) ? ' on' : ''}" data-gf="${esc(g)}">${esc(g)} (${cnt[g]})</button>`).join('')}${gf.length ? '<button type="button" class="chip" data-gf="">✕ ניקוי</button>' : ''}</div>` : ''; })()}
      <p class="mut small">${all.length} ספרים · ${all.filter(b => Books.activeLoan(b.id)).length} מושאלים · ${Object.keys(groups).length} סדרות</p>
      ${series}${singles.length ? `<ul class="plain books-l">${singles.sort((a, b) => a.title.localeCompare(b.title, 'he')).map(bookLi).join('')}</ul>` : ''}
      ${!books.length ? `<p class="empty small">${q || gf.length ? 'לא נמצאו ספרים.' : 'הספרייה ריקה. אפשר להוסיף ספר בודד, או סדרה שלמה בבת אחת.'}</p>` : ''}</section>`;
}

/* השאלה חדשה – בחירת ספר מהספרייה או הקלדת שם חדש */
function openLoan(book) {
  const titles = Store.all('books').filter(b => !Books.activeLoan(b.id)).map(b => b.title);
  const people = [...new Set(Store.all('loans').map(l => l.borrower).filter(Boolean))];
  const html = `<h2>📖 השאלת ספר</h2><form class="form" id="loanForm">
    <label>איזה ספר?<input name="title" list="bookList" value="${esc(book ? book.title : '')}" placeholder="שם הספר" required autocomplete="off"></label>
    <datalist id="bookList">${titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <label>למי?<input name="borrower" list="peopleList" placeholder="שם" required autocomplete="off"></label>
    <datalist id="peopleList">${people.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <div class="bud-grid"><label><span>תאריך השאלה</span><input type="date" name="loanDate" value="${todayISO()}"></label>
      <label><span>להזכיר להחזיר ב-</span><input type="date" name="remindDate" value="${addDays(todayISO(), 30)}"></label></div>
    ${UI.chips('remIn', [['14', 'שבועיים'], ['30', 'חודש'], ['60', 'חודשיים'], ['90', '3 חודשים']], '30')}
    <label>הערה<input name="note"></label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>
    <p class="mut small">ספר שעוד לא נמצא בספרייה יתווסף אליה אוטומטית.</p>`;
  UI.openSheet(html, root => {
    const f = $('#loanForm', root);
    setTimeout(() => (book ? f.borrower : f.title).focus(), 100);
    UI.bindChips(root, (n, v) => { if (n === 'remIn') f.remindDate.value = addDays(f.loanDate.value || todayISO(), Number(v)); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const title = f.title.value.trim(); if (!title) return;
      let b = Books.byTitle(title) || Store.put('books', { title });
      if (Books.activeLoan(b.id)) { UI.toast(`"${b.title}" כבר מושאל`); return; }
      Store.put('loans', { bookId: b.id, title: b.title, borrower: f.borrower.value.trim(), loanDate: f.loanDate.value, remindDate: f.remindDate.value, returned: false, note: f.note.value.trim() });
      UI.closeSheet(); UI.toast(`📖 ${b.title} הושאל ל${f.borrower.value.trim()}`); State.bookMode = 'loans'; render();
    });
  });
}

/* ספר ששאלתי ממישהו */
function openBorrow() {
  const people = [...new Set(Store.all('loans').map(l => l.borrower).filter(Boolean))];
  UI.openSheet(`<h2>📥 ספר ששאלתי</h2><form class="form" id="borrowForm">
    <label>איזה ספר?<input name="title" required autocomplete="off"></label>
    <label>ממי?<input name="borrower" list="peopleList2" required autocomplete="off"></label>
    <datalist id="peopleList2">${people.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <div class="bud-grid"><label><span>תאריך</span><input type="date" name="loanDate" value="${todayISO()}"></label>
      <label><span>להחזיר עד</span><input type="date" name="remindDate" value="${addDays(todayISO(), 30)}"></label></div>
    <label>הערה<input name="note"></label>
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>`, root => {
    const f = $('#borrowForm', root); setTimeout(() => f.title.focus(), 100);
    f.addEventListener('submit', e => {
      e.preventDefault();
      Store.put('loans', { dir: 'שאלתי', bookId: '', title: f.title.value.trim(), borrower: f.borrower.value.trim(), loanDate: f.loanDate.value, remindDate: f.remindDate.value, returned: false, note: f.note.value.trim() });
      UI.closeSheet(); UI.toast('נשמר'); State.bookMode = 'in'; render();
    });
  });
}

/* הוספת סדרה שלמה בבת אחת */
function openSeries() {
  const html = `<h2>📚 הוספת סדרה</h2><form class="form" id="seriesForm">
    <label>שם הסדרה<input name="series" placeholder="למשל: הארי פוטר" required></label>
    <label>סופר/ת<input name="author" placeholder="למשל: ג'יי קיי רולינג"></label>
    <label>כמה ספרים יש לך מהסדרה?<input name="count" inputmode="numeric" value="3"></label>
    <div class="lbl">סטטוס קריאה לכל הסדרה</div>${UI.chips('sStatus', [['', 'בלי'], ['קראתי', '✓ קראתי'], ['רוצה לקרוא', '🔖 רוצה לקרוא']], '')}
    <div class="lbl">תחומים <small class="mut">(אפשר לבחור כמה)</small></div>${UI.multi('sGenres', GENRES, '')}
    <label>שמות הספרים (לא חובה – שורה לכל ספר, לפי הסדר)<textarea name="titles" rows="6" placeholder="הארי פוטר ואבן החכמים&#10;הארי פוטר וחדר הסודות&#10;..."></textarea></label>
    <div class="form-actions"><button class="btn primary" type="submit">הוספה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>
    <p class="mut small">אם לא תכתוב שמות, הספרים ייקראו "שם הסדרה 1", "שם הסדרה 2"... ואפשר לשנות כל אחד אחר כך.</p>`;
  UI.openSheet(html, root => {
    const f = $('#seriesForm', root); setTimeout(() => f.series.focus(), 100); UI.bindChips(root); UI.bindMulti(root);
    f.titles.addEventListener('input', () => { const n = f.titles.value.split('\n').filter(x => x.trim()).length; if (n) f.count.value = n; });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const series = f.series.value.trim(), author = f.author.value.trim();
      const names = f.titles.value.split('\n').map(x => x.trim()).filter(Boolean);
      const n = Math.min(100, Math.max(names.length, Number(f.count.value) || 0));
      if (!series || !n) return UI.toast('נא למלא שם סדרה ומספר ספרים');
      const start = Math.max(0, ...Store.all('books').filter(b => b.series === series).map(b => Number(b.volume) || 0));
      for (let i = 0; i < n; i++) Store.put('books', { title: names[i] || `${series} ${start + i + 1}`, author, series, volume: start + i + 1, status: UI.chipVal(root, 'sStatus'), genres: UI.multiVal(root, 'sGenres') });
      UI.closeSheet(); UI.toast(`נוספו ${n} ספרים מ"${series}"`); State.openSeries = series; render();
    });
  });
}

/* סיווג סדרה שלמה לפי תחומים */
function openSeriesGenres(name) {
  const list = Store.all('books').filter(b => b.series === name);
  const cur = [...new Set(list.flatMap(Books.genres))].join(', ');
  UI.openSheet(`<h2>🏷️ תחומים – ${esc(name)}</h2><form class="form" id="sgForm">
    <p class="mut small">אפשר לבחור כמה תחומים. הם יישמרו לכל ${list.length} הספרים בסדרה.</p>
    ${UI.multi('g', GENRES, cur)}
    <div class="form-actions"><button class="btn primary" type="submit">שמירה</button><button class="btn ghost" type="button" data-close>ביטול</button></div></form>`, root => {
    UI.bindMulti(root);
    $('#sgForm', root).addEventListener('submit', e => {
      e.preventDefault();
      const g = UI.multiVal(root, 'g');
      list.forEach(b => { if (b.genres !== g) Store.put('books', { ...b, genres: g }); });
      UI.closeSheet(); UI.toast(g ? `🏷️ ${name}: ${g}` : 'התחומים נוקו'); render();
    });
  });
}

Object.assign(actions, {
  newLoan: () => openLoan(null),
  newSeries: () => openSeries(),
  newBorrow: () => openBorrow(),
  toggleLoanHist() { State.loanHist = !State.loanHist; render(); },
});

/* כרטיס במרכז "עוד", התראות, חיפוש ויומן */
const _viewMoreBooks = viewMore;
viewMore = function () {
  const html = _viewMoreBooks();
  if (State.sub) return html;
  const act = Store.all('loans').filter(l => !l.returned).length, late = Books.overdue().length;
  const card = `<button class="hub-card" data-sub="books"><span class="hc-i">📚</span><b>ספרים והשאלות</b><small class="mut">הספרייה שלי ומי שאל מה</small>${act ? `<span class="hc-b">${late ? `${late} ⏰` : act}</span>` : ''}</button>`;
  return html.replace('<div class="hub">', '<div class="hub">' + card);
};
const _alertsBooks = Calc.alerts.bind(Calc);
Calc.alerts = function () {
  const out = _alertsBooks();
  Books.overdue().forEach(l => out.push({ lvl: 'warn', icon: '📚', text: Books.isIn(l) ? `להחזיר את "${l.title}" ל${l.borrower || '?'}` : `"${l.title}" אצל ${l.borrower || '?'} – הגיע הזמן להזכיר להחזיר`, go: ['more', 'books'] }));
  const order = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
};
SEARCH_SPEC.push(['books', '📚 ספרים', r => `${r.title}${r.series ? ' · ' + r.series : ''}`, r => (Books.activeLoan(r.id) ? 'מושאל' : ''), ['title', 'author', 'series', 'genres', 'note']]);
SEARCH_SPEC.push(['loans', '📖 השאלות', r => `${r.title} · ${r.borrower}`, r => (r.returned ? 'הוחזר' : 'מושאל'), ['title', 'borrower', 'note']]);
const _desiredBooks = Cal.desired.bind(Cal);
Cal.desired = function () {
  const ev = _desiredBooks();
  if (Settings.get('cal_loans') === '0' || Settings.get('cal_loans') === 0) return ev;
  const today = todayISO();
  for (const l of Store.all('loans')) {
    if (l.returned || !l.remindDate || l.remindDate < addDays(today, -1)) continue;
    ev[`loan:${l.id}`] = { cal: 'reminders', body: {
      summary: Books.isIn(l) ? `📚 להחזיר את "${l.title}" ל${l.borrower || ''}` : `📚 להזכיר ל${l.borrower || ''} להחזיר את "${l.title}"`, description: `הושאל ב-${fmtDate(l.loanDate)}`,
      start: { dateTime: `${l.remindDate}T10:00:00`, timeZone: TZ }, end: { dateTime: `${l.remindDate}T10:15:00`, timeZone: TZ },
      transparency: 'transparent', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] } } };
  }
  return ev;
};

const _bindExtraBooks = bindExtra;
bindExtra = function (v) {
  _bindExtraBooks(v);
  UI.bindChips(v, (name, val) => { if (name === 'bookMode') { State.bookMode = val; render(); } if (name === 'readF') { State.readF = val; render(); } });
  v.querySelectorAll('[data-return]').forEach(b => b.addEventListener('click', () => {
    const l = Store.get('loans', b.dataset.return); Store.put('loans', { ...l, returned: true, returnDate: todayISO() }); UI.toast(Books.isIn(l) ? `✓ "${l.title}" הוחזר ל${l.borrower}` : `✓ "${l.title}" חזר הביתה`); render();
  }));
  v.querySelectorAll('[data-delloan]').forEach(b => b.addEventListener('click', () => {
    const l = Store.get('loans', b.dataset.delloan);
    if (UI.confirm(`למחוק מההיסטוריה את "${l.title}" (${l.borrower})?`)) { Store.remove('loans', l.id); UI.toast('נמחק'); render(); }
  }));
  v.querySelectorAll('[data-gf]').forEach(b => b.addEventListener('click', () => {
    const g = b.dataset.gf, cur = State.genreF || [];
    State.genreF = !g ? [] : cur.includes(g) ? cur.filter(x => x !== g) : [...cur, g]; render();
  }));
  v.querySelectorAll('[data-sgenre]').forEach(b => b.addEventListener('click', () => openSeriesGenres(b.dataset.sgenre)));
  v.querySelectorAll('[data-lend]').forEach(b => b.addEventListener('click', () => openLoan(Store.get('books', b.dataset.lend))));
  v.querySelectorAll('[data-series]').forEach(b => b.addEventListener('click', () => { State.openSeries = State.openSeries === b.dataset.series ? null : b.dataset.series; render(); }));
  const bs = $('#bookSearch', v);
  if (bs) {
    bs.addEventListener('submit', e => e.preventDefault());
    bs.q.addEventListener('input', () => { State.bookQ = bs.q.value; clearTimeout(bs._t); bs._t = setTimeout(() => { const p = bs.q.selectionStart; render(); const n = $('#bookSearch input'); n.focus(); n.setSelectionRange(p, p); }, 250); });
  }
};

/* עדכון חד-פעמי לנתונים (רץ אחרי סנכרון, פעם אחת בלבד – הדגל נשמר בהגדרות המסונכרנות) */
const Migrations = {
  run() {
    if (Store.get('settings', 'mig_books1')) return false;
    if (!Store.get('books', 'mxovyvlvnifk0') && !Store.get('books', 'mxovzy5u2ibk9')) return false; // הנתונים עוד לא הגיעו
    const HP = ['mxovyvlvnifk0','mxovyvm0kj0bp','mxovyvm2rdrtk','mxovyvm4zvkdj','mxovyvm545paf','mxovyvmapnlmw','mxovyvmd2qfyr'];
    const T = ['הארי פוטר ואבן החכמים','הארי פוטר וחדר הסודות','הארי פוטר והאסיר מאזקבאן','הארי פוטר וגביע האש','הארי פוטר ומסדר עוף החול','הארי פוטר והנסיך חצוי הדם','הארי פוטר ואוצרות המוות'];
    HP.forEach((id, i) => { const b = Store.get('books', id); if (b) Store.put('books', { ...b, title: T[i], author: "ג'יי קיי רולינג" }); });
    const h = Store.get('books', 'mxovzy5u2ibk9'); if (h && !h.author) Store.put('books', { ...h, author: 'סמואל שם' });
    if (Store.get('loans', 'mxow17vtbj1un')) Store.remove('loans', 'mxow17vtbj1un');
    Settings.set('mig_books1', '1');
    return true;
  },
};
