const dateTime = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const date = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

/** "12 nov 2026, 14:32" */
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso)).replace('.', '');
/** "12 nov 2026" */
export const formatDate = (iso: string) => date.format(new Date(iso)).replace('.', '');

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** URL sin protocolo para mostrar: radix-ui.com/primitives/docs */
export const displayUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
/** "hace 5 minutos", "ayer", "hace 3 semanas"… */
export function timeAgo(iso: string) {
  const secs = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(secs) >= size) return rtf.format(Math.round(secs / size), unit);
  }
  return 'hace un momento';
}
