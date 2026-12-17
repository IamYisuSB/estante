import { useCallback, useSyncExternalStore } from 'react';

/**
 * Estado de la vista guardado en la URL (?folder=…&tag=…&q=…), para que
 * recargar, compartir el enlace y el botón "atrás" funcionen.
 */
export type ViewState = {
  /** uuid de carpeta | "none" (sin carpeta) | "archived" | "trash" (papelera) | undefined (todos) */
  folder?: string;
  tag?: string;
  q?: string;
  sort?: 'recent' | 'oldest' | 'title' | 'relevance' | 'visited';
  view?: 'grid' | 'list';
  /** marcador abierto en el cajón */
  b?: string;
  /** "settings" = página de ajustes */
  page?: 'settings';
  /** sección de ajustes */
  section?: SettingsSection;
};

export type SettingsSection = 'profile' | 'usage' | 'security' | 'notifications' | 'appearance' | 'general' | 'email' | 'team';

const KEYS = ['folder', 'tag', 'q', 'sort', 'view', 'b', 'page', 'section'] as const;
const EVENT = 'estante:urlchange';

function subscribe(cb: () => void) {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener('popstate', cb);
    window.removeEventListener(EVENT, cb);
  };
}

const getSearch = () => window.location.search;

export function useViewState() {
  const search = useSyncExternalStore(subscribe, getSearch);
  const sp = new URLSearchParams(search);
  const state = Object.fromEntries(KEYS.flatMap((k) => (sp.get(k) ? [[k, sp.get(k)]] : []))) as ViewState;

  const setState = useCallback((patch: Partial<ViewState>, opts: { replace?: boolean } = {}) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    if (opts.replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [state, setState] as const;
}
