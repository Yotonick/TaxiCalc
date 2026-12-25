import { api } from 'sdk';
import { APP_URL } from '../lib/app.js';

// Запускается после каждой заливки: кнопка меню и команды бота
export default async function () {
  if (!APP_URL) throw new Error('APP_URL пустой');
  await api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'TaxiCalc', web_app: { url: APP_URL } } });
  await api.setMyCommands({ commands: [{ command: 'start', description: 'Открыть TaxiCalc' }] });
}
