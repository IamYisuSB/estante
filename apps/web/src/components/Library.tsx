import { folderPath, type FolderNode, type User } from '@estante/shared';
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  FolderSimpleIcon,
  TrashIcon,
  XCircleIcon,
  XIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckIcon,
  ListIcon,
  PlusIcon,
  SortAscendingIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useCallback, useEffect, useRef, useState } from 'react';
import { plural } from '../lib/format';
import { toBookmarkQuery, useBookmarks, useFolders, useTags } from '../lib/queries';
import { useViewState, type SettingsSection, type ViewState } from '../lib/url-state';
import { BookmarkDrawer } from './BookmarkDrawer';
import {
  archiveBookmarks,
  deleteForever,
  emptyTrash,
  moveBookmarks,
  restoreBookmarks,
  trashBookmarks,
} from '../lib/actions';
import { BookmarkGrid, BookmarkList, type ViewActions } from './BookmarkViews';
import { ConfirmDialog, FolderPicker } from './ui';

const TRASH_DAYS = 30;
import { Brand } from './Brand';
import { SaveDialog } from './SaveDialog';
import { SearchBox, type SearchPick } from './SearchBox';
import { ThemeMenu } from './ThemeMenu';
import { Settings } from './Settings';
import { Sidebar } from './Sidebar';

const SORTS: { value: NonNullable<ViewState['sort']>; label: string }[] = [
  { value: 'recent', label: 'Recientes primero' },
  { value: 'oldest', label: 'Antiguos primero' },
  { value: 'title', label: 'Título (A–Z)' },
  { value: 'visited', label: 'Visitados recientemente' },
  { value: 'relevance', label: 'Más relevantes' },
];
const MAX_TABS = 7;

