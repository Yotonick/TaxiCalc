// Проверка всего, что прислал телефон. Возвращает null, если данные негодные.
export const MAX_ITEMS = 100;
const DATE = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ITEM = /^(tax|fszn|emp|decl)-20\d\d(-(0[1-9]|1[0-2]))?$/;
const money = v => Number.isInteger(v) && v >= 0 && v <= 1e11;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const nullOr = f => v => v === null || f(v);
const num = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e9;
const bool = v => typeof v === 'boolean';
const SET = {
  city: v => [0, 1, 2].includes(v), days: v => Number.isInteger(v) && v >= 1 && v <= 31,
  start: nullOr(v => typeof v === 'string' && DATE.test(v)), empFrom: nullOr(v => typeof v === 'string' && DATE.test(v)),
  first: bool, benefit: bool, fsznOn: bool, emp: bool, other: bool,
  tax: nullOr(num), fszn: nullOr(num), wage: nullOr(num), bgs: num, com: nullOr(num),
  rem: bool, remPay: bool, remAt: v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  cm: v => ['none', 'p', 'r'].includes(v),
};

export function checkOps(input) {
  if (!isObj(input)) return null;
  const { days = {}, paid = {}, profile } = input;
  if (!isObj(days) || !isObj(paid)) return null;
  if (Object.keys(days).length + Object.keys(paid).length > MAX_ITEMS) return null;
  const out = { put: [], del: [], mark: [], unmark: [], profile: null };
  for (const [d, v] of Object.entries(days)) {
    if (!DATE.test(d)) return null;
    if (v === null) out.del.push(d);
    else if (isObj(v) && money(v.a) && money(v.c) && v.c <= v.a) out.put.push([d, v.a, v.c]);
    else return null;
  }
  for (const [k, v] of Object.entries(paid)) {
    if (!ITEM.test(k)) return null;
    if (v === null) out.unmark.push(k); else if (v === true) out.mark.push(k); else return null;
  }
  if (profile !== undefined) {
    if (!isObj(profile) || !isObj(profile.set) || typeof profile.ready !== 'boolean') return null;
    const set = {};
    for (const [k, v] of Object.entries(profile.set)) { if (!Object.hasOwn(SET, k) || !SET[k](v)) return null; set[k] = v; }
    out.profile = { set, ready: profile.ready };
  }
  return out;
}
