import type { Role, TeamMember, User } from '@estante/shared';
import {
  ArrowsClockwiseIcon,
  CheckIcon,
  CopyIcon,
  DotsThreeIcon,
  EnvelopeSimpleIcon,
  PaperPlaneTiltIcon,
  SealCheckIcon,
  KeyIcon,
  LinkSimpleIcon,
  ShieldCheckIcon,
  ShieldSlashIcon,
  TrashIcon,
  UserPlusIcon,
} from '@phosphor-icons/react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, queryClient } from '../lib/api';
import { formatDate, initials, plural } from '../lib/format';
import { toast } from '../lib/toast';
import { ConfirmDialog, PromptDialog } from './ui';

/** Contraseña aleatoria fácil de dictar (sin 0/O, 1/l/I). */
export function generatePassword(length = 14) {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return [...bytes].map((b) => chars[b % chars.length]).join('');
}

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador', member: 'Miembro' };

type Credentials = {
  email: string;
  isNew: boolean;
  verificationSent?: boolean;
} & ({ password: string; linkToken?: undefined } | { linkToken: string; password?: undefined });
type Dialog = { kind: 'email' | 'delete' | 'twofactor'; member: TeamMember } | null;

/** Ajustes → Equipo (solo administradores). */
export function TeamSection({ me, mailEnabled }: { me: User; mailEnabled: boolean }) {
  const team = useQuery({ queryKey: ['team'], queryFn: () => api.admin.users() });
  const [adding, setAdding] = useState(false);
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['team'] });
  const update = useMutation({
    mutationFn: ({ id, ...data }: { id: string; role?: Role; password?: string; email?: string }) =>
      api.admin.updateUser(id, data),
    onSuccess: async ({ user }) => {
      await refresh();
      // Si me he cambiado el email a mí mismo, actualizar la sesión.
      if (user.id === me.id) queryClient.setQueryData(['me'], { ...me, email: user.email, role: user.role });
    },
    onError: (err) => toast.error(err),
  });

  const users = team.data?.users ?? [];

  return (
    <div>
      <p className="mb-4 max-w-[560px] text-[13px] leading-relaxed text-ink/60">
        Cada persona tiene su propia biblioteca privada: nadie ve los marcadores de los demás, tampoco los administradores.
      </p>
      {creds && <CredentialsBox creds={creds} onClose={() => setCreds(null)} />}

      <ul className="divide-y divide-ink/[.08] rounded border border-ink/10">
        {team.isLoading && <li className="px-3 py-4 text-[13px] text-ink/50">Cargando…</li>}
        {users.map((u) => (
          <li key={u.id} className="flex items-center gap-3 px-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink/[.07] text-[11.5px] font-semibold text-ink/70">
              {initials(u.name)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center gap-2 text-[13.5px]">
                <span className="truncate font-medium">{u.name}</span>
                {u.id === me.id && <span className="text-xs text-ink/45">(tú)</span>}
                {u.role === 'admin' && <span className="rounded-[2px] bg-accent-soft px-1.5 py-px text-[11px] font-medium">Admin</span>}
                {u.twoFactor && (
                  <span title="Tiene el doble factor activado" className="text-ok">
                    <ShieldCheckIcon size={14} weight="fill" />
                  </span>
                )}
                {!u.emailVerified && (
                  <span
                    title="Todavía no ha abierto el enlace para confirmar su correo"
                    className="rounded-[2px] border border-ink/20 px-1.5 py-px text-[11px] text-ink/60"
                  >
                    Correo sin confirmar
                  </span>
                )}
              </div>
              <div className="mt-0.5 truncate text-xs text-ink/50">
                {u.email} · {plural(u.bookmarks, 'marcador', 'marcadores')} · desde {formatDate(u.createdAt)}
              </div>
            </div>
            <Menu.Root modal={false}>
              <Menu.Trigger
                aria-label={`Opciones de ${u.name}`}
                className="grid size-8 place-items-center rounded text-ink/50 outline-none hover:bg-ink/[.06] hover:text-ink"
              >
                <DotsThreeIcon size={18} weight="bold" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={4} className="menu">
                  <Menu.Item className="menu-item" onSelect={() => setDialog({ kind: 'email', member: u })}>
                    <EnvelopeSimpleIcon size={14} /> Cambiar email
                  </Menu.Item>
                  {u.role === 'admin' ? (
                    <Menu.Item
                      className="menu-item"
                      onSelect={() =>
                        update.mutate({ id: u.id, role: 'member' }, { onSuccess: () => toast.ok(`${u.name} ya no es administrador`) })
                      }
                    >
                      <ShieldSlashIcon size={14} /> Quitar administrador
                    </Menu.Item>
                  ) : (
                    <Menu.Item
                      className="menu-item"
                      onSelect={() =>
                        update.mutate({ id: u.id, role: 'admin' }, { onSuccess: () => toast.ok(`${u.name} ahora es administrador`) })
                      }
                    >
                      <ShieldCheckIcon size={14} /> Hacer administrador
                    </Menu.Item>
                  )}
                  {u.id !== me.id && (
                    <Menu.Item
                      className="menu-item"
                      onSelect={() =>
                        api.admin.passwordLink(u.id).then(
                          ({ linkToken }) => setCreds({ email: u.email, linkToken, isNew: false }),
                          (err) => toast.error(err),
                        )
                      }
                    >
                      <LinkSimpleIcon size={14} /> Enlace para elegir contraseña
                    </Menu.Item>
                  )}
                  {u.id !== me.id && (
                    <Menu.Item
                      className="menu-item"
                      onSelect={() => {
                        const password = generatePassword();
                        update.mutate(
                          { id: u.id, password },
                          { onSuccess: () => setCreds({ email: u.email, password, isNew: false }) },
                        );
                      }}
                    >
                      <KeyIcon size={14} /> Restablecer contraseña
                    </Menu.Item>
                  )}
                  {!u.emailVerified && (
                    <>
                      {mailEnabled && (
                        <Menu.Item
                          className="menu-item"
                          onSelect={() =>
                            api.admin.sendVerification(u.id).then(
                              () => toast.ok(`Enlace enviado a ${u.email}`),
                              (err) => toast.error(err),
                            )
                          }
                        >
                          <PaperPlaneTiltIcon size={14} /> Reenviar confirmación
                        </Menu.Item>
                      )}
                      <Menu.Item
                        className="menu-item"
                        onSelect={() =>
                          api.admin.markVerified(u.id).then(
                            () => (refresh(), toast.ok(`Correo de ${u.name} confirmado`)),
                            (err) => toast.error(err),
                          )
                        }
                      >
                        <SealCheckIcon size={14} /> Dar el correo por confirmado
                      </Menu.Item>
                    </>
                  )}
                  {u.twoFactor && u.id !== me.id && (
                    <Menu.Item className="menu-item" onSelect={() => setDialog({ kind: 'twofactor', member: u })}>
                      <ShieldSlashIcon size={14} /> Quitar doble factor
                    </Menu.Item>
                  )}
                  {u.id !== me.id && (
                    <>
                      <Menu.Separator className="menu-sep" />
                      <Menu.Item
                        className="menu-item text-danger data-[highlighted]:text-danger"
                        onSelect={() => setDialog({ kind: 'delete', member: u })}
                      >
                        <TrashIcon size={14} /> Eliminar cuenta
                      </Menu.Item>
                    </>
                  )}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </li>
        ))}
      </ul>

      {adding ? (
        <AddMember
          mailEnabled={mailEnabled}
          onCancel={() => setAdding(false)}
          onCreated={(c) => {
            setAdding(false);
            setCreds(c);
            refresh();
          }}
        />
      ) : (
        <button className="btn mt-4" onClick={() => (setAdding(true), setCreds(null))}>
          <UserPlusIcon size={15} /> Añadir persona
        </button>
      )}

      <PromptDialog
        open={dialog?.kind === 'email'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Email de ${dialog?.member.name ?? ''}`}
        label="Nuevo email"
        initial={dialog?.member.email ?? ''}
        submitLabel="Cambiar"
        onSubmit={async (email) => {
          const m = dialog!.member;
          await update.mutateAsync({ id: m.id, email });
          toast.ok(`Email cambiado a ${email.trim().toLowerCase()}`);
          setDialog(null);
        }}
      />

      <ConfirmDialog
        open={dialog?.kind === 'twofactor'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Quitar doble factor"
        body={
          dialog && (
            <>
              <b>{dialog.member.name}</b> podrá entrar solo con su contraseña y se cerrarán sus sesiones abiertas. Hazlo si ha
              perdido el móvil y sus códigos de recuperación; después podrá volver a activarlo.
            </>
          )
        }
        confirmLabel="Quitar doble factor"
        onConfirm={async () => {
          try {
            await api.admin.resetTwoFactor(dialog!.member.id);
            toast.ok('Doble factor desactivado');
            setDialog(null);
            refresh();
          } catch (err) {
            toast.error(err);
          }
        }}
      />

      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Eliminar cuenta"
        body={
          dialog && (
            <>
              Se borrará la cuenta de <b>{dialog.member.name}</b> ({dialog.member.email}) junto con sus{' '}
              {plural(dialog.member.bookmarks, 'marcador', 'marcadores')}, carpetas y etiquetas. No se puede deshacer.
            </>
          )
        }
        confirmLabel="Eliminar cuenta"
        onConfirm={async () => {
          try {
            await api.admin.removeUser(dialog!.member.id);
            toast.ok('Cuenta eliminada');
            setDialog(null);
            refresh();
          } catch (err) {
            toast.error(err);
          }
        }}
      />
    </div>
  );
}

type Access = 'link' | 'email' | 'password';
const ACCESS: { value: Access; title: string; text: string }[] = [
  { value: 'link', title: 'Con un enlace que le paso yo', text: 'Lo copias y se lo mandas por donde quieras. Elige su contraseña al abrirlo (caduca en 7 días).' },
  { value: 'email', title: 'Con una invitación por correo', text: 'Le llega el mismo enlace a su correo.' },
  { value: 'password', title: 'Con una contraseña que pongo yo', text: 'Se la pasas tú y la podrá cambiar después.' },
];

function AddMember({
  mailEnabled,
  onCancel,
  onCreated,
}: {
  mailEnabled: boolean;
  onCancel: () => void;
  onCreated: (c: Credentials | null) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [access, setAccess] = useState<Access>(mailEnabled ? 'email' : 'link');
  const [password, setPassword] = useState(generatePassword);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { user, verificationSent, linkToken } = await api.admin.createUser({
        name: name.trim(),
        email: email.trim(),
        role,
        ...(access === 'email' ? { invite: true } : access === 'link' ? { link: true } : { password }),
      });
      if (access === 'email') {
        toast.ok(`Invitación enviada a ${user.email}`);
        onCreated(null);
      } else if (linkToken) onCreated({ email: user.email, linkToken, isNew: true });
      else onCreated({ email: user.email, password, isNew: true, verificationSent });
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 rounded border border-ink/15 bg-sunk p-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="m-name">Nombre</label>
          <input id="m-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="m-email">Email</label>
          <input id="m-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="m-role">Rol</label>
          <select id="m-role" className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="member">Miembro</option>
            <option value="admin">Administrador</option>
          </select>
        </div>
        {access === 'password' && (
          <div>
            <label className="label" htmlFor="m-pass">Contraseña inicial</label>
            <div className="flex gap-1.5">
              <input
                id="m-pass"
                className="input font-mono"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
              <button type="button" className="btn shrink-0" onClick={() => setPassword(generatePassword())} title="Generar otra">
                <ArrowsClockwiseIcon size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
      <fieldset className="space-y-2">
        <legend className="label">¿Cómo va a entrar?</legend>
        {ACCESS.map((a) => {
          const off = a.value === 'email' && !mailEnabled;
          return (
            <label key={a.value} className={`flex items-start gap-2 text-[13px] ${off ? 'opacity-60' : ''}`}>
              <input
                type="radio"
                name="m-access"
                className="mt-0.5 accent-ink"
                checked={access === a.value}
                disabled={off}
                onChange={() => setAccess(a.value)}
              />
              <span>
                {a.title}
                <span className="block text-xs text-ink/50">{off ? 'Configura antes el correo en Ajustes → Correo.' : a.text}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Creando…' : access === 'email' ? 'Enviar invitación' : access === 'link' ? 'Crear cuenta y enlace' : 'Crear cuenta'}
        </button>
      </div>
    </form>
  );
}

/** Datos para pasarle a la persona (se muestran una sola vez). */
function CredentialsBox({ creds, onClose }: { creds: Credentials; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const isLink = creds.linkToken !== undefined;
  const text = isLink
    ? `${location.origin}/?reset=${creds.linkToken}`
    : `Estante: ${location.origin}\nEmail: ${creds.email}\nContraseña: ${creds.password}`;
  return (
    <div className="mb-4 rounded border border-ok/40 bg-ok/[.07] p-3.5 text-[13px]">
      <p className="mb-2 font-medium">
        {isLink
          ? `${creds.isNew ? 'Cuenta creada. ' : ''}Pásale este enlace a ${creds.email} (no se volverá a mostrar):`
          : `${creds.isNew ? 'Cuenta creada.' : 'Contraseña restablecida.'} Pásale estos datos (no se volverán a mostrar):`}
      </p>
      <pre className="rounded bg-surface px-3 py-2 font-mono text-[12.5px] leading-relaxed break-all whitespace-pre-wrap">{text}</pre>
      <p className="mt-2 text-xs text-ink/55">
        {creds.verificationSent && 'Antes de entrar tendrá que confirmar su correo con el enlace que le hemos mandado. '}
        {isLink
          ? `Al abrirlo elegirá su contraseña. Vale una sola vez y caduca en ${creds.isNew ? '7 días' : '24 horas'}. Quien tenga el enlace puede usarlo: mándaselo solo a esa persona.`
          : 'Podrá cambiar la contraseña desde Ajustes → Seguridad.'}
      </p>
      <div className="mt-2.5 flex gap-2">
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          }}
        >
          {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />} {copied ? 'Copiado' : 'Copiar'}
        </button>
        <button className="btn btn-ghost" onClick={onClose}>
          Hecho
        </button>
      </div>
    </div>
  );
}
