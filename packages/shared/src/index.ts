// Tipos y cliente de la API de Estante, compartidos por la web y la extensión.

export type Role = 'admin' | 'member';
export type User = { id: string; email: string; name: string; role: Role; twoFactor: boolean };
/** Usuario visto desde la gestión del equipo (solo administradores). */
export type TeamMember = User & { createdAt: string; bookmarks: number; emailVerified: boolean };

/** Avisos por correo. Los `admin…` solo existen para administradores. */
export type NotificationKey = 'newLogin' | 'security' | 'adminLogin' | 'adminNewMember' | 'adminLoginBlocked';
export type NotificationPrefs = Partial<Record<NotificationKey, boolean>>;

export type AuthStatus = { registrationOpen: boolean; instanceName: string; mailEnabled: boolean };

type Counts = { bookmarks: number; folders: number; highlights: number };
/** Lo que lleva gastado una cuenta y sus topes (null = sin límite). Los marcadores incluyen la papelera. */
export type Usage = { used: Counts; limits: Counts | null };

export type SmtpSettings = {
  host: string;
  port: number;
  /** true = TLS directo (465); false = STARTTLS (587) */
  secure: boolean;
  user: string;
  /** Al leer siempre llega vacía; al guardar, vacía = mantener la que había. */
  pass: string;
  from: string;
};

/** Ajustes de la instancia (solo administradores). */
export type AppSettings = {
  instanceName: string;
  publicUrl: string;
  registrationOpen: boolean;
  /** Las cuentas nuevas tienen que confirmar su correo antes de entrar. */
  requireEmailVerification: boolean;
  /** Topes para el registro abierto. 0 = sin límite. */
  maxUsers: number;
  maxBookmarksPerUser: number;
  smtp: (SmtpSettings & { hasPassword: boolean }) | null;
};

export type Folder = {
  id: string;
  parentId: string | null;
  name: string;
  icon: string | null;
  position: number;
  /** marcadores directos (sin subcarpetas), sin archivar */
  count: number;
};

export type FolderTotals = { all: number; unfiled: number; archived: number; trash: number };

export type Bookmark = {
  id: string;
  folderId: string | null;
  url: string;
  domain: string;
  title: string;
  description: string | null;
  faviconUrl: string | null;
  imageUrl: string | null;
  note: string | null;
  archivedAt: string | null;
  /** En la papelera desde esta fecha (null = no está en la papelera). */
  deletedAt: string | null;
  /** Última vez que se abrió (desde la extensión o la web). */
  lastVisitedAt: string | null;
  visitCount: number;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  highlightCount: number;
};

export type Highlight = { id: string; text: string; createdAt: string };
export type BookmarkDetail = Bookmark & { highlights: Highlight[] };
export type Tag = { id: string; name: string; count: number };

export type BookmarkQuery = {
  folderId?: string | 'none';
  recursive?: boolean;
  tags?: string[];
  q?: string;
  archived?: 'false' | 'true' | 'all';
  /** Ver la papelera */
  trash?: boolean;
  hasNote?: boolean;
  hasHighlights?: boolean;
  days?: number;
  sort?: 'recent' | 'oldest' | 'title' | 'relevance' | 'visited';
  limit?: number;
  offset?: number;
};

export type BookmarkPage = { items: Bookmark[]; total: number; nextOffset: number | null };

export type NewBookmark = {
  url: string;
  title?: string;
  description?: string;
  faviconUrl?: string;
  folderId?: string | null;
  note?: string;
  tags?: string[];
  highlights?: string[];
  fetchMetadata?: boolean;
};

