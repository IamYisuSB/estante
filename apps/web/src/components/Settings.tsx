import type { AppSettings, NotificationKey, NotificationPrefs, SmtpSettings, Usage, User } from '@estante/shared';
import { getThemeMode, setThemeMode, subscribeTheme, type ThemeMode } from '@estante/shared/theme-mode';
import {
  BellIcon,
  CheckIcon,
  CopyIcon,
  DesktopIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  GaugeIcon,
  GearSixIcon,
  MoonIcon,
  PaintBrushIcon,
  ShieldCheckIcon,
  SunIcon,
  UserCircleIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { api, queryClient } from '../lib/api';
import { toast } from '../lib/toast';
import type { SettingsSection } from '../lib/url-state';
import { LegalLinks } from './LegalLinks';
import { ROLE_LABEL, TeamSection } from './Team';
import { PasswordInput } from './ui';

type NavItem = { id: SettingsSection; label: string; icon: ReactNode; admin?: boolean };
const NAV: NavItem[] = [
  { id: 'profile', label: 'Perfil', icon: <UserCircleIcon size={15} /> },
  { id: 'usage', label: 'Límites', icon: <GaugeIcon size={15} /> },
  { id: 'security', label: 'Seguridad', icon: <ShieldCheckIcon size={15} /> },
  { id: 'notifications', label: 'Notificaciones', icon: <BellIcon size={15} /> },
  { id: 'appearance', label: 'Apariencia', icon: <PaintBrushIcon size={15} /> },
  { id: 'general', label: 'General', icon: <GearSixIcon size={15} />, admin: true },
  { id: 'email', label: 'Correo', icon: <EnvelopeSimpleIcon size={15} />, admin: true },
  { id: 'team', label: 'Equipo', icon: <UsersThreeIcon size={15} />, admin: true },
];

export function Settings({
  user,
  section = 'profile',
  onSection,
}: {
  user: User;
  section?: SettingsSection;
  onSection: (s: SettingsSection) => void;
}) {
  const isAdmin = user.role === 'admin';
  const usage = useQuery({ queryKey: ['usage'], queryFn: api.auth.usage, staleTime: 0 });
  // Sin topes (lo normal en un servidor propio) la sección Límites no aparece.
  const items = NAV.filter((n) => (!n.admin || isAdmin) && (n.id !== 'usage' || usage.data?.limits));
  const current = items.some((n) => n.id === section) ? section : 'profile';
  const status = useQuery({ queryKey: ['auth-status'], queryFn: api.auth.status });

  return (
    <main className="flex min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[920px] flex-col gap-5 px-4 pt-4 pb-16 md:flex-row md:gap-10 md:px-6 md:pt-5">
        <nav
          className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:block md:w-44 md:shrink-0 md:overflow-visible md:px-0 md:pt-[62px]"
          aria-label="Secciones de ajustes"
        >
          {items.map((n, i) => (
            <div key={n.id} className="shrink-0">
              {n.admin && !items[i - 1]?.admin && (
                <p className="mt-4 mb-1.5 hidden px-2.5 md:block text-[11px] tracking-wide text-ink/40 uppercase">Administración</p>
              )}
              <button
                onClick={() => onSection(n.id)}
                aria-current={current === n.id ? 'page' : undefined}
                className={`flex h-8 w-full items-center gap-2 rounded-[3px] px-2.5 text-[13px] whitespace-nowrap ${
                  current === n.id ? 'bg-ink/[.06] font-semibold text-ink' : 'text-ink/70 hover:bg-ink/[.03] hover:text-ink'
                }`}
              >
                <span className="text-ink/55">{n.icon}</span>
                {n.label}
              </button>
            </div>
          ))}
        </nav>

        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] text-ink/50">Ajustes</p>
          <h1 className="mt-2 font-serif text-[30px] leading-none font-bold tracking-[-.01em]">
            {items.find((n) => n.id === current)?.label}
          </h1>
          <div className="mt-6">
            {current === 'profile' && (
              <>
                <ProfileSection user={user} />
                <div className="pt-7">
                  <ExportBlock />
                  <DeleteAccountBlock user={user} />
                </div>
              </>
            )}
            {current === 'usage' && usage.data?.limits && <UsageSection used={usage.data.used} limits={usage.data.limits} />}
            {current === 'security' && <SecuritySection user={user} />}
            {current === 'notifications' && <NotificationsSection user={user} onSection={onSection} />}
            {current === 'appearance' && <AppearanceSection />}
            {current === 'general' && <GeneralSection mailEnabled={!!status.data?.mailEnabled} onSection={onSection} />}
            {current === 'email' && <EmailSection user={user} />}
            {current === 'team' && <TeamSection me={user} mailEnabled={!!status.data?.mailEnabled} />}
          </div>
          <div className="mt-10 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink/50">
            <LegalLinks />
          </div>
        </div>
      </div>
    </main>
  );
}

