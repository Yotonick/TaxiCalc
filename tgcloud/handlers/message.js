import { api } from 'sdk';
import { APP_URL } from '../lib/app.js';
import { claimOwner } from '../lib/store.js';

export default async function (message) {
  if (message.chat.type !== 'private') return;
  const open = APP_URL ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть TaxiCalc', web_app: { url: APP_URL } }]] } } : {};
  const cmd = (message.text ?? '').split(/[\s@]/)[0];
  const text = cmd === '/admin'
    ? await claimOwner(message.from.id)
      ? 'Ты владелец. В приложении открой Настройки → Люди и записи.'
      : 'У этого бота уже есть владелец.'
    : 'Впиши заработок за день, и я покажу, сколько отложить на налоги и сколько осталось чистыми.';
  if (cmd === '/start' && APP_URL) try {
    await api.sendAnimation({ chat_id: message.chat.id, animation: APP_URL + 'media/welcome.gif', caption: text, ...open });
    return;
  } catch (e) { console.error('welcome', e.message); } // гифка не ушла, отправим просто текст
  await api.sendMessage({ chat_id: message.chat.id, text, ...open });
}
