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
  await db.run(`INSERT INTO users (tg_id, name, username, ready, share, created_at, updated_at)
    VALUES (:id, :name, :username, 0, 0, :t, :t)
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
  if (ops.profile) await db.run('UPDATE users SET settings = :s, ready = :r, share = :h WHERE tg_id = :id',
    { ':id': id, ':s': JSON.stringify(ops.profile.set), ':r': ops.profile.ready ? 1 : 0, ':h': ops.profile.set.share === true ? 1 : 0 });
  await db.run('UPDATE users SET updated_at = :t WHERE tg_id = :id', { ':id': id, ':t': now() });
}

// Владелец: тот, кто первым написал боту /admin
export const isOwner = async id => (await kv.get('owner', { consistent: true })) === id;
export async function claimOwner(id) { return (await kv.add('owner', id)) || isOwner(id); }

export async function people() {
  const rows = await db.all(`SELECT u.tg_id AS id, u.name, u.username, u.share, u.updated_at AS updated,
    CASE WHEN u.share = 1 THEN (SELECT count(*) FROM days d WHERE d.tg_id = u.tg_id) END AS days
    FROM users u ORDER BY u.updated_at DESC LIMIT 200`, {});
  return rows.map(r => ({ ...r, share: !!r.share }));
}
export async function readShared(id) {
  const u = await db.get('SELECT name FROM users WHERE tg_id = :id AND share = 1', { ':id': id });
  return u ? { name: u.name, state: await read(id) } : null;
}
