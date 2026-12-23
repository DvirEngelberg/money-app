/* הכסף שלי 2.0 – ניווט: מרשם עמודים, סרגל תחתון שהמשתמש בוחר, "עוד" בקבוצות, הסתרת עמודים, "מה חדש" */
'use strict';

/* עמודי הליבה (לשוניות). העמודים של "עוד" נמצאים ב-SUBS */
const CORE = {
  today: { icon: '☀️', title: 'היום שלי', short: 'היום', view: () => viewToday() },
  home: { icon: '💰', title: 'כסף', short: 'כסף', view: () => viewHome(), fab: true },
  analysis: { icon: '📊', title: 'ניתוח', short: 'ניתוח', view: () => viewAnalysis(), fab: true },
  assets: { icon: '💼', title: 'נכסים פיננסיים', short: 'נכסים', view: () => viewAssets() },
  shopping: { icon: '🛒', title: 'רשימת קניות', short: 'קניות', view: () => viewShopping() },
};
const SHORT_NAMES = { books: 'ספרים', documents: 'מסמכים', coupons: 'קופונים', goals: 'יעדים', salary: 'שכר', warranty: 'אחריות', search: 'חיפוש', calendar: 'יומן',
  alerts: 'התראות', settings: 'הגדרות', subs: 'מנויים', debts: 'חובות', unit: 'מחיר', meters: 'מונים', vault: 'כספת', car: 'רכב', addresses: 'כתובות', summary: 'סיכום', custom: 'התאמה' };
const ADD_TAB = { icon: '＋', title: 'הוספה', short: 'הוספה' };
const MORE_TAB = { icon: '☰', title: 'עוד', short: 'עוד' };

/* קבוצות במסך "עוד" + תיאור קצר לכל עמוד */
const HUB_GROUPS = [
  ['כסף', [['home', 'הוצאות, הכנסות ותקציב'], ['analysis', 'מגמות, תחזית וסיכום שנתי'], ['subs', 'חיובים קבועים ותקופות ניסיון'], ['debts', 'מי חייב למי'], ['assets', 'חיסכון, השקעות וביטוחים'],
    ['goals', 'חיסכון ורכישות מתוכננות'], ['coupons', 'יתרות, קודים וניצול'], ['shopping', 'רשימה ומחיר ליחידה'], ['salary', 'משמרות והערכת נטו']]],
  ['בית', [['meters', 'חשמל ומים לאורך זמן'], ['vault', 'מספרים, דגמים ומידות'], ['warranty', 'קבלות ותוקף אחריות'], ['car', 'טסט, ביטוח, דלק וטיפולים'], ['addresses', 'הבתים שלי']]],
  ['אישי', [['books', 'הספרייה שלי ומי שאל מה'], ['documents', 'דרכון, רישיון ותוקפים'], ['calendar', 'יומן Google ומערכת שעות']]],
  ['כלים', [['summary', 'מה היה ומה צפוי'], ['alerts', 'כל מה שדורש תשומת לב'], ['search', 'חיפוש בכל האפליקציה'], ['custom', 'סרגל, קיצורים ועמודים מוסתרים'], ['settings', 'גיבוי, מראה וייצוא']]],
];
const ALWAYS_ON = ['today', 'home', 'settings', 'custom', 'more'];

const Nav = {
  page(id) { return CORE[id] || SUBS[id] || (id === 'add' ? ADD_TAB : id === 'more' ? MORE_TAB : null); },
  hidden() { return new Set(splitList(Settings.get('ui_hidden'))); },
  isHidden(id) {
    if (ALWAYS_ON.includes(id)) return false;
    if (id === 'car' && String(Settings.get('mod_car')) !== '1') return true;
    return this.hidden().has(id);
  },
  /* הלשוניות בסרגל: עד 5, "עוד" תמיד אחרון */
  tabs() {
    let t = splitList(Settings.get('ui_tabs')).map(id => id === 'money' ? 'home' : id).filter(id => id !== 'more' && this.page(id) && !this.isHidden(id));
    t = [...new Set(t)].slice(0, 4);
    if (!t.length) t = ['today', 'home'];
    return [...t, 'more'];
  },
  inBar(id) { return this.tabs().includes(id); },
};

