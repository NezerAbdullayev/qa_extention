import { useCallback, useEffect, useState } from 'react';
import type { BackgroundMessage, PanelMessage, RecorderState } from '../shared/types';
import { activeTabId } from './activeTab';

const INITIAL: RecorderState = {
  recording: false,
  tabId: null,
  requests: [],
  watched: [],
  watchActive: false,
  postmanEnabled: false,
  postman: [],
  postmanToken: null,
  postmanGroups: [],
  postmanRuns: {},
};

function send(msg: PanelMessage): Promise<RecorderState> {
  return chrome.runtime.sendMessage(msg);
}

/** Live recorder state from the background service worker. */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>(INITIAL);

  useEffect(() => {
    // Panel opened → recording starts by default (background decides if it should).
    // The active tab may not be recordable yet (chrome://extensions after ↻ Reload, a new tab):
    // then it is tried again on tab switch / page load until recording has started once.
    let started = false;
    const autoStart = async () => {
      if (started) return;
      const id = await activeTabId().catch(() => undefined);
      if (id === undefined) return;
      const next = await send({ type: 'AUTO_START', tabId: id });
      setState(next);
      if (next.recording) started = true;
    };
    void (async () => {
      setState(await send({ type: 'GET_STATE' }));
      await autoStart();
    })();
    const onTab = () => void autoStart();
    const onUpdated = (_id: number, info: { status?: string }) => {
      if (info.status === 'complete') void autoStart();
    };
    chrome.tabs.onActivated.addListener(onTab);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.windows.onFocusChanged.addListener(onTab);

    const onMessage = (msg: BackgroundMessage) => {
      if (msg.type === 'STATE') {
        setState(msg.state);
        if (msg.state.recording) started = true; // started (or ▶ pressed) — no more auto tries
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.tabs.onActivated.removeListener(onTab);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.windows.onFocusChanged.removeListener(onTab);
    };
  }, []);

  const start = useCallback(async () => {
    const id = await activeTabId();
    if (id !== undefined) setState(await send({ type: 'START', tabId: id }));
  }, []);

  const stop = useCallback(async () => {
    setState(await send({ type: 'STOP' }));
  }, []);

  return { state, start, stop };
}
