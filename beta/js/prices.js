/* הכסף שלי 2.1 – השוואת מחירים בסופרים.
   הנתונים מגיעים מהמחשב ("עדכון מחירים") לתיקייה "הכסף שלי - מחירים" בדרייב.
   האפליקציה קוראת רק את החלקים שצריך ברגע זה, ומחזיקה אותם בזיכרון בלבד:
   שום מחיר לא נשמר בטלפון (לא localStorage, לא מטמון). */
'use strict';

/* ================= מנוע (ללא ממשק; נבדק גם ב-Node) ================= */
const PriceEngine = (() => {
  const PRICE_SHARDS = 64, STALE_HOURS = 30, ONLINE = 'אונליין';
  const SUSPECT_BELOW = 0.4, SUSPECT_ABOVE = 3.0, SUSPECT_MIN_STORES = 4, DEAL_MIN_RATIO = 0.2;

  function fnv1a(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  const shardOf = code => fnv1a(code) % PRICE_SHARDS;
  const shardName = n => `p-${String(n).padStart(2, '0')}.json.gz`;

  /* תואם ל-text.py של הכלי במחשב */
  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  function normalize(t) {
    if (!t) return '';
    t = String(t).normalize('NFKC').toLowerCase()
      .replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '')
      .replace(/["'`´׳״‘’“”]/g, '')
      .replace(/[ךםןףץ]/g, c => FINALS[c])
      .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
      .replace(/[^\p{L}\p{N}.]+|_/gu, ' ')
      .replace(/(?<=\p{N})(?=\p{L})|(?<=\p{L})(?=\p{N})/gu, ' ');
    return t.split(/\s+/).filter(Boolean).join(' ');
  }
  const HEB = /^[א-ת]+$/;
  function stem(tok) {
    if (tok.length >= 4 && HEB.test(tok)) {
      for (const e of ['ימ', 'ות', 'י', 'ה']) if (tok.endsWith(e) && tok.length - e.length >= 3) return [tok.slice(0, -e.length), true];
      return [tok, true];
    }
    return [tok, false];
  }
  const terms = q => [...new Set(normalize(q).split(' ').filter(Boolean))].map(stem);
  const nameKey = s => /^\d/.test(s) ? '0' : s.slice(0, 2);
  /* המילה שלפיה נבחר קובץ החיפוש: הארוכה ביותר (עדיף לא ספרות) */
  function pickTerm(ts) {
    const c = ts.filter(([s]) => s.length >= 2 || /^\d/.test(s));
    if (!c.length) return null;
    return c.sort((a, b) => (/^\d/.test(a[0]) - /^\d/.test(b[0])) || b[0].length - a[0].length)[0];
  }
  function matches(words, ts) {
    return ts.every(([s, pre]) => words.some(w => pre ? w.startsWith(s) : w === s));
  }
  /* rec: [code, name, maker, pack, weighed, search, chains, cityMin[], ownChain] */
  function search(recs, q, city, limit = 40, prefixLast = false) {
    const ts = terms(q); if (!ts.length) return [];
    if (prefixLast) ts[ts.length - 1] = [ts[ts.length - 1][0], true];   // השלמה: המילה האחרונה עוד לא הסתיימה
    const out = [], seen = new Set();
    for (const r of recs) {
      if (seen.has(r[0])) continue;
      const words = r[5].split(' ');
      if (!matches(words, ts)) continue;
      if (city != null && city >= 0 && !r[7][city]) continue;
      if (city != null && city < 0 && !r[7].some(Boolean)) continue;
      seen.add(r[0]);
      const nameWords = normalize(r[1]).split(' ');
      const inName = ts.filter(([s, pre]) => nameWords.some(w => pre ? w.startsWith(s) : w === s)).length;
      const lead = ts[0] && (ts[0][1] ? nameWords[0].startsWith(ts[0][0]) : nameWords[0] === ts[0][0]) ? 50 : 0;
      out.push({ r, score: inName * 100 + lead + Math.min(r[6], 30) });
    }
    out.sort((a, b) => b.score - a.score || a.r[1].length - b.r[1].length);
    return out.slice(0, limit).map(x => x.r);
  }

  const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const typical = a => a.length >= SUSPECT_MIN_STORES ? median(a) : null;
  const isSuspect = (t, ag) => t != null && (ag < SUSPECT_BELOW * t || ag > SUSPECT_ABOVE * t);
  function typicalByCode(byCode, codes) {
    const own = {};
    for (const c of codes) { const m = typical(byCode[c] || []); if (m != null) own[c] = m; }
    const pool = []; for (const c of codes) for (const v of byCode[c] || []) if (!isSuspect(own[c], v)) pool.push(v);
    const shared = pool.length >= SUSPECT_MIN_STORES ? median(pool) : null;
    const out = {}; for (const c of codes) { if (c in own) out[c] = own[c]; else if (shared != null) out[c] = shared; }
    return out;
  }

  const half = v => Math.round(v + 1e-9);
  const incredible = (price, shelf) => price < DEAL_MIN_RATIO * shelf;
  const isInt = q => Math.abs(q - Math.round(q)) < 1e-9;

  /* deal: {key, desc, price, bundle (N|null), maxQty, maxUses, codes:Set} ; pick: {idx, code, shelf, qty, perKilo, shelfTotal} */
  function evalDeal(d, picks, shared = {}) {
    const price = d.price; let limit = d.maxQty; const skipped = new Set(), parts = [];
    if (d.bundle == null) {
      const caps = [limit, d.maxUses].filter(c => c != null);
      limit = caps.length ? Math.min(...caps) : null;
      for (const p of [...picks].sort((a, b) => (price - a.shelf) - (price - b.shelf) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0) || a.idx - b.idx)) {
        if (price > p.shelf) { skipped.add('raises'); continue; }
        if (price === p.shelf) continue;
        if (incredible(price, p.shelf)) { skipped.add('incredible'); continue; }
        const units = limit == null ? p.qty : Math.min(p.qty, limit);
        if (units <= 0) continue;
        const cost = half(price * units + p.shelf * (p.qty - units));
        if (p.shelfTotal > cost) parts.push([p, p.shelfTotal - cost]);
        if (limit != null) limit -= units;
      }
      parts.sort((a, b) => a[0].idx - b[0].idx);
      return [parts.reduce((s, x) => s + x[1], 0), parts, skipped];
    }
    const n = d.bundle;
    const free = picks.filter(p => !p.perKilo && isInt(p.qty))
      .sort((a, b) => b.shelf - a.shelf || (shared[a.code] || 0) - (shared[b.code] || 0) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0) || a.idx - b.idx);
    let bundles = Math.floor(free.reduce((s, p) => s + Math.round(p.qty), 0) / n);
    if (limit != null) bundles = Math.min(bundles, Math.floor(limit / n));
    if (d.maxUses != null) bundles = Math.min(bundles, d.maxUses);
    if (bundles < 1) return [0, [], skipped];
    const take = count => { const out = []; for (const p of free) { if (count <= 0) break; const u = Math.min(Math.round(p.qty), count); out.push([p, u]); count -= u; } return out; };
    const shelfOf = c => take(c).reduce((s, [p, u]) => s + p.shelf * u, 0);
    const first = shelfOf(n);
    if (price > first) return [0, [], new Set(['raises'])];
    if (price === first) return [0, [], new Set()];
    if (price < DEAL_MIN_RATIO * first) return [0, [], new Set(['incredible'])];
    let lo = 1, hi = bundles;
    while (lo < hi) { const mid = Math.floor((lo + hi + 1) / 2); if (shelfOf(mid * n) - shelfOf((mid - 1) * n) > price) lo = mid; else hi = mid - 1; }
    bundles = lo;
    const covered = take(bundles * n).sort((a, b) => a[0].idx - b[0].idx);
    const amounts = covered.map(([p, u]) => p.shelf * u), shelfSum = amounts.reduce((s, x) => s + x, 0);
    const saving = shelfSum - bundles * price;
    const shares = amounts.map(a => Math.floor(saving * a / shelfSum));
    const order = covered.map((_, i) => i).sort((i, j) => (saving * amounts[j] % shelfSum) - (saving * amounts[i] % shelfSum) || (covered[i][0].code < covered[j][0].code ? -1 : covered[i][0].code > covered[j][0].code ? 1 : 0) || covered[i][0].idx - covered[j][0].idx);
    for (const i of order.slice(0, saving - shares.reduce((s, x) => s + x, 0))) shares[i] += 1;
    covered.forEach(([p], i) => parts.push([p, shares[i]]));
    return [saving, parts, new Set()];
  }
  const ownSaving = (deals, pick) => Math.max(0, ...deals.filter(d => d.codes.has(pick.code)).map(d => evalDeal(d, [pick])[0]));

  function applyDeals(deals, picks) {
    let free = [...picks]; const pending = [...deals], applied = [];
    while (pending.length) {
      let best = null;
      for (const d of pending) {
        const cand = free.filter(p => d.codes.has(p.code)); if (!cand.length) continue;
        const shared = {}; for (const p of cand) shared[p.code] = pending.filter(o => o !== d && o.codes.has(p.code)).length;
        const [saving, parts] = evalDeal(d, cand, shared);
        if (saving > 0 && (!best || saving > best[0])) best = [saving, d, parts];
      }
      if (!best) break;
      const [saving, d, parts] = best;
      pending.splice(pending.indexOf(d), 1);
      const taken = new Set(parts.map(x => x[0]));
      free = free.filter(p => !taken.has(p));
      for (const [p, share] of parts) { p.saving = share; p.deal = d.desc; }
      applied.push({ desc: d.desc, picks: parts.map(x => x[0]), saving });
    }
    for (const p of free) {                        // רמז: חסרות כמה יחידות למבצע "N ב-X"
      if (p.perKilo || !isInt(p.qty)) continue;
      let bestHint = null;
      for (const d of deals) {
        const n = d.bundle; if (n == null || !d.codes.has(p.code)) continue;
        if (d.maxQty != null && d.maxQty < n) continue;
        const units = free.filter(q => d.codes.has(q.code) && !q.perKilo && isInt(q.qty)).reduce((s, q) => s + Math.round(q.qty), 0);
        if (units >= n || d.price >= n * p.shelf || incredible(d.price, n * p.shelf)) continue;
        const rank = d.price / n;
        if (!bestHint || rank < bestHint[0]) bestHint = [rank, { needs: n, price: d.price, desc: d.desc }];
      }
      if (bestHint) p.hint = bestHint[1];
    }
    return applied;
  }

  const pickOf = (idx, code, shelf, qty, perKilo) => ({ idx, code, shelf, qty, perKilo, shelfTotal: half(shelf * qty) });
  const stale = (at, now) => !at || (Date.parse(now) - Date.parse(at)) > STALE_HOURS * 3600e3;

  /* מחשבון הסל. index: קובץ האינדקס; shards: {code: {rows, deals:[ref], D:{ref:def}}}; lines: [{label, codes[], qty}] */
  function compare(index, shards, lines, city, now) {
    const onlineCity = index.cities.indexOf(ONLINE);
    const stores = index.stores.map((s, i) => ({ i, chain: s[0], id: s[1], name: s[2], address: s[3], city: s[4], pricesAt: s[5], dealsOk: !!s[6], wholesale: !!s[7], online: !!s[8], excluded: s[4] === onlineCity }))
      .filter(s => city < 0 ? !s.excluded : s.city === city);
    const at = new Set(stores.map(s => s.i));
    const price = {}, weighed = new Set(), priced = new Set(), rows = [];
    for (const code of new Set(lines.flatMap(l => l.codes))) {
      const sh = shards[code]; if (!sh) continue;
      for (const [si, ag, w] of sh.rows) {
        if (!at.has(si)) continue;
        (price[si] = price[si] || {})[code] = ag; rows.push([si, code, ag]);
        const chain = index.stores[si][0]; priced.add(chain + '|' + code); if (w) weighed.add(chain + '|' + code);
      }
    }
    lines = lines.map(l => ({ ...l, qty: Number(l.qty) > 0 ? Number(l.qty) : 1 }));
    for (const l of lines) {
      const pairs = [...priced].filter(p => l.codes.includes(p.split('|').slice(1).join('|')));
      l.perKilo = 2 * pairs.filter(p => weighed.has(p)).length > pairs.length;
    }
    const eligible = (l, chain, code) => weighed.has(chain + '|' + code) === l.perKilo;
    for (const l of lines) {
      const seen = {};
      for (const [si, code, ag] of rows) if (l.codes.includes(code) && eligible(l, index.stores[si][0], code)) (seen[code] = seen[code] || []).push(ag);
      l.median = typicalByCode(seen, l.codes);
    }
    const dealsAt = {};
    for (const code of new Set(lines.flatMap(l => l.codes))) {
      const sh = shards[code]; if (!sh || !sh.deals) continue;
      for (const ref of sh.deals) {
        const si = Number(ref.split(':')[0]); if (!at.has(si)) continue;
        const def = sh.D[ref]; if (!def) continue;
        const [bundle, dprice, maxQty, maxUses, desc, starts, ends] = def;
        if ((starts && starts > now) || (ends && ends < now)) continue;
        const list = dealsAt[si] = dealsAt[si] || {};
        const d = list[ref] = list[ref] || { key: ref, desc, price: dprice, bundle, maxQty, maxUses, codes: new Set() };
        d.codes.add(code);
      }
    }
    const ranked = [];
    for (const s of stores) {
      const have = price[s.i] || {};
      const here = Object.values(dealsAt[s.i] || {}).sort((a, b) => Number(a.key.split(':')[1]) - Number(b.key.split(':')[1]));
      const chosen = lines.map((l, idx) => {
        const opts = [];
        for (const code of l.codes) {
          const ag = have[code]; if (ag == null) continue;
          if (!eligible(l, s.chain, code)) continue;
          if (isSuspect(l.median[code], ag)) continue;
          opts.push([ag, code]);
        }
        if (!opts.length) return null;
        if (!here.length) return opts.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1))[0];
        const cost = o => { const p = pickOf(idx, o[1], o[0], l.qty, weighed.has(s.chain + '|' + o[1])); return p.shelfTotal - ownSaving(here, p); };
        return opts.sort((a, b) => cost(a) - cost(b) || a[0] - b[0] || (a[1] < b[1] ? -1 : 1))[0];
      });
      const picks = [];
      chosen.forEach((c, idx) => { if (c) picks.push(pickOf(idx, c[1], c[0], lines[idx].qty, weighed.has(s.chain + '|' + c[1]))); });
      if (!picks.length) continue;
      const applied = here.length ? applyDeals(here, picks) : [];
      const byIdx = {}; picks.forEach(p => { byIdx[p.idx] = p; });
      let total = 0, shelfTotal = 0; const missing = [], items = [];
      lines.forEach((l, idx) => {
        const p = byIdx[idx];
        if (!p) { missing.push(l.label); items.push(null); return; }
        const lineTotal = p.shelfTotal - (p.saving || 0);
        total += lineTotal; shelfTotal += p.shelfTotal;
        items.push({ label: l.label, code: p.code, price: p.shelf, qty: l.qty, perKilo: p.perKilo, total: lineTotal, shelfTotal: p.shelfTotal, deal: p.deal || null, hint: p.hint || null });
      });
      ranked.push({ store: s, total, shelfTotal, missing, items, deals: applied.map(a => ({ desc: a.desc, saving: a.saving, labels: a.picks.map(p => lines[p.idx].label) })), stale: stale(s.pricesAt, now), noDeals: !s.dealsOk });
    }
    ranked.sort((a, b) => a.missing.length - b.missing.length || a.total - b.total || (a.store.chain < b.store.chain ? -1 : 1));
    return ranked;
  }
  return { ONLINE, fnv1a, shardOf, shardName, normalize, stem, terms, nameKey, pickTerm, search, compare, evalDeal, applyDeals, typicalByCode, isSuspect };
})();
if (typeof module !== 'undefined') module.exports = PriceEngine;

