const test = require('node:test'), assert = require('node:assert').strict, { DatabaseSync } = require('node:sqlite'), { registerHooks } = require('node:module');
const Sync = require('../cloud.js');

// Подмена sdk: настоящая SQLite в памяти и kv в Map
const sql = new DatabaseSync(':memory:'), store = new Map();
sql.exec(`CREATE TABLE users (tg_id INTEGER PRIMARY KEY, name TEXT NOT NULL, username TEXT, settings TEXT, ready INTEGER DEFAULT 0, share INTEGER DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE days (tg_id INTEGER NOT NULL, date TEXT NOT NULL, earned INTEGER NOT NULL, commission INTEGER NOT NULL, PRIMARY KEY (tg_id, date));
CREATE TABLE paid (tg_id INTEGER NOT NULL, item TEXT NOT NULL, PRIMARY KEY (tg_id, item));`);
globalThis.__sdk = {
  db: { run: async (q, p) => sql.prepare(q).run(p), get: async (q, p) => sql.prepare(q).get(p) ?? null, all: async (q, p) => sql.prepare(q).all(p) },
  kv: { get: async k => store.get(k) ?? null, add: async (k, v) => !store.has(k) && !!store.set(k, v) },
  EndpointError: class extends Error { constructor(m, p) { super(m); this.parameters = p; } },
};
registerHooks({
  resolve: (s, c, n) => s === 'sdk' ? { url: 'data:text/javascript,export const { db, kv, EndpointError } = globalThis.__sdk;', shortCircuit: true } : n(s, c),
});
const ep = async n => (await import(`../tgcloud/endpoints/${n}.js`)).default;
const as = (id, first_name = 'Имя') => ({ initData: { user: { id, first_name } } });
const S = o => ({ set: { days: 28, share: false }, e: {}, paid: {}, ready: true, ...o });

test('diff и apply: добавить, изменить, удалить, по частям', () => {
  const base = S({ e: { '2027-01-01': { a: 1, c: 0 }, '2027-01-02': { a: 2, c: 0 } } }), now = S({ set: { days: 20, share: true }, e: { '2027-01-02': { a: 5, c: 1 }, '2027-01-03': { a: 3, c: 0 } }, paid: { 'tax-2027-01': true } });
  assert.deepEqual(Sync.apply(base, Sync.diff(now, base)), now);
  let b = base, n = 0; for (let o; (o = Sync.diff(now, b, 1)); n++) b = Sync.apply(b, o);
  assert.deepEqual(b, now); assert.ok(n > 1); assert.equal(Sync.diff(now, now), null);
});
test('сохранить и загрузить, каждый видит только своё', async () => {
  const save = await ep('save'), load = await ep('load'), me = S({ e: { '2027-01-05': { a: 25000, c: 500 } }, paid: { 'fszn-2026': true } });
  assert.equal((await load({}, as(1))).state === null, true);
  await save(Sync.diff(me, S({ ready: false })), as(1));
  assert.deepEqual((await load({}, as(1))).state, me);
  assert.deepEqual((await load({}, as(2))).state?.e ?? {}, {});
  await save({ days: { '2027-01-05': null }, paid: { 'fszn-2026': null } }, as(2));
  assert.deepEqual((await load({}, as(1))).state, me);
  await save({ days: { '2027-01-05': null }, paid: { 'fszn-2026': null } }, as(1));
  assert.deepEqual((await load({}, as(1))).state, { ...me, e: {}, paid: {} });
});
test('негодные данные не проходят', async () => {
  const save = await ep('save');
  for (const bad of [{ days: { '2027-13-01': { a: 1, c: 0 } } }, { days: { '2027-01-01': { a: 1.5, c: 0 } } }, { days: { '2027-01-01': { a: 1, c: 2 } } }, { paid: { x: true } }, { profile: { set: { hack: 1 }, ready: true } }, { profile: { set: { constructor: 1 }, ready: true } }, { days: [] }, { days: Object.fromEntries(Array.from({ length: 101 }, (_, i) => ['20' + (10 + i % 80) + '-0' + (1 + i % 9) + '-1' + i % 10, null])) }])
    await assert.rejects(save(bad, as(1)), /проверку/);
});
test('кабинет: только владелец и только с разрешения', async () => {
  const people = await ep('people'), save = await ep('save'), { claimOwner } = await import('../tgcloud/lib/store.js');
  await assert.rejects(people({}, as(9)), /владельца/);
  assert.equal(await claimOwner(9), true); assert.equal(await claimOwner(1), false); assert.equal(await claimOwner(9), true);
  await assert.rejects(people({ id: 1 }, as(1)), /владельца/); await assert.rejects(people({ id: 1 }, as(9)), /не открыл/);
  assert.equal((await people({}, as(9))).people.find(p => p.id === 1).days, null);
  await save({ days: { '2027-01-06': { a: 100, c: 0 } }, profile: { set: { days: 28, share: true }, ready: true } }, as(1));
  assert.deepEqual((await people({ id: 1 }, as(9))).state.e, { '2027-01-06': { a: 100, c: 0 } });
  await save({ profile: { set: { days: 28, share: false }, ready: true } }, as(1));
  await assert.rejects(people({ id: 1 }, as(9)), /не открыл/);
});
test('настройки сайта целиком проходят проверку сервера', async () => {
  const { checkOps } = await import('../tgcloud/lib/check.js'), C = require('../calc.js');
  assert.ok(checkOps({ profile: { set: { ...C.DEFAULTS, cm: 'none', com: null, other: false, share: false }, ready: true } }));
});
