import { table, integer, text, boolean, json, primaryKey } from 'sdk/db';

// Люди. settings — настройки расчёта, share — разрешил ли человек владельцу смотреть записи.
export const users = table('users', {
  tgId: integer('tg_id').primaryKey(),
  name: text('name').notNull(),
  username: text('username'),
  settings: json('settings'),
  ready: boolean('ready').default(false),
  share: boolean('share').default(false),
  createdAt: integer('created_at').notNull(),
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
