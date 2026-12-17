import { useState } from 'react';
import { LEGAL_PAGES } from '../lib/site';

const KEY = 'estante:cookies';

/**
 * Aviso de cookies. Solo informa: las que hay son técnicas y no necesitan permiso, así que no hay nada que
 * rechazar. Si se añade analítica o similar, aquí tendrá que haber «Aceptar» y «Rechazar» antes de cargarla.
 */
export function CookieNotice() {
  const [open, setOpen] = useState(() => {
    try {
      return !localStorage.getItem(KEY);
    } catch {
      return false;
    }
  });
  if (!open) return null;

  const close = () => {
    localStorage.setItem(KEY, 'visto');
    setOpen(false);
  };

  return (
    <section
      aria-label="Aviso de cookies"
      className="paper fixed inset-x-3 bottom-3 z-30 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-md border border-ink/20 px-4 py-3 text-[13px] shadow-[0_8px_24px_rgba(10,10,10,.12)] sm:right-auto sm:left-4 sm:bottom-4 sm:max-w-[440px]"
    >
      <p className="min-w-[200px] flex-1 leading-relaxed text-ink/70">
        Solo usamos cookies necesarias para que funcione tu cuenta. Nada de publicidad ni seguimiento.
        {LEGAL_PAGES && (
          <>
            {' '}
            <a className="text-ink underline underline-offset-2" href="/cookies.html">
              Política de cookies
            </a>
          </>
        )}
      </p>
      <button className="btn" onClick={close}>
        Entendido
      </button>
    </section>
  );
}
