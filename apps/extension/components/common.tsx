import { getThemeMode, setThemeMode, subscribeTheme, type ThemeMode } from '@estante/shared/theme-mode';
import { ApiError, flattenTree, type FolderNode, type User } from '@estante/shared';
import { DesktopIcon, EyeIcon, EyeSlashIcon, GlobeSimpleIcon, MoonIcon, SunIcon } from '@phosphor-icons/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import type { WxtStorageItem } from 'wxt/utils/storage';
import { login, serverItem, userItem } from '../lib/session';

// ── Estado guardado en el navegador como hook de React ─────────────────────

export function useStored<T>(item: WxtStorageItem<T, Record<string, unknown>>) {
  const [value, setValue] = useState<T>(item.fallback);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    item.getValue().then((v) => {
      setValue(v);
      setReady(true);
    });
    return item.watch((v) => setValue(v ?? item.fallback));
  }, [item]);
  return [value, ready, (v: T) => item.setValue(v)] as const;
}

// ── Raíz de cada página: React Query + login si no hay sesión ──────────────

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

export function Root({ children }: { children: (user: User) => ReactNode }) {
  const [user, ready] = useStored(userItem);
  if (!ready) return null;
  return <QueryClientProvider client={queryClient}>{user ? children(user) : <Login />}</QueryClientProvider>;
}

const THEME_NEXT: Record<ThemeMode, ThemeMode> = { system: 'light', light: 'dark', dark: 'system' };
const THEME_LABEL: Record<ThemeMode, string> = { system: 'como el sistema', light: 'claro', dark: 'oscuro' };

/** Botón que alterna el tema: sistema → claro → oscuro. */
export function ThemeButton() {
  const mode = useSyncExternalStore(subscribeTheme, getThemeMode);
  const Icon = mode === 'system' ? DesktopIcon : mode === 'dark' ? MoonIcon : SunIcon;
  const label = `Tema: ${THEME_LABEL[mode]} (cambiar a ${THEME_LABEL[THEME_NEXT[mode]]})`;
  return (
    <button
      aria-label={label}
      title={label}
      onClick={() => setThemeMode(THEME_NEXT[mode])}
      className="grid size-8 place-items-center rounded text-ink/55 hover:bg-ink/[.05] hover:text-ink"
    >
      <Icon size={16} />
    </button>
  );
}

export function Brand({ connected }: { connected?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className="relative size-[18px] shrink-0 rounded-[3px] bg-night dark:ring-1 dark:ring-ink/25">
        <i className="absolute top-[3px] left-[3px] h-[10px] w-[7px] rounded-t-[1px] bg-accent" />
      </span>
      <span className="font-serif text-[16px] leading-none">Estante</span>
      {connected && <span className="ml-1 size-[7px] rounded-full bg-ok" title="Conectado" />}
    </div>
  );
}

function Login() {
  const [server] = useStored(serverItem);
  const [draftServer, setDraftServer] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(draftServer ?? server, email, password, needsCode ? code : undefined);
    } catch (err) {
      if (err instanceof ApiError && (err.data as { twoFactor?: boolean })?.twoFactor) {
        // Contraseña correcta; falta (o falla) el código del segundo factor.
        if (needsCode) setError(err.message);
        setNeedsCode(true);
        setCode('');
      } else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (needsCode) {
    return (
      <form onSubmit={submit} className="space-y-3 p-4">
        <Brand />
        <p className="pt-1 text-[13px] leading-relaxed text-ink/60">
          Escribe el código de 6 dígitos de tu app de autenticación (o uno de recuperación).
        </p>
        <input
          className="input text-center font-mono text-base tracking-[.3em]"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
          placeholder="123456"
          maxLength={20}
          required
          autoFocus
        />
        {error && <p className="text-[13px] text-danger">{error}</p>}
        <button className="btn btn-primary h-9 w-full justify-center" disabled={busy}>
          {busy ? 'Comprobando…' : 'Verificar'}
        </button>
        <button type="button" className="w-full text-center text-[12.5px] text-ink/55 hover:text-ink" onClick={() => (setNeedsCode(false), setError(''))}>
          Volver
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 p-4">
      <Brand />
      <p className="pt-1 text-[13px] text-ink/60">Entra con tu cuenta de Estante para guardar páginas.</p>
      <div>
        <label className="label" htmlFor="server">Dirección de tu servidor</label>
        <input
          id="server"
          type="url"
          className="input"
          value={draftServer ?? server}
          onChange={(e) => setDraftServer(e.target.value)}
          placeholder="https://estante.tudominio.com"
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="password">Contraseña</label>
        <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </div>
      {error && <p className="text-[13px] text-danger">{error}</p>}
      <button className="btn btn-primary h-9 w-full justify-center" disabled={busy}>
        {busy ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}

// ── Piezas pequeñas ────────────────────────────────────────────────────────

/** Campo de contraseña con un ojo para verla u ocultarla. */
export function PasswordInput(props: Omit<ComponentProps<'input'>, 'type' | 'className'>) {
  const [visible, setVisible] = useState(false);
  const label = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className="input pr-9" autoCapitalize="none" spellCheck={false} />
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded text-ink/45 hover:text-ink focus-visible:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink/50"
      >
        {visible ? <EyeSlashIcon size={16} /> : <EyeIcon size={16} />}
      </button>
    </div>
  );
}

export function Favicon({ src, size = 14 }: { src?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <GlobeSimpleIcon size={size} className="shrink-0 text-ink/35" />;
  return (
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-[2px] object-contain"
      style={{ width: size, height: size }}
    />
  );
}

/** Miniatura: imagen og de la página o un esquema de página. */
export function Thumb({ src, className = '' }: { src?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`overflow-hidden rounded-[3px] bg-surface shadow-[inset_0_0_0_1px_rgba(10,10,10,.12)] ${className}`}>
      {src && !failed ? (
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover" />
      ) : (
        <div className="flex size-full flex-col gap-1 p-1.5">
          <span className="h-[3px] w-1/3 rounded-[1px] bg-ink/60" />
          <span className="h-[3px] w-4/5 rounded-[1px] bg-ink/20" />
          <span className="h-[3px] w-3/5 rounded-[1px] bg-ink/20" />
          <span className="mt-0.5 flex-1 rounded-[2px] bg-ink/[.08]" />
        </div>
      )}
    </div>
  );
}

/**
 * Selector de carpeta nativo, invisible encima de su "botón": al hacer clic
 * se abre la lista del navegador (funciona bien dentro de un popup pequeño).
 */
export function FolderSelect({
  roots,
  value,
  onChange,
  children,
  allowAll = false,
}: {
  roots: FolderNode[];
  value: string | null;
  onChange: (folderId: string | null) => void;
  children: ReactNode;
  /** añade "Todos los marcadores" (para el panel lateral) */
  allowAll?: boolean;
}) {
  const flat = flattenTree(roots);
  return (
    <span className="relative inline-flex">
      {children}
      <select
        aria-label="Elegir carpeta"
        className="absolute inset-0 cursor-pointer opacity-0"
        value={value ?? (allowAll ? '__all' : '__none')}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === '__none' || v === '__all' ? null : v);
        }}
      >
        {allowAll ? <option value="__all">Todos los marcadores</option> : <option value="__none">Sin carpeta</option>}
        {flat.map((f) => (
          <option key={f.id} value={f.id}>
            {'   '.repeat(f.depth)}
            {f.name}
          </option>
        ))}
      </select>
    </span>
  );
}

export function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}