/* ================= גישה לדרייב (זיכרון בלבד) ================= */
const Prices = (typeof window === 'undefined') ? null : {
  index: null, _files: new Map(), _loading: null, err: null,
  /* בקשה לדרייב עם הגבלת זמן, כדי שהמסך לא ייתקע על "טוען" ברשת איטית */
  async _api(path, ms = 25000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    try { return await Drive.api(path, { cache: 'no-store', signal: ctl.signal }); }
    catch (e) { if (e.name === 'AbortError') throw Object.assign(new Error('timeout'), { code: 'timeout' }); throw e; }
    finally { clearTimeout(t); }
  },
  async _get(fileId) {
    const res = await this._api(`/files/${encodeURIComponent(fileId)}?alt=media`, 60000);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
      return JSON.parse(await new Response(ds).text());
    }
    return JSON.parse(new TextDecoder().decode(buf));
  },
  /* האינדקס נטען מחדש אם עברו 10 דקות, כדי לקבל עדכון שנעשה בינתיים */
  async load(force) {
    if (this.index && !force && Date.now() - this._at < 600e3) return this.index;
    if (this._loading) return this._loading;
    /* כישלון טרי (אין נתונים / אין רשת): לא לפנות לדרייב שוב בכל הקשה בהשלמה האוטומטית */
    if (!force && this.err && Date.now() - (this._errAt || 0) < 60e3) throw this.err;
    this._loading = (async () => {
      await null;
      try {
        if (!Drive.connected()) throw Object.assign(new Error('notConnected'), { code: 'notConnected' });
        if (!Drive.token()) throw Object.assign(new Error('auth'), { auth: true });
        const q = encodeURIComponent("appProperties has { key='moneyPrices' and value='index' } and trashed=false");
        const list = await (await this._api(`/files?q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`)).json();
        if (!list.files || !list.files.length) throw Object.assign(new Error('noData'), { code: 'noData' });
        const idx = await this._get(list.files[0].id);
        if (!idx || idx.format !== 1 || !idx.files) throw Object.assign(new Error('format'), { code: 'format' });
        if (!this.index || this.index.built !== idx.built) this._files.clear();
        this.index = idx; this._at = Date.now(); this.err = null;
        return idx;
      } catch (e) { this.err = e; this._errAt = Date.now(); throw e; } finally { this._loading = null; }
    })();
    return this._loading;
  },
  async file(name) {
    if (this._files.has(name)) return this._files.get(name);
    const id = this.index.files[name]; if (!id) return null;
    const p = this._get(id); this._files.set(name, p);
    try { return await p; } catch (e) { this._files.delete(name); throw e; }
  },
  async search(q, prefixLast = false) {
    await this.load();
    const t = PriceEngine.pickTerm(PriceEngine.terms(q)); if (!t) return [];
    const fname = this.index.name_shards[PriceEngine.nameKey(t[0])];
    if (!fname) return [];
    const recs = await this.file(fname) || [];
    return PriceEngine.search(recs, q, this.city(), 40, prefixLast);
  },
  async shardsFor(codes) {
    await this.load();
    const names = [...new Set(codes.map(c => PriceEngine.shardName(PriceEngine.shardOf(c))))];
    const files = await Promise.all(names.map(n => this.file(n)));
    const byName = {}; names.forEach((n, i) => { byName[n] = files[i]; });
    const out = {};
    for (const c of codes) {
      const f = byName[PriceEngine.shardName(PriceEngine.shardOf(c))]; if (!f || !f.p[c]) continue;
      out[c] = { rows: f.p[c], deals: f.d[c] || [], D: f.D };
    }
    return out;
  },
  city() {
    const cities = this.index ? this.index.cities : [];
    const saved = localStorage.getItem(K('priceCity'));            // רק בחירת העיר נשמרת, לא מחירים
    if (saved === '*') return -1;
    const i = cities.indexOf(saved); return i >= 0 && i !== this.onlineCity() ? i : 0;
  },
  setCity(i) { localStorage.setItem(K('priceCity'), i < 0 ? '*' : this.index.cities[i]); },
  /* "אונליין" היא עיר מדומה במחשב: כרגע רק רמי לוי אונליין, "קו האפס" של הסל */
  onlineCity() { return this.index ? this.index.cities.indexOf(PriceEngine.ONLINE) : -1; },
  cityChoices() { const oc = this.onlineCity(); return [...this.index.cities.map((c, i) => [String(i), c]).filter(([i]) => Number(i) !== oc), ['-1', 'כל הערים']]; },
  cityLabel(i) { return i < 0 ? 'כל הערים' : this.index.cities[i]; },
  inScope(si, city) { const c = this.index.stores[si][4]; return city < 0 ? c !== this.onlineCity() : c === city; },
  refStores() { const oc = this.onlineCity(); return oc < 0 ? [] : this.index.stores.map((s, i) => [s, i]).filter(([s]) => s[4] === oc && s[0] === 'rami-levy').map(([, i]) => i); },
  /* מחיר רמי לוי אונליין של מוצר (באגורות), מתוך נתוני המחירים שלו */
  refPrice(sh) { if (!sh) return null; const ref = new Set(this.refStores()); const v = sh.rows.filter(([si]) => ref.has(si)).map(r => r[1]); return v.length ? Math.min(...v) : null; },
  minAt(rec, city) { if (city >= 0) return rec[7][city] || 0; const oc = this.onlineCity(); const v = rec[7].filter((x, i) => x && i !== oc); return v.length ? Math.min(...v) : 0; },
  refOf(rec) { const oc = this.onlineCity(); return oc >= 0 ? rec[7][oc] || 0 : 0; },
  nowIL() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
  },
  chainName(slug) { return (this.index && this.index.chains[slug]) || slug; },
  codesOf(row) { return String(row.codes || '').split(/[\s,]+/).filter(c => /^[\w:.\-א-ת]{1,60}$/.test(c)); },
};

