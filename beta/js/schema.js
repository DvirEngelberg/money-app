/* הכסף שלי – סכמת הנתונים, קטגוריות וכלי עזר */
'use strict';

/* סביבה: הגרסה הרגילה, או גרסת בדיקות (בטא) בכתובת /beta/ – עם אחסון ותיקיית דרייב נפרדים לגמרי */
const ENV = (() => {
  const beta = typeof location !== 'undefined' && /\/beta(\/|$)/.test(location.pathname);
  return { beta, ns: beta ? 'money.beta.' : 'money.', label: beta ? ' (בדיקות)' : '' };
})();
const K = k => ENV.ns + k; // מפתח אחסון מקומי לפי סביבה

const APP = {
  version: '2.2.0',
  schema: 3, // גרסת מבנה הקובץ. גרסה ישנה לא תעלה קובץ שנכתב במבנה חדש יותר
  folderName: 'הכסף שלי' + (ENV.beta ? ' – בדיקות' : ''),
  fileName: 'הכסף שלי.xlsx',
};

/* טבלאות – כל טבלה היא גיליון בקובץ האקסל.
   type: str | num | date | bool */
const TABLES = {
  expenses: {
    sheet: 'הוצאות',
    fields: [
      ['date', 'תאריך', 'date'],
      ['amount', 'סכום', 'num'],
      ['category', 'קטגוריה', 'str'],
      ['desc', 'תיאור', 'str'],
      ['method', 'אמצעי תשלום', 'str'],
      ['oneTime', 'חד-פעמי', 'bool'],
      ['note', 'הערה', 'str'],
      ['receipt', 'קבלה', 'file'],
      ['ref', 'קישור (מנוי/חוב/רכב)', 'str'],
    ],
  },
  income: {
    sheet: 'הכנסות',
    fields: [
      ['date', 'תאריך', 'date'],
      ['amount', 'סכום', 'num'],
      ['type', 'סוג', 'str'],
      ['desc', 'תיאור', 'str'],
      ['note', 'הערה', 'str'],
    ],
  },
  budgets: {
    sheet: 'תקציבים',
    fields: [
      ['month', 'חודש', 'str'],
      ['category', 'קטגוריה', 'str'],
      ['amount', 'סכום', 'num'],
    ],
  },
  investments: {
    sheet: 'השקעות',
    fields: [
      ['name', 'שם', 'str'],
      ['symbol', 'סימול / מספר נייר', 'str'],
      ['account', 'חשבון', 'str'],
      ['qty', 'כמות', 'num'],
      ['cost', 'עלות רכישה', 'num'],
      ['value', 'שווי נוכחי', 'num'],
      ['valueDate', 'תאריך עדכון שווי', 'date'],
    ],
  },
  savings: {
    sheet: 'פנסיה וחסכונות',
    fields: [
      ['type', 'סוג', 'str'],
      ['provider', 'גוף מנהל', 'str'],
      ['balance', 'יתרה', 'num'],
      ['monthly', 'הפקדה חודשית', 'num'],
      ['valueDate', 'תאריך עדכון', 'date'],
    ],
  },
  mortgage: {
    sheet: 'משכנתא',
    fields: [
      ['track', 'מסלול', 'str'],
      ['balance', 'יתרה', 'num'],
      ['rate', 'ריבית %', 'num'],
      ['payment', 'החזר חודשי', 'num'],
      ['endDate', 'תאריך סיום', 'date'],
    ],
  },
  insurance: {
    sheet: 'ביטוחים',
    fields: [
      ['type', 'סוג', 'str'],
      ['company', 'חברה', 'str'],
      ['premium', 'פרמיה חודשית', 'num'],
      ['coverage', 'סכום כיסוי', 'num'],
      ['renewal', 'תאריך חידוש', 'date'],
    ],
  },
  shopping: {
    sheet: 'קניות',
    fields: [
      ['name', 'פריט', 'str'],
      ['qty', 'כמות', 'num'],
      ['price', 'מחיר ליחידה', 'num'],
      ['bought', 'נקנה', 'bool'],
      ['codes', 'קוד מוצר (השוואת מחירים)', 'str'],
      ['trip', 'קנייה בארכיון', 'str'],
      ['refprice', 'מחיר רמי לוי אונליין', 'num'],
    ],
  },
  trips: {
    sheet: 'קניות שנסגרו',
    fields: [
      ['date', 'תאריך', 'date'],
      ['paid', 'שולם בפועל', 'num'],
      ['baseline', 'לפי רמי לוי אונליין', 'num'],
      ['covered', 'סכום הפריטים שיש להם מחיר אונליין', 'num'],
      ['items', 'מספר פריטים', 'num'],
      ['store', 'איפה נקנה', 'str'],
      ['note', 'הערה', 'str'],
      ['expense', 'הוצאה מקושרת', 'str'],
    ],
  },
  docs: {
    sheet: 'קבלות ואחריות',
    fields: [
      ['name', 'מוצר', 'str'],
      ['category', 'קטגוריה', 'str'],
      ['store', 'חנות', 'str'],
      ['date', 'תאריך רכישה', 'date'],
      ['amount', 'סכום', 'num'],
      ['warrantyEnd', 'אחריות עד', 'date'],
      ['link', 'קישור לקבלה', 'file'],
      ['note', 'הערה', 'str'],
    ],
  },
  documents: {
    sheet: 'מסמכים ותוקפים',
    fields: [
      ['name', 'שם המסמך', 'str'],
      ['category', 'קטגוריה', 'str'],
      ['person', 'שיוך (של מי)', 'str'],
      ['number', 'מספר מסמך', 'str'],
      ['expiry', 'תוקף עד', 'date'],
      ['sensitive', 'רגיש', 'bool'],
      ['file', 'קובץ', 'file'],
      ['note', 'הערה', 'str'],
    ],
  },
  coupons: {
    sheet: 'קופונים ושוברים',
    fields: [
      ['name', 'רשת / שם', 'str'],
      ['type', 'סוג', 'str'],
      ['balance', 'יתרה', 'num'],
      ['original', 'סכום מקורי', 'num'],
      ['code', 'קוד', 'str'],
      ['link', 'קישור למימוש', 'str'],
      ['expiry', 'תוקף עד', 'date'],
      ['used', 'נוצל', 'bool'],
      ['file', 'תמונה', 'file'],
      ['note', 'הערה', 'str'],
    ],
  },
  goals: {
    sheet: 'יעדים ורכישות',
    fields: [
      ['name', 'שם היעד', 'str'],
      ['kind', 'סוג', 'str'],
      ['target', 'סכום יעד', 'num'],
      ['saved', 'נחסך עד כה', 'num'],
      ['due', 'תאריך יעד', 'date'],
      ['done', 'הושג', 'bool'],
      ['note', 'הערה', 'str'],
    ],
  },
  shifts: {
    sheet: 'משמרות',
    fields: [
      ['date', 'תאריך', 'date'],
      ['start', 'כניסה', 'time'],
      ['end', 'יציאה', 'time'],
      ['breakMin', 'הפסקה (דקות)', 'num'],
      ['type', 'סוג משמרת', 'str'],
      ['rate', 'שכר לשעה (אם שונה)', 'num'],
      ['note', 'הערה', 'str'],
    ],
  },
  books: {
    sheet: 'הספרייה שלי',
    fields: [
      ['title', 'שם הספר', 'str'],
      ['author', 'סופר/ת', 'str'],
      ['series', 'סדרה', 'str'],
      ['volume', 'מספר בסדרה', 'num'],
      ['status', 'סטטוס קריאה', 'str'],
      ['genres', 'תחומים', 'str'],
      ['cover', 'תמונת כריכה', 'file'],
      ['note', 'הערה', 'str'],
    ],
  },
  loans: {
    sheet: 'השאלות ספרים',
    fields: [
      ['bookId', 'מזהה ספר', 'str'],
      ['dir', 'כיוון (ריק=השאלתי, שאלתי)', 'str'],
      ['title', 'ספר', 'str'],
      ['borrower', 'אדם', 'str'],
      ['loanDate', 'תאריך השאלה', 'date'],
      ['remindDate', 'תאריך תזכורת', 'date'],
      ['returned', 'הוחזר', 'bool'],
      ['returnDate', 'תאריך החזרה', 'date'],
      ['note', 'הערה', 'str'],
    ],
  },
  classes: {
    sheet: 'מערכת שעות',
    fields: [
      ['name', 'קורס', 'str'],
      ['kind', 'סוג', 'str'],
      ['semester', 'סמסטר', 'str'],
      ['day', 'יום', 'str'],
      ['start', 'התחלה', 'time'],
      ['end', 'סיום', 'time'],
      ['dates', 'תאריכים מסוימים (במקום כל שבוע)', 'str'],
      ['lecturer', 'מרצה', 'str'],
      ['location', 'מיקום', 'str'],
      ['note', 'הערה', 'str'],
    ],
  },
  /* ===== 2.0 ===== */
  addresses: {
    sheet: 'כתובות',
    fields: [
      ['name', 'שם', 'str'],
      ['address', 'כתובת', 'str'],
      ['kind', 'סוג', 'str'],
      ['archived', 'בארכיון', 'bool'],
      ['note', 'הערה', 'str'],
    ],
  },
  debts: {
    sheet: 'חובות',
    fields: [
      ['date', 'תאריך', 'date'],
      ['person', 'אדם', 'str'],
      ['kind', 'סוג', 'str'], // חייב לי | אני חייב | החזיר לי | החזרתי
      ['amount', 'סכום', 'num'],
      ['desc', 'תיאור', 'str'],
      ['group', 'קבוצה', 'str'], // הוצאה משותפת: מזהה ההוצאה
      ['note', 'הערה', 'str'],
    ],
  },
  subs: {
    sheet: 'מנויים',
    fields: [
      ['name', 'שם', 'str'],
      ['amount', 'סכום', 'num'],
      ['cycle', 'מחזור חיוב', 'str'],
      ['nextDate', 'החיוב הבא', 'date'],
      ['category', 'קטגוריה', 'str'],
      ['method', 'אמצעי תשלום', 'str'],
      ['trialEnd', 'סוף תקופת ניסיון', 'date'],
      ['cancelled', 'בוטל', 'bool'],
      ['note', 'הערה', 'str'],
    ],
  },
  prices: {
    sheet: 'מחירי מוצרים',
    fields: [
      ['date', 'תאריך', 'date'],
      ['product', 'מוצר', 'str'],
      ['store', 'חנות', 'str'],
      ['price', 'מחיר', 'num'],
      ['qty', 'כמות', 'num'],
      ['unit', 'יחידה', 'str'],
      ['note', 'הערה', 'str'],
    ],
  },
  meters: {
    sheet: 'מונים',
    fields: [
      ['addressId', 'מזהה כתובת', 'str'],
      ['type', 'סוג', 'str'],
      ['number', 'מספר מונה', 'str'],
      ['people', 'נפשות רשומות', 'num'],
      ['discount', 'הנחת ספק %', 'num'],
      ['archived', 'בארכיון', 'bool'],
      ['note', 'הערה', 'str'],
    ],
  },
  readings: {
    sheet: 'קריאות מונים',
    fields: [
      ['meterId', 'מזהה מונה', 'str'],
      ['kind', 'סוג (ריק=קריאה, צריכה)', 'str'],
      ['fromDate', 'מתאריך (בצריכה)', 'date'],
      ['date', 'תאריך', 'date'],
      ['value', 'קריאה / כמות', 'num'],
      ['photo', 'צילום', 'file'],
      ['note', 'הערה', 'str'],
    ],
  },
  vault: {
    sheet: 'כספת פרטים',
    fields: [
      ['addressId', 'מזהה כתובת', 'str'],
      ['group', 'קבוצה', 'str'],
      ['name', 'שם', 'str'],
      ['value', 'ערך', 'str'],
      ['photo', 'צילום', 'file'],
      ['note', 'הערה', 'str'],
    ],
  },
  tasks: {
    sheet: 'משימות',
    fields: [
      ['date', 'תאריך', 'date'],
      ['title', 'משימה', 'str'],
      ['status', 'סטטוס (ריק / בוצע / בוטל)', 'str'],
      ['note', 'הערה', 'str'],
    ],
  },
  vehicles: {
    sheet: 'רכבים',
    fields: [
      ['name', 'שם', 'str'],
      ['plate', 'מספר רישוי', 'str'],
      ['model', 'דגם', 'str'],
      ['year', 'שנה', 'num'],
      ['testDate', 'טסט עד', 'date'],
      ['insuranceDate', 'ביטוח עד', 'date'],
      ['serviceKm', 'טיפול הבא בק"מ', 'num'],
      ['archived', 'בארכיון', 'bool'],
      ['note', 'הערה', 'str'],
    ],
  },
  carlog: {
    sheet: 'יומן רכב',
    fields: [
      ['vehicleId', 'מזהה רכב', 'str'],
      ['date', 'תאריך', 'date'],
      ['kind', 'סוג', 'str'],
      ['km', 'ק"מ', 'num'],
      ['amount', 'סכום', 'num'],
      ['liters', 'ליטרים', 'num'],
      ['note', 'הערה', 'str'],
    ],
  },
  settings: {
    sheet: 'הגדרות',
    fields: [
      ['key', 'מפתח', 'str'],
      ['value', 'ערך', 'str'],
    ],
  },
};
const COMMON_FIELDS = [['updatedAt', 'עודכן', 'str']]; // id מתווסף בתחילת כל גיליון

