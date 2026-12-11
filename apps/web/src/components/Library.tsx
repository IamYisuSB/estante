import { folderPath, type User } from '@estante/shared';
import {
  ArchiveIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckIcon,
  ListIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SquaresFourIcon,
  XIcon,
} from '@phosphor-icons/react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useCallback, useEffect, useRef, useState } from 'react';
import { plural } from '../lib/format';
import { toBookmarkQuery, useBookmarks, useFolders, useTags } from '../lib/queries';
import { useViewState, type ViewState } from '../lib/url-state';
import { BookmarkDrawer } from './BookmarkDrawer';
import { BookmarkGrid, BookmarkList } from './BookmarkViews';
import { Brand } from './Brand';
import { SaveDialog } from './SaveDialog';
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

  const folderId = view.folder && view.folder !== 'none' && view.folder !== 'archived' ? view.folder : null;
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

  return (
    <div className="flex h-full flex-col">
      <TopBar
        total={totals?.all}
        q={view.q}
        onSearch={(q) => setView({ q, b: undefined }, { replace: true })}
        onSave={() => setSaveOpen(true)}
      />
      <div className="flex min-h-0 flex-1">
        <Sidebar
          user={user}
          roots={roots}
          byId={byId}
          totals={totals}
          current={view.folder}
          onSelect={(folder) => setView({ folder, tag: undefined, b: undefined })}
        />
        <Main view={view} setView={setView} byId={byId} onOpen={openBookmark} onSave={() => setSaveOpen(true)} />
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
  onSearch,
  onSave,
}: {
  total?: number;
  q?: string;
  onSearch: (q: string) => void;
  onSave: () => void;
}) {
  const [draft, setDraft] = useState(q ?? '');
  const input = useRef<HTMLInputElement>(null);
  const isMac = navigator.platform.toLowerCase().includes('mac');

  // Si la URL cambia desde fuera (atrás/adelante), actualizar el campo.
  useEffect(() => setDraft(q ?? ''), [q]);

  // Buscar mientras escribes, con un pequeño retardo.
  useEffect(() => {
    if (draft === (q ?? '')) return;
    const t = setTimeout(() => onSearch(draft.trim()), 250);
    return () => clearTimeout(t);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <header className="flex h-16 shrink-0 items-center gap-[26px] border-b border-ink/10 px-6">
      <div className="w-[198px] shrink-0">
        <Brand />
      </div>
      <label className="flex h-9 w-full max-w-[480px] items-center gap-2 rounded border border-ink/15 bg-white px-2.5 text-[13px] shadow-[inset_0_1px_2px_rgba(10,10,10,.05)] focus-within:border-ink/50">
        <MagnifyingGlassIcon size={14} className="shrink-0 text-ink/40" />
        <input
          ref={input}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink/45"
          placeholder={total !== undefined ? `Buscar en ${plural(total, 'marcador', 'marcadores')}` : 'Buscar'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft('');
              onSearch('');
              input.current?.blur();
            }
          }}
        />
        {draft ? (
          <button aria-label="Borrar búsqueda" className="text-ink/40 hover:text-ink" onClick={() => (setDraft(''), onSearch(''))}>
            <XIcon size={13} />
          </button>
        ) : (
          <kbd className="rounded-[3px] border border-ink/15 px-1 py-px font-sans text-[11px] text-ink/40">
            {isMac ? '⌘K' : 'Ctrl K'}
          </kbd>
        )}
      </label>
      <div className="ml-auto flex items-center gap-3.5">
        <button className="btn btn-primary h-[34px] px-3.5" onClick={onSave} title="Guardar enlace (N)">
          <PlusIcon size={14} weight="bold" /> Guardar enlace
        </button>
      </div>
    </header>
  );
}

function Main({
  view,
  setView,
  byId,
  onOpen,
  onSave,
}: {
  view: ViewState;
  setView: ReturnType<typeof useViewState>[1];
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
  const tagList = tags.data?.tags.filter((t) => t.count > 0) ?? [];
  let tabs = tagList.slice(0, MAX_TABS);
  const active = tagList.find((t) => t.name === view.tag);
  if (active && !tabs.includes(active)) tabs = [...tabs.slice(0, MAX_TABS - 1), active];
  const overflow = tagList.filter((t) => !tabs.includes(t));

  const sort = query.sort ?? 'recent';
  const sortOptions = SORTS.filter((s) => s.value !== 'relevance' || view.q);
  const mode = view.view ?? 'grid';

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-y-auto px-6 pt-5 pb-10">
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
        <h1 className="truncate font-serif text-[30px] leading-none font-bold tracking-[-.01em]">
          {view.q ? `«${view.q}»` : folderName}
        </h1>
        {total !== undefined && (
          <span className="shrink-0 pt-1.5 text-[13px] text-ink/50">
            {view.q ? plural(total, 'coincidencia', 'coincidencias') : plural(total, 'marcador', 'marcadores')}
          </span>
        )}
      </div>

      {/* Etiquetas + orden + vista */}
      <div className="mt-3.5 flex h-9 shrink-0 items-center justify-between gap-4 border-b border-ink/10">
        <div className="flex h-9 min-w-0 items-stretch gap-0.5 overflow-hidden">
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
            <Menu.Trigger className="flex items-center gap-1.5 text-[12.5px] text-ink/60 hover:text-ink">
              {SORTS.find((s) => s.value === sort)?.label}
              <CaretDownIcon size={11} />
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
          <BookmarkList items={items} selectedId={view.b} onOpen={onOpen} />
        ) : (
          <BookmarkGrid items={items} selectedId={view.b} onOpen={onOpen} />
        )}
        <div ref={sentinel} className="h-8" />
        {bookmarks.isFetchingNextPage && <p className="text-center text-xs text-ink/45">Cargando más…</p>}
      </div>
    </main>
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
      className={`grid h-6 w-7 place-items-center ${on ? 'bg-ink/[.06] text-ink' : 'bg-white text-ink/45 hover:text-ink'}`}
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
