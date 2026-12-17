import { ApiError } from '@estante/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, queryClient } from '../lib/api';
import { LEGAL_PAGES } from '../lib/site';
import { Brand } from './Brand';
import { LegalLinks } from './LegalLinks';
import { PasswordInput } from './ui';

type Mode = 'login' | 'code' | 'register' | 'forgot' | 'forgot-sent' | 'unverified';

/** Token de un enlace "elegir contraseña" (?reset=…), si lo hay en la URL. */
export const resetTokenInUrl = () => new URLSearchParams(location.search).get('reset');
/** Token de un enlace "confirma tu correo" (?verify=…). */
export const verifyTokenInUrl = () => new URLSearchParams(location.search).get('verify');

/** La portada y la extensión abren `/?crear=1` para ir directamente a crear la cuenta. */
const registerInUrl = () => new URLSearchParams(location.search).has('crear');

/** Vuelve a la pantalla de entrada (quitando el token de la URL), con un aviso opcional. */
function leaveLink(notice?: string) {
  if (notice) sessionStorage.setItem('estante:login-notice', notice);
  history.replaceState(null, '', location.pathname);
  location.reload();
}

function Card({ title, children, onSubmit }: { title: string; children: ReactNode; onSubmit: (e: FormEvent) => void }) {
  return (
    <div className="grid min-h-full place-content-center justify-items-center gap-6 bg-sunk px-4 py-6">
      <form onSubmit={onSubmit} className="paper w-[min(24rem,calc(100vw-2rem))] rounded-md border border-ink/15 p-7 shadow-[3px_3px_0_rgba(10,10,10,.08)]">
        <Brand size="lg" />
        <h1 className="mt-6 font-serif text-xl">{title}</h1>
        {children}
      </form>
      {LEGAL_PAGES && (
        <nav aria-label="Páginas legales" className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-ink/50">
          <LegalLinks />
        </nav>
      )}
    </div>
  );
}

const linkClass = 'font-medium text-ink underline decoration-accent decoration-2 underline-offset-2';

