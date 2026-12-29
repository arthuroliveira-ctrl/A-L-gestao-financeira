// Datas são textos: 'AAAA-MM-DD' para o dia e 'AAAA-MM' para o mês.
const SAO_PAULO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const utc = (date) => new Date(`${date}T00:00:00Z`);
const format = (options) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...options });
const LONG = format({ month: 'long', year: 'numeric' });
const SHORT = format({ month: 'short' });
const DAY = format({ day: 'numeric', month: 'short' });

export function todayIn(now = new Date()) {
  const part = Object.fromEntries(SAO_PAULO.formatToParts(now).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
}
export const monthOf = (date) => date.slice(0, 7);
export const currentMonth = () => monthOf(todayIn());

const index = (month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
export function addMonths(month, n) {
  const i = index(month) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}
export const monthsBetween = (from, to) => index(to) - index(from);
// Início incluído, fim excluído.
export const monthRange = (month) => [`${month}-01`, `${addMonths(month, 1)}-01`];
export const defaultDate = (month, today = todayIn()) => (month === monthOf(today) ? today : `${month}-01`);

export const monthLabel = (month) => LONG.format(utc(`${month}-01`));
export const monthShort = (month) => SHORT.format(utc(`${month}-01`)).replace('.', '');
export const dateLabel = (date) => date.split('-').reverse().join('/');
export const dayLabel = (date) => DAY.format(utc(date)).replace('.', '');