export type BookmarkPatch = {
  url?: string;
  title?: string;
  folderId?: string | null;
  note?: string | null;
  tags?: string[];
  archived?: boolean;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export type ApiOptions = {
  /** URL base del servidor, sin barra final. Vacío = mismo origen (la web). */
  baseUrl?: string;
  /** Token para `Authorization: Bearer` (la extensión). La web usa la cookie. */
  getToken?: () => string | null | undefined | Promise<string | null | undefined>;
  /** Se llama con cualquier 401, p. ej. para volver al login. */
  onUnauthorized?: () => void;
};

function toQuery(params: Record<string, unknown>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (Array.isArray(v)) {
      if (v.length) sp.set(k, v.join(','));
    } else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function createApi(opts: ApiOptions = {}) {
  const base = `${opts.baseUrl ?? ''}/api`;

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = await opts.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
    });
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) opts.onUnauthorized?.();
      throw new ApiError(res.status, data.error ?? `Error ${res.status}`, data);
    }
    return data as T;
  }

  return {
    auth: {
      status: () => request<AuthStatus>('GET', '/auth/status'),
      me: () => request<{ user: User }>('GET', '/auth/me'),
      /**
       * Con doble factor activo y sin `code`, falla con ApiError 401 y `data.twoFactor = true`.
       * Si falta confirmar el correo, falla con 403 y `data.emailUnverified = true`.
       */
      login: (email: string, password: string, code?: string) =>
        request<{ user: User; token: string }>('POST', '/auth/login', { email, password, code: code || undefined }),
      register: (email: string, name: string, password: string) =>
        request<{ user: User; token: string } | { verificationRequired: true; email: string }>('POST', '/auth/register', {
          email,
          name,
          password,
        }),
      usage: () => request<Usage>('GET', '/auth/me/usage'),
      logout: () => request<void>('POST', '/auth/logout'),
      updateMe: (data: { name?: string; email?: string; currentPassword?: string; newPassword?: string }) =>
        request<{ user: User; verificationSent?: boolean }>('PATCH', '/auth/me', data),
      /** Borra la propia cuenta y toda su biblioteca. Con doble factor pide también `code`. */
      deleteMe: (password: string, code?: string) => request<void>('POST', '/auth/me/delete', { password, code: code || undefined }),
      forgot: (email: string) => request<void>('POST', '/auth/forgot', { email }),
      checkReset: (token: string) =>
        request<{ email: string; name: string; kind: 'reset' | 'invite' }>('GET', `/auth/reset/${encodeURIComponent(token)}`),
      reset: (token: string, password: string) => request<{ email: string }>('POST', '/auth/reset', { token, password }),
      verify: (token: string) => request<{ email: string }>('POST', '/auth/verify', { token }),
      resendVerification: (email: string, password: string) =>
        request<void>('POST', '/auth/verify/resend', { email, password }),
      notifications: () => request<{ prefs: NotificationPrefs; mailEnabled: boolean }>('GET', '/auth/notifications'),
      updateNotifications: (prefs: NotificationPrefs) =>
        request<{ prefs: NotificationPrefs }>('PATCH', '/auth/notifications', prefs),
      twoFactor: {
        status: () => request<{ enabled: boolean; recoveryCodesLeft: number }>('GET', '/auth/2fa'),
        setup: (password: string) => request<{ secret: string; uri: string; qr: string }>('POST', '/auth/2fa/setup', { password }),
        enable: (code: string) => request<{ recoveryCodes: string[] }>('POST', '/auth/2fa/enable', { code }),
        disable: (password: string, code: string) => request<void>('POST', '/auth/2fa/disable', { password, code }),
        recoveryCodes: (password: string) =>
          request<{ recoveryCodes: string[] }>('POST', '/auth/2fa/recovery-codes', { password }),
      },
    },
    admin: {
      users: () => request<{ users: TeamMember[] }>('GET', '/admin/users'),
      /** Sin contraseña: `invite` le manda un correo para elegirla; `link` devuelve el token del enlace. */
      createUser: (data: { email: string; name: string; password?: string; role: Role; invite?: boolean; link?: boolean }) =>
        request<{ user: TeamMember; invited: boolean; verificationSent: boolean; linkToken?: string }>(
          'POST',
          '/admin/users',
          data,
        ),
      /** Enlace (24 h) para que la persona elija una contraseña nueva: `/?reset=<linkToken>`. */
      passwordLink: (id: string) => request<{ linkToken: string }>('POST', `/admin/users/${id}/password-link`),
      updateUser: (id: string, data: { name?: string; email?: string; role?: Role; password?: string }) =>
        request<{ user: TeamMember }>('PATCH', `/admin/users/${id}`, data),
      resetTwoFactor: (id: string) => request<void>('DELETE', `/admin/users/${id}/2fa`),
      markVerified: (id: string) => request<{ user: TeamMember }>('POST', `/admin/users/${id}/verify`),
      sendVerification: (id: string) => request<void>('POST', `/admin/users/${id}/verification-email`),
      removeUser: (id: string) => request<void>('DELETE', `/admin/users/${id}`),
      settings: () => request<{ settings: AppSettings }>('GET', '/admin/settings'),
      updateSettings: (data: Partial<Omit<AppSettings, 'smtp'>> & { smtp?: SmtpSettings | null }) =>
        request<{ settings: AppSettings }>('PATCH', '/admin/settings', data),
      testEmail: (data: { to?: string; smtp?: SmtpSettings }) =>
        request<{ to: string }>('POST', '/admin/settings/test-email', data),
    },
    folders: {
      list: () => request<{ folders: Folder[]; totals: FolderTotals }>('GET', '/folders'),
      create: (data: { name: string; parentId?: string | null; icon?: string | null }) =>
        request<{ folder: Folder }>('POST', '/folders', data),
      update: (id: string, data: { name?: string; parentId?: string | null; icon?: string | null; position?: number }) =>
        request<{ folder: Folder }>('PATCH', `/folders/${id}`, data),
      remove: (id: string) => request<void>('DELETE', `/folders/${id}`),
    },
    bookmarks: {
      list: (q: BookmarkQuery = {}) =>
        request<BookmarkPage>(
          'GET',
          `/bookmarks${toQuery({ ...q, recursive: q.recursive === false ? 'false' : undefined })}`,
        ),
      get: (id: string) => request<{ bookmark: BookmarkDetail }>('GET', `/bookmarks/${id}`),
      /** Huellas de las páginas guardadas (para la extensión). */
      savedKeys: () => request<{ keys: string[] }>('GET', '/bookmarks/saved-keys'),
      /** Dirección para descargar toda la biblioteca (con la cookie de la web). */
      exportUrl: (format: 'json' | 'html') => `${base}/bookmarks/export?format=${format}`,
      lookup: (url: string) =>
        request<{ bookmark: BookmarkDetail | null }>('GET', `/bookmarks/lookup${toQuery({ url })}`),
      create: (data: NewBookmark) => request<{ bookmark: BookmarkDetail }>('POST', '/bookmarks', data),
      update: (id: string, data: BookmarkPatch) =>
        request<{ bookmark: BookmarkDetail }>('PATCH', `/bookmarks/${id}`, data),
      /** Lo manda a la papelera (o lo borra del todo si ya estaba en ella o con `permanent`). */
      remove: (id: string, permanent = false) =>
        request<void>('DELETE', `/bookmarks/${id}${permanent ? '?permanent=true' : ''}`),
      /** `trash` = a la papelera, `restore` = sacar de ella, `delete` = borrar para siempre. */
      bulk: (
        ids: string[],
        action: 'move' | 'archive' | 'unarchive' | 'trash' | 'restore' | 'delete',
        folderId?: string | null,
      ) => request<void>('POST', '/bookmarks/bulk', { ids, action, folderId }),
      emptyTrash: () => request<{ deleted: number }>('DELETE', '/bookmarks/trash'),
      refresh: (id: string) => request<{ bookmark: BookmarkDetail }>('POST', `/bookmarks/${id}/refresh`),
      /** Anota que has abierto el marcador. */
      visit: (id: string) =>
        request<{ visit: { lastVisitedAt: string; visitCount: number } }>('POST', `/bookmarks/${id}/visit`),
      /** Anota la visita a una URL si está guardada; dice si lo está. */
      visitUrl: (url: string) => request<{ saved: boolean }>('POST', '/bookmarks/visit', { url }),
      addHighlight: (id: string, text: string) =>
        request<{ highlight: Highlight }>('POST', `/bookmarks/${id}/highlights`, { text }),
    },
    highlights: {
      remove: (id: string) => request<void>('DELETE', `/highlights/${id}`),
    },
    tags: {
      list: (folderId?: string | 'none') => request<{ tags: Tag[] }>('GET', `/tags${toQuery({ folderId })}`),
      rename: (id: string, name: string) => request<{ tag: Tag; merged: boolean }>('PATCH', `/tags/${id}`, { name }),
      remove: (id: string) => request<void>('DELETE', `/tags/${id}`),
    },
  };
}

