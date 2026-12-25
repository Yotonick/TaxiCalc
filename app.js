{
const $ = i => document.getElementById(i), C = Calc, TG_HOST = /(^|\.)tgcloud\.ai$/.test(location.hostname);
let KEY = 'taxicalc-v1', tg = null, owner = false; // tg: мы внутри Telegram и записи лежат в базе бота
const MN = C.MONTHS;
const MG = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const WD = ['пн','вт','ср','чт','пт','сб','вс'];
const NAME = { tax: 'Единый налог', fszn: 'ФСЗН за себя', emp: 'Налоги за работника', extra: 'Доплата 6%' };
const fresh = () => ({ set: { ...C.DEFAULTS, com: null, other: false, rem: true, remAt: '21:00', remPay: true }, e: {}, paid: {}, ready: false });

/* ---------- данные ---------- */
const isDate = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
const pos = v => typeof v === 'number' && isFinite(v) && v >= 0;
function clean(r) { // проверка сохранённого и загруженной копии
  const s = fresh(); if (!r || typeof r !== 'object' || !r.e || typeof r.e !== 'object') throw 0;
  for (const d in r.e) { const v = r.e[d]; if (!isDate(d) || !Number.isInteger(v?.a) || !Number.isInteger(v?.c) || v.a < 0 || v.c < 0) throw 0; s.e[d] = { a: v.a, c: v.c }; }
  const q = r.set || {}, t = s.set;
  if ([0, 1, 2].includes(q.city)) t.city = q.city;
  if (Number.isInteger(q.days) && q.days > 0 && q.days < 32) t.days = q.days;
  for (const k of ['start', 'empFrom']) if (isDate(q[k])) t[k] = q[k];
  for (const k of ['first', 'benefit', 'fsznOn', 'emp', 'other', 'rem', 'remPay']) if (typeof q[k] === 'boolean') t[k] = q[k];
  for (const k of ['tax', 'fszn', 'wage', 'bgs', 'com']) if (pos(q[k])) t[k] = q[k];
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(q.remAt)) t.remAt = q.remAt;
  for (const k in r.paid || {}) if (/^(tax|fszn|emp|decl)-\d{4}(-\d\d)?$/.test(k) && r.paid[k]) s.paid[k] = true;
  s.ready = !!r.ready; return s;
}
let S = fresh(), blocked = false;
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { blocked = true; } };
function readLocal() {
  try { const r = localStorage.getItem(KEY); if (r) S = clean(JSON.parse(r)); } catch { try { localStorage.setItem(KEY + '-broken', localStorage.getItem(KEY)); } catch { blocked = true; } }
}
const store = () => { put(KEY, S); if (tg) push(); };

