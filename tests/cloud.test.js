const test = require('node:test'), assert = require('node:assert').strict, { DatabaseSync } = require('node:sqlite'), { registerHooks } = require('node:module');
const Sync = require('../cloud.js');

// Подмена sdk: настоящая SQLite в памяти и kv в Map
const sql = new DatabaseSync(':memory:'), store = new Map(), sent = [];
sql.exec(`CREATE TABLE users (tg_id INTEGER PRIMARY KEY, name TEXT NOT NULL, username TEXT, settings TEXT, ready INTEGER DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, seen_at INTEGER);
CREATE TABLE days (tg_id INTEGER NOT NULL, date TEXT NOT NULL, earned INTEGER NOT NULL, commission INTEGER NOT NULL, PRIMARY KEY (tg_id, date));
CREATE TABLE paid (tg_id INTEGER NOT NULL, item TEXT NOT NULL, PRIMARY KEY (tg_id, item));
CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, tg_id INTEGER, kind TEXT NOT NULL, ok INTEGER NOT NULL, text TEXT NOT NULL);`);
globalThis.__sdk = {
  api: { sendMessage: async m => { if (m.chat_id === 666) throw Object.assign(new Error('blocked'), { code: 403 }); if (globalThis.__fail) throw new Error('net'); sent.push(m); } },
  db: { run: async (q, p) => sql.prepare(q).run(p), get: async (q, p) => sql.prepare(q).get(p) ?? null, all: async (q, p) => sql.prepare(q).all(p) },
  kv: { delete: async k => store.delete(k), get: async k => store.get(k) ?? null, add: async (k, v) => !store.has(k) && !!store.set(k, v) },
  EndpointError: class extends Error { constructor(m, p) { super(m); this.parameters = p; } },
};
registerHooks({
  resolve: (s, c, n) => s === 'sdk' ? { url: 'data:text/javascript,export const { db, kv, api, EndpointError } = globalThis.__sdk;', shortCircuit: true } : n(s, c),
});
const ep = async n => (await import(`../tgcloud/endpoints/${n}.js`)).default;
const as = (id, first_name = 'Имя') => ({ initData: { user: { id, first_name } } });
const S = o => ({ set: { days: 28 }, e: {}, paid: {}, ready: true, ...o });

