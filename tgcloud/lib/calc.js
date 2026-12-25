// Собрано из calc.js командой npm run build. Правь calc.js.
const module = { exports: {} };
/* Расчёт налогов ИП-таксиста на едином налоге (Беларусь). Все суммы в копейках.
   Без доступа к странице, поэтому проверяется тестами: node --test */
(function (root) {
  // Единый налог, руб. в месяц: [Минск, облцентры и Минский район, остальные (в т. ч. Бобруйск)]
  const TAX = [
    { from: '2026-01', r: [400, 350, 300] },
    { from: '2027-02', r: [425, 372, 319] }, // за январь 2027 ещё ставки 2026 года
  ];
  // Минимальная зарплата, руб.
  const MIN_WAGE = [
    { from: '2026-01', r: 858 },
    { from: '2027-01', r: 964 },
  ];
  const KNOWN_UNTIL = '2027-12';
  const FSZN = 35;              // % от минималки за себя
  const SURTAX = 6, LIMIT_X = 40; // 6% с выручки сверх 40 единых налогов за квартал
  const EMPLOYER = 34, WITHHELD = 14; // за работника: 34% сверху; 13% + 1% удержать

  const DEFAULTS = {
    city: 2, days: 28,
    start: null,        // 'ГГГГ-ММ-ДД', с какого дня работает ИП
    first: false,       // ИП впервые: −25% первые 3 месяца
    benefit: false,     // пенсионер, инвалид, многодетный: −20%
    fsznOn: true, tax: null, fszn: null, // свои суммы вместо ставок
    emp: false, empFrom: null, wage: null, bgs: 0.6,
  };

  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const p2 = n => String(n).padStart(2, '0');
  const addMonth = (ym, n) => {
    const i = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n;
    return Math.floor(i / 12) + '-' + p2(i % 12 + 1);
  };
  const monthDiff = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + +b.slice(5, 7) - +a.slice(5, 7);
  const monthLen = ym => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
  const at = (table, ym) => table.reduce((a, x) => (ym >= x.from ? x : a), table[0]).r;
  const quarterOf = ym => {
    const q = Math.floor((+ym.slice(5, 7) - 1) / 3) * 3;
    return [1, 2, 3].map(i => ym.slice(0, 4) + '-' + p2(q + i));
  };

  function discount(set, ym) {
    const n = set.start ? monthDiff(set.start.slice(0, 7), ym) : -1;
    const isNew = set.first && n >= 0 && n < 3;
    return isNew && set.benefit ? 45 : isNew ? 25 : set.benefit ? 20 : 0;
  }
  const fullTax = (set, ym) => Math.round((set.tax ?? at(TAX, ym)[set.city]) * 100);

  function monthly(set, ym) {
    const off = set.tax == null ? discount(set, ym) : 0;
    const emp = set.emp && set.wage && (!set.empFrom || ym >= set.empFrom.slice(0, 7));
    return {
      tax: Math.round(fullTax(set, ym) * (100 - off) / 100),
      fszn: set.fsznOn ? Math.round(set.fszn != null ? set.fszn * 100 : at(MIN_WAGE, ym) * FSZN) : 0,
      emp: emp ? Math.round(set.wage * (EMPLOYER + set.bgs + WITHHELD)) : 0,
    };
  }

  // На сколько дней делить месячную сумму. В месяц открытия ИП дней меньше.
  function splitDays(set, ym) {
    if (!set.start || set.start.slice(0, 7) !== ym) return set.days;
    const len = monthLen(ym);
    return Math.max(1, Math.round(set.days * (len - +set.start.slice(8) + 1) / len));
  }

  // entries: { 'ГГГГ-ММ-ДД': { a: заработок, c: комиссия } }
  function month(set, entries, ym) {
    const need = monthly(set, ym), left = { ...need }, days = {}, n = splitDays(set, ym);
    const all = Object.keys(entries).sort(), qs = quarterOf(ym);
    const begin = [set.start, all[0], ym].filter(Boolean).map(x => x.slice(0, 7)).sort()[0];
    // порог считается по полной ставке, без скидок
    const limit = qs.filter(q => q >= begin).reduce((s, q) => s + fullTax(set, q) * LIMIT_X, 0);
    let revenue = 0;
    for (const d of all) {
      const m = d.slice(0, 7);
      if (!qs.includes(m)) continue;
      const before = Math.max(0, revenue - limit);
      revenue += entries[d].a;
      if (m !== ym) continue;
      const o = { extra: Math.round((Math.max(0, revenue - limit) - before) * SURTAX / 100) };
      for (const k in need) { o[k] = Math.min(left[k], Math.ceil(need[k] / n)); left[k] -= o[k]; }
      o.sum = o.tax + o.fszn + o.emp + o.extra;
      o.net = entries[d].a - entries[d].c - o.sum;
      days[d] = o;
    }
    return { need, left, days, n, revenue, limit };
  }

  // Что и до какого числа платить. t: сегодня, 'ГГГГ-ММ-ДД'. Ключ k хранится в базе как отметка об оплате.
  function payments(set, entries, t) {
    const mi = ym => +ym.slice(5, 7) - 1, cur = t.slice(0, 7), begin = set.start || Object.keys(entries).sort()[0] || t, b = begin.slice(0, 7), out = [];
    const next = addMonth(b > cur ? b : cur, 1), from = monthDiff(b, cur) > 24 ? addMonth(cur, -24) : b;
    for (let m = from; m <= next; m = addMonth(m, 1)) out.push({ k: 'tax-' + m, name: 'Единый налог за ' + MONTHS[mi(m)].toLowerCase(), sum: monthly(set, m).tax, due: m === b ? begin : m + '-01', first: m === b });
    const q = quarterOf(addMonth(cur, 3))[0], qb = quarterOf(b)[0];
    for (const x of new Set([qb, quarterOf(cur)[0], q])) if (x >= qb) out.push({ k: 'decl-' + x, name: `Декларация за ${['I', 'II', 'III', 'IV'][mi(x) / 3]} квартал ${x.slice(0, 4)}`, due: x === qb ? begin : x + '-01', first: x === qb });
    if (set.fsznOn) for (let y = +b.slice(0, 4); y <= +cur.slice(0, 4); y++) {
      let need = 0, have = 0;
      for (let m = y + '-01'; m <= y + '-12'; m = addMonth(m, 1)) if (m >= b && m <= cur) { const r = month(set, entries, m); need += r.need.fszn; have += r.need.fszn - r.left.fszn; }
      if (need) out.push({ k: 'fszn-' + y, name: `ФСЗН за ${y} год`, sum: need, have, due: y + 1 + '-03-31', open: y === +cur.slice(0, 4) });
    }
    const emp = monthly(set, cur).emp; if (emp) out.push({ k: 'emp-' + cur, name: 'Налоги за работника, ' + MONTHS[mi(cur)].toLowerCase(), sum: emp });
    return out.sort((a, z) => (a.due || '9') < (z.due || '9') ? -1 : 1);
  }

  const api = { MONTHS, payments, DEFAULTS, KNOWN_UNTIL, addMonth, monthDiff, monthLen, quarterOf, discount, fullTax, monthly, splitDays, month, p2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calc = api;
})(this);
export default module.exports;
