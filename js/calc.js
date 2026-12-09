/* הכסף שלי – חישובים */
'use strict';

const sum = (arr, f = r => r.amount) => arr.reduce((s, r) => s + (Number(f(r)) || 0), 0);

const Calc = {
  expenses(month) { return Store.all('expenses').filter(r => monthOf(r.date) === month); },
  income(month) { return Store.all('income').filter(r => monthOf(r.date) === month); },
  monthsWithData() {
    const s = new Set([...Store.all('expenses'), ...Store.all('income')].map(r => monthOf(r.date)).filter(Boolean));
    return [...s].sort();
  },

  /* סיכום חודש לדף הבית */
  month(mk) {
    const exp = this.expenses(mk), inc = this.income(mk);
    const total = sum(exp), oneTime = sum(exp.filter(r => r.oneTime)), regular = total - oneTime;
    const housing = sum(exp.filter(r => r.category === HOUSING_CATEGORY));
    const income = sum(inc);
    const dim = daysInMonth(mk), cm = curMonth();
    const state = mk === cm ? 'current' : mk < cm ? 'past' : 'future';
    const day = state === 'current' ? new Date().getDate() : state === 'past' ? dim : 0;
    const budget = Store.budgetFor(mk, TOTAL_BUDGET);
    const expected = budget != null ? budget * day / dim : null;
    const forecast = state === 'current' && day > 0 ? oneTime + regular / day * dim : total;
    const byCat = {};
    for (const r of exp) { const c = r.category || 'שונות'; byCat[c] = (byCat[c] || 0) + (Number(r.amount) || 0); }
    const cats = CATEGORIES.map(c => ({ name: c.name, icon: c.icon, spent: byCat[c.name] || 0, budget: Store.budgetFor(mk, c.name) }))
      .filter(c => c.spent || c.budget != null)
      .sort((a, b) => (b.spent - a.spent) || ((b.budget || 0) - (a.budget || 0)));
    // קטגוריות לא מוכרות (נוספו ידנית באקסל)
    Object.keys(byCat).filter(n => !CAT_BY_NAME[n]).forEach(n => cats.push({ name: n, icon: '📦', spent: byCat[n], budget: Store.budgetFor(mk, n) }));
    return { mk, exp, inc, total, oneTime, regular, housing, income, dim, day, state, budget, expected, forecast, cats,
      left: budget != null ? budget - total : null,
      perDay: day ? total / day : 0,
      savingRate: income ? (income - total) / income : null };
  },

  /* ניתוח: n חודשים אחרונים עד mk */
  series(mk, n = 6) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const m = addMonths(mk, -i), e = this.expenses(m), inc = this.income(m);
      out.push({ m, exp: sum(e), inc: sum(inc), salary: sum(inc.filter(r => r.type === 'משכורת')), oneTime: sum(e.filter(r => r.oneTime)), hasData: e.length + inc.length > 0 });
    }
    return out;
  },

  /* הוצאות קבועות: אותו תיאור+קטגוריה שחוזר כמעט כל חודש */
  fixedVariable(mk) {
    const months = this.series(mk, 6).filter(s => s.hasData).map(s => s.m);
    if (months.length < 3) return null;
    const key = r => (r.category || '') + '|' + (r.desc || '').trim().toLowerCase();
    // קבועה = חוזרת כמעט כל חודש, פעם-פעמיים בחודש, בסכום יציב (לא סופר שחוזר בסכומים משתנים)
    const stat = {};
    for (const m of months) for (const r of this.expenses(m)) {
      if (!r.desc || r.oneTime) continue;
      const s = stat[key(r)] = stat[key(r)] || { months: new Set(), n: 0, amounts: [] };
      s.months.add(m); s.n++; s.amounts.push(Number(r.amount) || 0);
    }
    const need = Math.max(3, Math.ceil(months.length * 0.75));
    const fixedKeys = new Set(Object.keys(stat).filter(k => {
      const s = stat[k]; if (s.months.size < need || s.n / s.months.size > 1.5) return false;
      const mean = s.amounts.reduce((a, b) => a + b, 0) / s.amounts.length;
      const sd = Math.sqrt(s.amounts.reduce((a, b) => a + (b - mean) ** 2, 0) / s.amounts.length);
      return mean > 0 && sd / mean <= 0.25;
    }));
    const exp = this.expenses(mk);
    const fixed = exp.filter(r => fixedKeys.has(key(r)));
    const items = {};
    fixed.forEach(r => { items[r.desc] = (items[r.desc] || 0) + Number(r.amount || 0); });
    return { fixed: sum(fixed), variable: sum(exp) - sum(fixed), items: Object.entries(items).sort((a, b) => b[1] - a[1]) };
  },

  /* השוואת קטגוריות לממוצע 3 החודשים הקודמים */
  catVsAvg(mk) {
    const prev = [1, 2, 3].map(i => addMonths(mk, -i)).filter(m => this.expenses(m).length);
    const cur = this.month(mk).cats;
    return cur.map(c => {
      const avg = prev.length ? prev.reduce((s, m) => s + sum(this.expenses(m).filter(r => (r.category || 'שונות') === c.name)), 0) / prev.length : null;
      return { ...c, avg };
    });
  },

  /* מגמות שקטות: 3 חודשים אחרונים מול 3 שקדמו */
  trends(mk) {
    const months = this.monthsWithData().filter(m => m <= mk);
    if (months.length < 4) return null;
    const last = [0, 1, 2].map(i => addMonths(mk, -i)), before = [3, 4, 5].map(i => addMonths(mk, -i));
    const avgOf = (ms, cat) => ms.reduce((s, m) => s + sum(this.expenses(m).filter(r => (r.category || 'שונות') === cat)), 0) / ms.length;
    const res = [];
    for (const c of CATEGORIES) {
      const a = avgOf(last, c.name), b = avgOf(before, c.name);
      if (b > 0 && a - b >= 100 && a / b >= 1.15) res.push({ name: c.name, icon: c.icon, from: b, to: a, up: true });
      else if (b - a >= 100 && b > 0 && a / b <= 0.85) res.push({ name: c.name, icon: c.icon, from: b, to: a, up: false });
    }
    return res.sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from));
  },

  assets() {
    const inv = Store.all('investments'), sav = Store.all('savings'), mort = Store.all('mortgage'), ins = Store.all('insurance');
    const invValue = sum(inv, r => r.value), invCost = sum(inv, r => r.cost);
    const profit = invValue - invCost, tax = profit > 0 ? profit * TAX_RATE : 0;
    const savTotal = sum(sav, r => r.balance), mortTotal = sum(mort, r => r.balance);
    return { inv, sav, mort, ins, invValue, invCost, profit, tax, afterTax: invValue - tax, savTotal, savMonthly: sum(sav, r => r.monthly),
      mortTotal, mortPayment: sum(mort, r => r.payment), insMonthly: sum(ins, r => r.premium),
      netWorth: invValue - tax + savTotal - mortTotal };
  },
};
