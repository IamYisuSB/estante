import {
  buildFolderTree,
  type BookmarkPatch,
  type BookmarkQuery,
  type NewBookmark,
} from '@estante/shared';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api, queryClient } from './api';
import type { ViewState } from './url-state';

const PAGE = 60;

/** Tras cualquier cambio en marcadores, refresca listados, contadores y etiquetas. */
export function invalidateLibrary() {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['bookmarks'] }),
    queryClient.invalidateQueries({ queryKey: ['folders'] }),
    queryClient.invalidateQueries({ queryKey: ['tags'] }),
    queryClient.invalidateQueries({ queryKey: ['bookmark'] }),
  ]);
}

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () =>
      api.auth.me().then(
        (r) => r.user,
        (e) => {
          if (e.status === 401) return null;
          throw e;
        },
      ),
    staleTime: Infinity,
  });
}

export function useFolders() {
  const query = useQuery({ queryKey: ['folders'], queryFn: api.folders.list });
  const tree = useMemo(() => buildFolderTree(query.data?.folders ?? []), [query.data]);
  return { ...query, ...tree, totals: query.data?.totals };
}

/** Convierte el estado de la URL en parámetros de la API. */
export function toBookmarkQuery(view: ViewState): BookmarkQuery {
  const q: BookmarkQuery = { sort: view.sort ?? (view.q ? 'relevance' : 'recent') };
  if (view.folder === 'archived') q.archived = 'true';
  else if (view.folder === 'trash') q.trash = true;
  else if (view.folder) q.folderId = view.folder;
  if (view.tag) q.tags = [view.tag];
  if (view.q) q.q = view.q;
  return q;
}

export function useBookmarks(query: BookmarkQuery) {
  return useInfiniteQuery({
    queryKey: ['bookmarks', query],
    queryFn: ({ pageParam }) => api.bookmarks.list({ ...query, limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    placeholderData: (prev) => prev,
  });
}

export function useTags(folder?: string, enabled = true) {
  const folderId = folder === 'archived' || folder === 'trash' ? undefined : folder;
  return useQuery({ queryKey: ['tags', folderId ?? 'all'], queryFn: () => api.tags.list(folderId), enabled });
}

export function useBookmark(id?: string) {
  return useQuery({
    queryKey: ['bookmark', id],
    queryFn: () => api.bookmarks.get(id!).then((r) => r.bookmark),
    enabled: !!id,
  });
}

export function useCreateBookmark() {
  return useMutation({
    mutationFn: (data: NewBookmark) => api.bookmarks.create(data),
    onSuccess: () => {
      invalidateLibrary();
      // La API descarga título e imagen en segundo plano: volvemos a pedir el listado en unos segundos.
      setTimeout(invalidateLibrary, 3500);
    },
  });
}

export function useUpdateBookmark() {
  return useMutation({
    mutationFn: ({ id, ...data }: BookmarkPatch & { id: string }) => api.bookmarks.update(id, data),
    onSuccess: ({ bookmark }) => {
      queryClient.setQueryData(['bookmark', bookmark.id], bookmark);
      invalidateLibrary();
    },
  });
}

/** Anota que has abierto un marcador desde la web (sin esperar ni molestar si falla). */
export function trackVisit(id: string) {
  api.bookmarks
    .visit(id)
    .then(() => {
      queryClient.invalidateQueries({ queryKey: ['bookmark', id] });
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
    })
    .catch(() => {});
}
