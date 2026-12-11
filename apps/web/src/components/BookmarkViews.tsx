import type { Bookmark } from '@estante/shared';
import { ArrowSquareOutIcon, HighlighterIcon, NoteIcon } from '@phosphor-icons/react';
import { useState, type DragEvent } from 'react';
import { displayUrl, formatDate, timeAgo } from '../lib/format';
import { trackVisit } from '../lib/queries';
import { DRAG_TYPE } from './Sidebar';
import { Favicon } from './ui';

type Props = { items: Bookmark[]; selectedId?: string; onOpen: (id: string) => void };

function dragStart(e: DragEvent, b: Bookmark) {
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify([b.id]));
  e.dataTransfer.setData('text/uri-list', b.url);
  e.dataTransfer.effectAllowed = 'copyMove';
}

export function BookmarkGrid({ items, selectedId, onOpen }: Props) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-4 gap-y-5 pt-2">
      {items.map((b) => (
        <Card key={b.id} b={b} selected={b.id === selectedId} onOpen={() => onOpen(b.id)} />
      ))}
    </div>
  );
}

function Card({ b, selected, onOpen }: { b: Bookmark; selected: boolean; onOpen: () => void }) {
  return (
    <article
      draggable
      onDragStart={(e) => dragStart(e, b)}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      tabIndex={0}
      className={`paper group relative cursor-pointer rounded-md border p-3 outline-none transition-[border-color,box-shadow] focus-visible:ring-2 focus-visible:ring-accent ${
        selected
          ? 'border-ink/50 shadow-[3px_3px_0_rgba(10,10,10,.16)]'
          : 'border-ink/[.13] shadow-[0_1px_0_rgba(10,10,10,.05)] hover:border-ink/30'
      }`}
    >
      {selected && <span className="absolute -inset-x-px -top-px z-[3] h-[7px] rounded-[8px_5px_0_0] bg-accent" />}

      <Capture b={b} />

      <a
        href={b.url}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => (e.stopPropagation(), trackVisit(b.id))}
        title="Abrir página"
        className="absolute top-5 right-5 z-[2] grid size-7 place-items-center rounded bg-surface/95 text-ink/70 opacity-0 shadow-sm ring-1 ring-ink/10 transition-opacity group-hover:opacity-100 hover:text-ink focus-visible:opacity-100"
      >
        <ArrowSquareOutIcon size={14} />
      </a>

      <h3 className="mt-2.5 line-clamp-2 min-h-[38px] font-serif text-[14.5px] leading-[1.32]">{b.title}</h3>
      <div className="mt-2 flex items-center gap-1.5 text-xs text-ink/50">
        <Favicon src={b.faviconUrl} />
        <span className="truncate">{b.domain}</span>
        {b.note && <NoteIcon size={12} className="shrink-0 text-ink/40" aria-label="Tiene nota" />}
        {b.highlightCount > 0 && <HighlighterIcon size={12} className="shrink-0 text-ink/40" aria-label="Tiene resaltados" />}
        {b.tags[0] && <span className="tag ml-auto">{b.tags[0]}</span>}
      </div>
    </article>
  );
}

/** "Captura" de la página: la imagen og si existe; si no, un esqueleto de página. */
function Capture({ b }: { b: Bookmark }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative h-[148px] overflow-hidden rounded bg-surface shadow-[inset_0_0_0_1px_rgba(10,10,10,.13)]">
      <div className="flex h-[15px] items-center gap-[3px] border-b border-ink/[.07] px-1.5">
        <i className="size-[3.5px] rounded-full bg-ink/20" />
        <i className="size-[3.5px] rounded-full bg-ink/20" />
        <i className="size-[3.5px] rounded-full bg-ink/20" />
        <b className="ml-[3px] truncate text-[6.5px] leading-none font-normal tracking-[.03em] text-ink/50">{b.domain}</b>
      </div>
      {b.imageUrl && !failed ? (
        <img
          src={b.imageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-[133px] w-full object-cover"
        />
      ) : (
        <Skeleton seed={b.domain} />
      )}
    </div>
  );
}