// ── Piezas comunes ─────────────────────────────────────────────────────────

function Block({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-ink/10 pb-7 [&+&]:pt-7">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {text && <p className="mt-1 max-w-[520px] text-[13px] leading-relaxed text-ink/60">{text}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="max-w-[400px]">
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-xs leading-relaxed text-ink/50">{hint}</p>}
    </div>
  );
}

const setMe = (user: User) => queryClient.setQueryData(['me'], user);

// ── Perfil ─────────────────────────────────────────────────────────────────

function ProfileSection({ user }: { user: User }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const emailChanged = email.trim().toLowerCase() !== user.email;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { user: updated, verificationSent } = await api.auth.updateMe({
        name: name.trim(),
        email: emailChanged ? email.trim() : undefined,
        currentPassword: emailChanged ? password : undefined,
      });
      setMe(updated);
      setPassword('');
      toast.ok(
        verificationSent
          ? `Perfil guardado. Te hemos mandado un enlace a ${updated.email}: ábrelo antes de volver a entrar.`
          : 'Perfil guardado',
      );
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <Block title="Tus datos" text={<>Rol: {ROLE_LABEL[user.role]}.</>}>
        <div className="space-y-4">
          <Field label="Nombre" htmlFor="p-name">
            <input id="p-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </Field>
          <Field label="Email" htmlFor="p-email" hint="Es con lo que entras. Para cambiarlo te pediremos tu contraseña.">
            <input id="p-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          {emailChanged && (
            <Field label="Contraseña actual" htmlFor="p-pass">
              <PasswordInput
                id="p-pass"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </Field>
          )}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </Block>
    </form>
  );
}

function ExportBlock() {
  return (
    <Block
      title="Descargar mis marcadores"
      text="Una copia de tu biblioteca. El HTML se puede importar en Chrome, Firefox, Edge o Safari; el JSON lo lleva todo: carpetas, etiquetas, notas, resaltados y papelera."
    >
      <div className="flex flex-wrap gap-2">
        {(['html', 'json'] as const).map((format) => (
          <a key={format} className="btn" href={api.bookmarks.exportUrl(format)} download>
            <DownloadSimpleIcon size={15} /> {format.toUpperCase()}
          </a>
        ))}
      </div>
    </Block>
  );
}

function DeleteAccountBlock({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.auth.deleteMe(password, code);
      queryClient.clear();
      sessionStorage.setItem('estante:login-notice', 'Tu cuenta y tus marcadores se han borrado.');
      location.href = '/';
    } catch (err) {
      toast.error(err);
      setBusy(false);
    }
  };

  return (
    <Block
      title="Borrar mi cuenta"
      text="Se borran para siempre tu cuenta, tus marcadores, carpetas, etiquetas y notas. No se puede deshacer: descarga antes una copia si la quieres."
    >
      {open ? (
        <form onSubmit={submit} className="space-y-3">
          <Field label="Tu contraseña" htmlFor="d-pass">
            <PasswordInput id="d-pass" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </Field>
          {user.twoFactor && (
            <Field label="Código de verificación" htmlFor="d-code" hint="De tu app de autenticación, o uno de recuperación.">
              <input id="d-code" className="input" autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} required />
            </Field>
          )}
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => (setOpen(false), setPassword(''), setCode(''))}>
              Cancelar
            </button>
            <button className="btn btn-danger" disabled={busy}>
              {busy ? 'Borrando…' : 'Borrar mi cuenta para siempre'}
            </button>
          </div>
        </form>
      ) : (
        <button className="btn btn-danger" onClick={() => setOpen(true)}>
          Borrar mi cuenta…
        </button>
      )}
    </Block>
  );
}

