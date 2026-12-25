import { api } from 'sdk';
import { APP_URL } from '../lib/app.js';

// Запускается после каждой заливки: кнопка меню, команды и описание бота
export default async function () {
  if (!APP_URL) throw new Error('APP_URL пустой');
  await api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'TaxiCalc', web_app: { url: APP_URL } } });
  // Большой текст в пустом чате (до 512 знаков) и короткий в профиле (до 120)
  await api.setMyDescription({ description: 'Сколько из дневной выручки такси твои деньги, а сколько налоги?\n\nВпиши заработок за день, и бот покажет:\n• сколько отложить на единый налог и ФСЗН\n• сколько осталось чистыми\n• что и до какого числа заплатить\n\nНапомню вписать день и не пропустить срок. Для ИП на едином налоге в Беларуси.' });
  await api.setMyShortDescription({ short_description: 'Вписал заработок за день, увидел налоги и сколько осталось чистыми. Для ИП в такси, Беларусь.' });
  await api.setMyCommands({ commands: [{ command: 'start', description: 'Открыть TaxiCalc' }, { command: 'help', description: 'Как пользоваться' }] });
}