export type Api = ReturnType<typeof createApi>;

// ── Utilidades de carpetas ─────────────────────────────────────────────────

export type FolderNode = Folder & { children: FolderNode[]; total: number; depth: number };

/** Monta el árbol desde la lista plana y calcula `total` (incluye subcarpetas). */
export function buildFolderTree(folders: Folder[]) {
  const byId = new Map<string, FolderNode>();
  for (const f of folders) byId.set(f.id, { ...f, children: [], total: f.count, depth: 0 });
  const roots: FolderNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: FolderNode[]) => list.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  const walk = (node: FolderNode, depth: number): number => {
    node.depth = depth;
    sort(node.children);
    node.total = node.count + node.children.reduce((sum, c) => sum + walk(c, depth + 1), 0);
    return node.total;
  };
  sort(roots).forEach((r) => walk(r, 0));
  return { roots, byId };
}

/** Ruta desde la raíz hasta la carpeta (para las migas de pan). */
export function folderPath(byId: Map<string, FolderNode>, id: string | null | undefined) {
  const path: FolderNode[] = [];
  let cur = id ? byId.get(id) : undefined;
  while (cur) {
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

/** Lista plana en orden de árbol, útil para selectores de carpeta. */
export function flattenTree(roots: FolderNode[]) {
  const out: FolderNode[] = [];
  const walk = (n: FolderNode) => {
    out.push(n);
    n.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
}

// ── Utilidades de etiquetas ────────────────────────────────────────────────

export const normalizeTag = (name: string) => name.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');

/** Clave sin tildes ni mayúsculas: "Tipografía" y "tipografia" cuentan como la misma etiqueta. */
export const tagKey = (name: string) => normalizeTag(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Sugerencias para lo que estás escribiendo: primero las que empiezan igual,
 * luego las que lo contienen; dentro de cada grupo, las más usadas.
 */
export function suggestTags(all: { name: string; count: number }[], draft: string, exclude: string[] = [], max = 6) {
  const key = tagKey(draft);
  const skip = new Set(exclude.map(tagKey));
  return all
    .filter((t) => !skip.has(tagKey(t.name)) && (!key || tagKey(t.name).includes(key)))
    .sort((a, b) => {
      const ap = tagKey(a.name).startsWith(key) ? 0 : 1;
      const bp = tagKey(b.name).startsWith(key) ? 0 : 1;
      return ap - bp || b.count - a.count || a.name.localeCompare(b.name);
    })
    .slice(0, max);
}
