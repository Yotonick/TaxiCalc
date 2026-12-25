import { api } from 'sdk';
import { APP_URL } from '../lib/app.js';
import { logEvent } from '../lib/log.js';
import { claimOwner } from '../lib/store.js';

// media/*.mp4 без звука Telegram показывает как GIF и не меняет их размер
export default async function (message) {
  if (message.chat.type !== 'private') return;
  const open = APP_URL ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть TaxiCalc', web_app: { url: APP_URL } }]] } } : {};
  const cmd = (message.text ?? '').split(/[\s@]/)[0];
  const gif = { '/start': 'welcome', '/help': 'howto' }[cmd];
  const text = cmd === '/admin'
    ? await claimOwner(message.from.id)
      ? 'Ты владелец. В приложении открой Настройки → Люди и записи.'
      : 'У этого бота уже есть владелец.'
    : cmd === '/help'
    ? '1. Впиши заработок за день.\n2. Увидишь налоги и сколько осталось чистыми.\n3. Бот напомнит, когда платить. Оплаченное отмечай в приложении.\n\nГород, скидки, комиссию и время напоминаний можно поменять в Настройках.'
    : 'Впиши заработок за день, и я покажу, сколько отложить на налоги и сколько осталось чистыми.';
  if (gif && APP_URL) try {
    await api.sendAnimation({ chat_id: message.chat.id, animation: APP_URL + `media/${gif}.mp4`, caption: text, ...open });
    return;
  } catch (e) { await logEvent(message.from.id, 'gif', false, e.message); } // гифка не ушла, отправим просто текст
  await api.sendMessage({ chat_id: message.chat.id, text, ...open });
}