/* פתיחת עמוד לפי מזהה – כלשונית אם הוא בסרגל, אחרת דרך "עוד" */
function openPage(id) {
  if (!id) return go('more');
  if (id === 'unit') { State.shopMode = 'unit'; id = 'shopping'; } // המחשבון נמצא בתוך קניות
  if (id === 'home' || CORE[id]) { State.sub = null; return go(id); }
  if (Nav.inBar(id)) { State.sub = null; return go(id); }
  State.sub = id; go('more');
}

/* ---------- סרגל תחתון ---------- */
function renderTabs() {
  const nav = $('.tabs');
  const tabs = Nav.tabs();
  nav.style.setProperty('--n', tabs.length);
  nav.innerHTML = tabs.map(id => {
    const p = Nav.page(id);
    if (id === 'add') return `<button data-tab="add" class="tab-add" aria-label="הוספת הוצאה"><span class="ti">＋</span></button>`;
    const active = State.tab === id || (id === 'more' && State.tab === 'more');
    return `<button data-tab="${id}" class="${active ? 'active' : ''}"><span class="ti">${p.icon}</span><span>${esc(p.short || SHORT_NAMES[id] || p.title)}</span></button>`;
  }).join('');
  $$('button', nav).forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.tab;
    if (id === 'add') return openEntry('expenses');
    if (id === 'today') State.todayDate = null; // לחיצה על "היום" מחזירה תמיד להיום
    State.sub = null; go(id);
  }));
}

/* ---------- ניווט ותצוגה (מחליף את הגרסה הקודמת) ---------- */
go = function (tab) {
  if (tab === 'money') tab = 'home';
  if (!CORE[tab] && tab !== 'more' && !SUBS[tab]) tab = 'today';
  if (SUBS[tab] && !Nav.inBar(tab)) { State.sub = tab; tab = 'more'; }
  State.tab = tab;
  renderTabs();
  const p = CORE[tab];
  $('#fab').hidden = !(p && p.fab) || Nav.inBar('add');
  render(); window.scrollTo(0, 0);
};
render = function () {
  const v = $('#view');
  let html;
  if (State.tab === 'more') html = viewMore();
  else if (CORE[State.tab]) html = CORE[State.tab].view();
  else if (SUBS[State.tab]) { const S = SUBS[State.tab]; html = `<div class="sub-head"><h2>${S.icon} ${S.title}</h2></div>` + S.view(); }
  else html = viewToday();
  v.innerHTML = html;
  v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
  bindView(v); bindExtra(v); updateBadge();
};

/* ---------- "עוד" בקבוצות ---------- */
viewMore = function () {
  if (State.sub && SUBS[State.sub]) {
    const S = SUBS[State.sub];
    return `<div class="sub-head"><button class="icon-btn" data-sub="" aria-label="חזרה">→</button><h2>${S.icon} ${S.title}</h2></div>` + S.view();
  }
  const al = Calc.alerts();
  const groups = HUB_GROUPS.map(([name, items]) => {
    const cards = items.filter(([id]) => Nav.page(id) && !Nav.isHidden(id)).map(([id, desc]) => {
      const p = Nav.page(id), b = hubBadge(id);
      return `<button class="hub-card" data-open="${id}"><span class="hc-i">${p.icon}</span><b>${esc(p.title)}</b><small class="mut">${desc}</small>${b ? `<span class="hc-b">${b}</span>` : ''}</button>`;
    }).join('');
    return cards ? `<h3 class="hub-h">${name}</h3><div class="hub">${cards}</div>` : '';
  }).join('');
  return `<form class="card add-line" id="hubSearch"><input name="q" type="search" placeholder="🔍 חיפוש בכל האפליקציה..." value="${esc(State.q || '')}"></form>
    ${al.length ? `<section class="card alerts"><div class="tx-head"><h3>🔔 התראות</h3>${al.length > 3 ? '<button class="link" data-open="alerts">הכל</button>' : ''}</div>${alertsList(al.slice(0, 3))}</section>` : ''}
    ${groups}<p class="mut small center">גרסה ${APP.version}${ENV.label}</p>`;
};

