import { db, kv } from 'sdk';

const DAY = 86400, KEEP = 30 * DAY;
const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36); };

// Запись в журнал никогда не ломает то, что её вызвало. Одинаковый сбой пишем раз в час.
export async function logEvent(id, kind, ok, text) {
  try {
    const t = String(text).slice(0, 300);
    if (!ok && !await kv.add(`log:${id}:${kind}:${hash(t)}`, 1, { ttl: 3600 })) return;
    await db.run('INSERT INTO events (at, tg_id, kind, ok, text) VALUES (:at, :id, :kind, :ok, :text)',
      { ':at': Math.floor(Date.now() / 1000), ':id': id, ':kind': kind, ':ok': ok ? 1 : 0, ':text': t });
  } catch (e) { console.error('log', e.message); }
}
export const cleanLog = () => db.run('DELETE FROM events WHERE at < :t', { ':t': Math.floor(Date.now() / 1000) - KEEP });

// Обёртка для endpoints: сбой попадает в журнал и уходит дальше как обычно
export const guard = (kind, fn) => async (input, ctx) => {
  try { return await fn(input, ctx); } catch (e) { await logEvent(ctx.initData.user.id, kind, false, e.message); throw e; }
};

// Вход. Если закрыл и сразу открыл снова (в течение 10 минут), это один вход.
export async function logVisit(id) {
  try {
    await db.run('UPDATE users SET seen_at = :t WHERE tg_id = :id', { ':t': Math.floor(Date.now() / 1000), ':id': id });
    if (await kv.add(`visit:${id}`, 1, { ttl: 600 })) await logEvent(id, 'visit', true, 'Вход');
  } catch (e) { console.error('visit', e.message); }
}
export const personVisits = async id => (await db.all("SELECT at FROM events WHERE tg_id = :id AND kind = 'visit' ORDER BY id DESC LIMIT 100", { ':id': id })).map(e => e.at);
export const visits = () => db.all(`SELECT e.at, e.tg_id AS id, u.name FROM events e LEFT JOIN users u ON u.tg_id = e.tg_id
  WHERE e.kind = 'visit' ORDER BY e.id DESC LIMIT 200`, {});
export const personEvents = id => db.all("SELECT at, kind, ok, text FROM events WHERE tg_id = :id AND kind <> 'visit' ORDER BY id DESC LIMIT 30", { ':id': id });
export const failures = () => db.all(`SELECT e.at, e.kind, e.text, e.tg_id AS id, u.name FROM events e LEFT JOIN users u ON u.tg_id = e.tg_id
  WHERE e.ok = 0 ORDER BY e.id DESC LIMIT 100`, {});
