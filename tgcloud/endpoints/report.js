import { EndpointError } from 'sdk';
import { logEvent } from '../lib/log.js';

// Приложение сообщает о своём сбое: app (ошибка в коде) или net (не было связи)
export default async function (input, ctx) {
  if (!['app', 'net'].includes(input.kind) || typeof input.text !== 'string' || !input.text) throw new EndpointError('Неверный отчёт', { code: 'BAD_DATA' });
  await logEvent(ctx.initData.user.id, input.kind, false, input.text);
  return { ok: true };
}
