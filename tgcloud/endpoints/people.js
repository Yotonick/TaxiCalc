import { EndpointError } from 'sdk';
import { isOwner, people, readShared } from '../lib/store.js';

// Кабинет владельца: список людей или записи одного, если он разрешил
export default async function (input, ctx) {
  if (!await isOwner(ctx.initData.user.id)) throw new EndpointError('Только для владельца', { code: 'FORBIDDEN' });
  if (input.id === undefined) return { people: await people() };
  const one = Number.isSafeInteger(input.id) ? await readShared(input.id) : null;
  if (!one) throw new EndpointError('Этот человек не открыл доступ к записям', { code: 'NOT_SHARED' });
  return one;
}
