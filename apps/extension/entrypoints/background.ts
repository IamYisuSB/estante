import { ApiError } from '@estante/shared';
import { browser, type Browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { getApi, lastFolderItem, tokenItem } from '../lib/session';
import { isSavable } from '../lib/tabs';

const MENU = {
  page: 'estante-save-page',
  link: 'estante-save-link',
  selection: 'estante-save-selection',
} as const;

export default defineBackground(() => {
  // ── Menú contextual (clic derecho) ───────────────────────────────────────
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.removeAll().then(() => {
      browser.contextMenus.create({ id: MENU.page, title: 'Guardar página en Estante', contexts: ['page'] });
      browser.contextMenus.create({ id: MENU.link, title: 'Guardar enlace en Estante', contexts: ['link'] });
      browser.contextMenus.create({ id: MENU.selection, title: 'Guardar resaltado en Estante', contexts: ['selection'] });
    });
  });

  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    try {
      if (info.menuItemId === MENU.page && tab?.url) {
        await savePage(tab.url, tab.title, tab.favIconUrl);
        await flash(tab.id, '✓');
      } else if (info.menuItemId === MENU.link && info.linkUrl) {
        await savePage(info.linkUrl);
        await flash(tab?.id, '+1');
      } else if (info.menuItemId === MENU.selection && info.selectionText && (info.pageUrl ?? tab?.url)) {
        await saveHighlight(info.pageUrl ?? tab!.url!, info.selectionText.trim(), tab);
        await flash(tab?.id, '✓');
      }
      if (tab?.id !== undefined) await updateBadge(tab.id, tab.url);
    } catch (err) {
      console.warn('[Estante]', err);
      await flash(tab?.id, '!', '#C2410C');
    }
  });

  // ── Atajo para abrir el panel lateral (Chrome/Edge) ──────────────────────
  browser.commands.onCommand.addListener((command, tab) => {
    const sidePanel = (browser as unknown as { sidePanel?: { open: (o: { windowId: number }) => Promise<void> } }).sidePanel;
    if (command === 'open-side-panel' && sidePanel && tab?.windowId !== undefined) {
      sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
  });

  // ── Marca ✓ en el icono si la página ya está guardada ────────────────────
  browser.tabs.onActivated.addListener(({ tabId }) => browser.tabs.get(tabId).then((t) => updateBadge(tabId, t.url)));
  browser.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status === 'complete') updateBadge(tabId, tab.url);
  });
  browser.runtime.onMessage.addListener((msg: unknown) => {
    const m = msg as { type?: string; tabId?: number };
    if (m?.type === 'saved' && m.tabId !== undefined) {
      browser.tabs.get(m.tabId).then((t) => updateBadge(m.tabId!, t.url)).catch(() => {});
    }
    // Se borró o archivó algo desde el panel: revisar la pestaña activa de cada ventana.
    if (m?.type === 'refresh-badges') {
      browser.tabs.query({ active: true }).then((tabs) => tabs.forEach((t) => t.id !== undefined && updateBadge(t.id, t.url)));
    }
  });
  tokenItem.watch(() => browser.action.setBadgeText({ text: '' }));
});

async function savePage(url: string, title?: string, favIconUrl?: string) {
  const api = await getApi();
  const folderId = await lastFolderItem.getValue();
  try {
    await api.bookmarks.create({
      url,
      title,
      faviconUrl: favIconUrl?.startsWith('http') ? favIconUrl : undefined,
      folderId,
    });
  } catch (err) {
    // Ya estaba guardada: no es un error para el usuario.
    if (!(err instanceof ApiError && err.status === 409)) throw err;
  }
}

/** Añade el texto como resaltado; si la página aún no está guardada, la guarda con él. */
async function saveHighlight(url: string, text: string, tab?: Browser.tabs.Tab) {
  const api = await getApi();
  const { bookmark } = await api.bookmarks.lookup(url);
  if (bookmark) {
    if (!bookmark.highlights.some((h) => h.text === text)) await api.bookmarks.addHighlight(bookmark.id, text);
    return;
  }
  await api.bookmarks.create({
    url,
    title: tab?.url === url ? tab.title : undefined,
    faviconUrl: tab?.favIconUrl?.startsWith('http') ? tab.favIconUrl : undefined,
    folderId: await lastFolderItem.getValue(),
    highlights: [text],
  });
}

async function updateBadge(tabId: number, url?: string) {
  try {
    if (!isSavable(url) || !(await tokenItem.getValue())) {
      await browser.action.setBadgeText({ tabId, text: '' });
      return;
    }
    const { bookmark } = await (await getApi()).bookmarks.lookup(url!);
    await browser.action.setBadgeBackgroundColor({ tabId, color: '#FFC601' });
    if (browser.action.setBadgeTextColor) await browser.action.setBadgeTextColor({ tabId, color: '#0A0A0A' });
    await browser.action.setBadgeText({ tabId, text: bookmark ? '✓' : '' });
  } catch {
    // Servidor caído o sin sesión: sin marca.
  }
}

/** Muestra un texto en el icono un par de segundos. */
async function flash(tabId: number | undefined, text: string, color = '#FFC601') {
  if (tabId === undefined) return;
  await browser.action.setBadgeBackgroundColor({ tabId, color });
  await browser.action.setBadgeText({ tabId, text });
  setTimeout(() => {
    browser.tabs
      .get(tabId)
      .then((t) => updateBadge(tabId, t.url))
      .catch(() => {});
  }, 2000);
}
