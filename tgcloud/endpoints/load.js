import { touch, read, isOwner } from '../lib/store.js';
import { guard, logVisit } from '../lib/log.js';

// Мини-апп открыли: отдать человеку его записи
export default guard('load', async (input, ctx) => {
  const user = ctx.initData.user;
  const state = await read(user.id);
  await touch(user);
  await logVisit(user.id);
  return { state, owner: await isOwner(user.id) };
});
