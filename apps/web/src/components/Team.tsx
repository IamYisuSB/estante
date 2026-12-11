import type { Role, TeamMember, User } from "@estante/shared";
import {
  ArrowsClockwiseIcon,
  CheckIcon,
  CopyIcon,
  DotsThreeIcon,
  KeyIcon,
  ShieldCheckIcon,
  ShieldSlashIcon,
  TrashIcon,
  UserPlusIcon,
} from "@phosphor-icons/react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, queryClient } from "../lib/api";
import { formatDate, initials, plural } from "../lib/format";
import { toast } from "../lib/toast";
import { ConfirmDialog, Modal } from "./ui";

/** Contraseña aleatoria fácil de dictar (sin 0/O, 1/l/I). */
function generatePassword(length = 14) {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return [...bytes].map((b) => chars[b % chars.length]).join("");
}

const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador",
  member: "Miembro",
};

// ── Mi cuenta ──────────────────────────────────────────────────────────────

export function AccountDialog({
  user,
  open,
  onOpenChange,
}: {
  user: User;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [name, setName] = useState(user.name);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = (o: boolean) => {
    if (o) setName(user.name);
    setCurrent("");
    setNext("");
    onOpenChange(o);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { user: updated } = await api.auth.updateMe({
        name: name.trim() !== user.name ? name.trim() : undefined,
        currentPassword: next ? current : undefined,
        newPassword: next || undefined,
      });
      queryClient.setQueryData(["me"], updated);
      toast.ok(
        next
          ? "Contraseña cambiada. Se han cerrado tus otras sesiones."
          : "Cuenta actualizada",
      );
      reset(false);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={reset} title="Mi cuenta" width={420}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="acc-name">
            Nombre
          </label>
          <input
            id="acc-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={80}
          />
        </div>
        <div>
          <span className="label">Email</span>
          <p className="text-[13px] text-ink/70">
            {user.email} · {ROLE_LABEL[user.role] ?? "Miembro"}
          </p>
        </div>
        <fieldset className="space-y-3 border-t border-ink/10 pt-4">
          <legend className="sr-only">Cambiar contraseña</legend>
          <p className="text-xs text-ink/55">
            Cambiar contraseña (déjalo vacío para no cambiarla)
          </p>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            placeholder="Contraseña actual"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required={!!next}
          />
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            placeholder="Contraseña nueva (mín. 8)"
            minLength={8}
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={() => reset(false)}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── Equipo (solo administradores) ──────────────────────────────────────────

type Credentials = { email: string; password: string; isNew: boolean };

export function TeamDialog({
  me,
  open,
  onOpenChange,
}: {
  me: User;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const team = useQuery({
    queryKey: ["team"],
    queryFn: () => api.admin.users(),
    enabled: open,
  });
  const [adding, setAdding] = useState(false);
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [toDelete, setToDelete] = useState<TeamMember | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["team"] });
  const update = useMutation({
    mutationFn: ({
      id,
      ...data
    }: {
      id: string;
      role?: Role;
      password?: string;
    }) => api.admin.updateUser(id, data),
    onSuccess: refresh,
    onError: (err) => toast.error(err),
  });

  const users = team.data?.users ?? [];
  const close = (o: boolean) => {
    if (!o) {
      setAdding(false);
      setCreds(null);
    }
    onOpenChange(o);
  };

  return (
    <Modal open={open} onOpenChange={close} title="Equipo" width={620}>
      <p className="-mt-2 mb-4 text-[13px] leading-relaxed text-ink/60">
        Cada persona tiene su propia biblioteca privada. Los administradores
        pueden añadir y gestionar cuentas.
      </p>

      {creds && <CredentialsBox creds={creds} onClose={() => setCreds(null)} />}

      <ul className="max-h-[46vh] divide-y divide-ink/[.08] overflow-y-auto rounded border border-ink/10">
        {team.isLoading && (
          <li className="px-3 py-4 text-[13px] text-ink/50">Cargando…</li>
        )}
        {users.map((u) => (
          <li key={u.id} className="flex items-center gap-3 px-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink/[.07] text-[11.5px] font-semibold text-ink/70">
              {initials(u.name)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center gap-2 text-[13.5px]">
                <span className="truncate font-medium">{u.name}</span>
                {u.id === me.id && (
                  <span className="text-xs text-ink/45">(tú)</span>
                )}
                {u.role === "admin" && (
                  <span className="rounded-[2px] bg-accent-soft px-1.5 py-px text-[11px] font-medium">
                    Admin
                  </span>
                )}
              </div>
              <div className="mt-0.5 truncate text-xs text-ink/50">
                {u.email} · {plural(u.bookmarks, "marcador", "marcadores")} ·
                desde {formatDate(u.createdAt)}
              </div>
            </div>
            <MemberMenu
              member={u}
              isMe={u.id === me.id}
              onRole={(role) =>
                update.mutate(
                  { id: u.id, role },
                  {
                    onSuccess: () =>
                      toast.ok(
                        `${u.name} ahora es ${ROLE_LABEL[role].toLowerCase()}`,
                      ),
                  },
                )
              }
              onResetPassword={() => {
                const password = generatePassword();
                update.mutate(
                  { id: u.id, password },
                  {
                    onSuccess: () =>
                      setCreds({ email: u.email, password, isNew: false }),
                  },
                );
              }}
              onDelete={() => setToDelete(u)}
            />
          </li>
        ))}
      </ul>

      {adding ? (
        <AddMember
          onCancel={() => setAdding(false)}
          onCreated={(c) => {
            setAdding(false);
            setCreds(c);
            refresh();
          }}
        />
      ) : (
        <button
          className="btn mt-4"
          onClick={() => (setAdding(true), setCreds(null))}
        >
          <UserPlusIcon size={15} /> Añadir persona
        </button>
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Eliminar cuenta"
        body={
          toDelete && (
            <>
              Se borrará la cuenta de <b>{toDelete.name}</b> ({toDelete.email})
              junto con sus{" "}
              {plural(toDelete.bookmarks, "marcador", "marcadores")}, carpetas y
              etiquetas. No se puede deshacer.
            </>
          )
        }
        confirmLabel="Eliminar cuenta"
        onConfirm={async () => {
          try {
            await api.admin.removeUser(toDelete!.id);
            toast.ok("Cuenta eliminada");
            setToDelete(null);
            refresh();
          } catch (err) {
            toast.error(err);
          }
        }}
      />
    </Modal>
  );
}

function MemberMenu({
  member,
  isMe,
  onRole,
  onResetPassword,
  onDelete,
}: {
  member: TeamMember;
  isMe: boolean;
  onRole: (role: Role) => void;
  onResetPassword: () => void;
  onDelete: () => void;
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label={`Opciones de ${member.name}`}
        className="grid size-8 place-items-center rounded text-ink/50 outline-none hover:bg-ink/[.06] hover:text-ink"
      >
        <DotsThreeIcon size={18} weight="bold" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className="menu z-[60]">
          {member.role === "admin" ? (
            <Menu.Item className="menu-item" onSelect={() => onRole("member")}>
              <ShieldSlashIcon size={14} /> Quitar administrador
            </Menu.Item>
          ) : (
            <Menu.Item className="menu-item" onSelect={() => onRole("admin")}>
              <ShieldCheckIcon size={14} /> Hacer administrador
            </Menu.Item>
          )}
          {!isMe && (
            <Menu.Item className="menu-item" onSelect={onResetPassword}>
              <KeyIcon size={14} /> Restablecer contraseña
            </Menu.Item>
          )}
          {!isMe && (
            <>
              <Menu.Separator className="menu-sep" />
              <Menu.Item
                className="menu-item text-danger data-[highlighted]:text-danger"
                onSelect={onDelete}
              >
                <TrashIcon size={14} /> Eliminar cuenta
              </Menu.Item>
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function AddMember({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (c: Credentials) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [password, setPassword] = useState(generatePassword);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { user } = await api.admin.createUser({
        name: name.trim(),
        email: email.trim(),
        role,
        password,
      });
      onCreated({ email: user.email, password, isNew: true });
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="mt-4 space-y-3 rounded border border-ink/15 bg-sunk p-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="m-name">
            Nombre
          </label>
          <input
            id="m-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={80}
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="m-email">
            Email
          </label>
          <input
            id="m-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="m-pass">
            Contraseña inicial
          </label>
          <div className="flex gap-1.5">
            <input
              id="m-pass"
              className="input font-mono"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            <button
              type="button"
              className="btn shrink-0"
              onClick={() => setPassword(generatePassword())}
              title="Generar otra"
            >
              <ArrowsClockwiseIcon size={14} />
            </button>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="m-role">
            Rol
          </label>
          <select
            id="m-role"
            className="input"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            <option value="member">Miembro</option>
            <option value="admin">Administrador</option>
          </select>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Creando…" : "Crear cuenta"}
        </button>
      </div>
    </form>
  );
}

/** Datos para pasarle a la persona (se muestran una sola vez). */
function CredentialsBox({
  creds,
  onClose,
}: {
  creds: Credentials;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const text = `Estante: ${location.origin}\nEmail: ${creds.email}\nContraseña: ${creds.password}`;
  return (
    <div className="mb-4 rounded border border-ok/40 bg-ok/[.07] p-3.5 text-[13px]">
      <p className="mb-2 font-medium">
        {creds.isNew ? "Cuenta creada." : "Contraseña restablecida."} Pásale
        estos datos (no se volverán a mostrar):
      </p>
      <pre className="rounded bg-surface px-3 py-2 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap">
        {text}
      </pre>
      <p className="mt-2 text-xs text-ink/55">
        Podrá cambiar la contraseña desde «Mi cuenta».
      </p>
      <div className="mt-2.5 flex gap-2">
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          }}
        >
          {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}{" "}
          {copied ? "Copiado" : "Copiar"}
        </button>
        <button className="btn btn-ghost" onClick={onClose}>
          Hecho
        </button>
      </div>
    </div>
  );
}
