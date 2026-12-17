import { useCallback, useEffect, useState } from 'react';
import type { BackgroundMessage, RecorderState } from '../shared/types';
import { PANEL_TAB_ID, send } from './panelTab';

const INITIAL: RecorderState = {
  recording: false,
  requests: [],
  watched: [],
  watchActive: false,
  postman: [],
  postmanToken: null,
  postmanGroups: [],
  postmanRuns: {},
};

/** Live state of this panel's tab from the background service worker. */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>(INITIAL);

  useEffect(() => {
    // Panel opened → recording starts by default (background decides if it should).
    // The tab may not be recordable yet (chrome:// page, new tab): then it is tried again when a
    // page loads in it, until recording has started once.
    let started = false;
    const autoStart = async () => {
      if (started) return;
      const next = await send<RecorderState>({ type: 'AUTO_START' });
      setState(next);
      if (next.recording) started = true;
    };
    void (async () => {
      setState(await send<RecorderState>({ type: 'GET_STATE' }));
      await autoStart();
    })();
    const onUpdated = (id: number, info: { status?: string }) => {
      if (id === PANEL_TAB_ID && info.status === 'complete') void autoStart();
    };
    chrome.tabs.onUpdated.addListener(onUpdated);

    const onMessage = (msg: BackgroundMessage) => {
      if (msg.type === 'STATE' && msg.tabId === PANEL_TAB_ID) {
        setState(msg.state);
        if (msg.state.recording) started = true; // started (or ▶ pressed) — no more auto tries
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, []);

  const start = useCallback(async () => {
    setState(await send<RecorderState>({ type: 'START' }));
  }, []);

  const stop = useCallback(async () => {
    setState(await send<RecorderState>({ type: 'STOP' }));
  }, []);

  return { state, start, stop };
}
