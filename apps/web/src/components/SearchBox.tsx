import { folderPath, type Bookmark, type FolderNode as Folder } from '@estante/shared';
import {
  ClockCounterClockwiseIcon,
  FolderSimpleIcon,
  HashIcon,
  MagnifyingGlassIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { displayUrl, plural } from '../lib/format';
import { useTags } from '../lib/queries';
import { Favicon } from './ui';

/** Minúsculas y sin tildes, para comparar "diseno" con "Diseño". */
const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const RECENT_KEY = 'estante:recent-searches';
const readRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
  } catch {
    return [];
  }
};
const pushRecent = (q: string) => {
  const list = [q, ...readRecent().filter((x) => x !== q)].slice(0, 6);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
};

type Item =
  | { kind: 'search'; q: string }
  | { kind: 'recent'; q: string }
  | { kind: 'folder'; folder: Folder; path: string }
  | { kind: 'tag'; name: string; count: number }
  | { kind: 'bookmark'; bookmark: Bookmark };

export type SearchPick =
  | { kind: 'search'; q: string }
  | { kind: 'folder'; id: string }
  | { kind: 'tag'; name: string }
  | { kind: 'bookmark'; id: string };

/**
 * Buscador con autocompletado: mientras escribes sugiere carpetas, etiquetas
 * y marcadores. Tab completa el nombre sugerido; Enter busca el texto.
 * Empieza por "#" para buscar solo etiquetas o por "/" para solo carpetas.
 */