// ── Límites ────────────────────────────────────────────────────────────────

const USAGE_ROWS = [
  { key: 'bookmarks', label: 'Marcadores', hint: 'Cuenta también la papelera: vaciarla libera sitio.' },
  { key: 'folders', label: 'Carpetas' },
  { key: 'highlights', label: 'Textos resaltados' },
] as const;

function UsageSection({ used, limits }: { used: Usage['used']; limits: NonNullable<Usage['limits']> }) {
  return (
    <Block title="Lo que llevas usado" text="Al llegar a un límite no podrás añadir más, pero lo que ya tienes sigue ahí y no se borra nada.">
      <dl className="max-w-[460px] space-y-6">
        {USAGE_ROWS.map((row) => {
          const n = used[row.key];
          const max = limits[row.key];
          const left = Math.max(0, max - n);
          const tone = left === 0 ? 'bg-danger' : 'bg-accent';
          return (
            <div key={row.key}>
              <div className="flex items-baseline justify-between gap-4 text-[13.5px]">
                <dt className="font-medium">{row.label}</dt>
                <dd className="text-ink/60">
                  <b className="font-semibold text-ink">{n.toLocaleString('es-ES')}</b> de {max.toLocaleString('es-ES')}
                </dd>
              </div>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-[2px] bg-ink/10"
                role="meter"
                aria-label={row.label}
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={Math.min(n, max)}
              >
                <div className={`h-full ${tone}`} style={{ width: `${n ? Math.max(1, Math.min(100, (n / max) * 100)) : 0}%` }} />
              </div>
              {left === 0 ? (
                <p className="mt-1.5 text-xs text-danger">Has llegado al límite.</p>
              ) : n / max >= 0.9 ? (
                <p className="mt-1.5 text-xs text-ink/70">Te quedan {left.toLocaleString('es-ES')}.</p>
              ) : null}
              {'hint' in row && <p className="mt-1.5 text-xs leading-relaxed text-ink/50">{row.hint}</p>}
            </div>
          );
        })}
      </dl>
    </Block>
  );
}

// ── Seguridad ──────────────────────────────────────────────────────────────

function SecuritySection({ user }: { user: User }) {
  return (
    <>
      <PasswordBlock />
      <TwoFactorBlock user={user} />
    </>
  );
}

