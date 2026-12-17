/** Lo que solo tiene la versión pública (apps/cloud la construye con estas variables). En Docker, nada. */
export const PUBLIC_SITE = import.meta.env.VITE_PUBLIC_SITE === 'true';
/** Se han generado las páginas legales y hay que enlazarlas. */
export const LEGAL_PAGES = import.meta.env.VITE_LEGAL_PAGES === 'true';

export const LEGAL_LINKS = [
  { href: '/aviso-legal.html', label: 'Aviso legal' },
  { href: '/privacidad.html', label: 'Privacidad' },
  { href: '/cookies.html', label: 'Cookies' },
  { href: '/terminos.html', label: 'Términos de uso' },
];