/* תגית קטנה על כרטיס בעמוד "עוד" */
function hubBadge(id) {
  try {
    switch (id) {
      case 'documents': { const n = Store.all('documents').filter(d => { const x = daysUntil(d.expiry); return x != null && x <= 60; }).length; return n ? `${n} ⚠` : ''; }
      case 'coupons': { const c = Store.all('coupons').filter(c => !c.used && Number(c.balance) > 0 && !(daysUntil(c.expiry) < 0)); return c.length ? money(sum(c, x => x.balance)) : ''; }
      case 'goals': return Store.all('goals').filter(g => !g.done).length || '';
      case 'salary': { const s = Calc.salary(curMonth()); return s.rows.length ? money(s.net) : ''; }
      case 'warranty': return Store.all('docs').length || '';
      case 'calendar': return Cal.enabled() ? (Cal.granted() ? '✓' : '!') : '';
      case 'alerts': return Calc.alerts().length || '';
      case 'books': { const act = Store.all('loans').filter(l => !l.returned).length, late = Books.overdue().length; return late ? `${late} ⏰` : act || ''; }
      default: { const f = HUB_BADGES[id]; return f ? f() : ''; }
    }
  } catch (e) { return ''; }
}
const HUB_BADGES = {}; // מודולים חדשים רושמים כאן תגיות

