import { useCallback, useEffect, useState } from 'react';
import type { BackgroundMessage, SavedApiSummary } from '../shared/types';
import { send } from './panelTab';

/** Saved API list (F-003); reloads when any panel saves / renames / deletes / imports. */
export function useSaved() {
  const [items, setItems] = useState<SavedApiSummary[]>([]);

  const reload = useCallback(() => {
    void send<SavedApiSummary[] | null>({ type: 'LIST_SAVED' }).then((list) => setItems(list ?? []));
  }, []);

  useEffect(() => {
    reload();
    const onMessage = (msg: BackgroundMessage) => {
      if (msg.type === 'SAVED_CHANGED') reload();
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, [reload]);

  return { items, reload };
}
