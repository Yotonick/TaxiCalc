import { touch, read, isOwner } from '../lib/store.js';

// Мини-апп открыли: отдать человеку его записи
export default async function (input, ctx) {
  const user = ctx.initData.user;
  const state = await read(user.id);
  await touch(user);
  return { state, owner: await isOwner(user.id) };
}