export function SearchBox({
  q,
  total,
  byId,
  onPick,
}: {
  q?: string;
  total?: number;
  byId: Map<string, Folder>;
  onPick: (pick: SearchPick) => void;
}) {
  const [draft, setDraft] = useState(q ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [debounced, setDebounced] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isMac = navigator.platform.toLowerCase().includes('mac');

  // Si la URL cambia desde fuera (atrás/adelante), actualizar el campo.
  useEffect(() => setDraft(q ?? ''), [q]);

  // Ctrl/⌘ K enfoca el buscador.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const mode = draft.startsWith('#') ? 'tags' : draft.startsWith('/') ? 'folders' : 'all';
  const text = (mode === 'all' ? draft : draft.slice(1)).trim();
  const needle = fold(text);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 150);
    return () => clearTimeout(t);
  }, [text]);

  const allTags = useTags().data?.tags ?? [];
  const found = useQuery({
    queryKey: ['search-suggest', debounced],
    queryFn: () => api.bookmarks.list({ q: debounced, sort: 'relevance', limit: 5 }),
    enabled: open && mode === 'all' && debounced.length >= 2,
    placeholderData: (prev) => prev,
  });

  const items = useMemo<Item[]>(() => {
    if (!needle) {
      if (mode !== 'all') {
        // "#" o "/" solos: listar las más usadas / todas las carpetas.
        return mode === 'tags'
          ? allTags.slice(0, 8).map((t) => ({ kind: 'tag', name: t.name, count: t.count }))
          : folderItems(byId, '').slice(0, 8);
      }
      return readRecent().map((r) => ({ kind: 'recent', q: r }));
    }
    const out: Item[] = [];
    if (mode === 'all') out.push({ kind: 'search', q: text });
    if (mode !== 'tags') out.push(...folderItems(byId, needle).slice(0, mode === 'folders' ? 8 : 4));
    if (mode !== 'folders') {
      const tags = allTags
        .filter((t) => fold(t.name).includes(needle))
        .sort((a, b) => +fold(b.name).startsWith(needle) - +fold(a.name).startsWith(needle) || b.count - a.count)
        .slice(0, mode === 'tags' ? 8 : 4);
      out.push(...tags.map((t): Item => ({ kind: 'tag', name: t.name, count: t.count })));
    }
    if (mode === 'all' && debounced.length >= 2 && fold(debounced) === needle) {
      out.push(...(found.data?.items ?? []).map((b): Item => ({ kind: 'bookmark', bookmark: b })));
    }
    return out;
  }, [needle, mode, text, byId, allTags, debounced, found.data]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setActive(0), [needle, mode]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // Autocompletado en línea: el primer nombre de carpeta/etiqueta que empieza por lo escrito.
  const completion = useMemo(() => {
    if (!needle) return '';
    for (const it of items) {
      const name = it.kind === 'folder' ? it.folder.name : it.kind === 'tag' ? it.name : null;
      if (name && fold(name).startsWith(needle) && name.length > text.length) return name;
    }
    return '';
  }, [items, needle, text]);
  const prefix = mode === 'all' ? '' : draft[0];
  const ghost = completion ? prefix + text + completion.slice(text.length) : '';

  const close = () => {
    setOpen(false);
    input.current?.blur();
  };

  const choose = (it: Item) => {
    if (it.kind === 'search' || it.kind === 'recent') {
      pushRecent(it.q);
      setDraft(it.q);
      onPick({ kind: 'search', q: it.q });
    } else {
      setDraft('');
      if (it.kind === 'folder') onPick({ kind: 'folder', id: it.folder.id });
      else if (it.kind === 'tag') onPick({ kind: 'tag', name: it.name });
      else onPick({ kind: 'bookmark', id: it.bookmark.id });
    }
    close();
  };

  const clear = () => {
    setDraft('');
    onPick({ kind: 'search', q: '' });
  };

  return (
    <div className="relative w-full max-w-[480px]">
      <label className="flex h-9 items-center gap-2 rounded border border-ink/15 bg-surface px-2.5 text-[13px] shadow-[inset_0_1px_2px_rgba(10,10,10,.05)] focus-within:border-ink/50">
        <MagnifyingGlassIcon size={14} className="shrink-0 text-ink/40" />
        <div className="relative min-w-0 flex-1">
          {open && ghost && (
            <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-ink/35">
              <span className="invisible">{draft}</span>
              {ghost.slice(draft.length)}
            </span>
          )}
          <input
            ref={input}
            role="combobox"
            aria-expanded={open && items.length > 0}
            aria-autocomplete="both"
            className="relative w-full bg-transparent outline-none placeholder:text-ink/45"
            placeholder={total !== undefined ? `Buscar en ${plural(total, 'marcador', 'marcadores')}` : 'Buscar'}
            value={draft}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onChange={(e) => {
              setDraft(e.target.value);
              setOpen(true);
              // Borrado a mano: quitar también el filtro de búsqueda.
              if (!e.target.value && q) onPick({ kind: 'search', q: '' });
            }}
            onKeyDown={(e) => {
              const atEnd = e.currentTarget.selectionStart === draft.length;
              if (e.key === 'ArrowDown' && items.length) {
                e.preventDefault();
                setOpen(true);
                setActive((a) => (a + 1) % items.length);
              } else if (e.key === 'ArrowUp' && items.length) {
                e.preventDefault();
                setActive((a) => (a - 1 + items.length) % items.length);
              } else if ((e.key === 'Tab' || (e.key === 'ArrowRight' && atEnd)) && ghost && open) {
                e.preventDefault();
                setDraft(prefix + completion);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const it = open ? items[active] : undefined;
                if (it) choose(it);
                else if (mode === 'all') choose({ kind: 'search', q: text });
              } else if (e.key === 'Escape') {
                if (open && draft) setOpen(false);
                else {
                  clear();
                  close();
                }
              }
            }}
          />
        </div>
        {draft ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            className="text-ink/40 hover:text-ink"
            onMouseDown={(e) => e.preventDefault()}
            onClick={clear}
          >
            <XIcon size={13} />
          </button>
        ) : (
          <kbd className="hidden rounded-[3px] md:inline border border-ink/15 px-1 py-px font-sans text-[11px] text-ink/40">
            {isMac ? '⌘K' : 'Ctrl K'}
          </kbd>
        )}
      </label>

      {open && items.length > 0 && (
        <div
          ref={listRef}
          role="listbox"
          className="menu absolute inset-x-0 top-[calc(100%+6px)] z-40 max-h-[min(460px,70vh)] overflow-y-auto"
          onMouseDown={(e) => e.preventDefault()}
        >
          {items.map((it, i) => {
            const prev = items[i - 1];
            const heading = sectionOf(it) !== (prev && sectionOf(prev)) ? sectionOf(it) : null;
            return (
              <div key={keyOf(it)}>
                {heading && <div className="px-2.5 pb-1 pt-2 text-[11px] uppercase tracking-wide text-ink/40">{heading}</div>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  className={`menu-item w-full ${i === active ? 'bg-ink/[.06]' : ''}`}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(it)}
                >
                  <Row item={it} needle={needle} />
                </button>
              </div>
            );
          })}
          <div className="menu-sep" />
          <div className="flex gap-3 px-2.5 pb-1 pt-0.5 text-[11px] text-ink/40">
            <span>↑↓ moverse</span>
            <span>↵ abrir</span>
            {ghost && <span>Tab completar</span>}
            <span># etiquetas</span>
            <span>/ carpetas</span>
          </div>
        </div>
      )}
    </div>
  );
}

