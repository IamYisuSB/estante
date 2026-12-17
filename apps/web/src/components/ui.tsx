import { flattenTree, type FolderNode } from '@estante/shared';
import { normalizeTag, suggestTags, tagKey } from '@estante/shared';
import { CheckIcon, EyeIcon, EyeSlashIcon, FolderSimpleIcon, GlobeSimpleIcon, PlusIcon, TrayIcon, XIcon } from '@phosphor-icons/react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useEffect, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { useTags } from '../lib/queries';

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

// ── Favicon con respaldo ───────────────────────────────────────────────────

export function Favicon({ src, size = 12, className = '' }: { src: string | null; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) {
    return <GlobeSimpleIcon size={size} className={`shrink-0 text-ink/35 ${className}`} />;
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-[2px] object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

// ── Ventana modal centrada ─────────────────────────────────────────────────

export function Modal({
  open,
  onOpenChange,
  title,
  children,
  width = 440,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  width?: number;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#3d3a33]/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-32px)] -translate-x-1/2 rounded-md border border-ink/20 bg-surface p-6 shadow-[4px_4px_0_rgba(10,10,10,.12)] outline-none"
          style={{ maxWidth: width }}
        >
          <div className="mb-5 flex items-center justify-between">
            <Dialog.Title className="font-serif text-xl">{title}</Dialog.Title>
            <Dialog.Close className="btn btn-ghost size-8 justify-center px-0" aria-label="Cerrar">
              <XIcon size={16} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Pide un nombre (nueva carpeta, renombrar…). */
export function PromptDialog({
  open,
  onOpenChange,
  title,
  label,
  initial = '',
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  label: string;
  initial?: string;
  submitLabel: string;
  onSubmit: (value: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    try {
      await onSubmit(value.trim());
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} width={400}>
      <form onSubmit={submit}>
        <label className="label" htmlFor="prompt-input">{label}</label>
        <input id="prompt-input" className="input" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        <div className="mt-5 flex justify-end gap-2">
          <Dialog.Close className="btn" type="button">Cancelar</Dialog.Close>
          <button className="btn btn-primary" disabled={busy || !value.trim()}>{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} width={420}>
      <div className="text-[13.5px] leading-relaxed text-ink/70">{body}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Dialog.Close className="btn">Cancelar</Dialog.Close>
        <button
          className="btn btn-danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
              onOpenChange(false);
            } finally {
              setBusy(false);
            }
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

// ── Selector de carpeta (menú desplegable) ─────────────────────────────────

export function FolderPicker({
  roots,
  value,
  onChange,
  children,
  align = 'end',
}: {
  roots: FolderNode[];
  /** Carpeta actual (se marca con ✓). undefined = ninguna marcada. */
  value?: string | null;
  onChange: (folderId: string | null) => void;
  children: ReactNode;
  align?: 'start' | 'end';
}) {
  const flat = flattenTree(roots);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align={align} sideOffset={4} className="menu max-h-80 overflow-y-auto">
          <Menu.Item className="menu-item" onSelect={() => onChange(null)}>
            <TrayIcon size={14} className="text-ink/45" />
            <span className="flex-1">Sin carpeta</span>
            {value === null && <CheckIcon size={13} />}
          </Menu.Item>
          {flat.length > 0 && <Menu.Separator className="menu-sep" />}
          {flat.map((f) => (
            <Menu.Item key={f.id} className="menu-item" onSelect={() => onChange(f.id)}>
              <span style={{ width: f.depth * 14 }} className="shrink-0" />
              <FolderSimpleIcon size={14} className="text-ink/45" />
              <span className="flex-1 truncate">{f.name}</span>
              {value === f.id && <CheckIcon size={13} />}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/**
 * Campo para escribir una etiqueta con sugerencias de las que ya tienes.
 * Enter/Tab: elige la sugerencia marcada (o crea la escrita). Flechas: moverse.
 * Si lo escrito coincide con una existente salvo tildes/mayúsculas, usa la existente.
 */
export function TagCombo({
  folderId,
  exclude,
  onPick,
  onEscape,
  onBackspaceEmpty,
  onBlur,
  autoFocus,
  placeholder,
  id,
  className = '',
}: {
  /** Carpeta elegida: sus etiquetas salen primero en las sugerencias. */
  folderId?: string | null;
  exclude: string[];
  onPick: (name: string) => void;
  onEscape?: () => void;
  onBackspaceEmpty?: () => void;
  /** Al salir del campo, con lo que quedara escrito (ya resuelto a una etiqueta existente si coincide). */
  onBlur?: (pending: string | null) => void;
  autoFocus?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
}) {
  const all = useTags().data?.tags ?? [];
  const inFolder = useTags(folderId ?? undefined, !!folderId).data?.tags ?? [];
  const [draft, setDraft] = useState('');
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);

  const key = tagKey(draft);
  // Primero las de la carpeta elegida, luego el resto.
  const fromFolder = folderId ? suggestTags(inFolder, draft, exclude) : [];
  const suggestions = [
    ...fromFolder,
    ...suggestTags(all, draft, [...exclude, ...fromFolder.map((t) => t.name)]),
  ].slice(0, 7);
  const exact = key ? all.find((t) => tagKey(t.name) === key) : undefined;
  // Opciones: sugerencias + "Crear «x»" si no existe ninguna igual.
  const options: { name: string; count?: number; isNew?: boolean }[] = [...suggestions];
  if (key && !exact && !exclude.some((e) => tagKey(e) === key)) options.push({ name: normalizeTag(draft), isNew: true });
  const open = focused && (draft.length > 0 || suggestions.length > 0) && options.length > 0;

  useEffect(() => setActive(0), [draft]);

  const resolve = (raw: string) => {
    const k = tagKey(raw);
    if (!k) return null;
    return all.find((t) => tagKey(t.name) === k)?.name ?? normalizeTag(raw);
  };
  const pick = (name: string) => {
    onPick(name);
    setDraft('');
  };

  return (
    <div className={`relative ${className}`}>
      <input
        id={id}
        className="w-full bg-transparent outline-none placeholder:text-ink/40"
        placeholder={placeholder}
        value={draft}
        autoFocus={autoFocus}
        autoComplete="off"
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onBlur?.(resolve(draft));
          setDraft('');
        }}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(',')) {
            const name = resolve(v.slice(0, -1));
            if (name) pick(name);
            else setDraft('');
          } else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && open) {
            e.preventDefault();
            setActive((a) => (a + 1) % options.length);
          } else if (e.key === 'ArrowUp' && open) {
            e.preventDefault();
            setActive((a) => (a - 1 + options.length) % options.length);
          } else if ((e.key === 'Enter' || (e.key === 'Tab' && draft)) && (draft || open)) {
            const chosen = open ? options[active] : undefined;
            const name = chosen ? chosen.name : resolve(draft);
            if (name) {
              e.preventDefault();
              pick(name);
            }
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setDraft('');
            onEscape?.();
          } else if (e.key === 'Backspace' && !draft) {
            onBackspaceEmpty?.();
          }
        }}
      />
      {open && (
        <ul
          role="listbox"
          className="menu absolute top-full left-0 z-50 mt-1.5 w-56 max-w-[80vw]"
          onMouseDown={(e) => e.preventDefault() /* que no se pierda el foco al hacer clic */}
        >
          {options.map((o, i) => (
            <li
              key={o.name + (o.isNew ? '-new' : '')}
              role="option"
              aria-selected={i === active}
              className={`menu-item ${i === active ? 'bg-ink/[.05] text-ink' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(o.name)}
            >
              {o.isNew ? (
                <>
                  <PlusIcon size={12} className="text-ink/45" />
                  <span className="flex-1 truncate">
                    Crear <b className="font-semibold">{o.name}</b>
                  </span>
                </>
              ) : (
                <>
                  <span className="flex-1 truncate">{o.name}</span>
                  <em className="text-xs text-ink/40 not-italic">{o.count}</em>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Campo de etiquetas con chips (diálogo "Guardar enlace") y sugerencias de la carpeta elegida. */
export function TagInput({
  value,
  onChange,
  id,
  folderId,
  folderName,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  id?: string;
  folderId?: string | null;
  folderName?: string;
}) {
  const add = (name: string | null) => name && !value.includes(name) && onChange([...value, name]);
  const folderTags = useTags(folderId ?? undefined, !!folderId).data?.tags ?? [];
  const chips = folderTags.filter((t) => t.count > 0 && !value.includes(t.name)).slice(0, 6);

  return (
    <>
      <div className="input flex h-auto min-h-9 flex-wrap items-center gap-1.5 py-1.5">
        {value.map((t) => (
          <span key={t} className="tag bg-surface">
            {t}
            <button type="button" aria-label={`Quitar ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
              <XIcon size={10} />
            </button>
          </span>
        ))}
        <TagCombo
          id={id}
          folderId={folderId}
          className="min-w-24 flex-1"
          exclude={value}
          placeholder={value.length ? '' : 'tipografía, ui-kit…'}
          onPick={add}
          onBlur={add}
          onBackspaceEmpty={() => value.length && onChange(value.slice(0, -1))}
        />
      </div>
      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-ink/45">{folderName ? `En ${folderName}:` : 'Sugeridas:'}</span>
          {chips.map((t) => (
            <button
              key={t.id}
              type="button"
              className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-dashed border-ink/25 px-2 text-xs text-ink/60 hover:border-ink/50 hover:text-ink"
              onClick={() => add(t.name)}
            >
              <PlusIcon size={10} /> {t.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
