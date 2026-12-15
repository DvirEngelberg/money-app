/* הכסף שלי – סנכרון ליומן Google.
   הרשאה: calendar.app.created – האפליקציה רואה ועורכת רק יומנים שהיא עצמה יצרה.
   שני יומנים: "הכסף שלי – תזכורות" (עם התראות) ו"מערכת שעות" (בלי התראות). */
'use strict';

const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const CAL_API = 'https://www.googleapis.com/calendar/v3';
const TZ = 'Asia/Jerusalem';
const CALS = {
  reminders: { summary: 'הכסף שלי – תזכורות' + ENV.label, description: 'נוצר ע"י אפליקציית הכסף שלי: תוקף מסמכים, קופונים, תשלומים קבועים, יעדים ומשמרות.' },
  classes: { summary: 'מערכת שעות' + ENV.label, description: 'נוצר ע"י אפליקציית הכסף שלי. ללא התראות.' },
};

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDate(d); };
const WD = { 'א': 0, 'ב': 1, 'ג': 2, 'ד': 3, 'ה': 4, 'ו': 5, 'ש': 6 };
const weekday = iso => new Date(iso + 'T12:00:00').getDay();

/* תאריכים ללא לימודים: "2026-12-04..2026-12-07, 2026-12-20" */
function noClassDates() {
  const out = new Set();
  String(Settings.get('noClass') || '').split(/[,\n;]+/).map(s => s.trim()).filter(Boolean).forEach(part => {
    const [a, b] = part.split('..').map(x => normDate(x.trim()));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a)) return;
    let d = a; const end = /^\d{4}-\d{2}-\d{2}$/.test(b || '') ? b : a;
    for (let i = 0; i < 400 && d <= end; i++) { out.add(d); d = addDays(d, 1); }
  });
  return out;
}
function semesterRange(sem) {
  const k = sem === 'ב' ? 'semB' : sem === 'קיץ' ? 'semS' : 'semA';
  const a = Settings.get(k + '_start'), b = Settings.get(k + '_end');
  return /^\d{4}-\d{2}-\d{2}$/.test(a) && /^\d{4}-\d{2}-\d{2}$/.test(b) ? [a, b] : null;
}

