import { buildFolderTree, folderPath, type BookmarkDetail, type User } from '@estante/shared';
import {
  ArrowSquareOutIcon,
  CaretDownIcon,
  CheckCircleIcon,
  HighlighterIcon,
  NoteIcon,
  PlusIcon,
  SidebarSimpleIcon,
  SignOutIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { browser } from 'wxt/browser';
import { Brand, errorText, Favicon, FolderSelect, useStored, ThemeButton } from '../../components/common';
import { NewFolder } from '../../components/NewFolder';
import { getApi, lastFolderItem, logout, webUrl } from '../../lib/session';
import { getCurrentPage, getSelection, isSavable, openSidePanel, openTab, type PageInfo } from '../../lib/tabs';

export function App({ user }: { user: User }) {
  const [page, setPage] = useState<PageInfo | null | undefined>(undefined);
  const [selection, setSelection] = useState('');

  useEffect(() => {
    getCurrentPage().then(async (p) => {
      setPage(p);
      if (p && isSavable(p.url)) setSelection(await getSelection(p.tabId));
    });
  }, []);

  return (
    <div className="flex w-[360px] flex-col">
      <header className="flex h-12 items-center justify-between px-4">
        <Brand connected />
        <div className="flex items-center gap-0.5">
          <IconButton label="Abrir panel lateral" onClick={() => (openSidePanel(page?.windowId), window.close())}>
            <SidebarSimpleIcon size={16} />
          </IconButton>
          <IconButton label="Abrir Estante en una pestaña" onClick={async () => (await openTab(await webUrl()), window.close())}>
            <ArrowSquareOutIcon size={16} />
          </IconButton>
          <ThemeButton />
          <IconButton label={`Cerrar sesión (${user.email})`} onClick={() => logout()}>
            <SignOutIcon size={16} />
          </IconButton>
        </div>
      </header>

      {page === undefined ? null : !page || !isSavable(page.url) ? (
        <p className="px-4 pt-2 pb-6 text-[13px] text-ink/55">
          Esta página no se puede guardar. Abre una web normal (http o https) y vuelve a pulsar el icono.
        </p>
      ) : (
        <SaveForm page={page} selection={selection} />
      )}
    </div>
  );
}

function SaveForm({ page, selection }: { page: PageInfo; selection: string }) {
  const qc = useQueryClient();
  const folders = useQuery({ queryKey: ['folders'], queryFn: async () => (await getApi()).folders.list() });
  const existing = useQuery({ queryKey: ['lookup', page.url], queryFn: async () => (await getApi()).bookmarks.lookup(page.url) });
  const { roots, byId } = useMemo(() => buildFolderTree(folders.data?.folders ?? []), [folders.data]);
  const [lastFolder, lastReady] = useStored(lastFolderItem);

  const saved = existing.data?.bookmark ?? null;
  const [folderId, setFolderId] = useState<string | null | undefined>(undefined);
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [withSelection, setWithSelection] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [done, setDone] = useState<{ bookmark: BookmarkDetail; updated: boolean } | null>(null);

  // Valores iniciales: los del marcador si ya existe; si no, la última carpeta usada.
  useEffect(() => {
    if (!existing.isSuccess || !lastReady || folderId !== undefined) return;
    if (saved) {
      setFolderId(saved.folderId);
      setTags(saved.tags);
      setNote(saved.note ?? '');
      setShowNote(!!saved.note);
    } else {
      setFolderId(lastFolder && byId.has(lastFolder) ? lastFolder : null);
    }
  }, [existing.isSuccess, lastReady, saved, lastFolder, byId, folderId]);

  const currentFolder = folderId ? byId.get(folderId) : undefined;
  const parentPath = folderPath(byId, folderId).slice(0, -1).map((f) => f.name).join(' / ');
  const suggested = !saved && folderId && folderId === lastFolder;

  // Etiquetas sugeridas: las más usadas en la carpeta elegida que aún no tiene.
  const folderTags = useQuery({
    queryKey: ['tags', folderId ?? 'none'],
    queryFn: async () => (await getApi()).tags.list(folderId ?? undefined),
    enabled: folderId !== undefined,
  });
  const suggestions = (folderTags.data?.tags ?? []).filter((t) => !tags.includes(t.name)).slice(0, 4);

  const addTags = (raw: string) => {
    const names = raw.split(',').map((t) => t.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-')).filter(Boolean);
    if (names.length) setTags((cur) => [...new Set([...cur, ...names])]);
    setTagDraft('');
  };

  async function save() {
    setBusy(true);
    setError('');
    try {
      const api = await getApi();
      const allTags = tagDraft.trim() ? [...new Set([...tags, ...tagDraft.split(',').map((t) => t.trim()).filter(Boolean)])] : tags;
      const highlight = withSelection && selection ? selection : undefined;
      let bookmark: BookmarkDetail;
      if (saved) {
        ({ bookmark } = await api.bookmarks.update(saved.id, { folderId: folderId ?? null, tags: allTags, note: note.trim() || null }));
        if (highlight && !saved.highlights.some((h) => h.text === highlight)) {
          await api.bookmarks.addHighlight(saved.id, highlight);
        }
      } else {
        ({ bookmark } = await api.bookmarks.create({
          url: page.url,
          title: page.title,
          faviconUrl: page.favIconUrl?.startsWith('http') ? page.favIconUrl : undefined,
          folderId: folderId ?? null,
          tags: allTags,
          note: note.trim() || undefined,
          highlights: highlight ? [highlight] : undefined,
        }));
      }
      await lastFolderItem.setValue(folderId ?? null);
      qc.invalidateQueries();
      browser.runtime.sendMessage({ type: 'saved', tabId: page.tabId }).catch(() => {});
      setDone({ bookmark, updated: !!saved });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!saved) return;
    setBusy(true);
    setError('');
    try {
      await (await getApi()).bookmarks.remove(saved.id);
      browser.runtime.sendMessage({ type: 'saved', tabId: page.tabId }).catch(() => {});
      qc.invalidateQueries();
      setRemoved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (removed) {
    return (
      <div className="px-4 pt-3 pb-5 text-center">
        <TrashIcon size={30} className="mx-auto text-ink/45" />
        <p className="mt-2 font-serif text-[17px]">Quitada de tu estante</p>
        <button className="btn mt-4 w-full justify-center" onClick={() => window.close()}>Cerrar</button>
      </div>
    );
  }

  if (done) {
    const { bookmark: b, updated } = done;
    const where = b.folderId ? byId.get(b.folderId)?.name : 'Sin carpeta';
    return (
      <div className="px-4 pt-3 pb-5 text-center">
        <CheckCircleIcon size={34} weight="fill" className="mx-auto text-ok" />
        <p className="mt-2 font-serif text-[17px]">{updated ? 'Cambios guardados' : 'Página guardada'}</p>
        <p className="mt-1 text-[13px] text-ink/55">en {where}</p>
        <div className="mt-4 flex gap-2">
          <button className="btn flex-1 justify-center" onClick={() => window.close()}>Cerrar</button>
          <button
            className="btn btn-primary flex-1 justify-center"
            onClick={async () => (await openTab(await webUrl({ ...(b.folderId ? { folder: b.folderId } : {}), b: b.id })), window.close())}
          >
            Ver en Estante
          </button>
        </div>
      </div>
    );
  }

  const loading = folders.isPending || existing.isPending;

  return (
    <div className="flex flex-col gap-3 px-4 pb-4">
      {/* La página */}
      <div className="paper flex items-center gap-3 rounded-md border border-ink/[.13] p-3">
        <span className="grid size-10 shrink-0 place-items-center rounded bg-surface shadow-[inset_0_0_0_1px_rgba(10,10,10,.12)]">
          <Favicon src={page.favIconUrl} size={20} />
        </span>
        <div className="min-w-0">
          <p className="line-clamp-2 font-serif text-[14px] leading-snug">{page.title}</p>
          <p className="mt-0.5 truncate text-xs text-ink/50">{new URL(page.url).hostname.replace(/^www\./, '')}</p>
        </div>
      </div>

      {saved && (
        <div className="flex items-center gap-1.5 rounded-[3px] bg-accent-soft py-1 pr-1 pl-2.5 text-[12.5px]">
          <CheckCircleIcon size={14} weight="fill" className="shrink-0 text-ok" />
          <span className="flex-1">{confirmDelete ? '¿Quitarla de tu estante?' : 'Ya está en tu estante.'}</span>
          {confirmDelete ? (
            <>
              <button className="btn h-6 px-2 text-xs" onClick={() => setConfirmDelete(false)}>No</button>
              <button className="btn btn-danger h-6 px-2 text-xs" disabled={busy} onClick={remove}>Sí, quitar</button>
            </>
          ) : (
            <button
              className="flex h-6 items-center gap-1 rounded px-1.5 text-xs text-ink/55 hover:bg-surface/60 hover:text-danger"
              onClick={() => setConfirmDelete(true)}
            >
              <TrashIcon size={12} /> Quitar
            </button>
          )}
        </div>
      )}

      {/* Carpeta (tarjeta "seleccionada" del diseño) */}
      <div className="paper relative rounded-md border border-ink/50 px-3.5 pt-4 pb-3 shadow-[3px_3px_0_rgba(10,10,10,.16)]">
        <span className="absolute -inset-x-px -top-px h-[6px] rounded-[7px_5px_0_0] bg-accent" />
        <div className="flex items-start justify-between gap-2">
          <p className="truncate font-serif text-[18px] leading-tight font-bold">
            {loading ? '…' : (currentFolder?.name ?? 'Sin carpeta')}
          </p>
          {suggested && <span className="shrink-0 rounded-[3px] bg-accent px-1.5 py-0.5 text-[11px] font-semibold">Sugerida</span>}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate text-[12.5px] text-ink/55">{parentPath || (currentFolder ? 'Colección' : 'Sin ordenar')}</span>
          <FolderSelect roots={roots} value={folderId ?? null} onChange={setFolderId}>
            <span className="btn h-7 gap-1 px-2 text-xs">
              Cambiar <CaretDownIcon size={11} />
            </span>
          </FolderSelect>
        </div>
      </div>

      <div className="-mt-1">
        <NewFolder roots={roots} parentId={folderId ?? null} onCreated={setFolderId} />
      </div>

      {/* Etiquetas */}
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span key={t} className="inline-flex h-7 items-center gap-1.5 rounded border border-ink/20 bg-surface px-2 text-[12.5px]">
            {t}
            <button aria-label={`Quitar ${t}`} className="text-ink/40 hover:text-ink" onClick={() => setTags(tags.filter((x) => x !== t))}>
              <XIcon size={10} />
            </button>
          </span>
        ))}
        <input
          className="h-7 min-w-24 flex-1 rounded border border-ink/15 px-2 text-[12.5px] outline-none placeholder:text-ink/40 focus:border-ink/50"
          placeholder={tags.length ? 'otra…' : 'Añadir etiquetas…'}
          value={tagDraft}
          onChange={(e) => (e.target.value.endsWith(',') ? addTags(e.target.value) : setTagDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && tagDraft.trim()) {
              e.preventDefault();
              addTags(tagDraft);
            } else if (e.key === 'Backspace' && !tagDraft && tags.length) setTags(tags.slice(0, -1));
          }}
        />
      </div>
      {suggestions.length > 0 && (
        <div className="-mt-1 flex flex-wrap gap-1.5">
          {suggestions.map((t) => (
            <button
              key={t.id}
              className="inline-flex h-6 items-center gap-1 rounded border border-dashed border-ink/25 px-2 text-xs text-ink/55 hover:border-ink/50 hover:text-ink"
              onClick={() => setTags([...tags, t.name])}
            >
              <PlusIcon size={10} /> {t.name}
            </button>
          ))}
        </div>
      )}

      {/* Nota y resaltado */}
      <div className="space-y-1">
        {showNote ? (
          <textarea
            className="input text-[13px]"
            rows={3}
            placeholder="Por qué guardas esto…"
            value={note}
            autoFocus={!saved}
            onChange={(e) => setNote(e.target.value)}
          />
        ) : (
          <button className="flex h-8 w-full items-center gap-2 rounded px-1 text-[13px] text-ink/75 hover:bg-ink/[.03]" onClick={() => setShowNote(true)}>
            <NoteIcon size={15} className="text-ink/45" /> Añadir nota
          </button>
        )}
        {selection ? (
          <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1.5 text-[13px] text-ink/75 hover:bg-ink/[.03]">
            <input type="checkbox" className="mt-0.5 accent-ink" checked={withSelection} onChange={(e) => setWithSelection(e.target.checked)} />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                <HighlighterIcon size={14} className="text-ink/45" /> Guardar el texto seleccionado
              </span>
              <span className="mt-1 line-clamp-2 block rounded-[3px] bg-accent-soft px-1.5 py-0.5 text-xs text-ink/70">{selection}</span>
            </span>
          </label>
        ) : (
          <p className="flex items-center gap-2 px-1 py-1 text-[12.5px] text-ink/45">
            <HighlighterIcon size={14} /> Selecciona texto en la página para guardarlo como resaltado.
          </p>
        )}
      </div>

      {error && <p className="text-[13px] text-danger">{error}</p>}

      <button className="btn btn-primary h-10 w-full justify-center text-[14px]" disabled={busy || loading} onClick={save}>
        {busy ? 'Guardando…' : saved ? 'Guardar cambios' : 'Guardar página'}
      </button>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="grid size-8 place-items-center rounded text-ink/55 hover:bg-ink/[.05] hover:text-ink">
      {children}
    </button>
  );
}
