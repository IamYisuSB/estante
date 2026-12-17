import { buildFolderTree, folderPath, type Bookmark, type FolderNode, type User } from '@estante/shared';
import {
  ArchiveIcon,
  ArrowSquareOutIcon,
  CaretDownIcon,
  FolderSimpleIcon,
  TrashIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SignOutIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { browser } from 'wxt/browser';
import { Brand, errorText, Favicon, FolderSelect, Thumb, useStored, ThemeButton } from '../../components/common';
import { NewFolder } from '../../components/NewFolder';
import { forgetSaved, isSaved } from '../../lib/saved';
import { getApi, lastFolderItem, logout, panelFolderItem, webUrl } from '../../lib/session';
import { getCurrentPage, isSavable, openTab, type PageInfo } from '../../lib/tabs';

export function App({ user }: { user: User }) {
  const [folderId, ready, setFolderId] = useStored(panelFolderItem);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [tag, setTag] = useState<string | undefined>();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const folders = useQuery({ queryKey: ['folders'], queryFn: async () => (await getApi()).folders.list() });
  const { roots, byId } = useMemo(() => buildFolderTree(folders.data?.folders ?? []), [folders.data]);
  const folder = folderId ? byId.get(folderId) : undefined;
  const parent = folderPath(byId, folderId).slice(0, -1).map((f) => f.name).join(' / ');

  const tags = useQuery({
    queryKey: ['tags', folderId ?? 'all'],
    queryFn: async () => (await getApi()).tags.list(folderId ?? undefined),
    enabled: ready,
  });

  const list = useInfiniteQuery({
    queryKey: ['bookmarks', folderId, tag, debouncedQ],
    queryFn: async ({ pageParam }) =>
      (await getApi()).bookmarks.list({
        folderId: folderId ?? undefined,
        tags: tag ? [tag] : undefined,
        q: debouncedQ || undefined,
        sort: debouncedQ ? 'relevance' : 'recent',
        limit: 40,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    enabled: ready,
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total;
  const scopeName = folder?.name ?? 'Todos los marcadores';

  return (
    <div className="flex h-screen flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between px-4">
        <Brand connected />
        <div className="flex items-center gap-0.5">
          <IconButton label="Abrir Estante en una pestaña" onClick={async () => openTab(await webUrl(folderId ? { folder: folderId } : {}))}>
            <ArrowSquareOutIcon size={16} />
          </IconButton>
          <ThemeButton />
          <IconButton label={`Cerrar sesión (${user.email})`} onClick={() => logout()}>
            <SignOutIcon size={16} />
          </IconButton>
        </div>
      </header>

      <div className="shrink-0 space-y-3 px-4 pb-3">
        <label className="flex h-9 items-center gap-2 rounded border border-ink/15 bg-surface px-2.5 text-[13px] shadow-[inset_0_1px_2px_rgba(10,10,10,.05)] focus-within:border-ink/50">
          <MagnifyingGlassIcon size={14} className="shrink-0 text-ink/40" />
          <input
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink/45"
            placeholder={`Buscar en ${scopeName}`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQ('')}
          />
          {q && (
            <button aria-label="Borrar búsqueda" className="text-ink/40 hover:text-ink" onClick={() => setQ('')}>
              <XIcon size={13} />
            </button>
          )}
        </label>

        {/* Carpeta actual */}
        <div className="paper relative rounded-md border border-ink/50 px-3.5 pt-4 pb-3 shadow-[3px_3px_0_rgba(10,10,10,.16)]">
          <span className="absolute -inset-x-px -top-px h-[6px] rounded-[7px_5px_0_0] bg-accent" />
          <p className="truncate font-serif text-[18px] leading-tight font-bold">{scopeName}</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="truncate text-[12.5px] text-ink/55">
              {parent && <>{parent} · </>}
              {total !== undefined && `${total} ${total === 1 ? 'marcador' : 'marcadores'}`}
            </span>
            <FolderSelect
              roots={roots}
              value={folderId}
              allowAll
              onChange={(id) => {
                setFolderId(id);
                setTag(undefined);
              }}
            >
              <span className="btn h-7 gap-1 px-2 text-xs">
                Cambiar <CaretDownIcon size={11} />
              </span>
            </FolderSelect>
          </div>
        </div>

        <div className="-mt-1">
          <NewFolder
            roots={roots}
            parentId={folderId}
            onCreated={(id) => {
              setFolderId(id);
              setTag(undefined);
            }}
          />
        </div>

        {/* Etiquetas */}
        {(tags.data?.tags.length ?? 0) > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
            {tags.data!.tags.slice(0, 12).map((t) => (
              <button
                key={t.id}
                onClick={() => setTag(tag === t.name ? undefined : t.name)}
                className={`h-7 shrink-0 rounded-full border px-2.5 text-[12.5px] ${
                  tag === t.name ? 'border-ink bg-ink font-medium text-surface' : 'border-ink/20 bg-surface text-ink/70 hover:border-ink/40'
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Lista */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-3">
        {list.isError && <p className="py-6 text-center text-[13px] text-danger">{errorText(list.error)}</p>}
        {list.isSuccess && items.length === 0 && (
          <p className="py-8 text-center text-[13px] text-ink/50">{debouncedQ ? 'Sin resultados.' : 'Aún no hay nada aquí.'}</p>
        )}
        {items.map((b) => (
          <Row key={b.id} b={b} roots={roots} byId={byId} />
        ))}
        {list.hasNextPage && (
          <button className="btn w-full justify-center" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            {list.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
          </button>
        )}
      </div>

      <SaveCurrent folderId={folderId} folderName={folder?.name} />
    </div>
  );
}

/**
 * Clic: abre en la pestaña actual. Ctrl/⌘ o clic central: pestaña nueva.
 * Al pasar el ratón: mover, archivar y mandar a la papelera (pide un segundo clic).
 */
function Row({ b, roots, byId }: { b: Bookmark; roots: FolderNode[]; byId: Map<string, FolderNode> }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);

  const open = async (newTab: boolean) => {
    if (newTab) return openTab(b.url);
    const page = await getCurrentPage();
    if (page?.tabId !== undefined) await browser.tabs.update(page.tabId, { url: b.url });
    else await openTab(b.url);
  };

  const act = async (fn: (api: Awaited<ReturnType<typeof getApi>>) => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn(await getApi());
      await qc.invalidateQueries();
      browser.runtime.sendMessage({ type: 'refresh-badges' }).catch(() => {});
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const folderName = b.folderId ? byId.get(b.folderId)?.name : undefined;

  return (
    <div className={`group relative ${busy ? 'pointer-events-none opacity-50' : ''}`}>
      <a
        href={b.url}
        onClick={(e) => {
          e.preventDefault();
          open(e.ctrlKey || e.metaKey);
        }}
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            open(true);
          }
        }}
        className="paper flex items-center gap-3 rounded-md border border-ink/[.13] p-2 hover:border-ink/35"
        title={b.url}
      >
        <Thumb src={b.imageUrl} className="h-12 w-20 shrink-0" />
        <div className="min-w-0 pr-1">
          <p className="line-clamp-2 font-serif text-[13.5px] leading-snug">{b.title}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink/50">
            <Favicon src={b.faviconUrl} size={11} />
            <span className="truncate">{b.domain}</span>
            {folderName && <span className="truncate text-ink/40">· {folderName}</span>}
          </p>
        </div>
      </a>

      {/* Acciones (visibles al pasar el ratón o con el teclado) */}
      <div
        className={`absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-md bg-surface/95 p-0.5 shadow-sm ring-1 ring-ink/10 ${
          confirming ? 'flex' : 'hidden group-focus-within:flex group-hover:flex'
        }`}
      >
        {confirming ? (
          <>
            <span className="px-1.5 text-xs text-ink/70">¿A la papelera?</span>
            <button className="btn h-6 px-2 text-xs" onClick={() => setConfirming(false)}>No</button>
            <button className="btn btn-danger h-6 px-2 text-xs" onClick={() => act((api) => api.bookmarks.remove(b.id))}>
              Sí
            </button>
          </>
        ) : (
          <>
            <FolderSelect roots={roots} value={b.folderId} onChange={(id) => act((api) => api.bookmarks.update(b.id, { folderId: id }))}>
              <span className="grid size-7 place-items-center rounded text-ink/60 hover:bg-ink/[.06] hover:text-ink" title="Mover a otra carpeta">
                <FolderSimpleIcon size={14} />
              </span>
            </FolderSelect>
            <ActionButton label="Abrir en pestaña nueva" onClick={() => open(true)}>
              <ArrowSquareOutIcon size={14} />
            </ActionButton>
            <ActionButton label="Archivar" onClick={() => act((api) => api.bookmarks.update(b.id, { archived: true }))}>
              <ArchiveIcon size={14} />
            </ActionButton>
            <ActionButton label="Mover a la papelera" danger onClick={() => setConfirming(true)}>
              <TrashIcon size={14} />
            </ActionButton>
          </>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

function ActionButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`grid size-7 place-items-center rounded text-ink/60 hover:bg-ink/[.06] ${danger ? 'hover:text-danger' : 'hover:text-ink'}`}
    >
      {children}
    </button>
  );
}

/** Pie: la pestaña actual y "Guardar página" en la carpeta del panel. */
function SaveCurrent({ folderId, folderName }: { folderId: string | null; folderName?: string }) {
  const qc = useQueryClient();
  const [page, setPage] = useState<PageInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Seguir la pestaña activa mientras el panel está abierto.
  useEffect(() => {
    const refresh = () => getCurrentPage().then(setPage);
    refresh();
    const onUpdated = (_: number, info: { status?: string; title?: string }) => (info.status === 'complete' || info.title) && refresh();
    browser.tabs.onActivated.addListener(refresh);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.windows.onFocusChanged.addListener(refresh);
    return () => {
      browser.tabs.onActivated.removeListener(refresh);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.windows.onFocusChanged.removeListener(refresh);
    };
  }, []);

  const savable = isSavable(page?.url);
  const lookup = useQuery({
    queryKey: ['lookup', page?.url],
    // El panel sigue tu pestaña: solo pregunta al servidor por las páginas que ya están guardadas.
    queryFn: async () => ((await isSaved(page!.url)) ? (await getApi()).bookmarks.lookup(page!.url) : { bookmark: null }),
    enabled: savable,
  });
  const saved = lookup.data?.bookmark;

  useEffect(() => setError(''), [page?.url]);

  async function save() {
    if (!page) return;
    setBusy(true);
    setError('');
    try {
      const api = await getApi();
      await api.bookmarks.create({
        url: page.url,
        title: page.title,
        faviconUrl: page.favIconUrl?.startsWith('http') ? page.favIconUrl : undefined,
        folderId,
      });
      await Promise.all([lastFolderItem.setValue(folderId), forgetSaved()]);
      browser.runtime.sendMessage({ type: 'saved', tabId: page.tabId }).catch(() => {});
      await qc.invalidateQueries();
      setTimeout(() => qc.invalidateQueries({ queryKey: ['bookmarks'] }), 3500); // título e imagen llegan después
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <footer className="shrink-0 border-t border-ink/10 px-4 pt-2.5 pb-3.5">
      <p className="mb-2 flex items-center gap-2 text-[12.5px] text-ink/65">
        <Favicon src={page?.favIconUrl} size={14} />
        <span className="truncate">{page?.title ?? '—'}</span>
      </p>
      {error && <p className="mb-2 text-[12.5px] text-danger">{error}</p>}
      {saved ? (
        <button
          className="btn h-10 w-full justify-center"
          onClick={async () => openTab(await webUrl({ ...(saved.folderId ? { folder: saved.folderId } : {}), b: saved.id }))}
        >
          <CheckCircleIcon size={16} weight="fill" className="text-ok" /> Ya guardada · ver en Estante
        </button>
      ) : (
        <button className="btn btn-primary h-10 w-full justify-center text-[14px]" disabled={!savable || busy || lookup.isPending} onClick={save}>
          <PlusIcon size={15} weight="bold" />
          {busy ? 'Guardando…' : savable ? `Guardar en ${folderName ?? 'Sin carpeta'}` : 'Esta página no se puede guardar'}
        </button>
      )}
    </footer>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="grid size-8 place-items-center rounded text-ink/55 hover:bg-ink/[.05] hover:text-ink">
      {children}
    </button>
  );
}
