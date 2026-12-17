import { useEffect } from 'react';
import { panelPortName } from '../shared/types';
import { PANEL_MODE, PANEL_TAB_ID } from './panelTab';

/**
 * Keeps a port open to the background while the panel is open (D15).
 * When the panel closes — our ✕, Chrome's own "Close side panel", the toolbar icon or the
 * separate window's ✕ — the port disconnects and the background clears this tab's unsaved recording.
 * Switching to another browser tab only hides the side panel: the port stays (F-012).
 * If the service worker restarts, the port drops on our side too → reconnect.
 */
export function usePanelPresence(): void {
  useEffect(() => {
    let port: chrome.runtime.Port | undefined;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    let fresh = true;

    const connect = () => {
      port = chrome.runtime.connect({ name: panelPortName(PANEL_TAB_ID, PANEL_MODE, fresh) });
      fresh = false;
      port.onDisconnect.addListener(() => {
        if (!closed) retry = setTimeout(connect, 200);
      });
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(retry);
      port?.disconnect();
    };
  }, []);
}
