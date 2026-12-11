import { api, queryClient } from './api';
import { plural } from './format';
import { invalidateLibrary } from './queries';
import { toast } from './toast';

/** Acciones sobre uno o varios marcadores, con su aviso (y «Deshacer» cuando se puede). */

const count = (ids: string[]) => (ids.length === 1 ? 'Marcador' : plural(ids.length, 'marcador', 'marcadores'));

async function run(fn: () => Promise<unknown>) {
  try {
    await fn();
    await invalidateLibrary();
    return true;
  } catch (err) {
    toast.error(err);
    return false;
  }
}

export async function trashBookmarks(ids: string[]) {
  if (!ids.length) return false;
  const ok = await run(() => api.bookmarks.bulk(ids, 'trash'));
  if (ok) {
    toast.ok(`${count(ids)} a la papelera`, {
      label: 'Deshacer',
      run: () => void restoreBookmarks(ids, true),
    });
  }
  return ok;
}

export async function restoreBookmarks(ids: string[], quiet = false) {
  const ok = await run(() => api.bookmarks.bulk(ids, 'restore'));
  if (ok && !quiet) toast.ok(ids.length === 1 ? 'Marcador restaurado' : `${plural(ids.length, 'marcador', 'marcadores')} restaurados`);
  return ok;
}

export async function deleteForever(ids: string[]) {
  const ok = await run(() => api.bookmarks.bulk(ids, 'delete'));
  if (ok) {
    ids.forEach((id) => queryClient.removeQueries({ queryKey: ['bookmark', id] }));
    toast.ok(ids.length === 1 ? 'Marcador borrado para siempre' : `${plural(ids.length, 'marcador', 'marcadores')} borrados para siempre`);
  }
  return ok;
}

export async function emptyTrash() {
  try {
    const { deleted } = await api.bookmarks.emptyTrash();
    await invalidateLibrary();
    toast.ok(deleted ? `Papelera vaciada (${plural(deleted, 'marcador', 'marcadores')})` : 'La papelera ya estaba vacía');
    return true;
  } catch (err) {
    toast.error(err);
    return false;
  }
}

export async function archiveBookmarks(ids: string[], archived: boolean) {
  const ok = await run(() => api.bookmarks.bulk(ids, archived ? 'archive' : 'unarchive'));
  if (ok) {
    toast.ok(`${count(ids)} ${archived ? 'al archivo' : 'fuera del archivo'}`, {
      label: 'Deshacer',
      run: () => void run(() => api.bookmarks.bulk(ids, archived ? 'unarchive' : 'archive')),
    });
  }
  return ok;
}

export async function moveBookmarks(ids: string[], folderId: string | null, folderName: string) {
  const ok = await run(() => api.bookmarks.bulk(ids, 'move', folderId));
  if (ok) toast.ok(`${count(ids)} a ${folderName}`);
  return ok;
}