/* קטגוריות הוצאה – לפי האפליקציה המקורית, כולל מילות מפתח לזיהוי אוטומטי */
const CATEGORIES = [
  { name: 'דיור', icon: '🏠', kw: ['דיור', 'שכר דירה', 'שכ"ד', 'שכ״ד', 'משכנת', 'ריהוט', 'עיצוב', 'סילוקין'] },
  { name: 'מזון וסופר', icon: '🛒', kw: ['סופר', 'מזון', 'אוכל', 'מכולת', 'רמי לוי', 'שופרסל', 'יוחננוף', 'ויקטורי', 'אושר עד'] },
  { name: 'מסעדות וקפה', icon: '☕', kw: ['מסעד', 'קפה', 'משלוח', 'וולט', 'wolt', 'תן ביס', 'פיצה', 'בורגר'] },
  { name: 'רכב ותחבורה', icon: '🚗', kw: ['רכב', 'דלק', 'תחבור', 'חני', 'כביש', 'פנגו', 'רב קו', 'רב-קו', 'מוסך', 'טסט', 'גט', 'מונית'] },
  { name: 'בריאות', icon: '💊', kw: ['בריאות', 'רפוא', 'תרופ', 'פארם', 'רופא', 'קופת חולים', 'שיניים'] },
  { name: 'טיפוח', icon: '💇', kw: ['טיפוח', 'ספא', 'שיער', 'קוסמט', 'תספור', 'מספרה', 'ציפורניים'] },
  { name: 'בילוי ופנאי', icon: '🎉', kw: ['בילוי', 'פנאי', 'חופש', 'טיול', 'סרט', 'הופע', 'קולנוע', 'מלון', 'טיסה'] },
  { name: 'ביגוד והנעלה', icon: '👕', kw: ['אופנ', 'ביגוד', 'בגד', 'הנעל', 'נעלי', 'נעל'] },
  { name: 'ילדים', icon: '🧸', kw: ['ילדים', 'תינוק', 'גן', 'צעצוע', 'חוג', 'בייביסיטר', 'מטפלת'] },
  { name: 'חשבונות', icon: '💡', kw: ['חשמל', 'מים', 'ארנונה', 'גז', 'ועד', 'ועד בית'] },
  { name: 'תקשורת', icon: '📱', kw: ['תקשור', 'סלולר', 'אינטרנט', 'טלפון', 'נטפליקס', 'ספוטיפיי', 'מנוי'] },
  { name: 'חינוך ולימודים', icon: '📚', kw: ['לימוד', 'חינוך', 'קורס', 'ספר', 'ספרים', 'שכר לימוד'] },
  { name: 'תרומות', icon: '🤲', kw: ['תרומ', 'צדק', 'מעשר'] },
  { name: 'ביטוח', icon: '🛡️', kw: ['ביטוח'] },
  { name: 'בנק ועמלות', icon: '🏦', kw: ['בנק', 'עמל', 'ריבית'] },
  { name: 'מתנות', icon: '🎁', kw: ['מתנ', 'גיפט'] },
  { name: 'ציוד לבית', icon: '🛋️', kw: ['סיר', 'מחבת', 'צלחות', 'סכו"ם', 'מטאטא', 'כלי מטבח', 'כלי בישול', 'מפצל', 'מצעים', 'מגבות', 'וילון'] },
  { name: 'שונות', icon: '📦', kw: [] },
];
const HOUSING_CATEGORY = 'דיור';
const CAT_BY_NAME = Object.fromEntries(CATEGORIES.map(c => [c.name, c]));
const catIcon = n => (CAT_BY_NAME[n] || CAT_BY_NAME['שונות']).icon;