if (typeof window !== 'undefined') { // הממשק – רק בדפדפן (המנוע נבדק גם ב-Node)
/* ================= ממשק ================= */
const agor = a => '₪' + (a / 100).toFixed(2);
function _ago(iso) {
  if (!iso) return '';
  const h = (Date.parse(Prices.nowIL()) - Date.parse(iso)) / 3600e3;
  if (h < 1) return 'לפני פחות משעה';
  if (h < 24) return `לפני ${Math.round(h)} שעות`;
  const d = Math.round(h / 24); return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}
function _packUnit(pack) {
  const m = /^([\d.]+)\s*(.+)$/.exec(pack || ''); if (!m) return null;
  const map = { 'גרם': 'גרם', 'גר': 'גרם', 'ג': 'גרם', 'קג': 'ק"ג', 'ק"ג': 'ק"ג', 'קילו': 'ק"ג', 'מל': 'מ"ל', 'מ"ל': 'מ"ל', 'ליטר': 'ליטר', 'ל': 'ליטר', 'יחידות': "יח'", 'יחידה': "יח'", "יח'": "יח'", 'יח': "יח'" };
  const u = map[m[2].trim().replace(/\.$/, '')]; return u ? { qty: m[1], unit: u } : null;
}
const openShop = () => Store.all('shopping').filter(r => !r.bought && !r.trip);
const _hitRec = code => [...(State.pcHits && State.pcHits.list || []), ...(State.pcSugg || [])].find(r => r[0] === code);

/* ===== השלמה אוטומטית בזמן ההקלדה: פריטים שכבר היו ברשימה + מוצרים מנתוני המחירים ===== */
function attachSuggest(input, onPick) {
  if (!input || input.dataset.sugg) return;
  input.dataset.sugg = '1';
  input.removeAttribute('list');                       // במקום ה-datalist הפשוט
  input.setAttribute('autocomplete', 'off');
  const host = input.closest('form') || input.parentNode;
  host.classList.add('sugg-host');
  const box = document.createElement('div');
  box.className = 'sugg'; box.hidden = true; box.setAttribute('role', 'listbox');
  host.appendChild(box);
  let timer = null, seq = 0, items = [];
  const hide = () => { box.hidden = true; box.innerHTML = ''; items = []; };
  const show = () => {
    if (!items.length) return hide();
    const city = Prices.index ? Prices.city() : 0;
    box.innerHTML = items.map((it, i) => it.hist
      ? `<button type="button" class="sugg-i" data-i="${i}" role="option"><span>🕘 ${esc(it.name)}</span>${it.price ? `<small class="mut">${money(Number(it.price), true)}</small>` : ''}</button>`
      : `<button type="button" class="sugg-i" data-i="${i}" role="option"><span>${esc(it.rec[1])}<br><small class="mut">${[it.rec[2], it.rec[3]].filter(Boolean).map(esc).join(' · ')}</small></span>${Prices.minAt(it.rec, city) ? `<small class="mut">מ-${agor(Prices.minAt(it.rec, city))}</small>` : ''}</button>`).join('');
    box.hidden = false;
  };
  const run = async () => {
    const q = input.value.trim(), my = ++seq;
    if (q.length < 2) return hide();
    const nq = PriceEngine.normalize(q);
    const seen = new Set(), hist = [];
    for (const r of Store.all('shopping').sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))) {
      if (seen.has(r.name) || !PriceEngine.normalize(r.name).includes(nq)) continue;
      seen.add(r.name); hist.push({ hist: true, name: r.name, price: r.refprice || r.price, row: r });
      if (hist.length >= 3) break;
    }
    items = hist; show();
    if (!Drive.connected()) return;
    try {
      const recs = await Prices.search(q, true);
      if (my !== seq) return;                             // הגיעה כבר הקלדה חדשה
      State.pcSugg = recs.slice(0, 8);
      items = [...hist, ...State.pcSugg.filter(r => !seen.has(r[1])).slice(0, 8 - hist.length).map(rec => ({ rec }))];
      show();
    } catch (e) { /* אין נתונים / אין חיבור – רק ההיסטוריה */ }
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 250); });
  input.addEventListener('blur', () => setTimeout(hide, 200));
  input.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'Enter') { hide(); seq++; } });
  host.addEventListener('submit', () => { hide(); seq++; clearTimeout(timer); });
  box.addEventListener('pointerdown', e => e.preventDefault());   // לא לאבד פוקוס לפני הבחירה
  box.addEventListener('click', e => {
    const b = e.target.closest('.sugg-i'); if (!b) return;
    const it = items[Number(b.dataset.i)]; hide(); seq++;
    if (it) onPick(it);
  });
}