/* ---------- התאמה אישית ---------- */
SUBS.custom = { icon: '🎛️', title: 'התאמה אישית', view: () => viewCustom() };
const SHORTCUTS = {
  expense: ['💸', 'הוצאה', () => openEntry('expenses')],
  income: ['💰', 'הכנסה', () => openEntry('income')],
  meter: ['📟', 'קריאת מונה', () => openReading()],
  unit: ['⚖️', 'מחיר ליחידה', () => openPage('unit')],
  debts: ['🤝', 'חובות', () => openPage('debts')],
  shared: ['👥', 'שילמתי על אחרים', () => openShared()],
  loan: ['📖', 'השאלת ספר', () => openLoan(null)],
  shopping: ['🛒', 'קניות', () => openPage('shopping')],
  vault: ['🔐', 'כספת', () => openPage('vault')],
  subs: ['🔁', 'מנויים', () => openPage('subs')],
  documents: ['📁', 'מסמכים', () => openPage('documents')],
  search: ['🔍', 'חיפוש', () => openPage('search')],
};
function customizable() {
  const ids = ['today', 'home', 'add', ...HUB_GROUPS.flatMap(([, it]) => it.map(([id]) => id))];
  return [...new Set(ids)].filter(id => Nav.page(id) && !['settings', 'custom'].includes(id) && !(id === 'car' && String(Settings.get('mod_car')) !== '1'));
}
function viewCustom() {
  const tabs = Nav.tabs().filter(t => t !== 'more'), hidden = Nav.hidden(), short = splitList(Settings.get('ui_short'));
  const avail = customizable().filter(id => !tabs.includes(id) && !Nav.isHidden(id));
  const tabRow = (id, i) => { const p = Nav.page(id); return `<li><span>${p.icon} ${esc(p.title)}</span><span class="row-btns" style="margin:0">
      <button class="icon-btn sm" data-tabmv="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="הזזה ימינה">→</button><button class="icon-btn sm" data-tabmv="${i}:1" ${i === tabs.length - 1 ? 'disabled' : ''} aria-label="הזזה שמאלה">←</button>
      <button class="icon-btn sm" data-tabrm="${id}" aria-label="הסרה מהסרגל">✕</button></span></li>`; };
  return `<section class="card"><h3>הסרגל התחתון</h3>
      <p class="mut small">עד 4 לשוניות, ו"עוד" תמיד בסוף. הסדר כאן הוא הסדר מימין לשמאל.</p>
      <ul class="plain order-l">${tabs.map(tabRow).join('')}<li class="mut"><span>☰ עוד</span><small>תמיד</small></li></ul>
      ${tabs.length < 4 ? `<label class="form">הוספת לשונית<select id="tabAdd"><option value="">בחירה...</option>${avail.map(id => `<option value="${id}">${Nav.page(id).icon} ${esc(Nav.page(id).title)}</option>`).join('')}</select></label>` : '<p class="mut small">כדי להוסיף לשונית, הסירו קודם אחת.</p>'}
      <button class="btn ghost sm" data-act="tabsReset">איפוס לברירת המחדל</button></section>
    <section class="card"><h3>קיצורי דרך במסך "היום שלי"</h3>
      <div class="chips multi" id="shortSel">${Object.entries(SHORTCUTS).map(([k, [i, t]]) => `<button type="button" class="chip${short.includes(k) ? ' on' : ''}" data-val="${k}">${i} ${t}</button>`).join('')}</div></section>
    <section class="card"><h3>אילו עמודים להציג?</h3><p class="mut small">כל עמוד עם ✓ מופיע ב"עוד". לחיצה על עמוד שלא משתמשים בו מכבה אותו – הוא נעלם מ"עוד", מהסרגל ומההתראות (הנתונים שלו נשמרים, ואפשר להחזיר בלחיצה).</p>
      <div class="chips multi" id="showSel">${customizable().filter(id => !ALWAYS_ON.includes(id) && !['add', 'beta'].includes(id)).map(id => `<button type="button" class="chip${hidden.has(id) ? '' : ' on'}" data-val="${id}">${Nav.page(id).icon} ${esc(Nav.page(id).title)}</button>`).join('')}</div>
      <label class="row-check"><input type="checkbox" id="modCar" ${String(Settings.get('mod_car')) === '1' ? 'checked' : ''}> 🚗 הפעלת עמוד הרכב</label></section>`;
}
function bindCustom(v) {
  const tabs = () => Nav.tabs().filter(t => t !== 'more');
  const save = t => { Settings.set('ui_tabs', t.join(',')); renderTabs(); render(); };
  $$('[data-tabmv]', v).forEach(b => b.addEventListener('click', () => {
    const [i, d] = b.dataset.tabmv.split(':').map(Number), t = tabs(); const j = i + d; if (j < 0 || j >= t.length) return;
    [t[i], t[j]] = [t[j], t[i]]; save(t);
  }));
  $$('[data-tabrm]', v).forEach(b => b.addEventListener('click', () => { const t = tabs().filter(x => x !== b.dataset.tabrm); save(t.length ? t : ['today']); }));
  const ta = $('#tabAdd', v); if (ta) ta.addEventListener('change', () => { if (ta.value) save([...tabs(), ta.value]); });
  const multi = (sel, key) => { const g = $(sel, v); if (!g) return; g.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; b.classList.toggle('on'); Settings.set(key, $$('.chip.on', g).map(x => x.dataset.val).join(',')); if (key === 'ui_hidden') { renderTabs(); } }); };
  multi('#shortSel', 'ui_short');
  const ss = $('#showSel', v);
  if (ss) ss.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return; b.classList.toggle('on');
    Settings.set('ui_hidden', $$('.chip', ss).filter(x => !x.classList.contains('on')).map(x => x.dataset.val).join(','));
    UI.toast(`${Nav.page(b.dataset.val).title}: ${b.classList.contains('on') ? 'מוצג שוב' : 'הוסתר מ"עוד"'}`); renderTabs();
  });
  const mc = $('#modCar', v); if (mc) mc.addEventListener('change', () => { Settings.set('mod_car', mc.checked ? '1' : '0'); render(); });
}
actions.whatsNew = () => whatsNew(true);
actions.tabsReset = () => { Settings.set('ui_tabs', SALARY_DEFAULTS.ui_tabs); renderTabs(); render(); };

