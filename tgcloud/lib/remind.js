// Когда и о чём напоминать. Чистые функции, время по Минску (UTC+3 круглый год).
import C from './calc.js';

const MIN = 60000, DAY = 1440, WINDOW = 120; // если запуск пропущен, досылаем в течение 2 часов
const PAY_AT = 10 * 60, NIGHT = 5 * 60;
export const DEFAULTS = { ...C.DEFAULTS, rem: true, remAt: '21:00', remPay: true };

const local = ms => new Date(ms + 180 * MIN).toISOString();
const slot = (ms, at) => { // если сейчас время напоминания, вернуть дату, к которой оно относится
  const t = local(ms), now = +t.slice(11, 13) * 60 + +t.slice(14, 16), late = (now - at + DAY) % DAY;
  return late < WINDOW ? local(ms - late * MIN).slice(0, 10) : null;
};
const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY * MIN).toISOString().slice(0, 10);
const daysTo = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / (DAY * MIN));

// За какой рабочий день спросить заработок. До 5 утра это ещё вчерашняя смена.
export function askDay(set, ms) {
  if (!set.rem) return null;
  const at = +set.remAt.slice(0, 2) * 60 + +set.remAt.slice(3), d = slot(ms, at);
  const day = d && (at < NIGHT ? shift(d, -1) : d);
  return day && (!set.start || day >= set.start) ? day : null;
}
export const payDay = (set, ms) => set.remPay ? slot(ms, PAY_AT) : null;

// Неоплаченное, о котором пора сказать: за 3 дня и за день, про ФСЗН ещё за 30 и 7
export function duePayments(set, state, today) {
  return C.payments(set, state.e, today).filter(p => {
    if (!p.due || state.paid[p.k]) return false;
    const n = daysTo(today, p.due);
    return n === 3 || n === 1 || (p.k.startsWith('fszn') && (n === 30 || n === 7));
  }).map(p => ({ ...p, left: daysTo(today, p.due) }));
}

const MG = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const human = d => +d.slice(8) + ' ' + MG[+d.slice(5, 7) - 1];
const money = k => Math.floor(k / 100).toString().replace(/\B(?=(\d{3})+$)/g, ' ') + (k % 100 ? ',' + String(k % 100).padStart(2, '0') : '') + ' руб.';
export const askText = day => `Сколько заработал ${human(day)}? Впиши, и увидишь, сколько отложить на налоги.`;
export const payText = list => 'Скоро срок:\n\n' + list.map(p => `${p.name}${p.sum == null ? '' : ': ' + money(p.sum)}\n${p.left === 1 ? 'Завтра' : 'До'}${p.left === 1 ? ', ' : ' '}${human(p.due)}`).join('\n\n') + '\n\nКогда сделаешь, отметь в приложении, и я перестану напоминать.';