/* ---------- база в Telegram ---------- */
// В телефоне лежит копия, чтобы работать без связи. base: то, что уже точно есть в базе.
let base = fresh(), loaded = false, sending = false, state = 'wait', retry;
const call = (name, input) => new Promise((ok, no) => {
  const t = setTimeout(() => no({ type: 'TIMEOUT' }), 20000);
  try { tg.Serverless.call(name, input, (err, r) => { clearTimeout(t); err ? no(err) : ok(r); }); } catch (e) { clearTimeout(t); no(e); }
});
// Сбои уходят в журнал, когда связь есть
let lost = null, reports = 0;
const report = (kind, text) => { if (tg && reports++ < 10) call('report', { kind, text: text.slice(0, 300) }).catch(() => {}); };
addEventListener('error', e => report('app', `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
addEventListener('unhandledrejection', e => report('app', String(e.reason?.message || e.reason)));
function status(s, err) {
  if (s === 'off') { lost ??= { from: Date.now(), n: 0, type: err?.type || err?.message || 'неизвестно' }; lost.n++; }
  if (s === 'ok' && lost) { const l = lost; lost = null; if (l.type !== 'ENDPOINT_ERROR') report('net', `Связи не было ${Math.max(1, Math.round((Date.now() - l.from) / 60000))} мин, попыток: ${l.n}, причина: ${l.type}`); }
  state = s; const el = $('net-off'); el.hidden = s !== 'off';
  if (s === 'off') { el.textContent = err?.type === 'UNAUTHORIZED' ? 'Закрой приложение и открой заново из бота' : err?.type === 'ENDPOINT_ERROR' ? 'База не приняла запись. Сообщи создателю бота' : 'Нет связи. Записи сохранятся, когда она появится'; clearTimeout(retry); retry = setTimeout(sync, 15000); }
  if (view() === 'set') where();
}
async function push() {
  if (!loaded || sending) return; sending = true;
  try { for (let ops; ops = Sync.diff(S, base, 90);) { status('wait'); const sent = JSON.parse(JSON.stringify(ops)); await call('save', sent); base = Sync.apply(base, sent); put(KEY + '-base', base); } status('ok'); }
  catch (e) { status('off', e); }
  sending = false;
}
async function pull() {
  if (sending) return; sending = true;
  try {
    const r = await call('load', {}), mine = Sync.diff(S, base);
    owner = r.owner;
    if (r.state) { base = clean({ ...r.state, set: r.state.set || {} }); S = Sync.apply(base, mine); } else base = fresh(); // человека в базе нет: отправим всё, что есть в телефоне
    put(KEY, S); put(KEY + '-base', base); loaded = true;
    if (!(draft().a && !S.e[day])) openDay(day);
    route(); if (!S.ready && !$('wiz').open) wizard(); else if (S.ready) allow();
  } catch (e) { status('off', e); }
  sending = false; if (loaded) push();
}
// Без разрешения бот не может писать первым. Спрашивает сам Telegram, один раз.
function allow(again) {
  if (!tg || tg.initDataUnsafe.user.allows_write_to_pm || !(S.set.rem || S.set.remPay)) return;
  try { if (!again && localStorage.getItem(KEY + '-asked')) return; localStorage.setItem(KEY + '-asked', '1'); } catch {}
  try { tg.requestWriteAccess(ok => { if (ok) tg.initDataUnsafe.user.allows_write_to_pm = true; }); } catch {}
}
const sync = () => loaded ? push() : pull();
addEventListener('online', () => { if (tg) sync(); });
async function telegram() { // подключить Telegram, если страницу открыл бот
  if (!TG_HOST) return;
  await new Promise(done => { const s = document.createElement('script'); s.src = 'https://telegram.org/js/telegram-web-app.js'; s.onload = s.onerror = done; setTimeout(done, 8000); document.head.append(s); });
  const w = window.Telegram?.WebApp, id = w?.initDataUnsafe?.user?.id;
  if (!w?.initData || !id || !w.Serverless) return;
  tg = w; KEY += ':' + id;
  const theme = () => { document.documentElement.dataset.theme = tg.colorScheme; };
  theme(); tg.onEvent('themeChanged', theme); tg.ready(); tg.expand();
}

/* ---------- мелочи ---------- */
const num = v => { const s = String(v).replace(/\s/g, '').replace(',', '.'); return /^(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : null; };
const fmt = k => (k / 100).toLocaleString('ru-RU', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 }).replace('-', '−');
const dec = v => v == null ? '' : String(v).replace('.', ',');
const iso = d => d.getFullYear() + '-' + C.p2(d.getMonth() + 1) + '-' + C.p2(d.getDate());
const dt = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8));
const today = () => iso(new Date());
const shift = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
const mi = ym => +ym.slice(5, 7) - 1;
const human = s => +s.slice(8) + ' ' + MG[mi(s)];
const plural = (n, a, b, c) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c);
let tt;
function toast(text, act, fn) {
  $('toast').textContent = text;
  if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { $('toast').classList.remove('on'); fn(); }; $('toast').append(b); }
  $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), act ? 6000 : 3000);
}

/* ---------- вкладки ---------- */
let day = today(), ym = day.slice(0, 7), seen = day;
const VIEWS = { day: drawDay, month: drawMonth, pay: drawPay, set: drawSet, people: drawPeople };
const view = () => VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'day';
function route() {
  const v = view();
  document.body.dataset.v = v;
  document.querySelectorAll('[data-view]').forEach(x => x.hidden = x.dataset.view !== v);
  document.querySelectorAll('#tabs a').forEach(a => a.hash === '#' + (v === 'people' ? 'set' : v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  VIEWS[v]();
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

/* ---------- день ---------- */
const mode = () => document.querySelector('[name=cm]:checked').value;
const setMode = m => { document.querySelector(`[name=cm][value=${m}]`).checked = true; $('cbox').hidden = m === 'none'; $('cunit').textContent = m === 'p' ? '%' : 'руб.'; };
function draft() {
  const a = Math.round((num($('amount').value) || 0) * 100), c = num($('com').value) || 0, m = mode();
  return { a, c: Math.min(a, m === 'p' ? Math.round(a * c / 100) : m === 'r' ? Math.round(c * 100) : 0) };
}
function openDay(d) {
  day = d; const e = S.e[d], s = S.set;
  $('amount').value = e ? fmt(e.a) : '';
  const usual = e && e.c && s.com && e.c === Math.round(e.a * s.com / 100); // обычный процент показываем процентом
  if (e && !usual) { setMode(e.c ? 'r' : 'none'); $('com').value = e.c ? fmt(e.c) : ''; }
  else { setMode('p'); $('com').value = dec(s.com); }
}
function drawDay() {
  const t = today(), mon = shift(day, -((dt(day).getDay() + 6) % 7));
  $('dtitle').textContent = day === t ? 'Сегодня, ' + human(day) : human(day) + (day.slice(0, 4) === t.slice(0, 4) ? '' : ' ' + day.slice(0, 4));
  $('week').innerHTML = WD.map((w, i) => { const d = shift(mon, i); return `<button data-d="${d}" aria-pressed="${d === day}" aria-label="${human(d)}${S.e[d] ? ', записано' : ''}" ${S.e[d] ? 'data-e' : ''} class="${d === t ? 't' : ''}">${w}<b>${+d.slice(8)}</b></button>`; }).join('');
  live();
}
function live() {
  const v = draft(), m = C.month(S.set, { ...S.e, [day]: v }, day.slice(0, 7)), o = m.days[day], off = S.set.tax == null ? C.discount(S.set, day.slice(0, 7)) : 0;
  const per = k => o[k] === 0 ? 'за этот месяц уже собрано' : `${fmt(m.need[k])} в месяц на ${plural(m.n, 'день', 'дня', 'дней')}`;
  const L = [];
  if (v.c) L.push(['Комиссия Яндекса', v.c, '']);
  L.push([NAME.tax, o.tax, per('tax') + (off ? `, скидка ${off}% учтена` : '')]);
  if (m.need.fszn) L.push([NAME.fszn, o.fszn, per('fszn')]);
  if (m.need.emp) L.push([NAME.emp, o.emp, per('emp')]);
  if (o.extra) L.push([NAME.extra, o.extra, 'выручка за квартал выше порога ' + fmt(m.limit)]);
  $('lines').innerHTML = L.map(x => `<div class="ln"><span>${x[0]}</span><b>${x[1] ? '−' : ''}${fmt(x[1])}</b>${x[2] ? `<small>${x[2]}</small>` : ''}</div>`).join('');
  $('net').textContent = v.a ? fmt(o.net) : '0';
  $('note').textContent = !v.a ? 'Впиши заработок, и здесь появится, сколько осталось тебе.' : o.net < 0 ? 'Заработка не хватило на дневную долю налогов.' : !(o.sum) ? 'Налоги за месяц собраны. Сегодня всё твоё.' : `На налоги отложи ${fmt(o.sum)} руб.`;
  const old = S.e[day], same = old && old.a === v.a && old.c === v.c;
  $('save').disabled = !v.a || !!same; $('save').textContent = same ? 'Сохранено' : old ? 'Сохранить изменения' : 'Сохранить день';
  $('del').hidden = !old;
}
$('week').onclick = e => { const b = e.target.closest('[data-d]'); if (b) { openDay(b.dataset.d); drawDay(); document.querySelector(`#week [data-d="${day}"]`).focus({ preventScroll: true }); } };
$('wprev').onclick = () => { openDay(shift(day, -7)); drawDay(); };
$('wnext').onclick = () => { openDay(shift(day, 7)); drawDay(); };
$('amount').oninput = $('com').oninput = live;
$('cmode').onchange = () => { const m = mode(); setMode(m); $('com').value = m === 'p' ? dec(S.set.com) : ''; if (m !== 'none') $('com').focus(); live(); };
$('form').onsubmit = e => { e.preventDefault(); $('save').click(); };
$('save').onclick = () => {
  const d = day, v = draft(), old = S.e[d]; if (!v.a) return;
  S.e[d] = v; store(); document.activeElement?.blur(); drawDay();
  toast(blocked ? 'Браузер не даёт сохранить. Выключи приватный режим.' : 'Сохранено', blocked ? '' : 'Отменить', () => { if (old) S.e[d] = old; else delete S.e[d]; store(); openDay(d); route(); });
};
$('del').onclick = () => { const d = day, old = S.e[d]; delete S.e[d]; store(); openDay(d); drawDay(); toast('День удалён', 'Вернуть', () => { S.e[d] = old; store(); openDay(d); route(); }); };

/* ---------- месяц ---------- */
const pot = (name, have, need) => `<div class="pot"><div><span>${name}</span><span>${fmt(have)} из ${fmt(need)}</span></div><div class="track"><i style="width:${need ? Math.min(100, have / need * 100) : 0}%"></i></div></div>`;
function drawMonth() {
  const m = C.month(S.set, S.e, ym), ds = Object.keys(m.days), sum = f => ds.reduce((a, d) => a + f(d), 0), t = today();
  $('mtitle').textContent = MN[mi(ym)] + ' ' + ym.slice(0, 4);
  $('hero').innerHTML = `Чистыми<strong>${fmt(sum(d => m.days[d].net))}</strong><div><span>Заработал <b>${fmt(sum(d => S.e[d].a))}</b></span><span>Налоги <b>${fmt(sum(d => m.days[d].sum))}</b></span>${sum(d => S.e[d].c) ? `<span>Комиссия <b>${fmt(sum(d => S.e[d].c))}</b></span>` : ''}<span>Дней <b>${ds.length}</b></span></div>`;
  let h = WD.map(w => `<span>${w}</span>`).join('') + '<i></i>'.repeat((dt(ym + '-01').getDay() + 6) % 7);
  for (let i = 1; i <= C.monthLen(ym); i++) { const d = ym + '-' + C.p2(i), o = m.days[d]; h += `<button data-d="${d}" class="${o ? 'on' : ''} ${d === t ? 't' : ''}" aria-label="${human(d)}${o ? ', чистыми ' + fmt(o.net) : ''}">${i}<b>${o ? Math.round(o.net / 100).toLocaleString('ru-RU') : ''}</b></button>`; }
  $('cal').innerHTML = h;
  $('pots').innerHTML = ['tax', 'fszn', 'emp'].filter(k => m.need[k]).map(k => pot(NAME[k], m.need[k] - m.left[k], m.need[k])).join('');
  const left = m.left.tax + m.left.fszn + m.left.emp;
  $('mnote').textContent = (left ? `Осталось отложить ${fmt(left)} руб.` : 'Всё собрано, дальше без вычетов.') + (m.revenue > m.limit * .8 ? ` Выручка за квартал ${fmt(m.revenue)} руб., порог ${fmt(m.limit)}. С суммы выше порога платится 6%.` : '') + (ym > C.KNOWN_UNTIL ? ' Ставки на этот год ещё не внесены, считаем по последним известным.' : '');
}
$('cal').onclick = e => { const b = e.target.closest('[data-d]'); if (b) { openDay(b.dataset.d); location.hash = 'day'; } };
$('mprev').onclick = () => { ym = C.addMonth(ym, -1); drawMonth(); }; $('mnext').onclick = () => { ym = C.addMonth(ym, 1); drawMonth(); };

/* ---------- платежи ---------- */
function drawPay() {
  const t = today(), all = C.payments(S.set, S.e, t);
  const card = p => {
    const n = p.due ? Math.round((dt(p.due) - dt(t)) / 864e5) : 0, late = p.due && n < 0 && !S.paid[p.k];
    const when = !p.due ? 'Каждый месяц, точный срок спроси у бухгалтера' : p.first ? `До начала работы (${human(p.due)})` : `До ${human(p.due)} ${p.due.slice(0, 4)}` + (late ? ', срок прошёл' : S.paid[p.k] ? '' : n === 0 ? ', сегодня' : ', ' + (n < 60 ? 'через ' + plural(n, 'день', 'дня', 'дней') : 'время есть'));
    return `<li class="pay"><h2>${p.name}</h2><b>${p.sum == null ? '' : fmt(p.sum) + ' руб.'}</b><p class="${late ? 'late' : ''}">${when}${p.open ? '. Сумма растёт каждый месяц' : ''}</p>${p.have != null && !S.paid[p.k] ? pot('Отложено', p.have, p.sum) : ''}${p.open && !S.paid[p.k] ? '' : `<button class="ghost" data-k="${p.k}">${S.paid[p.k] ? 'Вернуть в список' : p.sum == null ? 'Подал' : 'Оплатил'}</button>`}</li>`;
  };
  const a = all.filter(p => !S.paid[p.k]), d = all.filter(p => S.paid[p.k]);
  $('plist').innerHTML = a.map(card).join(''); $('dlist').innerHTML = d.map(card).join('');
  $('done').hidden = !d.length; $('done').firstElementChild.textContent = 'Уже сделано: ' + d.length;
}
$('v-pay').onclick = e => { const k = e.target.dataset?.k; if (!k) return; const was = S.paid[k]; const flip = v => { if (v) S.paid[k] = true; else delete S.paid[k]; store(); drawPay(); }; flip(!was); if (!was) toast('Отмечено', 'Отменить', () => flip(false)); };

/* ---------- настройки ---------- */
function rate() {
  const m = today().slice(0, 7), use = S.set.start && S.set.start.slice(0, 7) > m ? S.set.start.slice(0, 7) : C.addMonth(m, 1), n = C.monthly(S.set, use), d = C.splitDays(S.set, use);
  return { use, sum: n.tax + n.fszn + n.emp, day: ['tax', 'fszn', 'emp'].reduce((a, k) => a + Math.ceil(n[k] / d), 0), off: S.set.tax == null ? C.discount(S.set, use) : 0 };
}
const drawRate = () => { const r = rate(); $('rate').innerHTML = `<span>В день на налоги</span><b>${fmt(r.day)} руб.</b><small>${MN[mi(r.use)]} ${r.use.slice(0, 4)}: всего ${fmt(r.sum)} руб. за месяц${r.off ? `, скидка ${r.off}%` : ''}</small>`; };
function drawSet() {
  const s = S.set; $('s-city').value = s.city === 2 && s.other ? '2b' : s.city;
  for (const k of ['start', 'empFrom']) $('s-' + k).value = s[k] || '';
  for (const k of ['first', 'benefit', 'fsznOn', 'emp', 'rem', 'remPay']) $('s-' + k).checked = s[k];
  for (const k of ['tax', 'fszn', 'wage', 'bgs', 'com']) $('s-' + k).value = dec(s[k]);
  $('s-days').textContent = s.days; $('empbox').hidden = !s.emp; $('topeople').hidden = !owner; $('rembox').hidden = !tg; $('s-remAt').value = s.remAt; $('rematbox').hidden = !s.rem; where(); drawRate();
}
function where() { $('where').textContent = !tg ? 'Записи хранятся только в этом телефоне.' : state === 'ok' ? 'Всё сохранено в базе бота. Записи откроются на любом твоём устройстве.' : state === 'off' ? 'Часть записей пока только в этом телефоне: нет связи с базой.' : 'Сохраняю в базу бота…'; }
$('v-set').addEventListener('input', e => {
  const k = e.target.id.slice(2), s = S.set, x = e.target; if (!e.target.id.startsWith('s-')) return;
  if (k === 'city') { s.city = parseInt(x.value); s.other = x.value === '2b'; } else if (x.type === 'checkbox') s[k] = x.checked; else if (x.type === 'time') s[k] = x.value || '21:00'; else if (x.type === 'date') s[k] = x.value || null; else s[k] = num(x.value) ?? (k === 'bgs' ? .6 : null);
  if (k === 'com') { if (s.com > 100) s.com = null; if (!draft().a) openDay(day); }
  if (k === 'first' && s.first && !s.start) toast('Укажи дату «Работаю с», от неё считаются 3 месяца');
  if (x.checked && k.startsWith('rem')) allow(true);
  $('empbox').hidden = !s.emp; $('rematbox').hidden = !s.rem; store(); drawRate();
});
$('v-set').addEventListener('click', e => { const n = +e.target.dataset?.st; if (n) { S.set.days = Math.min(31, Math.max(1, S.set.days + n)); store(); $('s-days').textContent = S.set.days; drawRate(); } });
$('exp').onclick = async () => { const t = JSON.stringify(S); try { await navigator.clipboard.writeText(t); toast('Скопировано. Вставь в «Избранное» или заметки'); } catch { $('ibox').hidden = false; $('txt').value = t; $('txt').select(); toast('Скопируй текст из поля'); } };
$('imp').onclick = () => { $('ibox').hidden = false; $('txt').value = ''; $('txt').focus(); };
$('load').onclick = () => { let n; try { n = clean(JSON.parse($('txt').value)); } catch { return toast('Не похоже на копию. Вставь текст целиком'); } const old = S; S = n; store(); openDay(day); drawSet(); $('ibox').hidden = true; toast('Загружено дней: ' + Object.keys(S.e).length, 'Отменить', () => { S = old; store(); openDay(day); route(); }); };
$('again').onclick = () => wizard();

/* ---------- кабинет владельца ---------- */
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const KIND = { save: 'Сохранение', load: 'Загрузка записей', ask: 'Напоминание о заработке', pay: 'Напоминание о платежах', remind: 'Напоминания', gif: 'Гифка от бота', app: 'Ошибка в приложении', net: 'Связь' };
const when = u => { const d = new Date(u * 1000); return human(iso(d)) + ', ' + C.p2(d.getHours()) + ':' + C.p2(d.getMinutes()); };
const segs = (n, cur, L) => `<div class="seg" role="tablist">${L.map(([v, t]) => `<button role="tab" data-${n}="${v}" aria-selected="${v === cur}">${t}</button>`).join('')}</div>`;
const info = L => L.map(([a, b]) => `<div class="f"><span>${a}</span><b>${b}</b></div>`).join('');
const event = (e, name) => `<div class="ev ${e.ok ? '' : 'bad'}"><b>${KIND[e.kind] || esc(e.kind)}</b><span class="dim">${when(e.at)}</span><p>${name ? esc(name) + ': ' : ''}${esc(e.text)}</p></div>`;
// Входы по дням: «25 декабря», под ним время и имя
function byDay(list) {
  const days = new Map(); for (const v of list) { const d = iso(new Date(v.at * 1000)); days.set(d, [...(days.get(d) || []), v]); }
  return [...days].map(([d, L]) => `<h2>${d === today() ? 'Сегодня' : d === shift(today(), -1) ? 'Вчера' : human(d)}</h2>${L.map(v => { const t = new Date(v.at * 1000); return `<div class="f in"><span>${v.name === undefined ? 'Вход' : esc(v.name || 'Без имени')}</span><b>${C.p2(t.getHours())}:${C.p2(t.getMinutes())}</b></div>`; }).join('')}`).join('');
}
let who = null, wym = '', wtab = 'rec', ptab = 'list';
async function drawPeople() {
  if (!owner) { location.replace('#set'); return; }
  if (who) return drawWho();
  const tab = ptab, top = segs('p', tab, [['list', 'Люди'], ['in', 'Входы'], ['log', 'Ошибки']]);
  $('ptitle').textContent = 'Люди и записи'; $('pbody').innerHTML = top + '<p class="dim gap">Загружаю…</p>';
  let h;
  try {
    const r = await call('people', { log: { log: true }, in: { visits: true } }[tab] || {});
    h = tab === 'log' ? r.log.map(e => event(e, e.name || 'Без имени')).join('') || '<p class="gap">Ошибок нет. Записи хранятся 30 дней.</p>'
      : tab === 'in' ? byDay(r.visits) || '<p class="gap">Входов пока нет. Записываются с этого обновления.</p>'
      : r.people.map(p => `<button class="who" data-id="${+p.id}"><b>${esc(p.name)}</b><span>${plural(+p.days, 'день', 'дня', 'дней')} ›</span><span class="dim">${p.username ? '@' + esc(p.username) + ', ' : ''}${p.seen ? 'заходил ' + when(p.seen) : 'менял ' + human(iso(new Date(p.updated * 1000)))}</span>${+p.fails ? `<span class="late">Сбоев за неделю: ${+p.fails}</span>` : ''}</button>`).join('') || '<p class="gap">Пока никто не заходил.</p>';
  } catch (e) { h = '<p class="gap">Не получилось загрузить. Проверь связь и открой раздел снова.</p>'; }
  if (!who && view() === 'people' && ptab === tab) $('pbody').innerHTML = top + h;
}
function drawWho() {
  const { s, events } = who, t = today(), q = s.set, yes = v => v ? 'Да' : 'Нет';
  $('ptitle').textContent = who.name;
  let h = segs('w', wtab, [['rec', 'Записи'], ['pay', 'Платежи'], ['set', 'Настройки'], ['rem', 'Связь'], ['in', 'Входы']]);
  if (wtab === 'rec') {
    const m = C.month(q, s.e, wym), ds = Object.keys(m.days), sum = f => ds.reduce((a, d) => a + f(d), 0);
    h += `<div class="nav bar"><button class="ar" data-m="-1" aria-label="Предыдущий месяц">‹</button><b>${MN[mi(wym)]} ${wym.slice(0, 4)}</b><button class="ar" data-m="1" aria-label="Следующий месяц">›</button></div>
    <div class="hero">Чистыми<strong>${fmt(sum(d => m.days[d].net))}</strong><div><span>Заработал <b>${fmt(sum(d => s.e[d].a))}</b></span><span>Налоги <b>${fmt(sum(d => m.days[d].sum))}</b></span></div></div>
    ${ds.length ? `<table><thead><tr><th>День</th><th>Заработал</th><th>Налоги</th><th>Чистыми</th></tr></thead><tbody>${ds.reverse().map(d => `<tr><td>${human(d)}</td><td>${fmt(s.e[d].a)}</td><td>${fmt(m.days[d].sum)}</td><td><b>${fmt(m.days[d].net)}</b></td></tr>`).join('')}</tbody></table>` : '<p>В этом месяце записей нет.</p>'}`;
  }
  if (wtab === 'pay') h += C.payments(q, s.e, t).map(p => { const late = p.due && p.due < t && !s.paid[p.k]; return `<div class="pay"><h2>${p.name}</h2><b>${p.sum == null ? '' : fmt(p.sum) + ' руб.'}</b><p class="${late ? 'late' : ''}">${s.paid[p.k] ? 'Сделано' : late ? 'Срок прошёл ' + human(p.due) : p.due ? 'До ' + human(p.due) + ' ' + p.due.slice(0, 4) : 'Каждый месяц'}</p></div>`; }).join('');
  if (wtab === 'set') h += info([['Город', ['Минск', 'Облцентр или Минский район', q.other ? 'Другой город' : 'Бобруйск'][q.city]], ['Работает с', q.start ? human(q.start) + ' ' + q.start.slice(0, 4) : 'Не указано'], ['ИП впервые', yes(q.first)], ['Льгота', yes(q.benefit)], ['Скидка сейчас', C.discount(q, t.slice(0, 7)) + '%'], ['Платит ФСЗН', yes(q.fsznOn)], ['Рабочих дней', q.days], ['Комиссия Яндекса', q.com == null ? 'Не задана' : dec(q.com) + '%'],
    ['Работник', !q.emp ? 'Нет' : q.wage ? fmt(q.wage * 100) + ' руб.' : 'Зарплата не указана'], ...(q.emp ? [['Работник с', q.empFrom ? human(q.empFrom) + ' ' + q.empFrom.slice(0, 4) : 'Не указано'], ['Белгосстрах', dec(q.bgs) + '%']] : []), ...(q.tax != null ? [['Свой единый налог', fmt(q.tax * 100) + ' руб.']] : []), ...(q.fszn != null ? [['Свой ФСЗН', fmt(q.fszn * 100) + ' руб.']] : [])]);
  if (wtab === 'rem') h += info([['Спрашивать заработок', q.rem ? 'В ' + q.remAt : 'Выключено'], ['Сроки платежей', q.remPay ? 'В 10:00' : 'Выключено'], ['Первый вход', when(who.created)], ['Последнее изменение', when(who.updated)]]) + '<h2>Что было за 30 дней</h2>' + (events.map(e => event(e)).join('') || '<p>Пока ничего: напоминаний не было, сбоев тоже.</p>');
  if (wtab === 'in') h += info([['Последний вход', who.seen ? when(who.seen) : 'Ещё не записан'], ['За 30 дней', who.visits.length === 100 ? 'Больше 100' : who.visits.length]]) + byDay(who.visits.map(at => ({ at })));
  $('pbody').innerHTML = h;
}
$('pbody').onclick = async e => {
  const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
  if (d.p) { ptab = d.p; drawPeople(); }
  if (d.w) { wtab = d.w; drawWho(); }
  if (d.m) { wym = C.addMonth(wym, +d.m); drawWho(); }
  if (d.id) try { const r = await call('people', { id: +d.id }); who = { ...r, s: clean({ ...r.state, set: r.state.set || {} }) }; wtab = 'rec'; wym = Object.keys(who.s.e).sort().pop()?.slice(0, 7) || today().slice(0, 7); drawWho(); scrollTo(0, 0); } catch (x) { toast(x?.type === 'ENDPOINT_ERROR' ? x.message : 'Не получилось загрузить'); }
};
$('pback').onclick = () => { if (who) { who = null; drawPeople(); } else location.hash = 'set'; };

/* ---------- первая настройка ---------- */
function wizard() {
  const a = { ...S.set, start: S.set.start || today() }; let i = 0;
  const opt = (n, cur, L) => L.map(([v, t]) => `<label><input type="radio" name="${n}" value="${v}" ${String(cur) === String(v) ? 'checked' : ''}><span>${t}</span></label>`).join('');
  const yn = [['true', 'Да'], ['false', 'Нет']];
  const Q = [
    ['Где ИП стоит на учёте?', 'От города зависит единый налог.', () => opt('city', a.city === 2 && a.other ? '2b' : a.city, [['2', 'Бобруйск'], ['1', 'Облцентр или Минский район'], ['0', 'Минск'], ['2b', 'Другой город']]), v => { a.city = parseInt(v.city); a.other = v.city === '2b'; }],
    ['С какого дня работаешь на себя?', 'Нужно для первого платежа и скидки.', () => `<input type="date" name="start" value="${a.start}" aria-label="Дата начала" required>`, v => { if (isDate(v.start)) a.start = v.start; }],
    ['Это твоё первое ИП?', 'Если открыл впервые, единый налог первые 3 месяца меньше на 25%.', () => opt('first', a.first, yn), v => a.first = v.first === 'true'],
    ['Есть льгота?', 'Пенсионер, инвалидность, многодетный родитель или родитель ребёнка с инвалидностью: ещё скидка на налог.', () => opt('benefit', a.benefit, yn), v => a.benefit = v.benefit === 'true'],
    ['Сколько дней в месяц вписываешь?', 'Если машина работает каждый день и ты вносишь всю её выручку, оставь 28. Если только свои смены, поставь их число.', () => `<div class="step"><button type="button" data-w="-1" aria-label="Меньше">−</button><output>${a.days}</output><button type="button" data-w="1" aria-label="Больше">+</button></div>`, () => {}],
  ];
  const f = $('wf'), draw = () => {
    if (i === Q.length) { const keep = S.set; S.set = a; const r = rate(); S.set = keep; f.innerHTML = `<h2 id="wq">Готово</h2><p>Каждый рабочий день откладывай на налоги</p><p style="font-size:52px;font-weight:800;letter-spacing:-.03em;line-height:1.2">${fmt(r.day)} руб.</p><p class="dim" style="margin-bottom:20px">За ${MN[mi(r.use)].toLowerCase()} это ${fmt(r.sum)} руб. Работника добавишь в настройках, когда узнаешь зарплату.</p><div class="wnav"><button class="ghost" type="button" data-b>Назад</button><button class="main">Начать</button></div>`; }
    else { const q = Q[i]; f.innerHTML = `<div class="dots">${Q.map((_, n) => `<i class="${n <= i ? 'y' : ''}"></i>`).join('')}</div><h2 id="wq">${q[0]}</h2><p class="dim">${q[1]}</p><div class="opts">${q[2]()}</div><div class="wnav">${i ? '<button class="ghost" type="button" data-b>Назад</button>' : ''}<button class="main">Дальше</button></div>`; }
  };
  f.onclick = e => { const w = +e.target.dataset?.w; if (w) { a.days = Math.min(31, Math.max(1, a.days + w)); f.querySelector('output').textContent = a.days; } if ('b' in (e.target.dataset || {})) { i--; draw(); } };
  f.onsubmit = e => { e.preventDefault(); if (i < Q.length) { Q[i][3](Object.fromEntries(new FormData(f))); i++; draw(); } else { S.set = a; S.ready = true; store(); $('wiz').close(); openDay(day); route(); allow(); } };
  $('wiz').onclose = () => { if (!S.ready) { S.ready = true; store(); } };
  draw(); $('wiz').showModal();
}

for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault()); // iPhone: без увеличения щипком
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now(); else if (tg && loaded && Date.now() - hiddenAt > 18e5) return void pull().then(rollDay); // вернулся через полчаса: это новый вход, заодно свежие данные
  rollDay();
});
function rollDay() { // приложение открыли на следующий день
  if (!document.hidden && tg) sync(); if (document.hidden || seen === today()) return; const was = seen; seen = today();
  if (day === was && !(draft().a && !S.e[day])) { openDay(seen); ym = seen.slice(0, 7); } route();
}
(async () => {
  document.body.classList.toggle('busy', TG_HOST); openDay(day); route();
  await telegram(); readLocal();
  if (tg) try { const b = localStorage.getItem(KEY + '-base'); if (b) base = clean(JSON.parse(b)); } catch {}
  document.body.classList.remove('busy');
  const go = new URLSearchParams(location.search); // открыли кнопкой из напоминания
  if (isDate(go.get('d'))) { day = go.get('d'); ym = day.slice(0, 7); }
  if (go.get('v') === 'pay') location.hash = 'pay';
  openDay(day); route();
  if (tg) return pull();
  if (TG_HOST) { $('net-off').textContent = 'Открой приложение через бота, иначе записи останутся только в этом браузере'; $('net-off').hidden = false; }
  if (!S.ready) wizard();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !TG_HOST) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
