import { table, integer, text, boolean, json, primaryKey, index } from 'sdk/db';

// Люди. settings — настройки расчёта.
export const users = table('users', {
  tgId: integer('tg_id').primaryKey(),
  name: text('name').notNull(),
  username: text('username'),
  settings: json('settings'),
  ready: boolean('ready').default(false),
  createdAt: integer('created_at').notNull(),
  seenAt: integer('seen_at'), // последний вход
  updatedAt: integer('updated_at').notNull(),
});

// Рабочие дни. Суммы в копейках, налоги не храним: их считает calc.js.
export const days = table('days', {
  tgId: integer('tg_id').notNull(),
  date: text('date').notNull(),
  earned: integer('earned').notNull(),
  commission: integer('commission').notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.tgId, t.date] }) }));

// Отмеченные платежи: tax-2027-01, fszn-2026, decl-2027-01, emp-2027-01
export const paid = table('paid', {
  tgId: integer('tg_id').notNull(),
  item: text('item').notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.tgId, t.item] }) }));

// Журнал: входы и дошедшие напоминания (ok = true), сбои (ok = false). Хранится 30 дней.
export const events = table('events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  at: integer('at').notNull(),
  tgId: integer('tg_id'),
  kind: text('kind').notNull(),
  ok: boolean('ok').notNull(),
  text: text('text').notNull(),
}, (t) => ({ atIdx: index('idx_events_at').on(t.at), whoIdx: index('idx_events_who').on(t.tgId, t.at) }));
