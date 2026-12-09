/* הכסף שלי – סכמת הנתונים, קטגוריות וכלי עזר */
'use strict';

const APP = {
  version: '1.1.0',
  folderName: 'הכסף שלי',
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
      ['receipt', 'קבלה', 'str'],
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
      ['link', 'קישור לקבלה', 'str'],
      ['note', 'הערה', 'str'],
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
  { name: 'שונות', icon: '📦', kw: [] },
];
const HOUSING_CATEGORY = 'דיור';
const CAT_BY_NAME = Object.fromEntries(CATEGORIES.map(c => [c.name, c]));
const catIcon = n => (CAT_BY_NAME[n] || CAT_BY_NAME['שונות']).icon;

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
function fmtDate(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${Number(d)}.${Number(m)}.${y.slice(2)}`; }

const _nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const _nf2 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
function money(v, exact) { v = Number(v) || 0; const s = (exact && v % 1 ? _nf2 : _nf0).format(Math.abs(v)); return (v < 0 ? '-' : '') + '₪' + s; }
const pct = (v, digits = 0) => (isFinite(v) ? (v * 100).toFixed(digits) : '0') + '%';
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
  return s;
}
function normNum(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : '';
  const n = Number(String(v).replace(/[₪,\s]/g, ''));
  return isFinite(n) ? Math.round(n * 100) / 100 : '';
}
function normBool(v) { if (typeof v === 'boolean') return v; const s = String(v ?? '').trim().toLowerCase(); return ['כן', 'v', '✓', '✔', 'true', '1', 'x', 'yes'].includes(s); }
function normField(type, v) {
  switch (type) {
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
  return out;
}
function rowHash(table, r) { return JSON.stringify([r.id, ...TABLES[table].fields.map(([k]) => r[k]), r.updatedAt || '']); }
