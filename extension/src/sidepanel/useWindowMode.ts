import { useCallback } from 'react';
import { panelPath } from '../shared/types';
import { PANEL_TAB_ID, send } from './panelTab';

/**
 * Switch between side panel and separate window (like DevTools "Undock" / "Dock"). Both belong
 * to the same browser tab (F-012).
 *  - popOut: open (or focus) the tab's separate window, then close this side panel.
 *  - dock:   go to the tab, open its side panel, then close this window.
 */
export function useWindowMode() {
  const popOut = useCallback(async () => {
    // not opened → keep this panel, otherwise the recording would be lost with it
    if (await send<boolean | null>({ type: 'POP_OUT' })) window.close();
  }, []);

  const dock = useCallback(() => {
    // chrome.sidePanel.open() must be called directly inside the click handler (user gesture) —
    // nothing is awaited before it. The tab is activated first: a hidden tab's panel would not load.
    const tabId = PANEL_TAB_ID;
    chrome.tabs.update(tabId, { active: true }).catch(() => {});
    chrome.sidePanel
      .setOptions({ tabId, path: panelPath(tabId, 'side'), enabled: true })
      .catch(() => {});
    chrome.sidePanel
      .open({ tabId })
      .then(async () => {
        const { windowId } = await chrome.tabs.get(tabId);
        await chrome.windows.update(windowId, { focused: true }).catch(() => {});
        window.close();
      })
      .catch((err) => console.error('[API Lens] dock failed', err));
  }, []);

  return { popOut, dock };
}
