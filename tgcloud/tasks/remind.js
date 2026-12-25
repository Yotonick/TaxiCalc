import { api, kv } from 'sdk';
import { APP_URL } from '../lib/app.js';
import { readyUsers, hasDay, read } from '../lib/store.js';
import { DEFAULTS, askDay, payDay, duePayments, askText, payText } from '../lib/remind.js';

const button = (text, url) => APP_URL ? { reply_markup: { inline_keyboard: [[{ text, web_app: { url } }]] } } : {};

// Отправить один раз. Ключ в kv не даёт повторить, даже если задача запустится дважды.
async function once(key, message) {
  if (!await kv.add(key, 1, { ttl: 172800 })) return;
  try { await api.sendMessage(message); }
  catch (e) {
    if (e.code === 403 || e.code === 400) return; // бот заблокирован или чата нет
    await kv.delete(key); throw e; // попробуем через 10 минут
  }
}

// Запускается по расписанию каждые 10 минут (tgcloud.jsonc)
export default async function () {
  const now = Date.now();
  for (let after = 0, list; (list = await readyUsers(after)).length; after = list.at(-1).id) for (const u of list) {
    try {
      const set = { ...DEFAULTS, ...JSON.parse(u.settings || '{}') }, ask = askDay(set, now), pay = payDay(set, now);
      if (ask && !await hasDay(u.id, ask)) await once(`ask:${u.id}:${ask}`, { chat_id: u.id, text: askText(ask), ...button('Вписать заработок', APP_URL + '?d=' + ask) });
      if (pay) {
        const due = duePayments(set, await read(u.id), pay);
        if (due.length) await once(`pay:${u.id}:${pay}`, { chat_id: u.id, text: payText(due), ...button('Открыть платежи', APP_URL + '?v=pay') });
      }
    } catch (e) { console.error('remind', u.id, e.message); } // сбой у одного не мешает остальным
  }
}
