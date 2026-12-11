import type { FolderNode, FolderTotals, User } from "@estante/shared";
import {
  ArchiveIcon,
  BookmarksSimpleIcon,
  CaretDownIcon,
  CaretRightIcon,
  DotsThreeIcon,
  FolderOpenIcon,
  FolderSimpleIcon,
  FolderSimplePlusIcon,
  PencilSimpleIcon,
  PlusIcon,
  SignOutIcon,
  TrashIcon,
  TrayIcon,
  UserCircleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { api, queryClient } from "../lib/api";
import { initials } from "../lib/format";
import { invalidateLibrary } from "../lib/queries";
import { toast } from "../lib/toast";
import { trashBookmarks } from "../lib/actions";
import { AccountDialog, TeamDialog } from "./Team";
import { ConfirmDialog, PromptDialog } from "./ui";

export const DRAG_TYPE = "application/x-estante-bookmark";

const EXPANDED_KEY = "estante:expanded";
const loadExpanded = () =>
  new Set<string>(JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]"));

type Dialog =
  | { kind: "create"; parentId: string | null }
  | { kind: "rename"; folder: FolderNode }
  | { kind: "delete"; folder: FolderNode }
  | null;

export function Sidebar({
  user,
  roots,
  byId,
  totals,
  current,
  onSelect,
}: {
  user: User;
  roots: FolderNode[];
  byId: Map<string, FolderNode>;
  totals?: FolderTotals;
  current?: string;
  onSelect: (folder: string | undefined) => void;
}) {
  const [expanded, setExpanded] = useState(loadExpanded);
  const [dialog, setDialog] = useState<Dialog>(null);

  useEffect(
    () => localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded])),
    [expanded],
  );

  // Al entrar en una carpeta, desplegar sus antecesores para que se vea en el árbol.
  useEffect(() => {
    let cur = current ? byId.get(current) : undefined;
    const ancestors: string[] = [];
    while (cur?.parentId) {
      ancestors.push(cur.parentId);
      cur = byId.get(cur.parentId);
    }
    if (ancestors.some((id) => !expanded.has(id)))
      setExpanded((s) => new Set([...s, ...ancestors]));
  }, [current, byId]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Soltar marcadores arrastrados sobre una fila. */
  const dropTo =
    (target: { folderId: string | null } | "archive" | "trash") =>
    async (ids: string[]) => {
      if (target === "trash") return void trashBookmarks(ids);
      try {
        if (target === "archive") await api.bookmarks.bulk(ids, "archive");
        else await api.bookmarks.bulk(ids, "move", target.folderId);
        await invalidateLibrary();
        const where =
          target === "archive"
            ? "Archivo"
            : target.folderId
              ? byId.get(target.folderId)?.name
              : "Sin carpeta";
        toast.ok(`Movido a ${where}`);
      } catch (err) {
        toast.error(err);
      }
    };

  const renderNode = (node: FolderNode): ReactNode => {
    const open = expanded.has(node.id);
    const active = current === node.id;
    return (
      <div key={node.id}>
        <Row
          active={active}
          depth={node.depth}
          onClick={() => onSelect(node.id)}
          onDropIds={dropTo({ folderId: node.id })}
          caret={
            node.children.length > 0 ? (
              <button
                className="grid size-3.5 place-items-center text-ink/40 hover:text-ink"
                aria-label={open ? "Plegar" : "Desplegar"}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(node.id);
                }}
              >
                {open ? (
                  <CaretDownIcon size={11} />
                ) : (
                  <CaretRightIcon size={11} />
                )}
              </button>
            ) : undefined
          }
          icon={
            active ? (
              <FolderOpenIcon size={14} />
            ) : (
              <FolderSimpleIcon size={14} />
            )
          }
          label={node.name}
          count={node.total}
          menu={
            <FolderMenu
              onNewChild={() =>
                setDialog({ kind: "create", parentId: node.id })
              }
              onRename={() => setDialog({ kind: "rename", folder: node })}
              onDelete={() => setDialog({ kind: "delete", folder: node })}
            />
          }
        />
        {open && node.children.map(renderNode)}
      </div>
    );
  };

  return (
    <aside className="flex w-[248px] shrink-0 flex-col border-r border-ink/10">
      <nav className="flex-1 overflow-y-auto px-4 pt-3.5 pb-4">
        <Row
          active={current === undefined}
          onClick={() => onSelect(undefined)}
          icon={<BookmarksSimpleIcon size={14} />}
          label="Todos los marcadores"
          count={totals?.all}
        />
        <Row
          active={current === "none"}
          onClick={() => onSelect("none")}
          onDropIds={dropTo({ folderId: null })}
          icon={<TrayIcon size={14} />}
          label="Sin carpeta"
          count={totals?.unfiled}
        />

        <hr className="my-2.5 border-ink/10" />

        {roots.map(renderNode)}
        <button
          className="mt-1 flex h-8 w-full items-center gap-1.5 rounded-[3px] pl-5 text-[13px] text-ink/45 hover:bg-ink/[.03] hover:text-ink"
          onClick={() => setDialog({ kind: "create", parentId: null })}
        >
          <PlusIcon size={13} /> Nueva colección
        </button>

        <hr className="my-2.5 border-ink/10" />

        <Row
          active={current === "archived"}
          onClick={() => onSelect("archived")}
          onDropIds={dropTo("archive")}
          icon={<ArchiveIcon size={14} />}
          label="Archivo"
          count={totals?.archived}
        />
        <Row
          active={current === "trash"}
          onClick={() => onSelect("trash")}
          onDropIds={dropTo("trash")}
          icon={<TrashIcon size={14} />}
          label="Papelera"
          count={totals?.trash}
        />
      </nav>

      <Account user={user} />

      <PromptDialog
        open={dialog?.kind === "create"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={
          dialog?.kind === "create" && dialog.parentId
            ? "Nueva subcarpeta"
            : "Nueva colección"
        }
        label="Nombre"
        submitLabel="Crear"
        onSubmit={async (name) => {
          if (dialog?.kind !== "create") return;
          try {
            const { folder } = await api.folders.create({
              name,
              parentId: dialog.parentId,
            });
            if (dialog.parentId)
              setExpanded((s) => new Set([...s, dialog.parentId!]));
            await queryClient.invalidateQueries({ queryKey: ["folders"] });
            onSelect(folder.id);
          } catch (err) {
            toast.error(err);
            throw err;
          }
        }}
      />
      <PromptDialog
        open={dialog?.kind === "rename"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Renombrar"
        label="Nombre"
        initial={dialog?.kind === "rename" ? dialog.folder.name : ""}
        submitLabel="Guardar"
        onSubmit={async (name) => {
          if (dialog?.kind !== "rename") return;
          try {
            await api.folders.update(dialog.folder.id, { name });
            await queryClient.invalidateQueries({ queryKey: ["folders"] });
          } catch (err) {
            toast.error(err);
            throw err;
          }
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
        title={`Eliminar «${dialog?.kind === "delete" ? dialog.folder.name : ""}»`}
        body={
          <>
            Se eliminará la carpeta y todas sus subcarpetas.{" "}
            {dialog?.kind === "delete" && dialog.folder.total > 0 && (
              <>
                Sus <b>{dialog.folder.total} marcadores</b> no se borran:
                pasarán a «Sin carpeta».
              </>
            )}
          </>
        }
        confirmLabel="Eliminar carpeta"
        onConfirm={async () => {
          if (dialog?.kind !== "delete") return;
          const id = dialog.folder.id;
          await api.folders.remove(id);
          if (current === id || (current && isInside(byId, current, id)))
            onSelect(undefined);
          await invalidateLibrary();
        }}
      />
    </aside>
  );
}

function isInside(
  byId: Map<string, FolderNode>,
  id: string,
  ancestorId: string,
) {
  let cur = byId.get(id);
  while (cur?.parentId) {
    if (cur.parentId === ancestorId) return true;
    cur = byId.get(cur.parentId);
  }
  return false;
}

function Row({
  active,
  depth = 0,
  caret,
  icon,
  label,
  count,
  menu,
  onClick,
  onDropIds,
}: {
  active: boolean;
  depth?: number;
  caret?: ReactNode;
  icon: ReactNode;
  label: string;
  count?: number;
  menu?: ReactNode;
  onClick: () => void;
  onDropIds?: (ids: string[]) => void;
}) {
  const [over, setOver] = useState(false);
  const dropProps = onDropIds && {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const ids = JSON.parse(
        e.dataTransfer.getData(DRAG_TYPE) || "[]",
      ) as string[];
      if (ids.length) onDropIds(ids);
    },
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) =>
        (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())
      }
      {...dropProps}
      className={`group relative grid h-8 cursor-pointer grid-cols-[14px_16px_1fr_auto] items-center gap-1.5 rounded-[3px] pr-0.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        active ? "font-semibold text-ink" : "text-ink/75 hover:bg-ink/[.03]"
      } ${over ? "bg-accent-soft ring-1 ring-accent" : ""}`}
      style={{ paddingLeft: depth * 22 }}
    >
      {active && (
        <span className="absolute top-[7px] bottom-[7px] -left-2 w-[3px] rounded-r-[2px] bg-accent" />
      )}
      <span className="grid place-items-center">{caret}</span>
      <span
        className={`grid place-items-center ${active ? "text-ink" : "text-ink/45"}`}
      >
        {icon}
      </span>
      <span className="truncate">{label}</span>
      <span className="flex items-center">
        {menu && (
          <span className="hidden group-focus-within:block group-hover:block">
            {menu}
          </span>
        )}
        {count !== undefined && (
          <em
            className={`text-xs font-normal not-italic text-ink/40 ${menu ? "group-focus-within:hidden group-hover:hidden" : ""}`}
          >
            {count}
          </em>
        )}
      </span>
    </div>
  );
}