const DOCUMENT_CATEGORIES = ['תעודות זהות ודרכונים', 'רישיונות', 'רכב', 'ביטוחים', 'בריאות', 'לימודים ותעודות', 'עבודה', 'בית ונכס', 'פיננסי', 'אחר'];
const COUPON_TYPES = ['קופון', 'שובר', 'גיפטקארד', 'תו קנייה', 'זיכוי בחנות', 'הטבה'];
const GOAL_KINDS = ['חיסכון', 'רכישה', 'חופשה', 'קרן חירום', 'אחר'];
const SHIFT_TYPES = ['רגילה', 'שישי', 'שבת', 'חג', 'לילה'];
/* קבצים מצורפים: איזה שדה, ובאיזו תת-תיקייה בדרייב */
const FILE_FIELDS = { expenses: 'receipt', documents: 'file', coupons: 'file', docs: 'link', books: 'cover', readings: 'photo', vault: 'photo' };
const FILE_FOLDERS = { expenses: 'קבלות', documents: 'מסמכים', coupons: 'קופונים', docs: 'אחריות', books: 'ספרים', readings: 'מונים', vault: 'כספת' };
/* איפה כל קובץ יושב בדרייב: קבלות/2026/11 - נובמבר, מסמכים/<קטגוריה>, קופונים, אחריות */
function filePath(table, row) {
  if (table === 'expenses') {
    const d = /^\d{4}-\d{2}/.test(row.date || '') ? row.date : todayISO();
    const m = Number(d.slice(5, 7));
    return [FILE_FOLDERS.expenses, d.slice(0, 4), `${pad(m)} - ${HEB_MONTHS[m - 1]}`];
  }
  if (table === 'documents') return [FILE_FOLDERS.documents, row.category || 'אחר'];
  if (table === 'readings') { const y = (row.date || todayISO()).slice(0, 4); return [FILE_FOLDERS.readings, y]; }
  return [FILE_FOLDERS[table]];
}
const BACKUP_FOLDER = 'גיבויים';

