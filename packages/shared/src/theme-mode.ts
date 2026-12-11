/** Tema claro/oscuro: se guarda en localStorage y se aplica con la clase .dark en <html>. */
export type ThemeMode = 'system' | 'light' | 'dark';

const KEY = 'estante:theme';
const listeners = new Set<() => void>();
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getThemeMode(): ThemeMode {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function isDark(mode = getThemeMode()) {
  return mode === 'dark' || (mode === 'system' && media().matches);
}

export function applyTheme(mode = getThemeMode()) {
  document.documentElement.classList.toggle('dark', isDark(mode));
}

export function setThemeMode(mode: ThemeMode) {
  if (mode === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, mode);
  applyTheme(mode);
  listeners.forEach((l) => l());
}

/** Para useSyncExternalStore(subscribeTheme, getThemeMode). */
export function subscribeTheme(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

let started = false;
/** Aplica el tema guardado y lo mantiene al día (cambio del sistema u otra pestaña/ventana). */
export function initTheme() {
  applyTheme();
  if (started) return;
  started = true;
  media().addEventListener('change', () => applyTheme());
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    applyTheme();
    listeners.forEach((l) => l());
  });
}
