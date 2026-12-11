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
