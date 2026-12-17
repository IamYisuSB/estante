import { LEGAL_LINKS, LEGAL_PAGES } from '../lib/site';

/** Enlaces legales: tienen que estar a mano desde cualquier pantalla. Solo en la versión pública. */
export function LegalLinks() {
  if (!LEGAL_PAGES) return null;
  return LEGAL_LINKS.map((l) => (
    <a key={l.href} className="hover:text-ink hover:underline" href={l.href}>
      {l.label}
    </a>
  ));
}
