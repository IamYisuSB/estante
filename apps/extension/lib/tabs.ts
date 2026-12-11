import { browser } from 'wxt/browser';

export type PageInfo = { tabId?: number; windowId?: number; url: string; title: string; favIconUrl?: string };

/** Solo se pueden guardar páginas web normales (no chrome://, about:, etc.). */
export const isSavable = (url?: string) => !!url && /^https?:\/\//.test(url);

export async function getCurrentPage(): Promise<PageInfo | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return null;
  return { tabId: tab.id, windowId: tab.windowId, url: tab.url, title: tab.title ?? tab.url, favIconUrl: tab.favIconUrl };
}

/** Texto seleccionado en la pestaña (vacío si no hay o si la página no lo permite). */
export async function getSelection(tabId?: number): Promise<string> {
  if (tabId === undefined) return '';
  try {
    const [res] = await browser.scripting.executeScript({
      target: { tabId },
      func: () => window.getSelection()?.toString() ?? '',
    });
    return String(res?.result ?? '').trim();
  } catch {
    return '';
  }
}

export async function openTab(url: string) {
  await browser.tabs.create({ url });
}

/**
 * Abre el panel lateral (Chrome/Edge: sidePanel; Firefox: sidebarAction).
 * Se llama directamente en el clic, sin `await` antes: el navegador solo lo permite como respuesta inmediata.
 */
export function openSidePanel(windowId?: number) {
  const b = browser as unknown as {
    sidePanel?: { open: (o: { windowId: number }) => Promise<void> };
    sidebarAction?: { open: () => Promise<void> };
  };
  if (b.sidebarAction) return b.sidebarAction.open();
  if (b.sidePanel && windowId !== undefined) return b.sidePanel.open({ windowId });
}