export function Login() {
  const status = useQuery({ queryKey: ['auth-status'], queryFn: api.auth.status });
  const [mode, setMode] = useState<Mode>(() => (registerInUrl() ? 'register' : 'login'));
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => sessionStorage.getItem('estante:login-notice') ?? '');
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  const go = (m: Mode) => {
    setMode(m);
    setError('');
    setNotice('');
    sessionStorage.removeItem('estante:login-notice');
  };

  // Llegan con `?crear=1` pero no se admiten cuentas nuevas.
  const registrationClosed = status.data && !status.data.registrationOpen;
  useEffect(() => {
    if (mode !== 'register' || !registrationClosed) return;
    setMode('login');
    setError('Ahora mismo no se pueden crear cuentas nuevas.');
  }, [mode, registrationClosed]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (mode === 'forgot') {
        await api.auth.forgot(email);
        go('forgot-sent');
        return;
      }
      if (mode === 'unverified') {
        await api.auth.resendVerification(email, password);
        setResent(true);
        return;
      }
      const res =
        mode === 'register'
          ? await api.auth.register(email, name, password)
          : await api.auth.login(email, password, mode === 'code' ? code : undefined);
      if (!('user' in res)) {
        // Registro con verificación: primero tiene que confirmar el correo.
        setResent(false);
        go('unverified');
        setNotice('Cuenta creada. Te hemos mandado un correo para confirmarla.');
        return;
      }
      sessionStorage.removeItem('estante:login-notice');
      // Si la sesión anterior (quizá de otra persona) caducó, sus datos siguen en memoria: fuera antes de entrar.
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'auth-status' });
      if (/[?&](crear|entrar)=/.test(location.search)) history.replaceState(null, '', location.pathname);
      queryClient.setQueryData(['me'], res.user);
    } catch (err) {
      const data = err instanceof ApiError ? (err.data as { twoFactor?: boolean; emailUnverified?: boolean }) : null;
      if (data?.emailUnverified) {
        setResent(false);
        go('unverified');
      } else if (data?.twoFactor) {
        // Contraseña correcta: falta (o falla) el código del segundo factor.
        if (mode === 'code') setError((err as Error).message);
        setMode('code');
        setCode('');
      } else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const appName = status.data?.instanceName ?? 'Estante';

  if (mode === 'unverified') {
    return (
      <Card title="Confirma tu correo" onSubmit={submit}>
        {notice && <p className="mt-3 rounded bg-ok/10 px-3 py-2 text-[13px] text-ok">{notice}</p>}
        <p className="mt-3 text-[13.5px] leading-relaxed text-ink/70">
          Para entrar, abre el enlace que hemos mandado a <b>{email}</b>. Mira también en la carpeta de spam.
        </p>
        {resent && <p className="mt-3 text-[13px] text-ok">Te lo hemos vuelto a mandar.</p>}
        {error && <p className="mt-3.5 text-[13px] text-danger">{error}</p>}
        <button className="btn mt-5 h-9 w-full justify-center" disabled={busy || resent}>
          {busy ? 'Enviando…' : 'Reenviar el correo'}
        </button>
        <p className="mt-4 text-center text-[13px] text-ink/55">
          <button type="button" className={linkClass} onClick={() => go('login')}>
            Volver
          </button>
        </p>
      </Card>
    );
  }

  if (mode === 'forgot-sent') {
    return (
      <Card title="Revisa tu correo" onSubmit={(e) => (e.preventDefault(), go('login'))}>
        <p className="mt-3 text-[13.5px] leading-relaxed text-ink/70">
          Si <b>{email}</b> tiene cuenta, te llegará un enlace para elegir una contraseña nueva. Caduca en una hora.
        </p>
        <button className="btn mt-5 h-9 w-full justify-center">Volver a entrar</button>
      </Card>
    );
  }

  const title =
    mode === 'register'
      ? 'Crea tu cuenta'
      : mode === 'forgot'
        ? '¿Olvidaste tu contraseña?'
        : mode === 'code'
          ? 'Verificación en dos pasos'
          : `Entra en ${appName === 'Estante' ? 'tu biblioteca' : appName}`;

  return (
    <Card title={title} onSubmit={submit}>
      {notice && <p className="mt-3 rounded bg-ok/10 px-3 py-2 text-[13px] text-ok">{notice}</p>}

      {mode === 'code' ? (
        <div className="mt-5 space-y-3.5">
          <p className="text-[13.5px] leading-relaxed text-ink/65">
            Escribe el código de 6 dígitos de tu app de autenticación. Si no tienes el móvil, usa uno de tus códigos de
            recuperación.
          </p>
          <input
            className="input text-center font-mono text-lg tracking-[.3em]"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="text"
            autoComplete="one-time-code"
            placeholder="123456"
            maxLength={20}
            required
            autoFocus
          />
        </div>
      ) : (
        <div className="mt-5 space-y-3.5">
          {mode === 'forgot' && (
            <p className="text-[13.5px] leading-relaxed text-ink/65">Te mandaremos un enlace para elegir una contraseña nueva.</p>
          )}
          {mode === 'register' && (
            <div>
              <label className="label" htmlFor="name">Nombre</label>
              <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              autoFocus={mode !== 'register'}
            />
          </div>
          {mode !== 'forgot' && (
            <div>
              <div className="flex items-baseline justify-between">
                <label className="label" htmlFor="password">Contraseña</label>
                {mode === 'login' && status.data?.mailEnabled && (
                  <button type="button" className="mb-1.5 text-xs text-ink/55 hover:text-ink hover:underline" onClick={() => go('forgot')}>
                    ¿La has olvidado?
                  </button>
                )}
              </div>
              <PasswordInput
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={mode === 'register' ? 8 : undefined}
                required
              />
            </div>
          )}
        </div>
      )}

      {error && <p className="mt-3.5 text-[13px] text-danger">{error}</p>}

      <button className="btn btn-primary mt-5 h-9 w-full justify-center" disabled={busy}>
        {busy
          ? 'Un momento…'
          : mode === 'register'
            ? 'Crear cuenta'
            : mode === 'forgot'
              ? 'Enviar enlace'
              : mode === 'code'
                ? 'Verificar'
                : 'Entrar'}
      </button>

      {mode === 'register' && LEGAL_PAGES && (
        <p className="mt-3 text-center text-xs leading-relaxed text-ink/55">
          Al crear la cuenta aceptas los{' '}
          <a className="underline underline-offset-2 hover:text-ink" href="/terminos.html" target="_blank" rel="noreferrer">
            términos
          </a>{' '}
          y confirmas que has leído la{' '}
          <a className="underline underline-offset-2 hover:text-ink" href="/privacidad.html" target="_blank" rel="noreferrer">
            política de privacidad
          </a>
          .
        </p>
      )}

      {(mode === 'code' || mode === 'forgot') && (
        <p className="mt-4 text-center text-[13px] text-ink/55">
          <button type="button" className={linkClass} onClick={() => go('login')}>
            Volver
          </button>
        </p>
      )}

      {(mode === 'login' || mode === 'register') && status.data?.registrationOpen && (
        <p className="mt-4 text-center text-[13px] text-ink/55">
          {mode === 'register' ? '¿Ya tienes cuenta? ' : '¿Primera vez? '}
          <button type="button" className={linkClass} onClick={() => go(mode === 'register' ? 'login' : 'register')}>
            {mode === 'register' ? 'Entrar' : 'Crear cuenta'}
          </button>
        </p>
      )}
    </Card>
  );
}

/** Pantalla del enlace del correo: elegir contraseña (olvido o invitación). */
export function ResetPassword({ token }: { token: string }) {
  const check = useQuery({ queryKey: ['reset', token], queryFn: () => api.auth.checkReset(token), retry: false });
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const leave = leaveLink;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== repeat) return setError('Las contraseñas no coinciden');
    setBusy(true);
    setError('');
    try {
      await api.auth.reset(token, password);
      // Si había otra sesión abierta en este navegador, se cierra: entra con la cuenta del enlace.
      await api.auth.logout().catch(() => {});
      leave('Contraseña guardada. Ya puedes entrar con ella.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  if (check.isPending) return null;
  if (check.isError) {
    return (
      <Card title="Enlace no válido" onSubmit={(e) => (e.preventDefault(), leave())}>
        <p className="mt-3 text-[13.5px] leading-relaxed text-ink/70">
          Este enlace ha caducado o ya se ha usado. Pide otro desde «¿La has olvidado?» o a quien te invitó.
        </p>
        <button className="btn mt-5 h-9 w-full justify-center">Ir a la entrada</button>
      </Card>
    );
  }

  const invite = check.data.kind === 'invite';
  return (
    <Card title={invite ? `Hola, ${check.data.name}` : 'Elige una contraseña nueva'} onSubmit={submit}>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink/65">
        {invite ? 'Elige tu contraseña para empezar. ' : ''}Entrarás con <b>{check.data.email}</b>.
      </p>
      <div className="mt-5 space-y-3.5">
        <div>
          <label className="label" htmlFor="new-password">Contraseña (mín. 8 caracteres)</label>
          <PasswordInput
            id="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="repeat-password">Repítela</label>
          <PasswordInput
            id="repeat-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </div>
      </div>
      {error && <p className="mt-3.5 text-[13px] text-danger">{error}</p>}
      <button className="btn btn-primary mt-5 h-9 w-full justify-center" disabled={busy}>
        {busy ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </Card>
  );
}

/** Pantalla del enlace "confirma tu correo": lo confirma nada más abrirla. */
export function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<'busy' | 'ok' | 'error'>('busy');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api.auth.verify(token).then(
      () => setState('ok'),
      () => setState('error'),
    );
  }, [token]);

  if (state === 'busy') return null;
  return (
    <Card
      title={state === 'ok' ? 'Correo confirmado' : 'Enlace no válido'}
      onSubmit={(e) => (e.preventDefault(), leaveLink(state === 'ok' ? 'Correo confirmado. Ya puedes entrar.' : undefined))}
    >
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink/70">
        {state === 'ok'
          ? 'Gracias. Tu cuenta ya está lista.'
          : 'Este enlace ha caducado o ya se ha usado. Al intentar entrar podrás pedir otro.'}
      </p>
      <button className={`btn mt-5 h-9 w-full justify-center ${state === 'ok' ? 'btn-primary' : ''}`}>Ir a la entrada</button>
    </Card>
  );
}