/* הוספת מוצר מהנתונים לרשימה (מקושר, עם מחיר ברירת מחדל) */
function addRecToList(rec, qty) {
  const q = Number(normNum(qty)) || 1;
  const ex = openShop().find(r => Prices.codesOf(r).includes(rec[0]));
  if (ex) { Store.put('shopping', { ...ex, qty: (Number(normNum(ex.qty)) || 1) + q }); UI.toast('הכמות עודכנה ברשימה'); return; }
  Store.put('shopping', { name: rec[1], qty: q, price: _defaultPrice(rec), bought: false, codes: rec[0] });
}

function viewPriceCompare() {
  const P = Prices;
  if (!Drive.connected()) return `<section class="card"><h3>💰 השוואת מחירים</h3><p class="mut">צריך להתחבר לגוגל (הגדרות ← סנכרון) כדי לקרוא את המחירים מהדרייב.</p></section>`;
  if (!P.index) {
    if (!P._loading && !P.err) P.load().then(render, render);
    if (P.err) {
      const msg = P.err.code === 'noData' ? 'עוד אין נתוני מחירים בדרייב. במחשב: לחיצה על "עדכון מחירים".'
        : P.err.code === 'timeout' ? 'הדרייב לא ענה בזמן (חיבור איטי?). נסו שוב.'
        : P.err.auth ? 'החיבור לגוגל פג. לחצו כדי להתחבר שוב.' : P.err.code === 'format' ? 'נתוני המחירים בדרייב בפורמט חדש יותר. צריך לעדכן את האפליקציה.' : 'לא הצלחתי לקרוא את המחירים מהדרייב. בדקו את החיבור לאינטרנט.';
      return `<section class="card"><h3>💰 השוואת מחירים</h3><p class="mut">${msg}</p><button class="btn ${P.err.auth ? 'primary' : 'ghost'} sm" data-act="${P.err.auth ? 'pcAuth' : 'pcReload'}">${P.err.auth ? 'התחברות' : 'נסו שוב'}</button></section>`;
    }
    return `<section class="card"><h3>💰 השוואת מחירים</h3><p class="mut">טוען מהדרייב…</p></section>`;
  }
  const idx = P.index, city = P.city();
  const inCity = idx.stores.filter((s, i) => P.inScope(i, city));
  const chains = [...new Set(inCity.map(s => s[0]))];
  const open = openShop();
  const linked = open.filter(r => P.codesOf(r).length), unlinked = open.filter(r => !P.codesOf(r).length);
  const res = State.pcRes;
  return `<section class="card">
      <div class="tx-head"><h3>💰 השוואת מחירים</h3><button class="icon-btn" data-act="pcReload" aria-label="רענון">↻</button></div>
      ${UI.chips('pcCity', P.cityChoices(), String(city))}
      <p class="mut small">עודכן ${_ago(idx.built)} · ${inCity.length} סניפים של ${chains.length} רשתות${P.refStores().length ? ' · קו אפס: רמי לוי אונליין' : ''}${Date.parse(P.nowIL()) - Date.parse(idx.built) > 30 * 3600e3 ? ' · <b class="warn-t">כדאי לעדכן במחשב</b>' : ''}</p>
      <form id="pcSearch" class="add-line" role="search"><input name="q" type="search" placeholder="🔍 חיפוש מוצר: חלב 3%, קוטג', במבה…" value="${esc(State.pcQ || '')}" autocomplete="off"><button class="btn primary" type="submit">חפש</button></form>
      <div id="pcResults">${State.pcHits ? _pcHits(State.pcHits, city) : ''}</div>
    </section>
    <section class="card"><div class="tx-head"><h3>🧺 איפה הכי זול לקנות את הרשימה?</h3></div>
      ${open.length ? `<p class="small mut">${linked.length} מתוך ${open.length} פריטים ברשימה מקושרים למוצר.${unlinked.length ? ' לחצו על פריט כדי לקשר:' : ''}</p>
        ${unlinked.length ? `<div class="pc-unl">${unlinked.map(r => `<button class="chip" data-pclink="${r.id}">🔗 ${esc(r.name)}</button>`).join('')}</div>` : ''}
        <div class="row-btns"><button class="btn primary sm" data-act="pcCompare" ${linked.length ? '' : 'disabled'}>השוואת סל ב${esc(P.cityLabel(city))}</button></div>
        <div id="pcBasket">${res && res.city === city ? _pcBasket(res) : ''}</div>`
      : '<p class="empty small">רשימת הקניות ריקה. מוסיפים פריטים ברשימה או מתוצאות החיפוש.</p>'}
    </section>`;
}

