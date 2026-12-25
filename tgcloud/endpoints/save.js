import { EndpointError } from 'sdk';
import { checkOps } from '../lib/check.js';
import { touch, write } from '../lib/store.js';
import { guard } from '../lib/log.js';

// Сохранить изменения: { days: { дата: {a, c} | null }, paid: { платёж: true | null }, profile? }
export default guard('save', async (input, ctx) => {
  const ops = checkOps(input);
  if (!ops) throw new EndpointError('Данные не прошли проверку', { code: 'BAD_DATA' });
  await touch(ctx.initData.user);
  await write(ctx.initData.user.id, ops);
  return { ok: true };
});
