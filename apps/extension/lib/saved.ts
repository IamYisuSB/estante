/**
 * Huellas de las páginas guardadas, para saber aquí mismo si la página abierta está en tu estante.
 * Así el servidor nunca recibe las direcciones de las demás páginas que visitas.
 */
import { storage } from 'wxt/utils/storage';
import { getApi } from './session';

const MAX_AGE_MS = 15 * 60 * 1000;
const savedItem = storage.defineItem<{ at: number; keys: string[] } | null>('local:saved', { fallback: null });

/** Igual que `savedKey` de la API: primeros 12 caracteres del SHA-256 en base64url. */
async function keyOf(url: string) {
  const bytes = new TextEncoder().encode(new URL(url).toString());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return btoa(String.fromCharCode(...hash.slice(0, 9))).replaceAll('+', '-').replaceAll('/', '_');
}

let loading: Promise<string[]> | null = null;

async function load() {
  const { keys } = await (await getApi()).bookmarks.savedKeys();
  await savedItem.setValue({ at: Date.now(), keys });
  return keys;
}

/** ¿Está guardada? La lista se pide como mucho cada 15 minutos, o al llamar a `forgetSaved`. */
export async function isSaved(url: string) {
  const cached = await savedItem.getValue();
  const fresh = cached && Date.now() - cached.at < MAX_AGE_MS;
  const keys = fresh ? cached.keys : await (loading ??= load().finally(() => (loading = null)));
  return keys.includes(await keyOf(url));
}

/** Tras guardar, borrar o cambiar de cuenta: la próxima vez se pide la lista otra vez. */
export const forgetSaved = () => savedItem.setValue(null);