test('diff и apply: добавить, изменить, удалить, по частям', () => {
  const base = S({ e: { '2027-01-01': { a: 1, c: 0 }, '2027-01-02': { a: 2, c: 0 } } }), now = S({ set: { days: 20 }, e: { '2027-01-02': { a: 5, c: 1 }, '2027-01-03': { a: 3, c: 0 } }, paid: { 'tax-2027-01': true } });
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
test('кабинет: только владелец', async () => {
  const people = await ep('people'), save = await ep('save'), { claimOwner } = await import('../tgcloud/lib/store.js');
  await assert.rejects(people({}, as(9)), /владельца/);
  assert.equal(await claimOwner(9), true); assert.equal(await claimOwner(1), false); assert.equal(await claimOwner(9), true);
  await assert.rejects(people({ id: 1 }, as(1)), /владельца/); await assert.rejects(people({ id: 777 }, as(9)), /нет/);
  assert.equal((await people({}, as(9))).people.find(p => p.id === 1).days, 0);
  await save({ days: { '2027-01-06': { a: 100, c: 0 } }, profile: { set: { days: 28 }, ready: true } }, as(1));
  assert.deepEqual((await people({ id: 1 }, as(9))).state.e, { '2027-01-06': { a: 100, c: 0 } });
  await save({ profile: { set: { days: 28 }, ready: true } }, as(1));
  await assert.rejects(people({ id: 777 }, as(9)), /нет/);
});
test('настройки сайта целиком проходят проверку сервера', async () => {
  const { checkOps } = await import('../tgcloud/lib/check.js'), C = require('../calc.js');
  assert.ok(checkOps({ profile: { set: { ...C.DEFAULTS, com: 20, rem: true, remAt: '23:30', remPay: false, other: false }, ready: true } }));
});

test('расчёт в боте совпадает с сайтом', () => {
  const fs = require('node:fs'), root = require('node:path').join(__dirname, '..');
  assert.ok(fs.readFileSync(root + '/tgcloud/lib/calc.js', 'utf8').includes(fs.readFileSync(root + '/calc.js', 'utf8')), 'запусти npm run build');
});
test('напоминания: время, ночь, платежи', async () => {
  const R = await import('../tgcloud/lib/remind.js'), at = s => Date.parse(s + ':00+03:00'), set = o => ({ ...R.DEFAULTS, ...o });
  assert.equal(R.askDay(set(), at('2027-01-05T20:59')), null);
  assert.equal(R.askDay(set(), at('2027-01-05T21:00')), '2027-01-05');
  assert.equal(R.askDay(set(), at('2027-01-05T23:00')), null);
  assert.equal(R.askDay(set({ remAt: '23:30' }), at('2027-01-06T00:40')), '2027-01-05');
  assert.equal(R.askDay(set({ remAt: '02:00' }), at('2027-01-06T02:10')), '2027-01-05');
  assert.equal(R.askDay(set({ start: '2027-01-10' }), at('2027-01-05T21:00')), null);
  assert.equal(R.askDay(set({ rem: false }), at('2027-01-05T21:00')), null);
  const s = set({ start: '2026-12-25' }), due = (d, paid = {}) => R.duePayments(s, { e: {}, paid }, d).map(p => p.k);
  assert.deepEqual(due('2026-12-29'), ['tax-2027-01', 'decl-2027-01']); assert.deepEqual(due('2026-12-30'), []);
  assert.deepEqual(due('2026-12-31', { 'tax-2027-01': true }), ['decl-2027-01']);
  assert.deepEqual(due('2027-03-01'), ['fszn-2026']); assert.deepEqual(due('2027-03-24'), ['fszn-2026']);
  assert.match(R.payText(R.duePayments(s, { e: {}, paid: {} }, '2026-12-29')), /Единый налог за январь: 300 руб\.\nДо 1 января/);
});
test('напоминания: один раз, не вписавшим, с повтором после сбоя', async t => {
  const save = await ep('save'), run = (await import('../tgcloud/tasks/remind.js')).default, prof = { set: { start: '2026-12-25' }, ready: true };
  for (const id of [50, 51, 666]) await save({ profile: prof }, as(id));
  await save({ days: { '2027-02-10': { a: 100, c: 0 } } }, as(51));
  const only = () => sent.filter(m => m.chat_id === 50 || m.chat_id === 51).map(m => m.chat_id);
  t.mock.method(Date, 'now', () => Date.parse('2027-02-10T21:05:00+03:00'));
  t.mock.method(console, 'error', () => {});
  globalThis.__fail = true; await run(); assert.deepEqual(only(), []); globalThis.__fail = false;
  await run(); await run(); assert.deepEqual(only(), [50]);
});
test('/start: гифка с кнопкой, а если не ушла, то текст; описание влезает в лимит', async () => {
  const fs = require('node:fs'), root = require('node:path').join(__dirname, '../tgcloud/');
  const load = f => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(root + f, 'utf8').replace(/import \{ APP_URL \}.*\n/, "const APP_URL = 'https://x/';\n").replace(/import \{ logEvent \}.*\n/, 'const logEvent = async () => {};\n').replace(/import \{ claimOwner \}.*\n/, 'const claimOwner = async () => true;\n')));
  const api = globalThis.__sdk.api, log = [], old = api.sendMessage; let fail = false;
  Object.assign(api, { sendAnimation: async m => { if (fail) throw new Error('x'); log.push(['gif', m]); }, sendMessage: async m => log.push(['text', m]) });
  for (const k of ['setChatMenuButton', 'setMyCommands', 'setMyDescription', 'setMyShortDescription']) api[k] = async m => log.push([k, m]);
  const say = (await load('handlers/message.js')).default, msg = text => ({ text, chat: { id: 1, type: 'private' }, from: { id: 1 } });
  const err = console.error; console.error = () => {};
  await say(msg('/start')); await say(msg('/help')); assert.match(log.at(-1)[1].animation, /howto\.mp4$/); log.pop(); fail = true; await say(msg('/start')); await say(msg('/admin')); console.error = err; api.sendMessage = old;
  assert.deepEqual(log.map(x => x[0]), ['gif', 'text', 'text']); assert.ok(log[0][1].reply_markup);
  await (await load('tasks/setup.js')).default();
  const get = k => log.find(x => x[0] === k)[1];
  assert.ok(get('setMyDescription').description.length <= 512); assert.ok(get('setMyShortDescription').short_description.length <= 120);
});

test('журнал: сбои без повторов, доставка напоминаний, видит только владелец', async () => {
  const people = await ep('people'), report = await ep('report'), save = await ep('save'), { cleanLog } = await import('../tgcloud/lib/log.js');
  const e = (await people({ id: 50 }, as(9))).events; // после теста напоминаний
  assert.deepEqual(e.map(x => [x.kind, x.ok]), [['ask', 1], ['ask', 0]]);
  assert.match((await people({ id: 666 }, as(9))).events[0].text, /заблокировали/);
  for (let i = 0; i < 3; i++) await assert.rejects(save({ days: [] }, as(70, 'Вася')));
  await report({ kind: 'net', text: 'x'.repeat(999) }, as(70)); await assert.rejects(report({ kind: 'hack', text: '1' }, as(70)));
  const log = (await people({ log: true }, as(9))).log.filter(x => x.id === 70);
  assert.deepEqual(log.map(x => x.kind), ['net', 'save']); assert.equal(log[0].text.length, 300);
  await assert.rejects(people({ log: true }, as(70)), /владельца/);
  sql.exec('UPDATE events SET at = 1'); await cleanLog(); assert.equal((await people({ log: true }, as(9))).log.length, 0);
});

test('входы: повтор за 10 минут не считается, в сбои не попадают', async () => {
  const load = await ep('load'), people = await ep('people');
  await load({}, as(80, 'Петя')); await load({}, as(80, 'Петя')); store.delete('visit:80'); await load({}, as(80, 'Петя'));
  const all = (await people({ visits: true }, as(9))).visits.filter(v => v.id === 80), one = await people({ id: 80 }, as(9));
  assert.equal(all.length, 2); assert.equal(all[0].name, 'Петя'); assert.equal(one.visits.length, 2); assert.ok(one.seen); assert.deepEqual(one.events, []);
  assert.equal((await people({ log: true }, as(9))).log.filter(v => v.id === 80).length, 0);
  await assert.rejects(people({ visits: true }, as(80)), /владельца/);
});