function PasswordBlock() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== repeat) return toast.error('Las contraseñas nuevas no coinciden');
    setBusy(true);
    try {
      await api.auth.updateMe({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setRepeat('');
      toast.ok('Contraseña cambiada. Se han cerrado tus otras sesiones.');
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Block title="Contraseña" text="Al cambiarla se cierran tus sesiones en otros navegadores y en la extensión.">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Contraseña actual" htmlFor="s-cur">
          <PasswordInput id="s-cur" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </Field>
        <Field label="Contraseña nueva (mín. 8)" htmlFor="s-new">
          <PasswordInput id="s-new" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
        </Field>
        <Field label="Repite la nueva" htmlFor="s-rep">
          <PasswordInput id="s-rep" autoComplete="new-password" minLength={8} value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
        </Field>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Guardando…' : 'Cambiar contraseña'}
        </button>
      </form>
    </Block>
  );
}

type TwoFactorStep =
  | { kind: 'idle' }
  | { kind: 'password'; purpose: 'setup' | 'codes' }
  | { kind: 'scan'; secret: string; qr: string }
  | { kind: 'codes'; codes: string[] }
  | { kind: 'disable' };

function TwoFactorBlock({ user }: { user: User }) {
  const status = useQuery({ queryKey: ['2fa'], queryFn: api.auth.twoFactor.status });
  const [step, setStep] = useState<TwoFactorStep>({ kind: 'idle' });
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const enabled = status.data?.enabled ?? user.twoFactor;

  const reset = () => {
    setStep({ kind: 'idle' });
    setPassword('');
    setCode('');
  };
  const refresh = (twoFactor: boolean) => {
    setMe({ ...user, twoFactor });
    return queryClient.invalidateQueries({ queryKey: ['2fa'] });
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    if (step.kind !== 'password') return;
    void run(async () => {
      if (step.purpose === 'setup') {
        const { secret, qr } = await api.auth.twoFactor.setup(password);
        setStep({ kind: 'scan', secret, qr });
      } else {
        const { recoveryCodes } = await api.auth.twoFactor.recoveryCodes(password);
        setStep({ kind: 'codes', codes: recoveryCodes });
        await refresh(true);
      }
      setPassword('');
    });
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { recoveryCodes } = await api.auth.twoFactor.enable(code);
      setCode('');
      setStep({ kind: 'codes', codes: recoveryCodes });
      await refresh(true);
    });
  };

  const submitDisable = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api.auth.twoFactor.disable(password, code);
      reset();
      await refresh(false);
      toast.ok('Doble factor desactivado');
    });
  };

  return (
    <Block
      title="Verificación en dos pasos"
      text="Además de la contraseña, al entrar te pedirá un código de 6 dígitos de una app de autenticación (Google Authenticator, Aegis, 1Password, Bitwarden…). También en la extensión."
    >
      {step.kind === 'idle' && (
        <div className="flex flex-wrap items-center gap-3">
          {enabled ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded bg-ok/10 px-2.5 py-1 text-[13px] font-medium text-ok">
                <ShieldCheckIcon size={15} weight="fill" /> Activada
              </span>
              <span className="text-[13px] text-ink/55">
                Te quedan {status.data?.recoveryCodesLeft ?? '…'} códigos de recuperación.
              </span>
              <div className="flex w-full gap-2 pt-1">
                <button className="btn" onClick={() => setStep({ kind: 'password', purpose: 'codes' })}>
                  Nuevos códigos de recuperación
                </button>
                <button className="btn btn-danger" onClick={() => setStep({ kind: 'disable' })}>
                  Desactivar
                </button>
              </div>
            </>
          ) : (
            <button className="btn btn-primary" onClick={() => setStep({ kind: 'password', purpose: 'setup' })}>
              <ShieldCheckIcon size={15} /> Activar
            </button>
          )}
        </div>
      )}

      {step.kind === 'password' && (
        <form onSubmit={submitPassword} className="space-y-3">
          <Field
            label="Confirma tu contraseña"
            htmlFor="tf-pass"
            hint={step.purpose === 'codes' ? 'Los códigos de recuperación anteriores dejarán de valer.' : undefined}
          >
            <PasswordInput id="tf-pass" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </Field>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={reset}>
              Cancelar
            </button>
            <button className="btn btn-primary" disabled={busy}>
              Continuar
            </button>
          </div>
        </form>
      )}

      {step.kind === 'scan' && (
        <form onSubmit={submitCode} className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-ink/70">
            <li>Abre tu app de autenticación y añade una cuenta escaneando este código.</li>
            <li>Escribe el código de 6 dígitos que te muestra.</li>
          </ol>
          <div className="flex flex-wrap items-start gap-5">
            {/* El SVG lo genera nuestro propio servidor. Fondo blanco siempre, para que se lea en modo oscuro. */}
            <div
              className="size-44 shrink-0 rounded border border-ink/15 bg-white p-1.5 [&_svg]:size-full"
              dangerouslySetInnerHTML={{ __html: step.qr }}
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="label">¿No puedes escanear? Escribe esta clave</p>
                <CopyText text={step.secret} mono />
              </div>
              <Field label="Código de 6 dígitos" htmlFor="tf-code">
                <input
                  id="tf-code"
                  className="input w-40 text-center font-mono text-base tracking-[.3em]"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  autoFocus
                />
              </Field>
            </div>
          </div>
          <p className="text-xs text-ink/50">Al activarla se cerrarán tus otras sesiones (otros navegadores y la extensión).</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={reset}>
              Cancelar
            </button>
            <button className="btn btn-primary" disabled={busy}>
              Activar
            </button>
          </div>
        </form>
      )}

      {step.kind === 'codes' && <RecoveryCodes codes={step.codes} onDone={reset} />}

      {step.kind === 'disable' && (
        <form onSubmit={submitDisable} className="space-y-3">
          <Field label="Contraseña" htmlFor="tf-dpass">
            <PasswordInput id="tf-dpass" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </Field>
          <Field label="Código de la app (o de recuperación)" htmlFor="tf-dcode">
            <input id="tf-dcode" className="input w-48 font-mono" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          </Field>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={reset}>
              Cancelar
            </button>
            <button className="btn btn-danger" disabled={busy}>
              Desactivar
            </button>
          </div>
        </form>
      )}
    </Block>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join('\n');
  const download = () => {
    const url = URL.createObjectURL(new Blob([`Códigos de recuperación de Estante\n\n${text}\n`], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'estante-codigos-recuperacion.txt' });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="max-w-[460px] rounded border border-accent/60 bg-accent-soft/50 p-4">
      <p className="text-[13.5px] font-semibold">Guarda estos códigos de recuperación</p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink/65">
        Cada uno sirve una vez para entrar si pierdes el móvil. No se volverán a mostrar.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 rounded bg-surface px-4 py-3 font-mono text-[13px]">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <CopyButton text={text} />
        <button className="btn" onClick={download}>
          <DownloadSimpleIcon size={14} /> Descargar
        </button>
        <button className="btn btn-primary ml-auto" onClick={onDone}>
          Ya los he guardado
        </button>
      </div>
    </div>
  );
}

