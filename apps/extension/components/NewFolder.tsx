import { flattenTree, type FolderNode } from '@estante/shared';
import { FolderSimplePlusIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { getApi } from '../lib/session';
import { errorText } from './common';

/**
 * Botón "Nueva carpeta" que se despliega en un pequeño formulario.
 * Por defecto la crea dentro de la carpeta actual; "Ninguna" = colección nueva.
 */
export function NewFolder({
  roots,
  parentId,
  onCreated,
}: {
  roots: FolderNode[];
  parentId: string | null;
  onCreated: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [parent, setParent] = useState<string | null>(parentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) {
    return (
      <button
        className="flex h-7 items-center gap-1.5 rounded px-1 text-[12.5px] text-ink/60 hover:bg-ink/[.04] hover:text-ink"
        onClick={() => {
          setParent(parentId);
          setOpen(true);
        }}
      >
        <FolderSimplePlusIcon size={14} /> Nueva carpeta
      </button>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { folder } = await (await getApi()).folders.create({ name: name.trim(), parentId: parent });
      await qc.invalidateQueries({ queryKey: ['folders'] });
      onCreated(folder.id);
      setName('');
      setOpen(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-md border border-ink/15 bg-surface p-2.5">
      <input
        className="input h-8"
        placeholder="Nombre de la carpeta"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}
        autoFocus
      />
      <label className="flex items-center gap-2 text-[12.5px] text-ink/60">
        Dentro de
        <select
          className="h-8 min-w-0 flex-1 rounded border border-ink/15 bg-surface px-1.5 text-[12.5px] text-ink outline-none focus:border-ink/50"
          value={parent ?? ''}
          onChange={(e) => setParent(e.target.value || null)}
        >
          <option value="">Ninguna (colección nueva)</option>
          {flattenTree(roots).map((f) => (
            <option key={f.id} value={f.id}>
              {'   '.repeat(f.depth)}
              {f.name}
            </option>
          ))}
        </select>
      </label>
      {error && <p className="text-[12.5px] text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn h-7 text-xs" onClick={() => setOpen(false)}>
          Cancelar
        </button>
        <button className="btn btn-primary h-7 text-xs" disabled={busy || !name.trim()}>
          {busy ? 'Creando…' : 'Crear'}
        </button>
      </div>
    </form>
  );
}