/* מס ושכר 2026 – הערכה בלבד (רשות המסים / ביטוח לאומי, ינואר 2026) */
const TAX_2026 = {
  brackets: [[7010, 0.10], [10060, 0.14], [19000, 0.20], [25100, 0.31], [46690, 0.35], [Infinity, 0.47]],
  surtaxFrom: 60130, surtax: 0.03,
  creditPoint: 242,
  niReducedCap: 7703, niReduced: 0.0427, niFull: 0.1217, niMax: 51910,
};
const READ_STATUS = ['קראתי', 'רוצה לקרוא'];
/* 2.0 */
const ADDRESS_KINDS = ['שכירות', 'בבעלות', 'בית הורים', 'אחר'];
const DEBT_KINDS = { owesMe: 'חייב לי', iOwe: 'אני חייב', repaidMe: 'החזיר לי', iRepaid: 'החזרתי' };
const DEBT_SIGN = { 'חייב לי': 1, 'אני חייב': -1, 'החזיר לי': -1, 'החזרתי': 1 }; // חיובי = חייבים לי
const SUB_CYCLES = { 'חודשי': 1, 'דו-חודשי': 2, 'רבעוני': 3, 'חצי-שנתי': 6, 'שנתי': 12 };
const METER_TYPES = { 'חשמל': { unit: 'קוט"ש', icon: '💡' }, 'מים': { unit: 'קוב', icon: '💧' }, 'גז': { unit: 'קוב', icon: '🔥' } };
const VAULT_GROUPS = ['דירה', 'מכשירים', 'מידות וחלקים', 'אנשי קשר', 'כללי'];
const CAR_LOG_KINDS = ['דלק', 'טיפול', 'תיקון', 'צמיגים', 'חניה וכבישים', 'אחר'];
/* תעריפים ארציים כולל מע"מ (הערכה). אפשר להוסיף תעריף חדש מהאפליקציה כשהוא מתעדכן */
const TARIFFS = {
  'חשמל': [{ from: '2026-07-01', rate: 0.6352 }, { from: '2027-01-01', rate: 0.6464 }], // ₪ לקוט"ש (רשות החשמל)
  'מים': [{ from: '2026-01-01', low: 8.51, high: 15.62 }, { from: '2027-01-01', low: 9.00, high: 16.52 }], // ₪ לקוב (רשות המים)
};
const WATER_ALLOT = { perPerson: 3.5, minPerHome: 7 }; // קוב לחודש בתעריף הנמוך
const GENRES = ['קודש', 'הגות ופילוסופיה', 'רומן', 'מתח', 'פנטזיה', 'מד"ב', 'היסטוריה', 'ביוגרפיה', 'עיון', 'מדע', 'רפואה', 'שירה', 'הומור', 'קומיקס', 'ילדים', 'נוער'];
const splitList = s => String(s || '').split(/\s*[,،]\s*/).map(x => x.trim()).filter(Boolean);
const CLASS_KINDS = ['הרצאה', 'תרגול', 'מעבדה', 'מפגש', 'סיור', 'אחר'];
const SEMESTERS = ['א', 'ב', 'קיץ'];
const WEEKDAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
const SALARY_DEFAULTS = { hourlyWage: 40, creditPoints: 2.25, regHours: 8, pensionPct: 6, studyFundPct: 0, travelPerDay: 0, bankBalance: '',
  semA_start: '', semA_end: '', semB_start: '', semB_end: '', semS_start: '', semS_end: '', noClass: '',
  cal_docs: '1', cal_coupons: '1', cal_payments: '1', cal_goals: '1', cal_warranty: '1', cal_shifts: '1', cal_classes: '1', cal_loans: '1',
  // 2.0
  cal_subs: '1', cal_summary: '1', cal_car: '1', cal_amounts: '1',
  ui_tabs: 'today,home,add,books,more', ui_hidden: '', ui_short: 'expense,meter,unit,debts', mod_car: '0',
  debt_days: 30, el_fixed: 30.17, tariffs_user: '' };

