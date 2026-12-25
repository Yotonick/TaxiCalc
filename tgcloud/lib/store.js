// Все запросы к базе. Номер человека всегда берётся из проверенных Telegram данных, а не из запроса.
import { db, kv } from 'sdk';

const now = () => Math.floor(Date.now() / 1000);
const list = (values, p) => { // (:x0), (:x1)... и параметры к ним
  const params = {};
  const names = values.map((v, i) => { params[`:${p}${i}`] = v; return `:${p}${i}`; });
  return { names, params };
};

export async function touch(user) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').slice(0, 128) || 'Без имени';
  await db.run(`INSERT INTO users (tg_id, name, username, ready, created_at, updated_at)
    VALUES (:id, :name, :username, 0, :t, :t)
    ON CONFLICT (tg_id) DO UPDATE SET name = excluded.name, username = excluded.username`,
    { ':id': user.id, ':name': name, ':username': user.username ?? null, ':t': now() });
}

export async function read(id) {
  const u = await db.get('SELECT settings, ready FROM users WHERE tg_id = :id', { ':id': id });
  if (!u) return null;
  const days = await db.all('SELECT date, earned, commission FROM days WHERE tg_id = :id ORDER BY date', { ':id': id });
  const paid = await db.all('SELECT item FROM paid WHERE tg_id = :id', { ':id': id });
  return {
    set: u.settings ? JSON.parse(u.settings) : null, ready: !!u.ready,
    e: Object.fromEntries(days.map(d => [d.date, { a: d.earned, c: d.commission }])),
    paid: Object.fromEntries(paid.map(p => [p.item, true])),
  };
}

export async function write(id, ops) {
  if (ops.put.length) {
    const params = { ':id': id };
    const rows = ops.put.map(([d, a, c], i) => { params[`:d${i}`] = d; params[`:a${i}`] = a; params[`:c${i}`] = c; return `(:id, :d${i}, :a${i}, :c${i})`; });
    await db.run(`INSERT INTO days (tg_id, date, earned, commission) VALUES ${rows.join(', ')}
      ON CONFLICT (tg_id, date) DO UPDATE SET earned = excluded.earned, commission = excluded.commission`, params);
  }
  if (ops.del.length) { const l = list(ops.del, 'd'); await db.run(`DELETE FROM days WHERE tg_id = :id AND date IN (${l.names.join(', ')})`, { ':id': id, ...l.params }); }
  if (ops.mark.length) { const l = list(ops.mark, 'k'); await db.run(`INSERT INTO paid (tg_id, item) VALUES ${l.names.map(n => `(:id, ${n})`).join(', ')} ON CONFLICT (tg_id, item) DO NOTHING`, { ':id': id, ...l.params }); }
  if (ops.unmark.length) { const l = list(ops.unmark, 'k'); await db.run(`DELETE FROM paid WHERE tg_id = :id AND item IN (${l.names.join(', ')})`, { ':id': id, ...l.params }); }
  if (ops.profile) await db.run('UPDATE users SET settings = :s, ready = :r WHERE tg_id = :id',
    { ':id': id, ':s': JSON.stringify(ops.profile.set), ':r': ops.profile.ready ? 1 : 0 });
  await db.run('UPDATE users SET updated_at = :t WHERE tg_id = :id', { ':id': id, ':t': now() });
}

// Для напоминаний
export const readyUsers = after => db.all('SELECT tg_id AS id, settings FROM users WHERE ready = 1 AND tg_id > :a ORDER BY tg_id LIMIT 200', { ':a': after });
export const hasDay = async (id, date) => !!await db.get('SELECT 1 AS x FROM days WHERE tg_id = :id AND date = :d', { ':id': id, ':d': date });

// Владелец: тот, кто первым написал боту /admin
export const isOwner = async id => (await kv.get('owner', { consistent: true })) === id;
export async function claimOwner(id) { return (await kv.add('owner', id)) || isOwner(id); }

export async function people() {
  return db.all(`SELECT u.tg_id AS id, u.name, u.username, u.updated_at AS updated, u.seen_at AS seen,
    (SELECT count(*) FROM days d WHERE d.tg_id = u.tg_id) AS days,
    (SELECT count(*) FROM events e WHERE e.tg_id = u.tg_id AND e.ok = 0 AND e.at > :week) AS fails
    FROM users u ORDER BY coalesce(u.seen_at, u.updated_at) DESC LIMIT 200`, { ':week': now() - 604800 });
}
export async function readPerson(id) {
  const u = await db.get('SELECT name, username, created_at AS created, updated_at AS updated, seen_at AS seen FROM users WHERE tg_id = :id', { ':id': id });
  return u ? { ...u, state: await read(id) } : null;
}
