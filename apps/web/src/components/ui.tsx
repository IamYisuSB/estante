import { flattenTree, type FolderNode } from '@estante/shared';
import { CheckIcon, FolderSimpleIcon, GlobeSimpleIcon, TrayIcon, XIcon } from '@phosphor-icons/react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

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
          className="fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-32px)] -translate-x-1/2 rounded-md border border-ink/20 bg-white p-6 shadow-[4px_4px_0_rgba(10,10,10,.12)] outline-none"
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
  value: string | null;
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

/** Campo de etiquetas: escribe y pulsa Enter o coma. */
export function TagInput({ value, onChange, id }: { value: string[]; onChange: (tags: string[]) => void; id?: string }) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const names = raw
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-'))
      .filter(Boolean);
    if (names.length) onChange([...new Set([...value, ...names])]);
    setDraft('');
  };
  return (
    <div className="input flex h-auto min-h-9 flex-wrap items-center gap-1.5 py-1.5">
      {value.map((t) => (
        <span key={t} className="tag bg-white">
          {t}
          <button type="button" aria-label={`Quitar ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
            <XIcon size={10} />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="min-w-24 flex-1 bg-transparent outline-none placeholder:text-ink/40"
        placeholder={value.length ? '' : 'tipografía, ui-kit…'}
        value={draft}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && draft.trim()) {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => draft.trim() && add(draft)}
      />
    </div>
  );
}