function folderItems(byId: Map<string, Folder>, needle: string): Item[] {
  return [...byId.values()]
    .filter((f) => fold(f.name).includes(needle))
    .sort((a, b) => +fold(b.name).startsWith(needle) - +fold(a.name).startsWith(needle) || a.name.localeCompare(b.name))
    .map((f) => ({
      kind: 'folder',
      folder: f,
      path: folderPath(byId, f.id)
        .slice(0, -1)
        .map((p) => p.name)
        .join(' / '),
    }));
}

const sectionOf = (it: Item) =>
  ({ search: null, recent: 'Búsquedas recientes', folder: 'Carpetas', tag: 'Etiquetas', bookmark: 'Marcadores' })[it.kind];

const keyOf = (it: Item) =>
  it.kind === 'folder'
    ? `f:${it.folder.id}`
    : it.kind === 'tag'
      ? `t:${it.name}`
      : it.kind === 'bookmark'
        ? `b:${it.bookmark.id}`
        : `${it.kind}:${it.q}`;

function Row({ item: it, needle }: { item: Item; needle: string }) {
  switch (it.kind) {
    case 'search':
      return (
        <>
          <MagnifyingGlassIcon size={14} className="shrink-0 text-ink/45" />
          <span className="truncate">
            Buscar «<b className="font-semibold">{it.q}</b>» en todos los marcadores
          </span>
        </>
      );
    case 'recent':
      return (
        <>
          <ClockCounterClockwiseIcon size={14} className="shrink-0 text-ink/45" />
          <span className="truncate">{it.q}</span>
        </>
      );
    case 'folder':
      return (
        <>
          <FolderSimpleIcon size={14} className="shrink-0 text-ink/45" />
          <span className="truncate">
            <Mark text={it.folder.name} needle={needle} />
          </span>
          {it.path && <span className="ml-auto truncate pl-3 text-xs text-ink/40">{it.path}</span>}
        </>
      );
    case 'tag':
      return (
        <>
          <HashIcon size={14} className="shrink-0 text-ink/45" />
          <span className="truncate">
            <Mark text={it.name} needle={needle} />
          </span>
          <span className="ml-auto pl-3 text-xs text-ink/40">{it.count}</span>
        </>
      );
    case 'bookmark':
      return (
        <>
          <Favicon src={it.bookmark.faviconUrl} size={14} />
          <span className="min-w-0 truncate">
            <Mark text={it.bookmark.title || displayUrl(it.bookmark.url)} needle={needle} />
          </span>
          <span className="ml-auto max-w-[40%] shrink-0 truncate pl-3 text-xs text-ink/40">{displayUrl(it.bookmark.url)}</span>
        </>
      );
  }
}

/** Resalta la parte que coincide (sin importar tildes ni mayúsculas). */
function Mark({ text, needle }: { text: string; needle: string }): ReactNode {
  if (!needle) return text;
  // fold() conserva la longitud en casi todos los casos (solo quita marcas combinadas tras NFD).
  const folded = [...text].map((ch) => fold(ch));
  let flat = '';
  const starts: number[] = [];
  folded.forEach((f, i) => {
    starts[i] = flat.length;
    flat += f;
  });
  const at = flat.indexOf(needle);
  if (at < 0) return text;
  const chars = [...text];
  const from = starts.findIndex((s) => s >= at);
  let to = starts.findIndex((s) => s >= at + needle.length);
  if (to < 0) to = chars.length;
  return (
    <>
      {chars.slice(0, from).join('')}
      <mark className="rounded-[2px] bg-accent-soft text-ink">{chars.slice(from, to).join('')}</mark>
      {chars.slice(to).join('')}
    </>
  );
}