function _pcHits(hits, city) {
  if (hits.loading) return '<p class="mut small">מחפש…</p>';
  if (hits.error) return `<p class="mut small">${esc(hits.error)}</p>`;
  if (!hits.list.length) return '<p class="empty small">לא נמצאו מוצרים. נסו מילה אחרת או קצרה יותר.</p>';
  const linking = State.pcLinkFor ? Store.get('shopping', State.pcLinkFor) : null;
  return `${linking ? `<p class="small pc-linking">בוחרים מוצר עבור "<b>${esc(linking.name)}</b>". אפשר לבחור כמה (למשל מותגים שונים). <button class="link" data-act="pcLinkCancel">ביטול</button></p>` : ''}
    <ul class="plain pc-hits">${hits.list.map(r => {
      const min = Prices.minAt(r, city), ref = Prices.refOf(r);
      return `<li><button class="pc-hit" data-pcprod="${esc(r[0])}">
      <span><b>${esc(r[1])}</b><br><small class="mut">${[r[2], r[3], r[8] ? Prices.chainName(r[8]) + ' בלבד' : ''].filter(Boolean).map(esc).join(' · ')}</small></span>
      <span class="r"><b>${min ? 'מ-' + agor(min) : ''}</b><br><small class="mut">${ref ? '🌐 ' + agor(ref) : ''}${r[4] ? ' לק"ג' : ''}</small></span></button>
      ${linking ? `<button class="btn ghost sm" data-pclinkpick="${esc(r[0])}">בחר</button>` : `<button class="icon-btn sm" data-pcadd="${esc(r[0])}" aria-label="הוספה לרשימה">＋</button>`}</li>`;
    }).join('')}</ul>`;
}

