import type { PanelMessage, PanelMode } from '../shared/types';

const params = new URLSearchParams(location.search);

/** F-012: the browser tab this panel belongs to (sidepanel.html?tab=…) — never changes. */
export const PANEL_TAB_ID = Number(params.get('tab'));

export const PANEL_MODE: PanelMode = params.get('mode') === 'window' ? 'window' : 'side';

/** True when this page runs in a separate API Lens window (⧉). */
export const isWindowMode = PANEL_MODE === 'window';

/** Message to the background, for this panel's tab. */
export function send<T>(msg: PanelMessage): Promise<T> {
  return chrome.runtime.sendMessage({ ...msg, tabId: PANEL_TAB_ID });
}