export function Library({ user }: { user: User }) {
  const [view, setView] = useViewState();
  const { roots, byId, totals } = useFolders();
  const [saveOpen, setSaveOpen] = useState(false);
  // En el móvil la barra lateral es un cajón que se abre con el botón de menú.
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    const desktop = matchMedia('(min-width: 768px)');
    const close = () => desktop.matches && setNavOpen(false);
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);

  const folderId =
    view.folder && view.folder !== 'none' && view.folder !== 'archived' && view.folder !== 'trash' ? view.folder : null;
  const openBookmark = useCallback((id: string) => setView({ b: id }), [setView]);
  const closeDrawer = useCallback(() => setView({ b: undefined }), [setView]);

  // Atajo global: "n" o Ctrl+Alt+N abre "Guardar enlace" (si no estás escribiendo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, [contenteditable]');
      if (!typing && e.key === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setSaveOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const sidebarProps = {
    user,
    roots,
    byId,
    totals,
    current: view.page ? 'settings' : view.folder,
    onSelect: (folder: string | undefined) =>
      setView({ folder, tag: undefined, b: undefined, page: undefined, section: undefined }),
    onSettings: (section?: SettingsSection) => setView({ page: 'settings', section, b: undefined }),
  };

  return (
    <div className="flex h-full flex-col">
      <TopBar
        total={totals?.all}
        q={view.q}
        byId={byId}
        onPick={(p) => {
          const leave = { page: undefined, section: undefined };
          if (p.kind === 'search') setView({ ...leave, q: p.q, folder: p.q ? undefined : view.folder, tag: undefined, b: undefined });
          else if (p.kind === 'folder') setView({ ...leave, folder: p.id, tag: undefined, q: undefined, b: undefined });
          else if (p.kind === 'tag') setView({ ...leave, tag: p.name, folder: undefined, q: undefined, b: undefined });
          else setView({ b: p.id });
        }}
        onSave={() => setSaveOpen(true)}
        onMenu={() => setNavOpen(true)}
      />
      <div className="flex min-h-0 flex-1">
        <div className="hidden md:flex">
          <Sidebar {...sidebarProps} />
        </div>
        <Dialog.Root open={navOpen} onOpenChange={setNavOpen}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-30 bg-[#3d3a33]/40 md:hidden" />
            <Dialog.Content
              aria-describedby={undefined}
              className="fixed inset-y-0 left-0 z-30 flex w-[min(300px,85vw)] bg-surface shadow-[8px_0_32px_rgba(10,10,10,.12)] outline-none md:hidden [&>aside]:w-full [&>aside]:border-r-0"
            >
              <Dialog.Title className="sr-only">Carpetas</Dialog.Title>
              <Sidebar
                {...sidebarProps}
                onSelect={(folder) => (setNavOpen(false), sidebarProps.onSelect(folder))}
                onSettings={(section) => (setNavOpen(false), sidebarProps.onSettings(section))}
              />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        {view.page === 'settings' ? (
          <Settings user={user} section={view.section} onSection={(section) => setView({ section })} />
        ) : (
          <Main view={view} setView={setView} roots={roots} byId={byId} onOpen={openBookmark} onSave={() => setSaveOpen(true)} />
        )}
      </div>

      <BookmarkDrawer id={view.b} roots={roots} byId={byId} onClose={closeDrawer} />
      <SaveDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        roots={roots}
        byId={byId}
        defaultFolderId={folderId}
        onOpenBookmark={openBookmark}
      />
    </div>
  );
}

function TopBar({
  total,
  q,
  byId,
  onPick,
  onSave,
  onMenu,
}: {
  total?: number;
  q?: string;
  byId: ReturnType<typeof useFolders>['byId'];
  onPick: (pick: SearchPick) => void;
  onSave: () => void;
  onMenu: () => void;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-ink/10 px-3 md:h-16 md:gap-[26px] md:px-6">
      <button className="btn btn-ghost size-9 shrink-0 justify-center px-0 md:hidden" onClick={onMenu} aria-label="Carpetas">
        <ListIcon size={18} />
      </button>
      <div className="hidden w-[198px] shrink-0 md:block">
        <Brand />
      </div>
      <SearchBox q={q} total={total} byId={byId} onPick={onPick} />
      <div className="ml-auto flex shrink-0 items-center gap-2.5">
        <div className="hidden sm:block">
          <ThemeMenu />
        </div>
        <button
          className="btn btn-primary h-[34px] px-2.5 sm:px-3.5"
          onClick={onSave}
          title="Guardar enlace (N)"
          aria-label="Guardar enlace"
        >
          <PlusIcon size={14} weight="bold" /> <span className="hidden sm:inline">Guardar enlace</span>
        </button>
      </div>
    </header>
  );
}

function Main({
  view,
  setView,
  roots,
  byId,
  onOpen,
  onSave,
}: {
  view: ViewState;
  setView: ReturnType<typeof useViewState>[1];
  roots: FolderNode[];
  byId: ReturnType<typeof useFolders>['byId'];
  onOpen: (id: string) => void;
  onSave: () => void;
}) {
  const query = toBookmarkQuery(view);
  const bookmarks = useBookmarks(query);
  const tags = useTags(view.folder);
  const items = bookmarks.data?.pages.flatMap((p) => p.items) ?? [];
  const total = bookmarks.data?.pages[0]?.total;

  const path = view.folder ? folderPath(byId, view.folder) : [];
  const folderName =
    view.folder === 'none'
      ? 'Sin carpeta'
      : view.folder === 'archived'
        ? 'Archivo'
        : view.folder === 'trash'
          ? 'Papelera'
          : (path.at(-1)?.name ?? (view.folder ? '…' : 'Todos los marcadores'));

  // Carga continua: al llegar al final, pedir la siguiente página.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && bookmarks.hasNextPage && !bookmarks.isFetchingNextPage) bookmarks.fetchNextPage();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [bookmarks.hasNextPage, bookmarks.isFetchingNextPage, bookmarks.fetchNextPage]);

  // Pestañas de etiquetas: las más usadas aquí + la activa, si no está entre ellas.
  // En la papelera no hay pestañas: las etiquetas cuentan solo lo que no está borrado.
  const tagList = view.folder === 'trash' ? [] : (tags.data?.tags.filter((t) => t.count > 0) ?? []);
  let tabs = tagList.slice(0, MAX_TABS);
  const active = tagList.find((t) => t.name === view.tag);
  if (active && !tabs.includes(active)) tabs = [...tabs.slice(0, MAX_TABS - 1), active];
  const overflow = tagList.filter((t) => !tabs.includes(t));

  // ── Selección múltiple ──
  const inTrash = view.folder === 'trash';
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const queryKey = JSON.stringify(query);
  useEffect(() => {
    setPicked(new Set());
    anchor.current = null;
  }, [queryKey]);
  // Quitar de la selección lo que ya no está en la lista (borrado, movido…).
  useEffect(() => {
    setPicked((prev) => {
      if (!prev.size) return prev;
      const ids = new Set(items.map((b) => b.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const pick = useCallback(
    (id: string, range: boolean) => {
      setPicked((prev) => {
        const next = new Set(prev);
        const from = anchor.current ? items.findIndex((b) => b.id === anchor.current) : -1;
        const to = items.findIndex((b) => b.id === id);
        if (range && from >= 0 && to >= 0) {
          const [a, z] = from < to ? [from, to] : [to, from];
          for (const b of items.slice(a, z + 1)) next.add(b.id);
        } else if (next.has(id)) next.delete(id);
        else next.add(id);
        anchor.current = id;
        return next;
      });
    },
    [items],
  );
  const clearPicked = () => setPicked(new Set());
  const [confirm, setConfirm] = useState<{ kind: 'forever'; ids: string[] } | { kind: 'empty' } | null>(null);

  const viewActions: ViewActions = {
    picked,
    onPick: pick,
    inTrash,
    onTrash: (id) => void trashBookmarks([id]),
    onRestore: (id) => void restoreBookmarks([id]),
    onDeleteForever: (id) => setConfirm({ kind: 'forever', ids: [id] }),
  };

  const removePicked = () => {
    const ids = [...picked];
    if (inTrash) setConfirm({ kind: 'forever', ids });
    else void trashBookmarks(ids).then((ok) => ok && clearPicked());
  };

  // Atajos: Ctrl/⌘+A selecciona todo lo cargado, Supr borra lo seleccionado, Esc deselecciona.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable], [role=dialog], [role=menu]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && items.length) {
        e.preventDefault();
        setPicked(new Set(items.map((b) => b.id)));
      } else if (e.key === 'Escape' && picked.size) {
        clearPicked();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && picked.size) {
        e.preventDefault();
        removePicked();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // se vuelve a enganchar en cada render para ver el estado actual

  const sort = query.sort ?? 'recent';
  const sortOptions = SORTS.filter((s) => s.value !== 'relevance' || view.q);
  const mode = view.view ?? 'grid';

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-y-auto px-4 pt-4 pb-10 md:px-6 md:pt-5">
      {/* Migas de pan */}
      <div className="flex h-[18px] items-center gap-1.5 text-[12.5px] text-ink/50">
        {view.q ? (
          <>
            <span>Búsqueda</span>
            {view.folder && (
              <>
                <CaretRightIcon size={9} className="text-ink/35" />
                <span className="text-ink/70">en {folderName}</span>
                <button className="ml-1 underline hover:text-ink" onClick={() => setView({ folder: undefined, tag: undefined })}>
                  buscar en toda la biblioteca
                </button>
              </>
            )}
          </>
        ) : path.length > 1 ? (
          path.map((f, i) => (
            <span key={f.id} className="flex items-center gap-1.5">
              {i > 0 && <CaretRightIcon size={9} className="text-ink/35" />}
              {i < path.length - 1 ? (
                <button className="hover:text-ink" onClick={() => setView({ folder: f.id, tag: undefined })}>
                  {f.name}
                </button>
              ) : (
                <span className="text-ink/70">{f.name}</span>
              )}
            </span>
          ))
        ) : (
          <span>Biblioteca</span>
        )}
      </div>

      {/* Título */}
      <div className="mt-2 flex h-[38px] items-center gap-3">
        <h1 className="truncate font-serif text-[26px] md:text-[30px] leading-none font-bold tracking-[-.01em]">
          {view.q ? `«${view.q}»` : folderName}
        </h1>
        {total !== undefined && (
          <span className="shrink-0 pt-1.5 text-[13px] text-ink/50">
            {view.q ? plural(total, 'coincidencia', 'coincidencias') : plural(total, 'marcador', 'marcadores')}
          </span>
        )}
        {inTrash && !!total && (
          <button className="btn btn-danger ml-auto" onClick={() => setConfirm({ kind: 'empty' })}>
            <TrashIcon size={14} /> Vaciar papelera
          </button>
        )}
      </div>
      {inTrash && (
        <p className="mt-1.5 text-[12.5px] text-ink/50">
          Lo que borras queda aquí {TRASH_DAYS} días; después se elimina para siempre.
        </p>
      )}

      {/* Etiquetas + orden + vista */}
      <div className="mt-3.5 flex h-9 shrink-0 items-center justify-between gap-2 border-b border-ink/10 sm:gap-4">
        <div className="no-scrollbar flex h-9 min-w-0 items-stretch gap-0.5 overflow-x-auto">
          {tabs.length > 0 && (
            <Tab active={!view.tag} onClick={() => setView({ tag: undefined })}>
              Todas
            </Tab>
          )}
          {tabs.map((t) => (
            <Tab key={t.id} active={view.tag === t.name} count={t.count} onClick={() => setView({ tag: view.tag === t.name ? undefined : t.name })}>
              {t.name}
            </Tab>
          ))}
          {overflow.length > 0 && (
            <Menu.Root modal={false}>
              <Menu.Trigger className="flex items-center gap-1 border-b-2 border-transparent px-2.5 text-[12.5px] text-ink/60 hover:text-ink">
                Más <em className="text-[11.5px] text-ink/40 not-italic">{overflow.length}</em>
                <CaretDownIcon size={11} />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="start" sideOffset={4} className="menu max-h-80 overflow-y-auto">
                  {overflow.map((t) => (
                    <Menu.Item key={t.id} className="menu-item" onSelect={() => setView({ tag: t.name })}>
                      <span className="flex-1">{t.name}</span>
                      <em className="text-xs text-ink/40 not-italic">{t.count}</em>
                    </Menu.Item>
                  ))}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <Menu.Root modal={false}>
            <Menu.Trigger className="flex items-center gap-1.5 text-[12.5px] text-ink/60 hover:text-ink" aria-label="Orden">
              <SortAscendingIcon size={15} className="sm:hidden" />
              <span className="hidden sm:inline">{SORTS.find((s) => s.value === sort)?.label}</span>
              <CaretDownIcon size={11} className="hidden sm:block" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content align="end" sideOffset={6} className="menu">
                {sortOptions.map((s) => (
                  <Menu.Item key={s.value} className="menu-item" onSelect={() => setView({ sort: s.value }, { replace: true })}>
                    <span className="flex-1">{s.label}</span>
                    {s.value === sort && <CheckIcon size={13} />}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          <div className="flex overflow-hidden rounded border border-ink/15">
            <ViewButton on={mode === 'grid'} label="Tarjetas" onClick={() => setView({ view: undefined }, { replace: true })}>
              <SquaresFourIcon size={13} />
            </ViewButton>
            <ViewButton on={mode === 'list'} label="Lista" onClick={() => setView({ view: 'list' }, { replace: true })}>
              <ListIcon size={13} />
            </ViewButton>
          </div>
        </div>
      </div>

      {/* Contenido */}
      <div className={`mt-[18px] transition-opacity ${bookmarks.isPlaceholderData ? 'opacity-60' : ''}`}>
        {bookmarks.isError ? (
          <Empty title="No se pudieron cargar los marcadores" text={(bookmarks.error as Error).message} />
        ) : bookmarks.isPending ? null : items.length === 0 ? (
          view.q ? (
            <Empty title="Sin resultados" text="Prueba con otras palabras, o busca en toda la biblioteca." />
          ) : view.folder === 'archived' ? (
            <Empty icon={<ArchiveIcon size={22} />} title="El archivo está vacío" text="Arrastra aquí lo que ya no necesitas a mano, sin borrarlo." />
          ) : inTrash ? (
            <Empty icon={<TrashIcon size={22} />} title="La papelera está vacía" text="Los marcadores que borres aparecerán aquí durante 30 días." />
          ) : (
            <Empty
              title="Aún no hay nada aquí"
              text="Guarda un enlace, o arrastra tarjetas a esta carpeta desde otra."
              action={
                <button className="btn btn-primary mt-4" onClick={onSave}>
                  <PlusIcon size={14} weight="bold" /> Guardar enlace
                </button>
              }
            />
          )
        ) : mode === 'list' ? (
          <BookmarkList items={items} selectedId={view.b} onOpen={onOpen} {...viewActions} />
        ) : (
          <BookmarkGrid items={items} selectedId={view.b} onOpen={onOpen} {...viewActions} />
        )}
        <div ref={sentinel} className="h-8" />
        {bookmarks.isFetchingNextPage && <p className="text-center text-xs text-ink/45">Cargando más…</p>}
      </div>

      {picked.size > 0 && (
        <SelectionBar
          count={picked.size}
          loaded={items.length}
          total={total ?? items.length}
          inTrash={inTrash}
          inArchive={view.folder === 'archived'}
          roots={roots}
          onSelectAll={() => setPicked(new Set(items.map((b) => b.id)))}
          onClear={clearPicked}
          onMove={(folderId) => {
            const name = folderId ? (byId.get(folderId)?.name ?? 'la carpeta') : 'Sin carpeta';
            void moveBookmarks([...picked], folderId, name).then((ok) => ok && clearPicked());
          }}
          onArchive={(archived) => void archiveBookmarks([...picked], archived).then((ok) => ok && clearPicked())}
          onRestore={() => void restoreBookmarks([...picked]).then((ok) => ok && clearPicked())}
          onRemove={removePicked}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.kind === 'empty' ? 'Vaciar papelera' : 'Borrar para siempre'}
        body={
          confirm?.kind === 'empty' ? (
            <>Se borrarán para siempre {plural(total ?? 0, 'marcador', 'marcadores')} con sus notas y resaltados. No se puede deshacer.</>
          ) : (
            <>
              Se {confirm?.ids.length === 1 ? 'borrará' : 'borrarán'} para siempre{' '}
              {plural(confirm?.ids.length ?? 0, 'marcador', 'marcadores')} con sus notas y resaltados. No se puede deshacer.
            </>
          )
        }
        confirmLabel={confirm?.kind === 'empty' ? 'Vaciar papelera' : 'Borrar para siempre'}
        onConfirm={async () => {
          if (!confirm) return;
          const ok = confirm.kind === 'empty' ? await emptyTrash() : await deleteForever(confirm.ids);
          if (ok) {
            setConfirm(null);
            clearPicked();
          }
        }}
      />
    </main>
  );
}

/** Barra flotante con las acciones para los marcadores seleccionados. */
function SelectionBar({
  count,
  loaded,
  total,
  inTrash,
  inArchive,
  roots,
  onSelectAll,
  onClear,
  onMove,
  onArchive,
  onRestore,
  onRemove,
}: {
  count: number;
  loaded: number;
  total: number;
  inTrash: boolean;
  inArchive: boolean;
  roots: FolderNode[];
  onSelectAll: () => void;
  onClear: () => void;
  onMove: (folderId: string | null) => void;
  onArchive: (archived: boolean) => void;
  onRestore: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="pointer-events-none sticky bottom-4 z-30 mt-4 flex justify-center">
      <div
        role="toolbar"
        aria-label="Acciones de la selección"
        className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-lg border border-ink/20 bg-surface py-1.5 pr-1.5 pl-3.5 text-[13px] shadow-[0_10px_30px_rgba(10,10,10,.18)] dark:shadow-[0_10px_30px_rgba(0,0,0,.6)]"
      >
        <span className="font-semibold tabular-nums">{plural(count, 'seleccionado', 'seleccionados')}</span>
        {count < loaded && (
          <button className="ml-1 text-ink/55 underline-offset-2 hover:text-ink hover:underline" onClick={onSelectAll}>
            Seleccionar los {loaded}
            {total > loaded ? ' cargados' : ''}
          </button>
        )}
        <span className="mx-1.5 h-5 w-px bg-ink/15" />
        {inTrash ? (
          <>
            <button className="btn" onClick={onRestore}>
              <ArrowCounterClockwiseIcon size={14} /> Restaurar
            </button>
            <button className="btn btn-danger" onClick={onRemove}>
              <XCircleIcon size={14} /> Borrar para siempre
            </button>
          </>
        ) : (
          <>
            <FolderPicker roots={roots} onChange={onMove} align="start">
              <button className="btn">
                <FolderSimpleIcon size={14} /> Mover
              </button>
            </FolderPicker>
            <button className="btn" onClick={() => onArchive(!inArchive)}>
              <ArchiveIcon size={14} /> {inArchive ? 'Sacar del archivo' : 'Archivar'}
            </button>
            <button className="btn btn-danger" onClick={onRemove} title="Mover a la papelera (Supr)">
              <TrashIcon size={14} /> Borrar
            </button>
          </>
        )}
        <button aria-label="Cancelar selección (Esc)" title="Cancelar selección (Esc)" className="btn btn-ghost px-2" onClick={onClear}>
          <XIcon size={14} />
        </button>
      </div>
    </div>
  );
}

function Tab({ active, count, onClick, children }: { active: boolean; count?: number; onClick: () => void; children: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[12.5px] ${
        active ? 'border-accent font-semibold text-ink' : 'border-transparent text-ink/60 hover:text-ink'
      }`}
    >
      {children}
      {count !== undefined && <em className={`text-[11.5px] not-italic ${active ? 'text-ink/50' : 'text-ink/40'}`}>{count}</em>}
    </button>
  );
}

function ViewButton({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={onClick}
      className={`grid h-6 w-7 place-items-center ${on ? 'bg-ink/[.06] text-ink' : 'bg-surface text-ink/45 hover:text-ink'}`}
    >
      {children}
    </button>
  );
}

function Empty({ title, text, icon, action }: { title: string; text: string; icon?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mx-auto mt-16 max-w-sm text-center">
      {icon && <div className="mb-3 inline-grid size-11 place-items-center rounded-full bg-ink/[.04] text-ink/50">{icon}</div>}
      <h2 className="font-serif text-lg">{title}</h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">{text}</p>
      {action}
    </div>
  );
}
