import { ApiError, type FolderNode } from '@estante/shared';
import { CaretDownIcon, FolderSimpleIcon, TrayIcon } from '@phosphor-icons/react';
import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useState, type FormEvent } from 'react';
import { useCreateBookmark } from '../lib/queries';
import { toast } from '../lib/toast';
import { FolderPicker, Modal, TagInput } from './ui';

export function SaveDialog({
  open,
  onOpenChange,
  roots,
  byId,
  defaultFolderId,
  onOpenBookmark,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roots: FolderNode[];
  byId: Map<string, FolderNode>;
  defaultFolderId: string | null;
  onOpenBookmark: (id: string) => void;
}) {
  const [url, setUrl] = useState('');
  const [folderId, setFolderId] = useState<string | null>(defaultFolderId);
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<{ text: string; existingId?: string } | null>(null);
  const create = useCreateBookmark();

  useEffect(() => {
    if (!open) return;
    setUrl('');
    setTags([]);
    setNote('');
    setError(null);
    setFolderId(defaultFolderId);
  }, [open, defaultFolderId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const { bookmark } = await create.mutateAsync({ url, folderId, tags, note: note.trim() || undefined });
      onOpenChange(false);
      toast.ok('Enlace guardado', { label: 'Ver', run: () => onOpenBookmark(bookmark.id) });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError({ text: 'Esta página ya está en tu biblioteca.', existingId: err.data?.bookmarkId as string });
      } else {
        setError({ text: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  const folder = folderId ? byId.get(folderId) : undefined;

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Guardar enlace" width={480}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="save-url">Enlace</label>
          <input
            id="save-url"
            className="input"
            placeholder="https://…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            autoFocus
            required
          />
          <p className="mt-1.5 text-xs text-ink/45">El título, la imagen y el icono se descargan solos.</p>
        </div>

        <div>
          <span className="label">Carpeta</span>
          <FolderPicker roots={roots} value={folderId} onChange={setFolderId} align="start">
            <button type="button" className="input flex items-center gap-2 text-left">
              {folder ? <FolderSimpleIcon size={14} className="text-ink/45" /> : <TrayIcon size={14} className="text-ink/45" />}
              <span className="flex-1 truncate">{folder?.name ?? 'Sin carpeta'}</span>
              <CaretDownIcon size={12} className="text-ink/45" />
            </button>
          </FolderPicker>
        </div>

        <div>
          <label className="label" htmlFor="save-tags">Etiquetas</label>
          <TagInput id="save-tags" value={tags} onChange={setTags} folderId={folderId} folderName={folder?.name} />
        </div>

        <div>
          <label className="label" htmlFor="save-note">Nota</label>
          <textarea id="save-note" className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {error && (
          <p className="text-[13px] text-danger">
            {error.text}{' '}
            {error.existingId && (
              <button
                type="button"
                className="font-medium text-ink underline"
                onClick={() => {
                  onOpenChange(false);
                  onOpenBookmark(error.existingId!);
                }}
              >
                Ver marcador
              </button>
            )}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Dialog.Close className="btn" type="button">Cancelar</Dialog.Close>
          <button className="btn btn-primary" disabled={create.isPending || !url.trim()}>
            {create.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