function FolderMenu({
  onNewChild,
  onRename,
  onDelete,
}: {
  onNewChild: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className="grid size-5 place-items-center rounded text-ink/50 hover:bg-ink/[.06] hover:text-ink"
        aria-label="Opciones de carpeta"
        onClick={(e) => e.stopPropagation()}
      >
        <DotsThreeIcon size={16} weight="bold" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={4}
          className="menu"
          onClick={(e) => e.stopPropagation()}
        >
          <Menu.Item className="menu-item" onSelect={onNewChild}>
            <FolderSimplePlusIcon size={14} /> Nueva subcarpeta
          </Menu.Item>
          <Menu.Item className="menu-item" onSelect={onRename}>
            <PencilSimpleIcon size={14} /> Renombrar
          </Menu.Item>
          <Menu.Separator className="menu-sep" />
          <Menu.Item
            className="menu-item text-danger data-[highlighted]:text-danger"
            onSelect={onDelete}
          >
            <TrashIcon size={14} /> Eliminar
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Account({ user }: { user: User }) {
  const [dialog, setDialog] = useState<"account" | "team" | null>(null);
  return (
    <>
      <AccountDialog
        user={user}
        open={dialog === "account"}
        onOpenChange={(o) => setDialog(o ? "account" : null)}
      />
      {user.role === "admin" && (
        <TeamDialog
          me={user}
          open={dialog === "team"}
          onOpenChange={(o) => setDialog(o ? "team" : null)}
        />
      )}
      <Menu.Root modal={false}>
        <Menu.Trigger className="flex h-14 items-center gap-[9px] border-t border-ink/10 px-4 text-left outline-none hover:bg-ink/[.02]">
          <span className="grid size-[26px] shrink-0 place-items-center rounded-full bg-night text-[11px] font-semibold text-accent dark:ring-1 dark:ring-ink/25">
            {initials(user.name)}
          </span>
          <span className="min-w-0 flex-1 text-[13px] leading-tight">
            <span className="block truncate">{user.name}</span>
            <span className="mt-0.5 block truncate text-[11.5px] text-ink/45">
              {user.email}
            </span>
          </span>
          <span className="size-2 rounded-full bg-ok" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            side="top"
            align="start"
            sideOffset={6}
            className="menu"
          >
            <Menu.Item
              className="menu-item"
              onSelect={() => setDialog("account")}
            >
              <UserCircleIcon size={14} /> Mi cuenta
            </Menu.Item>
            {user.role === "admin" && (
              <Menu.Item
                className="menu-item"
                onSelect={() => setDialog("team")}
              >
                <UsersThreeIcon size={14} /> Equipo
              </Menu.Item>
            )}
            <Menu.Separator className="menu-sep" />
            <Menu.Item
              className="menu-item"
              onSelect={async () => {
                await api.auth.logout().catch(() => {});
                queryClient.clear();
                queryClient.setQueryData(["me"], null);
              }}
            >
              <SignOutIcon size={14} /> Cerrar sesión
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </>
  );
}
