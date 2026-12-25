import { EndpointError } from 'sdk';
import { isOwner, people, readPerson } from '../lib/store.js';

// Кабинет владельца: список людей или записи одного
export default async function (input, ctx) {
  if (!await isOwner(ctx.initData.user.id)) throw new EndpointError('Только для владельца', { code: 'FORBIDDEN' });
  if (input.id === undefined) return { people: await people() };
  const one = Number.isSafeInteger(input.id) ? await readPerson(input.id) : null;
  if (!one) throw new EndpointError('Такого человека нет', { code: 'NOT_FOUND' });
  return one;
}