function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />} {copied ? 'Copiado' : label}
    </button>
  );
}

function CopyText({ text, mono }: { text: string; mono?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <code className={`min-w-0 flex-1 truncate rounded bg-ink/[.05] px-2.5 py-1.5 text-[12.5px] ${mono ? 'font-mono' : ''}`}>
        {text.replace(/(.{4})/g, '$1 ').trim()}
      </code>
      <CopyButton text={text} />
    </div>
  );
}

// ── Notificaciones ─────────────────────────────────────────────────────────

const NOTIFICATION_INFO: { key: NotificationKey; title: string; text: string }[] = [
  {
    key: 'newLogin',
    title: 'Inicio de sesión desde un dispositivo nuevo',
    text: 'Cuando alguien entra en tu cuenta desde un navegador o una extensión que no tenía la sesión abierta.',
  },
  {
    key: 'security',
    title: 'Cambios de seguridad',
    text: 'Cuando cambia tu contraseña o tu correo (el aviso va a la dirección antigua) o se activa o quita la verificación en dos pasos.',
  },
];

const ADMIN_NOTIFICATION_INFO: { key: NotificationKey; title: string; text: string }[] = [
  {
    key: 'adminNewMember',
    title: 'Cuentas nuevas',
    text: 'Cuando alguien se registra o otro administrador añade o invita a una persona.',
  },
  {
    key: 'adminLogin',
    title: 'Inicios de sesión del equipo',
    text: 'Cada vez que otra persona entra, con su dispositivo y su IP. Puede ser mucho correo si sois varios.',
  },
  {
    key: 'adminLoginBlocked',
    title: 'Demasiados intentos fallidos',
    text: 'Cuando una dirección IP queda bloqueada 15 minutos por fallar la contraseña o el código muchas veces.',
  },
];

