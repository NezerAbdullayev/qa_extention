/**
 * F-012 — one session per browser tab, like DevTools: every tab has its own panel, recording,
 * request list and watcher. Shared by all tabs (not here): saved APIs, Postman groups, 🔑 token.
 *
 * The flags are mirrored to chrome.storage.session (key `tab:<id>`), so they survive a service
 * worker restart; the recorded requests are in IndexedDB with ids `<tabId>:<CDP requestId>`.
 */
import type { Headers, PanelMode, RecorderState, RequestRecord, WatchItem } from '../shared/types';

export interface TabSession {
  readonly tabId: number;
  recording: boolean;
  /**
   * The user pressed ⏹ Stop — the panel must not start recording again by itself until it is
   * closed (a moved panel — ⧉ / ⇥ — asks AUTO_START again).
   */
  userStopped: boolean;
  lastError?: string;
  /** The page the recording was started on. */
  target: RecorderState['target'];
  /** The page that is open in the tab now. */
  page: RecorderState['page'];
  seq: number;
  records: Map<string, RequestRecord>;
  /** ExtraInfo events can arrive before the main event — keep their headers until then. */
  extraRequestHeaders: Map<string, Headers>;
  extraResponseHeaders: Map<string, Headers>;
  /** F-010 watcher on — independent of the recorder, only its own button turns it on / off. */
  watching: boolean;
  watched: Map<string, WatchItem>;
  /** Page.addScriptToEvaluateOnNewDocument id — removed when the watcher is turned off. */
  watchScriptId?: string;
  /** Open panels of this tab (side panel and / or separate window). */
  ports: Map<chrome.runtime.Port, PanelMode>;
  /** Runs after the last panel closed; a panel that only moves connects before it fires. */
  closeTimer?: ReturnType<typeof setTimeout>;
  /** Separate window (⧉) of this tab. */
  popoutId?: number;
}

/** What is kept in chrome.storage.session. */
type SavedSession = Pick<
  TabSession,
  'recording' | 'userStopped' | 'seq' | 'watching' | 'watchScriptId' | 'popoutId'
>;

const KEY_PREFIX = 'tab:';

export const sessions = new Map<number, TabSession>();

/** The tab's session; created on first use. */
export function sessionOf(tabId: number): TabSession {
  let s = sessions.get(tabId);
  if (!s) {
    s = {
      tabId,
      recording: false,
      userStopped: false,
      target: undefined,
      page: undefined,
      seq: 0,
      records: new Map(),
      extraRequestHeaders: new Map(),
      extraResponseHeaders: new Map(),
      watching: false,
      watched: new Map(),
      ports: new Map(),
    };
    sessions.set(tabId, s);
  }
  return s;
}

/** The recorder / watcher holds the tab's debugger session → others reuse it. */
export const holdsDebugger = (s: TabSession): boolean => s.recording || s.watching;

export async function saveSession(s: TabSession): Promise<void> {
  if (sessions.get(s.tabId) !== s) return; // dropped meanwhile
  const { recording, userStopped, seq, watching, watchScriptId, popoutId } = s;
  const saved: SavedSession = { recording, userStopped, seq, watching, watchScriptId, popoutId };
  await chrome.storage.session.set({ [KEY_PREFIX + s.tabId]: saved });
}

export async function dropSession(s: TabSession): Promise<void> {
  if (sessions.get(s.tabId) === s) sessions.delete(s.tabId);
  await chrome.storage.session.remove(KEY_PREFIX + s.tabId);
}

/** Sessions of before a service-worker restart (empty after a browser restart). */
export async function loadSessions(): Promise<TabSession[]> {
  const all = await chrome.storage.session.get(null);
  const out: TabSession[] = [];
  for (const [key, value] of Object.entries(all)) {
    if (!key.startsWith(KEY_PREFIX)) continue;
    const s = sessionOf(Number(key.slice(KEY_PREFIX.length)));
    Object.assign(s, value as SavedSession);
    out.push(s);
  }
  return out;
}

/** Record id: CDP request ids are only unique inside one tab. */
export const recordId = (tabId: number, requestId: string) => `${tabId}:${requestId}`;
export const requestIdOf = (record: RequestRecord) => record.id.slice(record.id.indexOf(':') + 1);
/** Tab of a stored record; undefined for records of a version before F-012. */
export function tabOfRecord(id: string): number | undefined {
  const m = /^(\d+):/.exec(id);
  return m ? Number(m[1]) : undefined;
}