function _pcBasket(res) {
  if (res.loading) return '<p class="mut small">מחשב…</p>';
  if (res.error) return `<p class="mut small">${esc(res.error)}</p>`;
  if (!res.ranked.length) return '<p class="empty small">אף סניף לא מוכר את הפריטים המקושרים.</p>';
  const top = res.ranked.slice(0, State.pcMore ? 25 : 6);
  const full = res.ranked.filter(r => !r.missing.length);
  const base = res.baseline;
  const vsBase = r => {
    if (!base || base.missing.length || r.missing.length) return '';
    const d = r.total - base.total;
    return ` · <span class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '+' : '−'}${agor(Math.abs(d))} מאונליין</span>`;
  };
  const row = (r, i) => {
    const s = r.store, save = r.shelfTotal - r.total;
    return `<li class="pc-store${i === 0 ? ' best' : ''}"><details${i === 0 ? ' open' : ''}><summary>
      <span><b>${i === 0 ? '🏆 ' : ''}${esc(Prices.chainName(s.chain))}${s.wholesale ? ' (סיטונאי)' : ''}</b><br><small class="mut">${esc(s.name)}${res.city < 0 ? ' · ' + esc(Prices.index.cities[s.city]) : ''}${s.address ? ' · ' + esc(s.address) : ''}</small></span>
      <span class="r"><b>${agor(r.total)}</b><br><small class="mut">${r.missing.length ? `חסרים ${r.missing.length}` : 'הכל במלאי'}${save > 0 ? ` · מבצעים −${agor(save)}` : ''}${vsBase(r)}</small></span></summary>
      <ul class="plain pc-items">${r.items.map((it, k) => it ? `<li><span>${esc(it.label)}${it.qty !== 1 ? ` <small>×${it.qty}${it.perKilo ? ' ק"ג' : ''}</small>` : ''}${it.deal ? `<br><small class="ok-t">🏷️ ${esc(it.deal)}</small>` : ''}${it.hint ? `<br><small class="mut">💡 ${it.hint.needs} ב-${agor(it.hint.price)}: ${esc(it.hint.desc)}</small>` : ''}</span>
          <span class="r">${it.total !== it.shelfTotal ? `<s class="mut">${agor(it.shelfTotal)}</s> ` : ''}<b>${agor(it.total)}</b></span></li>`
        : `<li class="miss"><span>${esc(res.labels[k])}</span><span class="r mut">אין במלאי / לא נמצא</span></li>`).join('')}</ul>
      ${r.stale ? '<p class="small warn-t">⚠️ המחירים בסניף הזה ישנים מיום וחצי</p>' : ''}${r.noDeals ? '<p class="small mut">לא נטענו מבצעים לסניף הזה</p>' : ''}
      </details></li>`;
  };
  return `${base ? `<p class="small pc-base">🌐 <b>קו אפס – רמי לוי אונליין:</b> ${agor(base.total)}${base.missing.length ? ` <small class="mut">(חסרים שם ${base.missing.length} פריטים)</small>` : ''}</p>` : ''}
    <p class="small">${full.length ? `הסל המלא הכי זול: <b>${esc(Prices.chainName(full[0].store.chain))}</b> – ${agor(full[0].total)}${full.length > 1 ? `, היקר ביותר ${agor(full[full.length - 1].total)}` : ''}` : 'אין סניף שיש בו את כל הפריטים; מוצגים לפי מספר הפריטים שיש.'}</p>
    <ul class="plain pc-stores">${top.map(row).join('')}</ul>
    ${res.ranked.length > top.length ? `<button class="btn ghost sm" data-act="pcMore">הצג עוד ${res.ranked.length - top.length} סניפים</button>` : ''}
    <p class="mut small">המחירים לפי הדיווח של הרשתות. מבצעי מועדון וכרטיס אשראי לא נכללים.</p>`;
}

async function pcRunSearch(q) {
  State.pcQ = q; State.pcHits = { loading: true }; _pcPaint();
  try { State.pcHits = { list: await Prices.search(q) }; }
  catch (e) { State.pcHits = { error: e.auth ? 'צריך להתחבר מחדש לגוגל' : 'החיפוש נכשל. בדקו את החיבור לאינטרנט.' }; }
  _pcPaint();
}
function _pcPaint() { const el = $('#pcResults'); if (el) { el.innerHTML = _pcHits(State.pcHits, Prices.city()); bindPC(el); } else render(); }