/** Página esquemática, distinta para cada dominio pero siempre igual para el mismo. */
function Skeleton({ seed }: { seed: string }) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pick = (n: number) => ((h = (h * 1103515245 + 12345) >>> 0) % n);
  const layout = pick(3);
  const widths = Array.from({ length: 4 }, () => 50 + pick(45));

  return (
    <div className="flex h-[133px] flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <span className="h-1 w-8 rounded-[1px] bg-ink/65" />
        <span className="h-1 w-10 rounded-[1px] bg-ink/15" />
      </div>
      {layout === 0 && (
        <>
          <span className="mt-2 h-1.5 rounded-[1px] bg-ink/60" style={{ width: `${widths[0]}%` }} />
          <span className="h-1 rounded-[1px] bg-ink/20" style={{ width: `${widths[1]}%` }} />
          <div className="mt-2 grid flex-1 grid-cols-3 gap-1.5">
            <span className="rounded-sm bg-ink/[.09]" />
            <span className="rounded-sm bg-ink/[.09]" />
            <span className="rounded-sm bg-ink/[.09]" />
          </div>
        </>
      )}
      {layout === 1 && (
        <div className="mt-1 flex flex-1 gap-2.5">
          <div className="flex w-1/5 flex-col gap-1.5 pt-1">
            {widths.map((w, i) => (
              <span key={i} className="h-1 rounded-[1px] bg-ink/15" style={{ width: `${w}%` }} />
            ))}
          </div>
          <div className="flex flex-1 flex-col gap-1.5 pt-1">
            <span className="h-1.5 w-3/5 rounded-[1px] bg-ink/60" />
            {widths.slice(1).map((w, i) => (
              <span key={i} className="h-1 rounded-[1px] bg-ink/20" style={{ width: `${w}%` }} />
            ))}
            <span className="mt-1 flex-1 rounded-sm bg-ink/[.09]" />
          </div>
        </div>
      )}
      {layout === 2 && (
        <div className="mx-auto mt-1 flex w-4/5 flex-1 flex-col items-center gap-1.5">
          <span className="h-1.5 w-1/2 rounded-[1px] bg-ink/60" />
          {widths.map((w, i) => (
            <span key={i} className="h-1 self-start rounded-[1px] bg-ink/20" style={{ width: `${w}%` }} />
          ))}
          <span className="mt-1 h-1 w-full rounded-[1px] bg-ink/15" />
          <span className="h-1 w-full rounded-[1px] bg-ink/15" />
        </div>
      )}
    </div>
  );
}

export function BookmarkList({ items, selectedId, onOpen }: Props) {
  return (
    <ul className="pt-1">
      {items.map((b) => (
        <li
          key={b.id}
          draggable
          onDragStart={(e) => dragStart(e, b)}
          onClick={() => onOpen(b.id)}
          onKeyDown={(e) => e.key === 'Enter' && onOpen(b.id)}
          tabIndex={0}
          className={`group relative flex h-12 cursor-pointer items-center gap-3 border-b border-ink/[.07] px-2 text-[13px] outline-none focus-visible:bg-ink/[.03] ${
            b.id === selectedId ? 'bg-accent-soft/60' : 'hover:bg-ink/[.025]'
          }`}
        >
          {b.id === selectedId && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-[2px] bg-accent" />}
          <Favicon src={b.faviconUrl} size={14} />
          <span className="min-w-0 flex-1 truncate font-serif text-[14px]">{b.title}</span>
          <span className="hidden w-56 truncate text-xs text-ink/45 lg:block">{displayUrl(b.url)}</span>
          <span className="hidden w-44 justify-end gap-1 overflow-hidden md:flex">
            {b.tags.slice(0, 2).map((t) => (
              <span key={t} className="tag">{t}</span>
            ))}
          </span>
          <span
            className="w-24 text-right text-xs text-ink/45"
            title={b.lastVisitedAt ? `Última visita ${timeAgo(b.lastVisitedAt)}` : 'Sin visitas desde que la guardaste'}
          >
            {formatDate(b.createdAt)}
          </span>
          <a
            href={b.url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => (e.stopPropagation(), trackVisit(b.id))}
            title="Abrir página"
            className="grid size-7 place-items-center rounded text-ink/45 opacity-0 group-hover:opacity-100 hover:bg-ink/[.05] hover:text-ink focus-visible:opacity-100"
          >
            <ArrowSquareOutIcon size={14} />
          </a>
        </li>
      ))}
    </ul>
  );
}