/* ---------- אירועים משותפים ---------- */
const _bindExtraNav = bindExtra;
bindExtra = function (v) {
  _bindExtraNav(v);
  $$('[data-open]', v).forEach(b => b.addEventListener('click', () => openPage(b.dataset.open)));
  if (State.sub === 'custom' || State.tab === 'custom') bindCustom(v);
};

/* ---------- מה חדש ---------- */
function whatsNew(force) {
  const k = K('seen');
  if (!force && ENV.beta && betaEmpty()) return;
  if (!force && localStorage.getItem(k) === '2.2') return;
  const had20 = /^2\./.test(localStorage.getItem(k) || '');
  localStorage.setItem(k, '2.2');
  UI.openSheet(`<h2>✨ מה חדש בגרסה 2.2</h2>
    <ul class="whatsnew">
      <li><b>💰 השוואת מחירים בסופרים</b> – בקניות ← השוואה: חיפוש מוצר בכל הרשתות, לפי עיר או בכל הערים, ו"איפה הכי זול לקנות את כל הרשימה" כולל מבצעים. הנתונים מתעדכנים מהמחשב ונקראים מהדרייב בלי להישמר בטלפון.</li>
      <li><b>🌐 קו אפס: רמי לוי אונליין</b> – מחיר ברירת המחדל של פריט חדש, והשוואה של כל סל אליו.</li>
      <li><b>👆 לחיצה על פריט ברשימה</b> – פותחת את פריסת המחירים שלו בכל הסניפים.</li>
      <li><b>📦 סגירת קנייה</b> – הפריטים שנקנו נשמרים בארכיון עם התאריך והסכום ששולם, ובסיכום החודשי רואים כמה חסכת או הפסדת מול אונליין ועל אילו מוצרים.</li>
    </ul>
    ${had20 ? '' : `<h3>וגם מגרסה 2.0</h3>
    <ul class="whatsnew">
      <li><b>☀️ היום שלי</b> – מסך פתיחה: שיעורים, תקציב, מה דורש טיפול וקיצורי דרך.</li>
      <li><b>🤝 חובות</b> – מי חייב לך ולמי אתה חייב, כולל "שילמתי על כמה אנשים".</li>
      <li><b>🔁 מנויים</b> – חיובים קבועים, הוצאה מוכנה לאישור ותזכורת לפני סוף תקופת ניסיון.</li>
      <li><b>⚖️ מחיר ליחידה</b> – כמה עולים 100 גרם, השוואה בין מוצרים והיסטוריית מחירים.</li>
      <li><b>📟 מונים</b> – קריאות חשמל ומים, עלות משוערת וגרף צריכה.</li>
      <li><b>🔐 כספת פרטים</b> – מספרים, דגמים ומידות לפי כתובת.</li>
      <li><b>📋 סיכום חודשי</b> – ב-1 לחודש: מה היה ומה צפוי.</li>
      <li><b>📤 שיתוף ישיר</b> – "שתף" מהגלריה או מוואטסאפ ישר לקבלה, מסמך או קופון.</li>
      <li><b>📦 ייצוא מלא</b> – כל הנתונים והקבצים בקובץ ZIP אחד.</li>
      <li><b>🎛️ התאמה אישית</b> – בחירת הלשוניות בסרגל והסתרת עמודים.</li>
    </ul>`}
    <div class="form-actions"><button class="btn primary" data-close>יאללה</button><button class="btn ghost" type="button" data-wn-custom>להתאמה אישית</button></div>`, root => {
    const c = $('[data-wn-custom]', root); if (c) c.addEventListener('click', () => { UI.closeSheet(); openPage('custom'); });
  });
}