const _lines = rows => rows.map(r => ({ label: r.name, codes: Prices.codesOf(r), qty: Number(normNum(r.qty)) || 1 }));
async function pcCompare() {
  const city = Prices.city();
  const lines = _lines(openShop().filter(r => Prices.codesOf(r).length));
  State.pcRes = { loading: true, city }; render();
  try {
    const shards = await Prices.shardsFor([...new Set(lines.flatMap(l => l.codes))]);
    const now = Prices.nowIL(), oc = Prices.onlineCity();
    const ranked = PriceEngine.compare(Prices.index, shards, lines, city, now);
    const baseline = oc >= 0 ? PriceEngine.compare(Prices.index, shards, lines, oc, now).find(r => r.store.chain === 'rami-levy') || null : null;
    State.pcRes = { city, ranked, baseline, labels: lines.map(l => l.label) };
  } catch (e) { State.pcRes = { city, error: 'ההשוואה נכשלה. בדקו את החיבור לאינטרנט.' }; }
  State.pcMore = false; render();
}

/* פריסת מחירים של מוצר (או של פריט ברשימה עם כמה חלופות), לפי עיר או בכל הערים */
async function openProduct(codes, opts = {}) {
  codes = [].concat(codes);
  const st = { code: codes[0], scope: Prices.index ? Prices.city() : 0, sh: null };
  const title = () => { const r = _hitRec(st.code); return opts.title || (r ? r[1] : st.code); };
  UI.openSheet(`<h3>${esc(title())}</h3><p class="mut small">טוען מחירים…</p>`);
  let all;
  try { all = await Prices.shardsFor(codes); } catch (e) { $('#sheetBody').innerHTML = '<p>הטעינה נכשלה. בדקו את החיבור לאינטרנט.</p>'; return; }
  const paint = () => {
    const sh = all[st.code], idx = Prices.index, now = Prices.nowIL(), rec = _hitRec(st.code);
    const ref = Prices.refPrice(sh);
    const rows = (sh ? sh.rows : []).filter(([si]) => Prices.inScope(si, st.scope)).sort((a, b) => a[1] - b[1]);
    const dealsBy = {};
    for (const r of (sh && sh.deals) || []) {
      const d = sh.D[r]; if (!d) continue; const si = Number(r.split(':')[0]);
      if ((d[5] && d[5] > now) || (d[6] && d[6] < now)) continue;
      (dealsBy[si] = dealsBy[si] || []).push(d);
    }
    const line = ([si, ag, w], i) => {
      const s = idx.stores[si], d = ref ? ag - ref : null;
      return `<li${i === 0 ? ' class="best"' : ''}><span><b>${esc(Prices.chainName(s[0]))}</b> <small class="mut">${esc(s[2])}</small>${(dealsBy[si] || []).map(x => `<br><small class="ok-t">🏷️ ${esc(x[4])}</small>`).join('')}</span>
        <span class="r"><b>${agor(ag)}</b>${w ? '<small> לק"ג</small>' : ''}${d ? `<br><small class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '+' : '−'}${agor(Math.abs(d))}</small>` : ''}</span></li>`;
    };
    let body;
    if (!rows.length) body = `<p class="empty small">לא נמכר ב${esc(Prices.cityLabel(st.scope))} לפי הנתונים.</p>`;
    else if (st.scope >= 0) body = `<ul class="plain pc-prices">${rows.map(line).join('')}</ul>`;
    else {
      const by = {}; rows.forEach(r => { const c = idx.stores[r[0]][4]; (by[c] = by[c] || []).push(r); });
      body = Object.keys(by).sort((a, b) => by[a][0][1] - by[b][0][1]).map(c => `<div class="lbl">${esc(idx.cities[c])} · מ-${agor(by[c][0][1])}</div><ul class="plain pc-prices">${by[c].map(line).join('')}</ul>`).join('');
    }
    const pk = rec && _packUnit(rec[3]);
    $('#sheetBody').innerHTML = `<h3>${esc(title())}</h3>
      <p class="mut small">${[rec && rec[2], rec && rec[3], /^\d+$/.test(st.code) ? 'ברקוד ' + st.code : ''].filter(Boolean).map(esc).join(' · ')}</p>
      ${codes.length > 1 ? `<div class="lbl">חלופות</div>${UI.chips('pcAlt', codes.map((c, i) => [c, `חלופה ${i + 1}`]), st.code)}` : ''}
      ${UI.chips('pcScope', Prices.cityChoices(), String(st.scope))}
      ${ref ? `<p class="small pc-base">🌐 <b>רמי לוי אונליין: ${agor(ref)}</b> <small class="mut">(קו אפס; ההפרש מוצג ליד כל סניף)</small></p>` : ''}
      ${body}
      <div class="row-btns">${opts.row ? '<button class="btn ghost sm" id="pcEdit">✏️ עריכת הפריט</button><button class="btn ghost sm" id="pcRelink">🔗 שינוי מוצר</button>' : '<button class="btn primary sm" id="pcAddOne">＋ לרשימת הקניות</button>'}${pk && rows.length ? '<button class="btn ghost sm" id="pcUnit">⚖️ למחשבון ליחידה</button>' : ''}</div>`;
    const root = $('#sheetBody');
    UI.bindChips(root, (n, val) => { if (n === 'pcScope') { st.scope = Number(val); paint(); } if (n === 'pcAlt') { st.code = val; paint(); } });
    const add = $('#pcAddOne', root); if (add) add.addEventListener('click', () => { pcAddToList(st.code); UI.closeSheet(); });
    const ed = $('#pcEdit', root); if (ed) ed.addEventListener('click', () => UI.editRow('shopping', Store.get('shopping', opts.row.id) || opts.row, (typeof ROW_TITLES !== 'undefined' && ROW_TITLES.shopping) || 'עריכת פריט', render));
    const rl = $('#pcRelink', root); if (rl) rl.addEventListener('click', () => { UI.closeSheet(); pcStartLink(opts.row, true); });
    const u = $('#pcUnit', root); if (u) u.addEventListener('click', () => {
      State.unitRows = State.unitRows || [{ unit: 'גרם' }, { unit: 'גרם' }];
      const slot = State.unitRows.findIndex(r => !r.price), r = { name: rec[1], price: String(rows[0][1] / 100), qty: pk.qty, unit: pk.unit };
      if (slot >= 0) State.unitRows[slot] = r; else State.unitRows.push(r);
      State.shopMode = 'unit'; UI.closeSheet(); render();
    });
  };
  paint();
}

