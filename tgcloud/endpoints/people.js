import { EndpointError } from 'sdk';
import { personEvents, personVisits, visits, failures } from '../lib/log.js';
import { isOwner, people, readPerson } from '../lib/store.js';

// Кабинет владельца: список людей, входы, журнал сбоев или всё об одном человеке
export default async function (input, ctx) {
  if (!await isOwner(ctx.initData.user.id)) throw new EndpointError('Только для владельца', { code: 'FORBIDDEN' });
  if (input.visits) return { visits: await visits() };
  if (input.log) return { log: await failures() };
  if (input.id === undefined) return { people: await people() };
  const one = Number.isSafeInteger(input.id) ? await readPerson(input.id) : null;
  if (!one) throw new EndpointError('Такого человека нет', { code: 'NOT_FOUND' });
  return { ...one, events: await personEvents(input.id), visits: await personVisits(input.id) };
}