const Cal = {
  status: '', // '', 'ok', 'need-consent', 'error'
  msg: '',
  enabled() { return Drive.connected() && Settings.get('cal_enabled') === '1'; },
  granted() { try { const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'); return !!(t && t.scope && t.scope.includes('calendar.app.created')); } catch (e) { return false; } },

  async api(path, opts = {}) {
    const res = await Drive.api(path, opts, CAL_API);
    return res.status === 204 ? null : res.json();
  },

  /* מזהי היומנים נשמרים בגיליון "הגדרות" – משותפים לטלפון ולמחשב */
  async ensureCalendars() {
    const ids = {};
    for (const [k, def] of Object.entries(CALS)) {
      let id = Settings.get(`cal_id_${k}`);
      if (id) {
        try { await this.api(`/calendars/${encodeURIComponent(id)}`); ids[k] = id; continue; }
        catch (e) { if (e.auth) throw e; if (!/404|forbidden/.test(e.message)) throw e; }
      }
      const c = await this.api('/calendars', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ summary: def.summary, description: def.description, timeZone: TZ }) });
      Settings.set(`cal_id_${k}`, c.id); ids[k] = c.id;
    }
    return ids;
  },
  /* מזהה אירוע קבוע לפי המפתח – כך שני מכשירים לא יוצרים כפילויות */
  evId(key) {
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < key.length; i++) { const c = key.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822519) >>> 0; }
    return 'm' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  },
  async listIds(calId) {
    const out = new Set(); let page = '';
    for (let i = 0; i < 20; i++) {
      const r = await this.api(`/calendars/${encodeURIComponent(calId)}/events?maxResults=2500&fields=items(id),nextPageToken${page ? '&pageToken=' + page : ''}`);
      (r.items || []).forEach(e => out.add(e.id)); if (!r.nextPageToken) break; page = r.nextPageToken;
    }
    return out;
  },

  /* ---------- מה צריך להיות ביומן ---------- */
  desired() {
    const ev = {}, today = todayISO(), horizon = addDays(today, 400);
    const on = k => Settings.get('cal_' + k) !== '0' && Settings.get('cal_' + k) !== 0;
    const allDay = (date, title, desc, remindMin) => ({ cal: 'reminders', body: {
      summary: title, description: desc || '', start: { date }, end: { date: addDays(date, 1) }, transparency: 'transparent',
      reminders: { useDefault: false, overrides: remindMin == null ? [] : [{ method: 'popup', minutes: remindMin }] } } });
    const DAY_BEFORE_9 = 15 * 60; // אירוע של יום שלם: 15 שעות לפני חצות = 09:00 ביום שלפני
    const SAME_DAY_9 = null;
    const keep = d => d && d >= addDays(today, -1) && d <= horizon;

    if (on('docs')) for (const d of Store.all('documents')) {
      if (!d.expiry) continue;
      const who = d.person ? ` (${d.person})` : '';
      const pre = addDays(d.expiry, -60);
      if (keep(pre)) ev[`doc:${d.id}:60`] = allDay(pre, `📄 ${d.name}${who} – פג בעוד חודשיים`, `תוקף עד ${fmtDate(d.expiry)}. זה הזמן לחדש.`, DAY_BEFORE_9);
      if (keep(d.expiry)) ev[`doc:${d.id}:0`] = allDay(d.expiry, `📄 ${d.name}${who} – פג היום`, '', DAY_BEFORE_9);
    }
    if (on('coupons')) for (const c of Store.all('coupons')) {
      if (c.used || !(Number(c.balance) > 0) || !c.expiry) continue;
      const pre = addDays(c.expiry, -7);
      if (keep(pre)) ev[`cpn:${c.id}:7`] = allDay(pre, `🎟️ ${c.name}: ${money(c.balance, true)} – פג בעוד שבוע`, c.code ? `קוד: ${c.code}` : '', DAY_BEFORE_9);
      if (keep(c.expiry)) ev[`cpn:${c.id}:0`] = allDay(c.expiry, `🎟️ ${c.name}: ${money(c.balance, true)} – יום אחרון`, c.code ? `קוד: ${c.code}` : '', DAY_BEFORE_9);
    }
    if (on('payments')) {
      const rec = Store.all('expenses').filter(r => !r.oneTime && RECURRING_CATS.includes(r.category) && !/^sub:/.test(r.ref || '')); // מנויים – ביומן משלהם
      const seen = new Set();
      for (const r of rec) {
        if (!keep(r.date)) continue;
        ev[`pay:${r.id}`] = allDay(r.date, `💳 ${r.desc || r.category} – ${money(r.amount, true)}`, r.method ? `אמצעי תשלום: ${r.method}` : '', DAY_BEFORE_9);
        seen.add(sameKey(r) + '|' + monthOf(r.date));
      }
      // תחזית: תשלום קבוע מהחודש שעבר שעדיין לא הועתק לחודש הבא
      const cm = curMonth();
      for (const r of rec.filter(r => monthOf(r.date) === addMonths(cm, -1) || monthOf(r.date) === cm)) {
        const nm = addMonths(monthOf(r.date), 1);
        if (seen.has(sameKey(r) + '|' + nm)) continue;
        const d = shiftDate(r.date, nm);
        if (!keep(d)) continue;
        seen.add(sameKey(r) + '|' + nm);
        ev[`payf:${sameKey(r)}:${nm}`] = allDay(d, `💳 ${r.desc || r.category} – ${money(r.amount, true)} (צפוי)`, 'לפי החודש הקודם. אפשר להעתיק לחודש הזה מהאפליקציה.', DAY_BEFORE_9);
      }
    }
    if (on('goals')) for (const g of Store.all('goals')) {
      if (g.done || !keep(g.due)) continue;
      const left = Math.max(0, (Number(g.target) || 0) - (Number(g.saved) || 0));
      ev[`goal:${g.id}`] = allDay(g.due, `🎯 יעד: ${g.name}`, left ? `חסרים ${money(left)}` : 'הושג!', 7 * 24 * 60);
    }
    if (on('warranty')) for (const w of Store.all('docs')) {
      const pre = w.warrantyEnd && addDays(w.warrantyEnd, -14);
      if (keep(pre)) ev[`war:${w.id}`] = allDay(pre, `🧾 האחריות על ${w.name} מסתיימת בעוד שבועיים`, `אחריות עד ${fmtDate(w.warrantyEnd)}`, DAY_BEFORE_9);
    }
    if (on('shifts')) for (const s of Store.all('shifts')) {
      if (!keep(s.date) || !s.start || !s.end) continue;
      let endDate = s.date; if (toMin(s.end) <= toMin(s.start)) endDate = addDays(s.date, 1);
      ev[`shf:${s.id}`] = { cal: 'reminders', body: { summary: `🧮 משמרת${s.type && s.type !== 'רגילה' ? ' (' + s.type + ')' : ''}`, description: s.note || '',
        start: { dateTime: `${s.date}T${s.start}:00`, timeZone: TZ }, end: { dateTime: `${endDate}T${s.end}:00`, timeZone: TZ },
        reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }] } } };
    }
    if (on('classes')) Object.assign(ev, this.classEvents());
    return ev;
  },

  classEvents() {
    const ev = {}, skip = noClassDates();
    const quiet = { useDefault: false, overrides: [] };
    for (const c of Store.all('classes')) {
      if (!c.start || !c.end) continue;
      const desc = [c.kind, c.lecturer && `מרצה: ${c.lecturer}`, c.location && `מיקום: ${c.location}`, c.note].filter(Boolean).join('\n');
      const title = `${c.name}${['תרגול', 'מעבדה'].includes(c.kind) && !c.name.includes(c.kind) ? ' – ' + c.kind : ''}`;
      const timed = date => ({ summary: title, description: desc, location: c.location || '',
        start: { dateTime: `${date}T${c.start}:00`, timeZone: TZ }, end: { dateTime: `${date}T${c.end}:00`, timeZone: TZ }, reminders: quiet });
      const dates = String(c.dates || '').split(/[,\s;]+/).map(x => normDate(x)).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
      if (dates.length) { dates.forEach(d => { ev[`cls:${c.id}:${d}`] = { cal: 'classes', body: timed(d) }; }); continue; }
      const rng = semesterRange(c.semester), wd = WD[String(c.day || '').replace(/['׳]/g, '').trim()];
      if (!rng || wd == null) continue;
      let first = rng[0]; for (let i = 0; i < 7 && weekday(first) !== wd; i++) first = addDays(first, 1);
      if (first > rng[1]) continue;
      const ex = []; for (let d = first; d <= rng[1]; d = addDays(d, 7)) if (skip.has(d)) ex.push(`${d.replace(/-/g, '')}T${c.start.replace(':', '')}00`);
      const body = timed(first);
      body.recurrence = [`RRULE:FREQ=WEEKLY;UNTIL=${rng[1].replace(/-/g, '')}T215959Z`, ...(ex.length ? [`EXDATE;TZID=${TZ}:${ex.join(',')}`] : [])];
      ev[`cls:${c.id}`] = { cal: 'classes', body };
    }
    return ev;
  },

  /* ---------- סנכרון: הוספה / עדכון / מחיקה לפי הפרש ---------- */
  async sync() {
    if (!this.enabled()) return;
    if (!this.granted()) { this.status = 'need-consent'; this.msg = 'צריך לאשר גישה ליומן'; return; }
    const meta = Store.data.meta, hash = meta.calHash = meta.calHash || {};
    const cals = await this.ensureCalendars();
    const want = this.desired();
    const existing = {}; for (const [k, id] of Object.entries(cals)) existing[id] = await this.listIds(id);
    const wantIds = {};
    let ops = 0, budget = 80;
    const J = { 'Content-Type': 'application/json' };
    for (const [key, { cal, body }] of Object.entries(want)) {
      const calId = cals[cal], id = this.evId(key);
      wantIds[id] = calId;
      body.extendedProperties = { private: { mkey: key } };
      body.status = 'confirmed';
      const h = JSON.stringify([calId, body]);
      if (existing[calId].has(id) && hash[id] === h) continue;
      if (budget-- <= 0) continue;
      ops++;
      try {
        if (existing[calId].has(id)) await this.api(`/calendars/${encodeURIComponent(calId)}/events/${id}`, { method: 'PUT', headers: J, body: JSON.stringify(body) });
        else {
          try { await this.api(`/calendars/${encodeURIComponent(calId)}/events`, { method: 'POST', headers: J, body: JSON.stringify({ ...body, id }) }); }
          catch (e) { if (!/409/.test(e.message)) throw e; await this.api(`/calendars/${encodeURIComponent(calId)}/events/${id}`, { method: 'PUT', headers: J, body: JSON.stringify(body) }); }
        }
        hash[id] = h;
      } catch (e) { if (e.auth) throw e; console.warn('cal op failed', key, e.message, e.detail); }
    }
    for (const [calId, ids] of Object.entries(existing)) for (const id of ids) {
      if (wantIds[id] === calId || budget-- <= 0) continue;
      ops++;
      try { await this.api(`/calendars/${encodeURIComponent(calId)}/events/${id}`, { method: 'DELETE' }); }
      catch (e) { if (e.auth) throw e; if (!/404|410/.test(e.message)) console.warn('cal delete failed', e.message); }
      delete hash[id];
    }
    Store.save();
    this.status = 'ok'; this.msg = ops ? `עודכנו ${ops} אירועים ביומן` : '';
    if (budget < 0) Drive.pending = true; // נשארו שינויים – ימשיכו בסנכרון הבא
  },
};
