const test = require('node:test'), eq = require('node:assert').strictEqual, C = require('../calc.js');
const S = o => ({ ...C.DEFAULTS, ...o }), fill = (ym, n, a) => Object.fromEntries(Array.from({ length: n }, (_, i) => [ym + '-' + C.p2(i + 1), { a, c: 0 }]));

test('ставки Бобруйска по месяцам', () => {
  eq(C.monthly(S(), '2026-12').tax, 30000); eq(C.monthly(S(), '2027-01').tax, 30000); eq(C.monthly(S(), '2027-02').tax, 31900);
  eq(C.monthly(S(), '2026-12').fszn, 30030); eq(C.monthly(S(), '2027-01').fszn, 33740);
});
test('250 руб. в марте 2027 → 226,55', () => {
  const o = C.month(S(), { '2027-03-01': { a: 25000, c: 0 } }, '2027-03').days['2027-03-01'];
  eq(o.tax, 1140); eq(o.fszn, 1205); eq(o.net, 22655);
});
test('за месяц собирается ровно месячная сумма, лишнее не берётся', () => {
  const r = C.month(S(), fill('2027-03', 30, 25000), '2027-03');
  eq(Object.values(r.days).reduce((s, d) => s + d.sum, 0), 65640); eq(r.days['2027-03-30'].sum, 0);
});
test('скидки: новый ИП 25% три месяца, льгота 20%, вместе 45%', () => {
  const s = S({ start: '2026-12-26', first: true });
  eq(C.monthly(s, '2026-12').tax, 22500); eq(C.monthly(s, '2027-02').tax, 23925); eq(C.monthly(s, '2027-03').tax, 31900);
  eq(C.monthly(S({ benefit: true }), '2027-03').tax, 25520); eq(C.monthly({ ...s, benefit: true }, '2027-01').tax, 16500);
});
test('порог доплаты 6%: по полной ставке, только с превышения', () => {
  const r = C.month(S({ start: '2027-04-01', first: true }), { '2027-04-01': { a: 3828000, c: 0 }, '2027-04-02': { a: 10000, c: 0 } }, '2027-04');
  eq(r.limit, 3828000); eq(r.days['2027-04-01'].extra, 0); eq(r.days['2027-04-02'].extra, 600);
  eq(C.month(S({ start: '2026-01-01' }), {}, '2027-01').limit, 3752000);
});
test('комиссия уменьшает «чистыми», но не выручку', () => {
  const r = C.month(S(), { '2027-03-01': { a: 30000, c: 6000 } }, '2027-03');
  eq(r.days['2027-03-01'].net, 30000 - 6000 - 2345); eq(r.revenue, 30000);
});
test('работник: 34% + 0,6% сверху и 14% удержания, с месяца приёма', () => {
  const s = S({ emp: true, wage: 1000, empFrom: '2027-03-10' });
  eq(C.monthly(s, '2027-02').emp, 0); eq(C.monthly(s, '2027-03').emp, 48600);
});
test('ФСЗН можно выключить, свои суммы важнее ставок', () => {
  eq(C.monthly(S({ fsznOn: false }), '2027-03').fszn, 0);
  const m = C.monthly(S({ tax: 500, fszn: 100, benefit: true }), '2027-03'); eq(m.tax, 50000); eq(m.fszn, 10000);
});
test('месяц открытия ИП делится на оставшиеся дни', () => {
  eq(C.splitDays(S({ start: '2026-12-26' }), '2026-12'), 5); eq(C.splitDays(S({ start: '2026-12-26' }), '2027-01'), 28);
});
