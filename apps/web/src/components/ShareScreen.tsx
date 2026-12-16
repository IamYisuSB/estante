import { ApiError, type FolderNode } from '@estante/shared';
import { CaretDownIcon, CheckCircleIcon, FolderSimpleIcon, TrayIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useCreateBookmark, useFolders } from '../lib/queries';
import { Brand } from './Brand';
import { FolderPicker, TagInput } from './ui';

const SHARE_PATH = '/compartir';
const LAST_FOLDER_KEY = 'estante:share-folder';

/**
 * Lo que manda Android al compartir con la app instalada (share_target del manifest):
 * /compartir?url=…&title=…&text=…. Muchas apps no rellenan `url` y ponen el enlace en `text`.
 */
export function sharedInUrl() {
  if (location.pathname !== SHARE_PATH) return null;
  const sp = new URLSearchParams(location.search);
  const text = sp.get('text')?.trim() ?? '';
  const url = (sp.get('url')?.trim() || text.match(/https?:\/\/\S+/)?.[0] || '').replace(/[).,;!?]+$/, '');
  let title = sp.get('title')?.trim() ?? '';
  if (!title && text) title = text.replace(url, '').trim();
  if (title === url) title = '';
  return { url, title };
}

/** Sale de /compartir a la biblioteca (opcionalmente con un marcador abierto). */
function goToLibrary(bookmarkId?: string) {
  location.replace(bookmarkId ? `/?b=${bookmarkId}` : '/');
}

const domainOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

export function ShareScreen({ initial }: { initial: { url: string; title: string } }) {
  const { roots, byId } = useFolders();
  const [url, setUrl] = useState(initial.url);
  const [title, setTitle] = useState(initial.title);
  const [folderId, setFolderId] = useState<string | null>(() => localStorage.getItem(LAST_FOLDER_KEY));
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{ id: string; folder?: FolderNode } | null>(null);
  const create = useCreateBookmark();

  const cleanUrl = url.trim();
  const validUrl = /^https?:\/\/\S+\.\S+/.test(cleanUrl);
  // ¿Ya estaba guardada? Se mira antes de rellenar nada.
  const lookup = useQuery({
    queryKey: ['lookup', cleanUrl],
    queryFn: () => api.bookmarks.lookup(cleanUrl),
    enabled: validUrl && !saved,
  });
  const existing = lookup.data?.bookmark;

  // La carpeta recordada pudo borrarse.
  const folder = folderId ? byId.get(folderId) : undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const { bookmark } = await create.mutateAsync({
        url: cleanUrl,
        title: title.trim() || undefined,
        folderId: folder ? folder.id : null,
        tags,
        note: note.trim() || undefined,
      });
      if (folder) localStorage.setItem(LAST_FOLDER_KEY, folder.id);
      else localStorage.removeItem(LAST_FOLDER_KEY);
      setSaved({ id: bookmark.id, folder });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) void lookup.refetch();
      else setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="min-h-full bg-sunk">
      <header className="flex h-14 items-center justify-between border-b border-ink/10 bg-surface px-4">
        <Brand />
        <button className="text-[13px] text-ink/55 hover:text-ink" onClick={() => goToLibrary()}>
          Ir a la biblioteca
        </button>
      </header>

      <main className="mx-auto max-w-md px-4 pt-6 pb-10">
        {saved ? (
          <Done
            title="Guardado"
            text={`En ${saved.folder?.name ?? 'Sin carpeta'}. El título y la imagen se descargan solos.`}
            onOpen={() => goToLibrary(saved.id)}
          />
        ) : existing ? (
          <Done
            title="Ya está en tu estante"
            text={existing.title || domainOf(existing.url)}
            onOpen={() => goToLibrary(existing.id)}
          />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <h1 className="font-serif text-2xl">Guardar enlace</h1>

            <div>
              <label className="label" htmlFor="share-url">Enlace</label>
              <input
                id="share-url"
                className="input"
                type="url"
                inputMode="url"
                placeholder="https://…"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                autoFocus={!initial.url}
                required
              />
            </div>

            <div>
              <label className="label" htmlFor="share-title">Título</label>
              <input
                id="share-title"
                className="input"
                placeholder="Se rellena solo"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div>
              <span className="label">Carpeta</span>
              <FolderPicker roots={roots} value={folder?.id ?? null} onChange={setFolderId} align="start">
                <button type="button" className="input flex items-center gap-2 text-left">
                  {folder ? <FolderSimpleIcon size={14} className="text-ink/45" /> : <TrayIcon size={14} className="text-ink/45" />}
                  <span className="flex-1 truncate">{folder?.name ?? 'Sin carpeta'}</span>
                  <CaretDownIcon size={12} className="text-ink/45" />
                </button>
              </FolderPicker>
            </div>

            <div>
              <label className="label" htmlFor="share-tags">Etiquetas</label>
              <TagInput id="share-tags" value={tags} onChange={setTags} folderId={folder?.id ?? null} folderName={folder?.name} />
            </div>

            <div>
              <label className="label" htmlFor="share-note">Nota</label>
              <textarea id="share-note" className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            {error && <p className="text-[13px] text-danger">{error}</p>}

            <button className="btn btn-primary h-11 w-full justify-center text-[15px]" disabled={create.isPending || !validUrl}>
              {create.isPending ? 'Guardando…' : 'Guardar'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}

function Done({ title, text, onOpen }: { title: string; text: string; onOpen: () => void }) {
  return (
    <div className="pt-10 text-center">
      <CheckCircleIcon size={44} weight="fill" className="mx-auto text-ok" />
      <h1 className="mt-3 font-serif text-2xl">{title}</h1>
      <p className="mx-auto mt-2 max-w-xs text-[13.5px] leading-relaxed break-words text-ink/60">{text}</p>
      <button className="btn btn-primary mt-6 h-11 w-full justify-center text-[15px]" onClick={onOpen}>
        Abrir en Estante
      </button>
      <p className="mt-4 text-[12.5px] text-ink/45">Pulsa atrás para volver a donde estabas.</p>
    </div>
  );
}