function NotificationsSection({ user, onSection }: { user: User; onSection: (s: SettingsSection) => void }) {
  const q = useQuery({ queryKey: ['notifications'], queryFn: api.auth.notifications });
  const [saving, setSaving] = useState<NotificationKey | null>(null);
  if (!q.data) return null;
  const { prefs, mailEnabled } = q.data;
  const isAdmin = user.role === 'admin';

  const toggle = async (key: NotificationKey, value: boolean) => {
    setSaving(key);
    try {
      const res = await api.auth.updateNotifications({ [key]: value } as NotificationPrefs);
      queryClient.setQueryData(['notifications'], { prefs: res.prefs, mailEnabled });
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(null);
    }
  };

  const list = (items: typeof NOTIFICATION_INFO) => (
    <ul className="max-w-[560px] divide-y divide-ink/[.08] rounded border border-ink/10">
      {items.map((n) => (
        <li key={n.key}>
          <label className={`flex items-start gap-3 px-3.5 py-3 ${mailEnabled ? 'cursor-pointer' : 'opacity-55'}`}>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">{n.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink/55">{n.text}</span>
            </span>
            <Switch
              checked={!!prefs[n.key]}
              disabled={!mailEnabled || saving === n.key}
              onChange={(v) => toggle(n.key, v)}
              label={n.title}
            />
          </label>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {!mailEnabled && (
        <div className="mb-6 max-w-[560px] rounded border border-ink/15 bg-sunk px-3.5 py-3 text-[13px] leading-relaxed text-ink/70">
          Los avisos llegan por correo y este servidor aún no lo tiene configurado.{' '}
          {isAdmin ? (
            <button type="button" className="font-medium text-ink underline decoration-accent decoration-2 underline-offset-2" onClick={() => onSection('email')}>
              Configurar el correo
            </button>
          ) : (
            'Pídeselo a un administrador.'
          )}
        </div>
      )}
      <Block title="Tu cuenta" text={<>Te llegan a {user.email}.</>}>
        {list(NOTIFICATION_INFO)}
      </Block>
      {isAdmin && (
        <Block title="Administración" text="Avisos sobre la instancia. Cada administrador elige los suyos.">
          {list(ADMIN_NOTIFICATION_INFO)}
        </Block>
      )}
    </>
  );
}

/** Interruptor accesible (un checkbox con aspecto de interruptor). */
function Switch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <span className="relative mt-0.5 inline-flex shrink-0">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        className="peer absolute inset-0 z-10 cursor-pointer opacity-0 disabled:cursor-default"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className="h-5 w-9 rounded-full border border-ink/25 bg-ink/[.08] transition-colors peer-checked:border-ink peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
      />
      <span
        aria-hidden
        className="absolute top-[3px] left-[3px] size-3.5 rounded-full bg-surface shadow-[0_0_0_1px_rgba(10,10,10,.25)] transition-transform peer-checked:translate-x-4 peer-checked:bg-ink"
      />
    </span>
  );
}

// ── Apariencia ─────────────────────────────────────────────────────────────

function AppearanceSection() {
  const mode = useSyncExternalStore(subscribeTheme, getThemeMode);
  const options: { value: ThemeMode; label: string; icon: ReactNode }[] = [
    { value: 'system', label: 'Como el sistema', icon: <DesktopIcon size={20} /> },
    { value: 'light', label: 'Claro', icon: <SunIcon size={20} /> },
    { value: 'dark', label: 'Oscuro', icon: <MoonIcon size={20} /> },
  ];
  return (
    <Block title="Tema" text="Se guarda en este navegador. La extensión tiene su propio botón de tema.">
      <div role="radiogroup" aria-label="Tema" className="flex flex-wrap gap-3">
        {options.map((o) => (
          <button
            key={o.value}
            role="radio"
            aria-checked={mode === o.value}
            onClick={() => setThemeMode(o.value)}
            className={`flex w-36 flex-col items-center gap-2 rounded-md border px-3 py-4 text-[13px] ${
              mode === o.value ? 'border-ink/70 bg-accent-soft/50 font-semibold' : 'border-ink/15 hover:border-ink/35'
            }`}
          >
            <span className="text-ink/70">{o.icon}</span>
            {o.label}
          </button>
        ))}
      </div>
    </Block>
  );
}

// ── General (admin) ────────────────────────────────────────────────────────

function useAdminSettings() {
  return useQuery({ queryKey: ['admin-settings'], queryFn: () => api.admin.settings().then((r) => r.settings) });
}

async function saveSettings(patch: Parameters<typeof api.admin.updateSettings>[0], ok: string) {
  const { settings } = await api.admin.updateSettings(patch);
  queryClient.setQueryData(['admin-settings'], settings);
  await queryClient.invalidateQueries({ queryKey: ['auth-status'] });
  void queryClient.invalidateQueries({ queryKey: ['usage'] });
  toast.ok(ok);
  return settings;
}

function GeneralSection(props: { mailEnabled: boolean; onSection: (s: SettingsSection) => void }) {
  const settings = useAdminSettings();
  if (!settings.data) return null;
  return <GeneralForm initial={settings.data} {...props} />;
}

function GeneralForm({
  initial,
  mailEnabled,
  onSection,
}: {
  initial: AppSettings;
  mailEnabled: boolean;
  onSection: (s: SettingsSection) => void;
}) {
  const [name, setName] = useState(initial.instanceName);
  const [url, setUrl] = useState(initial.publicUrl);
  const [open, setOpen] = useState(initial.registrationOpen);
  const [verify, setVerify] = useState(initial.requireEmailVerification);
  const [maxUsers, setMaxUsers] = useState(String(initial.maxUsers || ''));
  const [maxBookmarks, setMaxBookmarks] = useState(String(initial.maxBookmarksPerUser || ''));
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await saveSettings(
        {
          instanceName: name.trim(),
          publicUrl: url.trim(),
          registrationOpen: open,
          requireEmailVerification: verify,
          maxUsers: Number(maxUsers),
          maxBookmarksPerUser: Number(maxBookmarks),
        },
        'Ajustes guardados',
      );
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <Block title="Instancia">
        <div className="space-y-4">
          <Field label="Nombre" htmlFor="g-name" hint="Sale en la pantalla de entrada, en los correos y en la app de autenticación.">
            <input id="g-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          </Field>
          <Field
            label="Dirección pública"
            htmlFor="g-url"
            hint={
              <>
                La que usáis para entrar, p. ej. <code>https://estante.tudominio.com</code>. Se usa en los enlaces de los
                correos. Vacía = la dirección desde la que se hace cada petición.
              </>
            }
          >
            <input id="g-url" type="url" className="input" placeholder={location.origin} value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
        </div>
      </Block>
      <Block title="Registro">
        <label className="flex max-w-[520px] items-start gap-2.5 text-[13.5px]">
          <input type="checkbox" className="mt-1 accent-ink" checked={open} onChange={(e) => setOpen(e.target.checked)} />
          <span>
            Cualquiera puede crearse una cuenta
            <span className="block text-xs leading-relaxed text-ink/50">
              Si está desactivado, solo los administradores añaden gente desde Equipo. Lo más seguro si Estante está en
              internet.
            </span>
          </span>
        </label>
        <label className={`mt-4 flex max-w-[520px] items-start gap-2.5 text-[13.5px] ${mailEnabled ? '' : 'opacity-60'}`}>
          <input
            type="checkbox"
            className="mt-1 accent-ink"
            checked={verify}
            disabled={!mailEnabled}
            onChange={(e) => setVerify(e.target.checked)}
          />
          <span>
            Las cuentas nuevas tienen que confirmar su correo
            <span className="block text-xs leading-relaxed text-ink/50">
              {mailEnabled ? (
                <>
                  Hasta que no abran el enlace que les llega no pueden entrar. Vale para quien se registra y para quien
                  añadís con contraseña (las invitaciones ya se confirman al elegir la contraseña). Si un miembro cambia su
                  correo, también tendrá que confirmarlo. Los administradores nunca se quedan fuera.
                </>
              ) : (
                <>
                  Necesita el correo.{' '}
                  <button type="button" className="underline underline-offset-2" onClick={() => onSection('email')}>
                    Configúralo en Correo
                  </button>
                  .
                </>
              )}
            </span>
          </span>
        </label>
      </Block>
      <Block title="Límites" text="Para que nadie llene el servidor si el registro está abierto. Vacío = sin límite.">
        <div className="space-y-4">
          <Field label="Cuentas como máximo" htmlFor="g-users" hint="Al llegar, el registro se cierra solo. Desde Equipo puedes seguir añadiendo gente.">
            <input id="g-users" type="number" min={0} max={1000000} className="input" placeholder="Sin límite" value={maxUsers} onChange={(e) => setMaxUsers(e.target.value)} />
          </Field>
          <Field label="Marcadores por cuenta" htmlFor="g-marks" hint="Cuenta también la papelera. Se aplica a todo el mundo, incluidos los administradores.">
            <input id="g-marks" type="number" min={0} max={1000000} className="input" placeholder="Sin límite" value={maxBookmarks} onChange={(e) => setMaxBookmarks(e.target.value)} />
          </Field>
        </div>
      </Block>
      <button className="btn btn-primary mt-6" disabled={busy}>
        {busy ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  );
}

// ── Correo (admin) ─────────────────────────────────────────────────────────

function EmailSection({ user }: { user: User }) {
  const settings = useAdminSettings();
  if (!settings.data) return null;
  return <EmailForm initial={settings.data.smtp} me={user} />;
}

type Security = 'tls' | 'starttls';
const DEFAULT_PORT: Record<Security, number> = { tls: 465, starttls: 587 };

function EmailForm({ initial, me }: { initial: AppSettings['smtp']; me: User }) {
  const [host, setHost] = useState(initial?.host ?? '');
  const [security, setSecurity] = useState<Security>(initial?.secure === false ? 'starttls' : initial ? 'tls' : 'starttls');
  const [port, setPort] = useState(String(initial?.port ?? 587));
  const [user, setUser] = useState(initial?.user ?? '');
  const [pass, setPass] = useState('');
  const [from, setFrom] = useState(initial?.from ?? '');
  const [busy, setBusy] = useState<'save' | 'test' | 'remove' | null>(null);
  const [hasPassword, setHasPassword] = useState(!!initial?.hasPassword);
  const [configured, setConfigured] = useState(!!initial);

  // Al cambiar el tipo de seguridad, poner su puerto típico si tenías el otro.
  useEffect(() => {
    setPort((p) => (Object.values(DEFAULT_PORT).map(String).includes(p) ? String(DEFAULT_PORT[security]) : p));
  }, [security]);

  const smtp = (): SmtpSettings => ({
    host: host.trim(),
    port: Number(port),
    secure: security === 'tls',
    user: user.trim(),
    pass,
    from: from.trim(),
  });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('save');
    try {
      const s = await saveSettings({ smtp: smtp() }, 'Correo guardado');
      setPass('');
      setHasPassword(!!s.smtp?.hasPassword);
      setConfigured(true);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy('test');
    try {
      const { to } = await api.admin.testEmail({ smtp: smtp() });
      toast.ok(`Correo de prueba enviado a ${to}`);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('remove');
    try {
      await saveSettings({ smtp: null }, 'Configuración de correo quitada');
      setConfigured(false);
      setHasPassword(false);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={save}>
      <Block
        title="Servidor SMTP"
        text={
          <>
            Para mandar invitaciones y enlaces de «¿Olvidaste tu contraseña?». Sirve el de tu proveedor de correo o un
            servicio como Brevo, Mailgun, Resend o Amazon SES.{' '}
            <span className={configured ? 'font-medium text-ok' : 'font-medium text-ink/70'}>
              {configured ? 'Configurado.' : 'Sin configurar.'}
            </span>
          </>
        }
      >
        <div className="grid max-w-[560px] grid-cols-2 gap-3 sm:grid-cols-[1fr_150px_100px]">
          <div className="col-span-2 sm:col-span-1">
            <label className="label" htmlFor="m-host">Servidor</label>
            <input id="m-host" className="input" placeholder="smtp.tudominio.com" value={host} onChange={(e) => setHost(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="m-sec">Seguridad</label>
            <select id="m-sec" className="input" value={security} onChange={(e) => setSecurity(e.target.value as Security)}>
              <option value="starttls">STARTTLS</option>
              <option value="tls">SSL/TLS</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="m-port">Puerto</label>
            <input id="m-port" className="input" inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} required />
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-3 sm:col-span-3">
            <div>
              <label className="label" htmlFor="m-user">Usuario</label>
              <input id="m-user" className="input" autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="m-pass">Contraseña</label>
              <PasswordInput
                id="m-pass"
                autoComplete="new-password"
                placeholder={hasPassword ? '•••••••• (guardada)' : ''}
                value={pass}
                onChange={(e) => setPass(e.target.value)}
              />
            </div>
          </div>
          <div className="col-span-3">
            <label className="label" htmlFor="m-from">Remitente</label>
            <input
              id="m-from"
              className="input"
              placeholder="Estante <estante@tudominio.com>"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              required
            />
            <p className="mt-1.5 text-xs text-ink/50">Tiene que ser una dirección que tu servidor SMTP permita usar.</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!!busy}>
            {busy === 'save' ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" className="btn" disabled={!!busy || !host || !from} onClick={test}>
            <EnvelopeSimpleIcon size={14} /> {busy === 'test' ? 'Enviando…' : `Enviar prueba a ${me.email}`}
          </button>
          {configured && (
            <button type="button" className="btn btn-ghost ml-auto text-danger" disabled={!!busy} onClick={remove}>
              Quitar configuración
            </button>
          )}
        </div>
      </Block>
    </form>
  );
}