const INCOME_TYPES = ['משכורת', 'החזר', 'מתנה', 'עבודה נוספת', 'אחר'];
const PAY_METHODS = ['אשראי', 'מזומן', 'ביט / פייבוקס', 'העברה', 'הוראת קבע'];
const DOC_CATEGORIES = ['מוצרי חשמל', 'רכב', 'ריהוט', 'אלקטרוניקה ומחשבים', 'בית וגינה', 'שונות'];
const SAVINGS_TYPES = ['פנסיה', 'קרן השתלמות', 'קופת גמל', 'גמל להשקעה', 'חיסכון לילד', 'פיקדון', 'אחר'];
const INSURANCE_TYPES = ['ביטוח חיים', 'בריאות', 'רכב', 'דירה', 'מבנה משכנתא', 'סיעודי', 'אחר'];
const TOTAL_BUDGET = 'כללי';
const TAX_RATE = 0.25;

/* ---------- כלי עזר ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoDate(new Date());
const nowStamp = () => { const d = new Date(); return `${isoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const monthOf = iso => (iso || '').slice(0, 7);
const curMonth = () => todayISO().slice(0, 7);
function addMonths(mk, n) { const [y, m] = mk.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function daysInMonth(mk) { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); }
const HEB_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
function monthLabel(mk, short) { const [y, m] = mk.split('-').map(Number); return short ? `${HEB_MONTHS[m - 1].slice(0, 3)}׳ ${String(y).slice(2)}` : `${HEB_MONTHS[m - 1]} ${y}`; }
function fmtDate(iso) { const x = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(iso || '')); if (!x) return ''; return `${Number(x[3])}.${Number(x[2])}.${x[1].slice(2)}`; }

const _nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const _nf2 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
function money(v, exact) { v = Number(v) || 0; const s = (exact && v % 1 ? _nf2 : _nf0).format(Math.abs(v)); return (v < 0 ? '-' : '') + '₪' + s; }
const pct = (v, digits = 0) => (isFinite(v) ? (v * 100).toFixed(digits) : '0') + '%';
/* קבצים מצורפים: רק תמונות רגילות ו-PDF, עד 25MB (SVG יכול להכיל קוד – לא מתקבל) */
const FILE_OK = f => !!f && f.size > 0 && f.size <= 25 * 1048576 && (/^image\/(jpeg|png|webp|gif|heic|heif|bmp)$/i.test(f.type || '') || (f.type || '') === 'application/pdf');
/* קישור בטוח להצגה: רק https (וקבצים מקומיים blob של האפליקציה עצמה). כל דבר אחר – כמו javascript: – נחסם */
const safeUrl = u => { const s = String(u ?? '').trim(); if (/^https:\/\//i.test(s)) return s; if (/^blob:/i.test(s) && typeof location !== 'undefined' && s.startsWith('blob:' + location.origin)) return s; return ''; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* זיהוי קטגוריה לפי תיאור – תחילת מילה, עם הסרת אותיות שימוש */
function guessCategory(desc) {
  const text = (desc || '').toLowerCase().trim();
  if (!text) return null;
  const tokens = text.split(/[\s,.\-–/()]+/).filter(Boolean);
  const variants = new Set();
  tokens.forEach(t => { variants.add(t); if (t.length > 3 && /^[הבלומשכ]/.test(t)) variants.add(t.slice(1)); });
  for (const c of CATEGORIES) {
    for (const kw of c.kw) {
      const k = kw.toLowerCase();
      if (k.includes(' ')) { if (text.includes(k)) return c.name; continue; }
      for (const v of variants) if (v.startsWith(k) && (k.length >= 3 || v === k)) return c.name;
    }
  }
  return null;
}

/* ---------- נרמול ערכים (משותף לאפליקציה ולקריאת האקסל) ---------- */
function excelSerialToISO(n) { const d = new Date(Math.round((n - 25569) * 864e5)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
function isoToExcelSerial(iso) { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5 + 25569; }
function normDate(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && isFinite(v)) return excelSerialToISO(v);
  if (v instanceof Date) return isoDate(v);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
  if (m) { let y = Number(m[3]); if (y < 100) y += 2000; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  return ''; // לא תאריך – לא נשמר (גם מונע הזרקת טקסט דרך שדה תאריך)
}
function normNum(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : '';
  const n = Number(String(v).replace(/[₪,\s]/g, ''));
  return isFinite(n) ? Math.round(n * 100) / 100 : '';
}
function normBool(v) { if (typeof v === 'boolean') return v; const s = String(v ?? '').trim().toLowerCase(); return ['כן', 'v', '✓', '✔', 'true', '1', 'x', 'yes'].includes(s); }
function normTime(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && isFinite(v)) { const m = Math.round((v % 1) * 1440); return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; }
  const m = String(v).trim().match(/^(\d{1,2})[:.](\d{2})/);
  return m ? `${pad(m[1])}:${m[2]}` : ''; // לא שעה – לא נשמר
}
function normField(type, v) {
  switch (type) {
    case 'time': return normTime(v);
    case 'date': return normDate(v);
    case 'num': return normNum(v);
    case 'bool': return normBool(v);
    default: return v === null || v === undefined ? '' : String(v).trim();
  }
}
function normRow(table, raw) {
  const out = { id: String(raw.id || '').trim() };
  for (const [k, , t] of TABLES[table].fields) out[k] = normField(t, raw[k]);
  out.updatedAt = raw.updatedAt ? String(raw.updatedAt) : '';
  if (table === 'budgets' && !out.id) out.id = `${out.month}|${out.category}`;
  if (table === 'settings' && !out.id) out.id = out.key;
  return out;
}
function rowHash(table, r) { return JSON.stringify([r.id, ...TABLES[table].fields.map(([k]) => r[k]), r.updatedAt || '']); }

/* הגדרות שמסתנכרנות (גיליון "הגדרות") */
const Settings = {
  get(key) {
    const r = Store.get('settings', key), d = SALARY_DEFAULTS[key];
    if (!r || r.value === '') return d;
    if (typeof d === 'number') { const n = Number(r.value); return isFinite(n) ? n : d; }
    if (d === '' && /^-?\d+(\.\d+)?$/.test(r.value)) return Number(r.value);
    return r.value;
  },
  set(key, value) { Store.put('settings', { id: key, key, value: String(value ?? '') }); },
};
const daysUntil = iso => iso ? Math.round((new Date(iso + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 864e5) : null;
