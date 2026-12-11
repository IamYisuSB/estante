import { folderPath, type BookmarkDetail, type FolderNode } from '@estante/shared';
import {
  ArchiveIcon,
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowUUpLeftIcon,
  CaretRightIcon,
  ClockIcon,
  DotsThreeIcon,
  FolderSimpleIcon,
  HighlighterIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  TrayIcon,
  XIcon,
} from '@phosphor-icons/react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, queryClient } from '../lib/api';
import { displayUrl, formatDate, formatDateTime, timeAgo } from '../lib/format';
import { invalidateLibrary, trackVisit, useBookmark, useUpdateBookmark } from '../lib/queries';
import { toast } from '../lib/toast';
import { deleteForever, restoreBookmarks, trashBookmarks } from '../lib/actions';
import { ConfirmDialog, Favicon, FolderPicker, TagCombo } from './ui';

export function BookmarkDrawer({
  id,
  roots,
  byId,
  onClose,
}: {
  id?: string;
  roots: FolderNode[];
  byId: Map<string, FolderNode>;
  onClose: () => void;
}) {
  const { data: b, isError } = useBookmark(id);

  useEffect(() => {
    if (isError) onClose();
  }, [isError, onClose]);

  return (
    <Dialog.Root open={!!id} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-[#3d3a33]/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-30 flex w-[min(384px,100vw)] flex-col bg-surface shadow-[-8px_0_32px_rgba(10,10,10,.12)] outline-none"
        >
          {b ? (
            <DrawerBody b={b} roots={roots} byId={byId} onClose={onClose} />
          ) : (
            <Dialog.Title className="p-5 text-sm text-ink/50">Cargando…</Dialog.Title>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function DrawerBody({
  b,
  roots,
  byId,
  onClose,
}: {
  b: BookmarkDetail;
  roots: FolderNode[];
  byId: Map<string, FolderNode>;
  onClose: () => void;
}) {
  const update = useUpdateBookmark();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const path = folderPath(byId, b.folderId);
  const folder = path.at(-1);

  const save = (patch: Parameters<typeof update.mutate>[0], okText?: string) =>
    update.mutateAsync(patch).then(
      () => okText && toast.ok(okText),
      (err) => {
        toast.error(err);
        throw err;
      },
    );

  const move = (folderId: string | null) =>
    save({ id: b.id, folderId }, `Movido a ${folderId ? byId.get(folderId)?.name : 'Sin carpeta'}`);

  return (
    <>
      {/* Cabecera: migas + menú + cerrar */}
      <div className="flex h-[62px] shrink-0 items-center gap-1.5 px-5 text-[12.5px] text-ink/50">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {b.deletedAt ? (
            <span className="flex items-center gap-1.5 text-danger"><TrashIcon size={13} /> En la papelera</span>
          ) : b.archivedAt ? (
            <span className="flex items-center gap-1.5"><ArchiveIcon size={13} /> Archivo</span>
          ) : path.length ? (
            path.map((f, i) => (
              <span key={f.id} className={`flex min-w-0 items-center gap-1.5 ${i === path.length - 1 ? 'text-ink/75' : ''}`}>
                {i > 0 && <CaretRightIcon size={9} className="shrink-0 text-ink/35" />}
                <span className="truncate">{f.name}</span>
              </span>
            ))
          ) : (
            <span>Sin carpeta</span>
          )}
        </div>
        <Menu.Root modal={false}>
          <Menu.Trigger className="btn btn-ghost size-8 justify-center px-0" aria-label="Más acciones">
            <DotsThreeIcon size={18} weight="bold" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="end" sideOffset={4} className="menu z-50">
              <Menu.Item
                className="menu-item"
                onSelect={async () => {
                  try {
                    const { bookmark } = await api.bookmarks.refresh(b.id);
                    queryClient.setQueryData(['bookmark', b.id], bookmark);
                    invalidateLibrary();
                    toast.ok('Datos de la página actualizados');
                  } catch (err) {
                    toast.error(err);
                  }
                }}
              >
                <ArrowClockwiseIcon size={14} /> Actualizar título e imagen
              </Menu.Item>
              <Menu.Item className="menu-item" onSelect={() => save({ id: b.id, archived: !b.archivedAt }, b.archivedAt ? 'Restaurado' : 'Archivado')}>
                {b.archivedAt ? <ArrowUUpLeftIcon size={14} /> : <ArchiveIcon size={14} />}
                {b.archivedAt ? 'Sacar del archivo' : 'Archivar'}
              </Menu.Item>
              <Menu.Separator className="menu-sep" />
              {b.deletedAt ? (
                <>
                  <Menu.Item className="menu-item" onSelect={() => void restoreBookmarks([b.id])}>
                    <ArrowUUpLeftIcon size={14} /> Sacar de la papelera
                  </Menu.Item>
                  <Menu.Item className="menu-item text-danger data-[highlighted]:text-danger" onSelect={() => setConfirmDelete(true)}>
                    <TrashIcon size={14} /> Borrar para siempre
                  </Menu.Item>
                </>
              ) : (
                <Menu.Item
                  className="menu-item text-danger data-[highlighted]:text-danger"
                  onSelect={async () => (await trashBookmarks([b.id])) && onClose()}
                >
                  <TrashIcon size={14} /> Mover a la papelera
                </Menu.Item>
              )}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <Dialog.Close className="btn btn-ghost size-8 justify-center px-0" aria-label="Cerrar">
          <XIcon size={16} />
        </Dialog.Close>
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-6">
        {b.imageUrl && (
          <a href={b.url} target="_blank" rel="noreferrer" onClick={() => trackVisit(b.id)} className="block overflow-hidden rounded border border-ink/[.13]">
            <img src={b.imageUrl} alt="" referrerPolicy="no-referrer" className="h-44 w-full object-cover" />
          </a>
        )}

        <EditableTitle value={b.title} onSave={(title) => save({ id: b.id, title })} />
        <a
          href={b.url}
          target="_blank"
          rel="noreferrer"
          onClick={() => trackVisit(b.id)}
          className="group mt-1.5 flex items-center gap-2 text-[12.5px] text-ink/50 hover:text-ink"
        >
          <Favicon src={b.faviconUrl} />
          <span className="truncate">{displayUrl(b.url)}</span>
          <ArrowSquareOutIcon size={13} className="ml-auto shrink-0 text-ink/40 group-hover:text-ink" />
        </a>
        {b.description && <p className="mt-3 text-[13px] leading-relaxed text-ink/60">{b.description}</p>}

        <hr className="my-4 border-ink/10" />

        <dl className="grid grid-cols-[92px_1fr] items-center gap-y-2 text-[13px]">
          <Prop label="Ruta">
            <div className="flex items-center gap-2">
              {folder ? <FolderSimpleIcon size={14} className="text-ink/45" /> : <TrayIcon size={14} className="text-ink/45" />}
              <span className="flex-1 truncate">{folder?.name ?? 'Sin carpeta'}</span>
              <FolderPicker roots={roots} value={b.folderId} onChange={move}>
                <button className="btn h-7 px-2 text-xs">Cambiar</button>
              </FolderPicker>
            </div>
          </Prop>
          <Prop label="Etiquetas">
            <TagEditor tags={b.tags} folderId={b.folderId} onChange={(tags) => save({ id: b.id, tags })} />
          </Prop>
          <Prop label="Guardado">{formatDateTime(b.createdAt)}</Prop>
          <Prop label="Última visita">
            {b.lastVisitedAt ? (
              <span title={formatDateTime(b.lastVisitedAt)}>
                {timeAgo(b.lastVisitedAt)}
                <span className="text-ink/45"> · {b.visitCount} {b.visitCount === 1 ? 'visita' : 'visitas'}</span>
              </span>
            ) : (
              <span className="text-ink/45">Aún no la has vuelto a abrir</span>
            )}
          </Prop>
        </dl>

        <hr className="my-4 border-ink/10" />

        <NoteEditor value={b.note ?? ''} onSave={(note) => save({ id: b.id, note: note || null })} />

        <Highlights b={b} />
      </div>

      <div className="flex shrink-0 gap-2 border-t border-ink/10 px-5 py-3.5">
        <a href={b.url} target="_blank" rel="noreferrer" onClick={() => trackVisit(b.id)} className="btn btn-primary h-[38px] flex-1 justify-center">
          <ArrowSquareOutIcon size={15} /> Abrir página
        </a>
        <FolderPicker roots={roots} value={b.folderId} onChange={move}>
          <button className="btn h-[38px]">
            <FolderSimpleIcon size={15} /> Mover
          </button>
        </FolderPicker>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Borrar para siempre"
        body={<>Se borrará «{b.title}» con su nota y sus resaltados. No se puede deshacer.</>}
        confirmLabel="Borrar para siempre"
        onConfirm={async () => {
          if (await deleteForever([b.id])) onClose();
        }}
      />
    </>
  );
}

function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="self-start pt-1.5 text-ink/50">{label}</dt>
      <dd className="min-h-8 py-0.5 leading-7">{children}</dd>
    </>
  );
}

function EditableTitle({ value, onSave }: { value: string; onSave: (v: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const commit = () => {
    setEditing(false);
    const v = draft.trim();
    if (v && v !== value) onSave(v).catch(() => setDraft(value));
    else setDraft(value);
  };

  if (editing) {
    return (
      <textarea
        className="mt-4 w-full resize-none rounded border border-ink/30 px-1.5 py-0.5 font-serif text-[22px] leading-tight font-bold outline-none"
        rows={2}
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
          if (e.key === 'Escape') {
            e.stopPropagation();
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <Dialog.Title
      className="mt-4 cursor-text rounded font-serif text-[22px] leading-tight font-bold hover:bg-ink/[.03]"
      title="Clic para editar el título"
      onClick={() => setEditing(true)}
    >
      {value}
    </Dialog.Title>
  );
}

function TagEditor({
  tags,
  folderId,
  onChange,
}: {
  tags: string[];
  folderId: string | null;
  onChange: (tags: string[]) => Promise<unknown>;
}) {
  const [adding, setAdding] = useState(false);
  const add = (name: string | null) => {
    if (name && !tags.includes(name)) onChange([...tags, name]).catch(() => {});
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <span key={t} className="inline-flex h-6 items-center gap-1.5 rounded-[3px] border border-ink/[.18] px-2 text-xs text-ink/70">
          {t}
          <button aria-label={`Quitar ${t}`} className="text-ink/40 hover:text-ink" onClick={() => onChange(tags.filter((x) => x !== t)).catch(() => {})}>
            <XIcon size={10} />
          </button>
        </span>
      ))}
      {adding ? (
        <TagCombo
          folderId={folderId}
          autoFocus
          exclude={tags}
          placeholder="etiqueta…"
          className="h-6 w-32 rounded-[3px] border border-ink/30 px-1.5 text-xs leading-6"
          onPick={(name) => {
            add(name);
            setAdding(false);
          }}
          onEscape={() => setAdding(false)}
          onBlur={(pending) => {
            add(pending);
            setAdding(false);
          }}
        />
      ) : (
        <button
          aria-label="Añadir etiqueta"
          className="grid h-6 w-7 place-items-center rounded-[3px] border border-dashed border-ink/25 text-ink/45 hover:border-ink/50 hover:text-ink"
          onClick={() => setAdding(true)}
        >
          <PlusIcon size={11} />
        </button>
      )}
    </div>
  );
}

function NoteEditor({ value, onSave }: { value: string; onSave: (v: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const commit = () => {
    setEditing(false);
    if (draft.trim() !== value) onSave(draft.trim()).catch(() => setDraft(value));
  };

  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <h4 className="text-[12.5px] text-ink/50">Nota</h4>
        {!editing && (
          <button className="btn btn-ghost h-6 gap-1 px-1.5 text-xs" onClick={() => setEditing(true)}>
            <PencilSimpleIcon size={12} /> {value ? 'Editar' : 'Añadir'}
          </button>
        )}
      </div>
      {editing ? (
        <>
          <textarea
            className="input text-[13.5px]"
            rows={4}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commit();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setDraft(value);
                setEditing(false);
              }
            }}
          />
          <div className="mt-2 flex justify-end gap-2">
            <button className="btn h-7 text-xs" onClick={() => (setDraft(value), setEditing(false))}>Cancelar</button>
            <button className="btn btn-primary h-7 text-xs" onClick={commit}>Guardar</button>
          </div>
        </>
      ) : value ? (
        <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap">{value}</p>
      ) : (
        <p className="text-[13px] text-ink/40">Sin nota.</p>
      )}
    </section>
  );
}

function Highlights({ b }: { b: BookmarkDetail }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['bookmark', b.id] });
    queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
  };

  const add = async () => {
    if (!draft.trim()) return setAdding(false);
    try {
      await api.bookmarks.addHighlight(b.id, draft.trim());
      setDraft('');
      setAdding(false);
      await refresh();
    } catch (err) {
      toast.error(err);
    }
  };

  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-[12.5px] text-ink/50">Resaltados ({b.highlights.length})</h4>
        {!adding && (
          <button className="btn btn-ghost h-6 gap-1 px-1.5 text-xs" onClick={() => setAdding(true)}>
            <HighlighterIcon size={12} /> Añadir
          </button>
        )}
      </div>

      {adding && (
        <div className="mb-2">
          <textarea
            ref={ref}
            className="input bg-accent-soft/50 text-[13px]"
            rows={3}
            autoFocus
            placeholder="Pega aquí el fragmento de la página…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setAdding(false);
              }
            }}
          />
          <div className="mt-2 flex justify-end gap-2">
            <button className="btn h-7 text-xs" onClick={() => setAdding(false)}>Cancelar</button>
            <button className="btn btn-primary h-7 text-xs" onClick={add}>Añadir</button>
          </div>
        </div>
      )}

      <ul className="space-y-2">
        {b.highlights.map((h) => (
          <li key={h.id} className="group relative rounded-[3px] bg-accent-soft px-2.5 py-2 text-[13px] leading-relaxed">
            {h.text}
            <div className="mt-1 flex items-center gap-1 text-[11px] text-ink/45">
              <ClockIcon size={11} /> {formatDate(h.createdAt)}
              <button
                className="ml-auto opacity-0 group-hover:opacity-100 hover:text-danger focus-visible:opacity-100"
                aria-label="Eliminar resaltado"
                onClick={async () => {
                  try {
                    await api.highlights.remove(h.id);
                    await refresh();
                  } catch (err) {
                    toast.error(err);
                  }
                }}
              >
                <TrashIcon size={12} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {b.highlights.length === 0 && !adding && (
        <p className="text-[13px] text-ink/40">Selecciona texto en la página con la extensión, o añádelo aquí.</p>
      )}
    </section>
  );
}