/* ---------- גרסת בדיקות (בטא) ---------- */
if (ENV.beta) {
  SUBS.beta = { icon: '🧪', title: 'גרסת בדיקות', view: () => viewBeta() };
  HUB_GROUPS[3][1].unshift(['beta', 'העתקת הנתונים האמיתיים לבדיקה']);
}
function viewBeta() {
  let real = null; try { real = JSON.parse(localStorage.getItem('money.data.v1') || 'null'); } catch (e) { }
  const n = real ? Object.values(real.tables || {}).reduce((a, t) => a + Object.values(t).filter(r => !r._del).length, 0) : 0;
  return `<section class="card"><h3>🧪 זו גרסת הבדיקות של 2.0</h3>
    <p>הנתונים כאן <b>נפרדים לגמרי</b> מהאפליקציה הרגילה: אחסון אחר בטלפון, ותיקייה אחרת בדרייב ("${esc(APP.folderName)}"). אפשר לנסות הכל בלי חשש.</p>
    <p class="small">בגרסה הזו: לא מזיזים קבצים בדרייב, ויומן Google כבוי (ואם מפעילים, נוצרים יומנים נפרדים עם "(בדיקות)" בשם).</p></section>
    <section class="card"><h3>העתקת הנתונים האמיתיים</h3>
    ${real ? `<p>נמצאו בטלפון הזה ${n} רשומות של האפליקציה הרגילה. אפשר להעתיק אותן לכאן כדי לבדוק את 2.0 על הנתונים האמיתיים. <b>האפליקציה הרגילה לא משתנה.</b></p>
      <button class="btn ghost" data-act="betaImport">העתקה מהטלפון</button>` : '<p class="mut small">לא נמצאו בדפדפן הזה נתונים של האפליקציה הרגילה.</p>'}
    <p>${real ? 'או: ' : ''}קריאת הקובץ האמיתי מהדרייב (קריאה בלבד – הקובץ האמיתי לא משתנה):</p>
    <button class="btn primary" data-act="betaImportDrive">📥 טעינה מהדרייב</button>
    <p class="small" id="betaSt"></p></section>`;
}
/* טעינת נתונים לגרסת הבדיקות: מחליף את מה שיש כאן (כולל מחיקה מהקובץ של הבדיקות), בלי לגעת ביומנים האמיתיים */
function betaLoad(tables) {
  let n = 0;
  for (const t of Object.keys(TABLES)) {
    const cur = Store.data.tables[t] || {}, next = {}, base = (Store.data.base || {})[t] || {};
    for (const r of Object.values(tables[t] || {})) {
      if (r._del) continue;
      if (t === 'settings' && (/^cal_id_/.test(r.key) || r.key === 'cal_enabled')) continue;
      const row = { ...r }; delete row._del; row._dirty = true; next[row.id] = row; n++;
    }
    for (const r of Object.values(cur)) if (!next[r.id] && base[r.id] !== undefined) next[r.id] = { ...r, _del: true, _dirty: true }; // היה כאן קודם – יימחק גם מהקובץ של הבדיקות
    Store.data.tables[t] = next;
  }
  Store.save(); Store.emit('local');
  return n;
}
actions.betaWelcome = () => betaWelcome();
actions.betaImport = () => {
  let real; try { real = JSON.parse(localStorage.getItem('money.data.v1') || 'null'); } catch (e) { real = null; }
  if (!real || !UI.confirm('להחליף את הנתונים של גרסת הבדיקות בעותק של הנתונים האמיתיים?')) return;
  const n = betaLoad(real.tables || {});
  UI.toast(`הועתקו ${n} רשומות`); go('today');
};
/* קריאה בלבד של הקובץ האמיתי בדרייב (תיקיית "הכסף שלי"), והעתקה לכאן */
actions.betaImportDrive = async (noAsk) => {
  if (noAsk !== true && !UI.confirm('לקרוא את קובץ הנתונים האמיתי מהדרייב ולהעתיק אותו לגרסת הבדיקות? הקובץ האמיתי לא ישתנה.')) return;
  const st = $('#betaSt'); const say = t => { if (st) st.textContent = t; };
  try {
    if (!Drive.connected()) { say('מתחבר לגוגל...'); await Drive.connect(); if (!Drive.connected()) throw new Error('ההתחברות לא הושלמה'); }
    else if (!Drive.token()) await Drive.requestToken(true);
    say('מחפש את הקובץ האמיתי...');
    const q = encodeURIComponent("name='הכסף שלי' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    const folders = (await (await Drive.api(`/files?q=${q}&fields=files(id)`)).json()).files || [];
    let file = null;
    for (const fo of folders) {
      const q2 = encodeURIComponent(`name='${APP.fileName}' and '${fo.id}' in parents and trashed=false`);
      const fl = (await (await Drive.api(`/files?q=${q2}&fields=files(id,modifiedTime)`)).json()).files || [];
      if (fl.length) { file = fl[0]; break; }
    }
    if (!file) throw new Error('לא נמצא הקובץ "הכסף שלי.xlsx" בתיקייה "הכסף שלי"');
    say('מוריד...');
    const parsed = XL.parse(await (await Drive.api(`/files/${file.id}?alt=media`)).arrayBuffer());
    if (!parsed.foundSheets) throw new Error('הקובץ לא במבנה הצפוי');
    const n = betaLoad(parsed.tables);
    say(`✓ הועתקו ${n} רשומות. שומר בתיקיית הבדיקות...`);
    await Drive.sync({ interactive: true });
    UI.toast(`הועתקו ${n} רשומות מהדרייב`); UI.closeSheet(); go('today');
  } catch (e) { console.error(e); say('לא הצליח: ' + e.message); UI.toast('הייבוא לא הצליח: ' + e.message); }
};

/* בגרסת הבדיקות: אם עוד אין כאן נתונים – מציעים מיד להעתיק את הנתונים האמיתיים (בלי לחפש כפתורים) */
function betaRealLocal() { try { const d = JSON.parse(localStorage.getItem('money.data.v1') || 'null'); const n = d ? Object.values(d.tables || {}).reduce((a, t) => a + Object.values(t).filter(r => !r._del).length, 0) : 0; return n ? { d, n } : null; } catch (e) { return null; } }
function betaEmpty() { return !['expenses', 'income', 'books', 'documents', 'classes'].some(t => Store.all(t).length); }
function betaWelcome() {
  const real = betaRealLocal();
  UI.openSheet(`<h2>🧪 גרסת הבדיקות של 2.0</h2>
    <p>כדי לבדוק כמו שצריך, נטען לכאן עותק של הנתונים האמיתיים שלך. <b>האפליקציה הרגילה והקובץ האמיתי לא משתנים.</b></p>
    ${real ? `<button class="btn primary big" data-bw="local">📱 העתקה מהטלפון (${real.n} רשומות) – בלי התחברות</button>` : ''}
    <button class="btn ${real ? 'ghost' : 'primary big'}" data-bw="drive">📥 טעינה מהדרייב (צריך לאשר את גוגל פעם אחת)</button>
    <p class="small" id="betaSt"></p>
    <button class="btn ghost sm" data-close>לא עכשיו</button>`, root => {
    $$('[data-bw]', root).forEach(b => b.addEventListener('click', async () => {
      if (b.dataset.bw === 'local') { const n = betaLoad(real.d.tables || {}); UI.closeSheet(); UI.toast(`✓ הועתקו ${n} רשומות`); go('today'); setTimeout(() => whatsNew(), 900); }
      else { b.disabled = true; await actions.betaImportDrive(true); }
    }));
  });
}
if (ENV.beta) document.addEventListener('DOMContentLoaded', () => setTimeout(() => { if (betaEmpty() && $('#sheetWrap').hidden) betaWelcome(); else if (betaEmpty()) setTimeout(betaWelcome, 1500); }, 900));
