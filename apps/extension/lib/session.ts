import { ApiError, createApi, type User } from '@estante/shared';
import { storage } from 'wxt/utils/storage';
import { PUBLIC_SERVER } from './public-server';

const DEFAULT_SERVER = PUBLIC_SERVER || import.meta.env.WXT_SERVER_URL || 'http://localhost:3000';

/** Datos que guarda la extensión (en el almacenamiento local del navegador). */
export const serverItem = storage.defineItem<string>('local:server', { fallback: DEFAULT_SERVER });
export const tokenItem = storage.defineItem<string | null>('local:token', { fallback: null });
export const userItem = storage.defineItem<User | null>('local:user', { fallback: null });
/** Última carpeta donde guardaste algo: se sugiere la próxima vez. */
export const lastFolderItem = storage.defineItem<string | null>('local:lastFolder', { fallback: null });
/** Carpeta que muestra el panel lateral. */
export const panelFolderItem = storage.defineItem<string | null>('local:panelFolder', { fallback: null });

export const normalizeServer = (url: string) => url.trim().replace(/\/+$/, '');

/** Cliente de la API con el servidor y el token guardados. Un 401 cierra la sesión. */
export async function getApi() {
  const baseUrl = await serverItem.getValue();
  return createApi({
    baseUrl,
    getToken: () => tokenItem.getValue(),
    onUnauthorized: () => {
      tokenItem.setValue(null);
      userItem.setValue(null);
    },
  });
}

/** Si la cuenta tiene doble factor y falta `code`, lanza ApiError con `data.twoFactor = true`. */
export async function login(server: string, email: string, password: string, code?: string) {
  const baseUrl = normalizeServer(server);
  const api = createApi({ baseUrl });
  try {
    const { user, token } = await api.auth.login(email, password, code);
    await Promise.all([serverItem.setValue(baseUrl), tokenItem.setValue(token), userItem.setValue(user)]);
    return user;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new Error(`No se puede conectar con ${baseUrl}. ¿Es correcta la dirección?`);
  }
}

export async function logout() {
  const api = await getApi();
  await api.auth.logout().catch(() => {});
  await Promise.all([tokenItem.setValue(null), userItem.setValue(null)]);
}

/**
 * URL de la web de Estante. En producción la API sirve también la web (mismo dominio).
 * En desarrollo la API está en :3000 y la web en Vite (:5173).
 * WXT_WEB_URL permite forzar otra dirección.
 */
export async function webUrl(params: Record<string, string> = {}) {
  const server = await serverItem.getValue();
  const isLocalDev = /^http:\/\/(localhost|127\.0\.0\.1):3000$/.test(server);
  const base = normalizeServer(import.meta.env.WXT_WEB_URL || (isLocalDev ? server.replace(':3000', ':5173') : server));
  const qs = new URLSearchParams(params).toString();
  return `${base}/${qs ? `?${qs}` : ''}`;
}