/* מחיר ברירת מחדל לפריט חדש: רמי לוי אונליין, ואם אין – הזול בעיר */
const _defaultPrice = rec => { const v = Prices.refOf(rec) || Prices.minAt(rec, Prices.city()); return v ? v / 100 : ''; };

function pcAddToList(code) {
  const rec = _hitRec(code); if (!rec) return;
  const had = openShop().some(r => Prices.codesOf(r).includes(code));
  addRecToList(rec, 1); if (!had) UI.toast('נוסף לרשימת הקניות');
  State.pcRes = null; render();
}

function pcLinkPick(code) {
  const row = Store.get('shopping', State.pcLinkFor); if (!row) return;
  const codes = State.pcRelink ? [code] : [...new Set([...Prices.codesOf(row), code])];
  State.pcRelink = false;
  const rec = _hitRec(code);
  const upd = { ...row, codes: codes.join(' ') };
  if (rec && (!row.price || codes.length === 1)) { const p = _defaultPrice(rec); if (p) upd.price = p; }
  Store.put('shopping', upd);
  UI.toast(codes.length > 1 ? `קושר (${codes.length} חלופות)` : 'קושר'); State.pcRes = null; _pcPaint();
}

/* מעבר ללשונית ההשוואה, בחיפוש לפי שם הפריט, כדי לקשר אותו למוצר */
function pcStartLink(id, replace) {
  const r = Store.get('shopping', id); if (!r) return;
  State.pcLinkFor = r.id; State.pcRelink = !!replace; State.shopMode = 'pc'; State.pcQ = r.name; render();
  pcRunSearch(r.name);
  const f = $('#pcSearch'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function bindPC(v) {
  v.querySelectorAll('[data-pcprod]').forEach(b => b.addEventListener('click', () => openProduct(b.dataset.pcprod)));
  v.querySelectorAll('[data-pcadd]').forEach(b => b.addEventListener('click', () => pcAddToList(b.dataset.pcadd)));
  v.querySelectorAll('[data-pclinkpick]').forEach(b => b.addEventListener('click', () => pcLinkPick(b.dataset.pclinkpick)));
  v.querySelectorAll('[data-act="pcLinkCancel"]').forEach(b => b.addEventListener('click', () => { State.pcLinkFor = null; State.pcRelink = false; _pcPaint(); }));
}

Object.assign(actions, {
  pcReload() { Prices.err = null; Prices._errAt = 0; Prices.index = null; Prices._files.clear(); State.pcHits = null; State.pcRes = null; render(); },
  pcCompare() { pcCompare(); },
  async pcAuth() { try { await Drive.requestToken(true); } catch (e) { UI.toast('ההתחברות בוטלה'); } actions.pcReload(); },
  pcMore() { State.pcMore = true; render(); },
});

/* לשונית שלישית בתוך "קניות" (מחליפה את הבחירה שב-unit.js) */
viewShopping = function () {
  const mode = State.shopMode || 'list';
  return UI.chips('shopMode', [['list', '🛒 רשימה'], ['unit', '⚖️ ליחידה'], ['pc', '💰 השוואה']], mode, 'seg three')
    + (mode === 'pc' ? viewPriceCompare() : mode === 'unit' ? viewUnit() : _viewShoppingUnit() + (typeof viewTrips === 'function' ? viewTrips() : ''));
};
const _bindExtraPC = bindExtra;
bindExtra = function (v) {
  if (State.tab === 'shopping' && State.shopMode !== 'pc' && State.shopMode !== 'unit') {
    /* לחיצה על פריט ברשימה: פריסת המחירים שלו (פריט לא מקושר: חיפוש לקישור) */
    const ul = $('ul.shop', v);
    if (ul && Drive.connected()) ul.addEventListener('click', e => {
      const b = e.target.closest('.sname[data-row^="shopping:"]'); if (!b) return;
      e.stopPropagation(); e.preventDefault();
      const r = Store.get('shopping', b.dataset.row.split(':')[1]); if (!r) return;
      const codes = Prices.codesOf(r);
      if (codes.length) Prices.load().then(() => openProduct(codes, { row: r, title: r.name }), () => UI.editRow('shopping', r, (typeof ROW_TITLES !== 'undefined' && ROW_TITLES.shopping) || 'עריכת פריט', render));
      else pcStartLink(r.id);
    }, true);
  }
  _bindExtraPC(v);
  if (State.tab !== 'shopping') return;
  const sa = $('#shopAdd', v);
  if (sa) attachSuggest(sa.name, it => {
    if (it.hist) { sa.name.value = it.name; sa.requestSubmit ? sa.requestSubmit() : sa.dispatchEvent(new Event('submit', { cancelable: true })); return; }
    addRecToList(it.rec, sa.qty.value); State.pcRes = null; render();
    const inp = $('#shopAdd input'); if (inp) inp.focus();
  });
  const ps = $('#pcSearch', v);
  if (ps) attachSuggest(ps.q, it => {
    if (it.hist) { ps.q.value = it.name; pcRunSearch(it.name); return; }
    ps.q.value = it.rec[1];
    if (State.pcLinkFor) { State.pcHits = { list: [it.rec] }; pcLinkPick(it.rec[0]); return; }
    openProduct(it.rec[0]);
  });
  if (State.shopMode !== 'pc') {
    v.querySelectorAll('ul.shop [data-row^="shopping:"]').forEach(b => {
      const r = Store.get('shopping', b.dataset.row.split(':')[1]);
      if (r && Prices.codesOf(r).length) b.insertAdjacentHTML('beforeend', ' <small class="pc-badge" title="מקושר להשוואת מחירים">🔗</small>');
    });
    return;
  }
  UI.bindChips(v, (n, val) => {
    if (n === 'pcCity') { Prices.setCity(Number(val)); State.pcRes = null; if (State.pcQ) pcRunSearch(State.pcQ); else render(); }
  });
  const f = $('#pcSearch', v);
  if (f) f.addEventListener('submit', e => { e.preventDefault(); const q = f.q.value.trim(); if (q.length >= 2) pcRunSearch(q); });
  v.querySelectorAll('[data-pclink]').forEach(b => b.addEventListener('click', () => pcStartLink(b.dataset.pclink)));
  bindPC(v);
};
}
