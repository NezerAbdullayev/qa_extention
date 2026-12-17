/**
 * Background service worker — recorder (F-001), one session per tab (F-012).
 *
 * - Clicking the extension icon opens (or closes) the side panel of THAT tab only.
 * - START: attach chrome.debugger to the panel's tab, enable the Network domain.
 * - Only XHR / Fetch requests are recorded (Session #2, Q11).
 * - Captured per request: URL, method, status, request/response headers, payload,
 *   response body (≤ 5 MB, NFR-03), duration, failure reason.
 * - Every record is written to IndexedDB immediately (service worker may sleep).
 * - The list is broadcast to the tab's panel live (Session #2, Q2); full detail is
 *   fetched on demand (GET_DETAIL) so broadcasts stay small.
 *
 * TODO (F-001): console errors / exceptions, redirect chain.
 */
import { caseLabel } from '../shared/cases';
import { db, settingsDb } from './db';
import { buildHar } from '../shared/har';
import { deleteAllSaved, deleteSaved, getSaved, listSaved, renameSaved, saveApi } from './saved';
import type {
  BackgroundMessage,
  PanelRequest,
  RecorderState,
  RequestRecord,
} from '../shared/types';
import type {
  HeaderToken,
  PostmanGroup,
  PostmanGroupFile,
  PostmanGroupResult,
  PostmanImportResult,
  PostmanItem,
  PostmanResponse,
  PostmanRun,
  PostmanToken,
  PostmanTokenResult,
  WatchItem,
} from '../shared/types';
import { postmanName, runStep, sendInTab, stepFailed, toPostmanRequest, withDebugger } from './postman';
import { applyToken, findToken } from './token';
import { exportGroup, freeName, parseGroupFile } from './share';
import {
  dropSession,
  holdsDebugger,
  loadSessions,
  recordId,
  requestIdOf,
  saveSession,
  sessionOf,
  sessions,
  tabOfRecord,
  type TabSession,
} from './sessions';
import { panelPath, parsePanelPort, toRow } from '../shared/types';
import { isLocalUrl } from '../shared/isLocalUrl';

const CDP_VERSION = '1.3';
const RECORDED_TYPES = new Set(['XHR', 'Fetch']);
/** NFR-03: response body limit per request (characters). */
const BODY_LIMIT = 5 * 1024 * 1024;

// F-010 Watcher ("State" tab) — `data-watch` / `$watch` values of a local page, by name.
// It shares the chrome.debugger session when the tab is also recorded, otherwise attaches its own.
const WATCH_BINDING = '__apiLensEmit';

// F-011 "Postman" tab — groups and the items in them are shared by all panels; an ungrouped item
// belongs to the panel it was added in (`item.tabId`, F-012) and is gone when that panel closes (R5).
const postman = new Map<string, PostmanItem>();
/**
 * R11 groups (Map keeps creation order) — kept in IndexedDB (`settings`), never cleared
 * automatically.
 */
const postmanGroups = new Map<string, PostmanGroup>();
const GROUPS_KEY = 'postmanGroups';
/** R12 / R15: the item's group token, else the token of the module the group is in. */
function groupToken(item: PostmanItem): HeaderToken | undefined {
  const group = item.groupId ? postmanGroups.get(item.groupId) : undefined;
  if (!group) return undefined;
  return group.token ?? (group.parentId ? postmanGroups.get(group.parentId)?.token : undefined);
}
/** R15: is `id` a module? */
function isModule(id: string | null | undefined): id is string {
  return !!id && postmanGroups.get(id)?.kind === 'module';
}
/** R15: the groups inside a module. */
function childGroups(moduleId: string): PostmanGroup[] {
  return [...postmanGroups.values()].filter((g) => g.parentId === moduleId);
}
/** R15: item is in this group / module, or in a group of this module. */
function inScope(item: PostmanItem, id: string): boolean {
  return item.groupId === id || (!!item.groupId && postmanGroups.get(item.groupId)?.parentId === id);
}
/** R12: group token if the group has one, otherwise the global 🔑 token. */
function effectiveToken(item: PostmanItem): HeaderToken | null {
  return groupToken(item) ?? postmanToken;
}
/** R12: put the effective token on the item's form (after it changed group / token). */
function retoken(item: PostmanItem): void {
  const tok = effectiveToken(item);
  if (tok) item.edited = applyToken(item.edited, tok);
}
/** Is the item in a group that still exists? */
const isGrouped = (item: PostmanItem) => item.groupId !== undefined && postmanGroups.has(item.groupId);
/**
 * F-012: how often each tab's panel changed an item. A form open in ANOTHER tab reloads when the
 * others' count grows — otherwise it would later save its old values over the change.
 */
const itemEdits = new WeakMap<PostmanItem, Map<number, number>>();
function markEdited(item: PostmanItem, s: TabSession): void {
  const edits = itemEdits.get(item) ?? new Map<number, number>();
  edits.set(s.tabId, (edits.get(s.tabId) ?? 0) + 1);
  itemEdits.set(item, edits);
}
function editsByOthers(item: PostmanItem, s: TabSession): number {
  let n = 0;
  for (const [tab, count] of itemEdits.get(item) ?? []) if (tab !== s.tabId) n += count;
  return n;
}
function saveGroups(): Promise<void> {
  return settingsDb.put(GROUPS_KEY, [...postmanGroups.values()]);
}
/**
 * R11: the items IN a group are kept too (edits and last response included); ungrouped
 * ones stay memory only. Written after every Postman change, debounced.
 */
const GROUP_ITEMS_KEY = 'postmanGroupItems';
let persistTimer: ReturnType<typeof setTimeout> | undefined;
function schedulePersistGrouped(): void {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const grouped = [...postman.values()].filter(isGrouped);
    settingsDb
      .put(GROUP_ITEMS_KEY, grouped)
      .catch((err) => console.error('[API Lens] saving Postman groups failed', err));
  }, 300);
}
/** R10 🔑 token — kept in IndexedDB (`settings`), like saved APIs: never cleared automatically. */
// R13 ▶ group runs (memory only) and the groups asked to stop (■).
const postmanRuns = new Map<string, PostmanRun>();
const runStops = new Set<string>();

/** R13: why a step failed — for the run summary. */
function stepError(res: PostmanResponse): string {
  if (res.scriptError) return res.scriptError.message.split('\n')[0];
  if (res.error !== undefined) return res.error;
  return `HTTP ${res.status ?? ''} ${res.statusText ?? ''}`.trim();
}

/** R13: put an item in front of `beforeId` (null = at the end) — the order a ▶ run follows. */
function moveItem(item: PostmanItem, beforeId: string | null): void {
  if (item.id === beforeId) return;
  const order = [...postman.values()].filter((i) => i !== item);
  const at = beforeId === null ? -1 : order.findIndex((i) => i.id === beforeId);
  order.splice(at === -1 ? order.length : at, 0, item);
  postman.clear();
  for (const i of order) postman.set(i.id, i);
}

/** R13 ▶: send the group's items in order on one debugger session; stop at the first failure. */
async function runGroup(groupId: string, s: TabSession): Promise<void> {
  const group = postmanGroups.get(groupId);
  if (!group) return;
  const items = [...postman.values()].filter((i) => i.groupId === groupId);
  const run: PostmanRun = {
    running: true,
    at: Date.now(),
    steps: items.map((i) => {
      const kase = caseLabel(i); // R16 / R17: which variant(s) ran
      return { id: i.id, name: kase ? `${i.name} · ${kase}` : i.name, state: 'pending' as const };
    }),
  };
  postmanRuns.set(groupId, run);
  runStops.delete(groupId);
  scheduleBroadcast();
  const res = await withDebugger(s.tabId, holdsDebugger(s), async (debuggee) => {
    for (const [i, item] of items.entries()) {
      const step = run.steps[i];
      if (runStops.has(groupId)) {
        run.stopped = chrome.i18n.getMessage('postman_run_user_stop');
        break;
      }
      if (postman.get(item.id) !== item) {
        step.state = 'skipped'; // deleted meanwhile
        continue;
      }
      step.state = 'running';
      scheduleBroadcast();
      const r = await runStep(debuggee, item, group.vars ?? {});
      group.vars = r.vars;
      item.last = r.response;
      step.status = r.response.status;
      step.ms = r.response.ms;
      if (stepFailed(item, r.response)) {
        step.state = 'fail';
        step.error = stepError(r.response);
        run.stopped = `${i + 1}. ${item.name}: ${step.error}`;
        break;
      }
      step.state = 'ok';
      scheduleBroadcast();
    }
  });
  if (!res.ok) run.stopped = res.error;
  for (const st of run.steps) if (st.state === 'pending' || st.state === 'running') st.state = 'skipped';
  run.running = false;
  runStops.delete(groupId);
  if (postmanGroups.has(groupId)) await saveGroups(); // keep the variables
  schedulePersistGrouped();
  scheduleBroadcast();
}

const TOKEN_KEY = 'postmanToken';
let postmanToken: PostmanToken | null = null;

// ---------------------------------------------------------------- panel of a tab (F-012)

// The icon is handled below — Chrome's own behaviour would open one panel for the whole window.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: false })
  .catch((err) => console.error('[API Lens] setPanelBehavior failed', err));

/**
 * Icon: opens the panel of this tab only; pressed again → closes it. If the tab's panel is in a
 * separate window, that window comes to the front. No `await` before open() — it needs the click.
 */
chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) return;
  const tabId = tab.id;
  const s = sessions.get(tabId);
  const modes = [...(s?.ports.values() ?? [])];
  if (modes.includes('window') && s?.popoutId !== undefined) {
    chrome.windows.update(s.popoutId, { focused: true }).catch(() => {});
    return;
  }
  if (modes.includes('side')) {
    chrome.sidePanel.setOptions({ tabId, enabled: false }).catch(() => {});
    return;
  }
  chrome.sidePanel
    .setOptions({ tabId, path: panelPath(tabId, 'side'), enabled: true })
    .catch(() => {});
  chrome.sidePanel
    .open({ tabId })
    .catch((err) => console.error('[API Lens] panel open failed', err));
});

/** Tab closed → its panel, separate window, recording and list go with it (like DevTools). */
chrome.tabs.onRemoved.addListener((tabId) => {
  void ready.then(async () => {
    const s = sessions.get(tabId);
    if (!s) return;
    clearTimeout(s.closeTimer);
    if (s.popoutId !== undefined) await chrome.windows.remove(s.popoutId).catch(() => {});
    await closeAndClear(s);
    await dropSession(s);
  });
});

/** Another page in the tab → the panel shows its name and (local page) the "State" tab. */
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== 'complete') return;
  void ready.then(() => {
    const s = sessions.get(tabId);
    if (s) return refreshPage(s);
  });
});

async function refreshPage(s: TabSession): Promise<void> {
  s.page = await describeTab(s.tabId);
  scheduleBroadcast(s);
}

// ---------------------------------------------------------------- state & persistence

function snapshot(s: TabSession): RecorderState {
  return {
    recording: s.recording,
    error: s.lastError,
    target: s.target,
    page: s.page,
    requests: [...s.records.values()].map(toRow),
    watchActive: s.watching,
    postmanToken,
    postman: [...postman.values()]
      .filter((i) => isGrouped(i) || i.tabId === s.tabId)
      .map((i) => ({
        id: i.id,
        name: i.name,
        method: i.edited.method,
        url: i.edited.url,
        status: i.last?.status,
        failed: i.last?.error !== undefined || (i.last?.scriptError !== undefined && i.last.status === undefined),
        groupId: i.groupId,
        scripted: !!(i.preScript?.trim() || i.postScript?.trim()),
        caseName: caseLabel(i),
        otherEdits: editsByOthers(i, s),
      })),
    postmanGroups: [...postmanGroups.values()],
    postmanRuns: Object.fromEntries(postmanRuns),
    watched: [...s.watched.values()].sort((x, y) => x.name.localeCompare(y.name)),
  };
}

/** Tell every open panel (side panel + separate window) to reload the saved list. */
function notifySavedChanged(): void {
  const msg: BackgroundMessage = { type: 'SAVED_CHANGED' };
  chrome.runtime.sendMessage(msg).catch(() => {});
}

let broadcastTimer: ReturnType<typeof setTimeout> | undefined;
const dirty = new Set<TabSession>();
/**
 * Send the new state to the tab's panel — or to every panel (Postman groups / token are shared).
 * Coalesces bursts of CDP events into one message (~20 fps).
 */
function scheduleBroadcast(s?: TabSession): void {
  for (const x of s ? [s] : sessions.values()) dirty.add(x);
  if (broadcastTimer !== undefined) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = undefined;
    for (const x of dirty) {
      if (x.ports.size === 0) continue;
      const msg: BackgroundMessage = { type: 'STATE', tabId: x.tabId, state: snapshot(x) };
      chrome.runtime.sendMessage(msg).catch(() => {}); // panel closed → no listener
    }
    dirty.clear();
  }, 50);
}

function persist(s: TabSession, record: RequestRecord): void {
  record.rev++;
  if (s.records.get(record.id) !== record) return; // list cleared while its body was loading
  db.put(record).catch((err) => console.error('[API Lens] IndexedDB put failed', err));
}

/** Does our debugger session of the tab still work after a service-worker restart? */
async function stillAttached(tabId: number, method: string): Promise<boolean> {
  try {
    await chrome.debugger.sendCommand({ tabId }, method);
    return true;
  } catch {
    return false;
  }
}

/** Restore after a service-worker restart: lists from IndexedDB, flags from session storage. */
const ready: Promise<void> = (async () => {
  try {
    postmanToken = (await settingsDb.get<PostmanToken>(TOKEN_KEY).catch(() => undefined)) ?? null;
    const groups = await settingsDb.get<PostmanGroup[]>(GROUPS_KEY).catch(() => undefined);
    for (const g of groups ?? []) postmanGroups.set(g.id, g);
    const items = await settingsDb.get<PostmanItem[]>(GROUP_ITEMS_KEY).catch(() => undefined);
    for (const i of items ?? []) if (isGrouped(i)) postman.set(i.id, i);

    const restored = await loadSessions();
    for (const r of await db.getAll()) {
      const s = sessions.get(tabOfRecord(r.id) ?? -1);
      if (s) s.records.set(r.id, r);
      else await db.delete(r.id); // its tab is gone (browser restarted)
    }
    for (const s of restored) {
      s.seq = Math.max(s.seq, ...[...s.records.values()].map((r) => r.seq + 1));
      s.page = await describeTab(s.tabId);
      // Still attached → the watcher keeps running in the page; just reconnect to it.
      if (s.watching) s.watching = await stillAttached(s.tabId, 'Runtime.enable');
      if (s.recording) {
        s.recording = await stillAttached(s.tabId, 'Network.enable');
        if (s.recording) s.target = s.page;
      }
      await saveSession(s);
    }
  } catch (err) {
    console.error('[API Lens] restore failed', err);
  }
})();

// ---------------------------------------------------------------- start / stop

/** Forgets the tab's unsaved recording: memory + IndexedDB `requests`. Saved APIs stay. */
async function clearRecords(s: TabSession): Promise<void> {
  s.records.clear();
  s.extraRequestHeaders.clear();
  s.extraResponseHeaders.clear();
  s.seq = 0;
  s.lastError = undefined;
  await db.clearTab(s.tabId);
}

/** "Təmizlə": empty the "Network" list like DevTools 🚫 — recording (if on) keeps going. */
async function resetList(s: TabSession): Promise<void> {
  await clearRecords(s);
  await saveSession(s);
  scheduleBroadcast(s);
}

/** Panel closed (✕ or any other way): stop the tab's recording, delete its unsaved list (D15). */
async function closeAndClear(s: TabSession): Promise<void> {
  if (s.recording) await stop(s);
  await stopWatch(s); // nobody can see or turn it off once the panel is gone
  s.userStopped = false; // next open records again
  // F-011 R5: the tab's ungrouped Postman items are gone with its panel;
  // R11: groups and the items in them stay (IndexedDB)
  for (const [id, item] of postman) if (!isGrouped(item) && item.tabId === s.tabId) postman.delete(id);
  s.target = undefined;
  await clearRecords(s);
  await saveSession(s);
  scheduleBroadcast(s);
}

async function start(s: TabSession): Promise<void> {
  if (s.recording) await stop(s);

  // New Start clears the previous (unsaved) list — Session #2, Q12.
  s.target = undefined;
  await clearRecords(s);
  s.userStopped = false;

  const debuggee = { tabId: s.tabId };
  try {
    // The watcher may already hold the debugger session of this tab.
    if (!s.watching) await chrome.debugger.attach(debuggee, CDP_VERSION);
    await chrome.debugger.sendCommand(debuggee, 'Network.enable', {
      maxPostDataSize: BODY_LIMIT,
    });
    s.recording = true;
    s.target = s.page = await describeTab(s.tabId);
  } catch (err) {
    s.recording = false;
    s.lastError = err instanceof Error ? err.message : String(err);
  }
  await saveSession(s);
  scheduleBroadcast(s);
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------- F-010 State Watcher

/**
 * "Watch": binding + watcher script (public/watch-inject.js) — on every future
 * page load (before the app's code) and right now in the already open page.
 */
async function startWatch(s: TabSession): Promise<{ ok: boolean; error?: string }> {
  if (s.watching) return { ok: true };
  if (!isLocalUrl((await describeTab(s.tabId))?.url)) return { ok: false, error: 'not_local' };
  const debuggee = { tabId: s.tabId };
  const shared = s.recording;
  try {
    if (!shared) await chrome.debugger.attach(debuggee, CDP_VERSION);
    const source = await (await fetch(chrome.runtime.getURL('watch-inject.js'))).text();
    await chrome.debugger.sendCommand(debuggee, 'Runtime.enable');
    await chrome.debugger.sendCommand(debuggee, 'Runtime.addBinding', { name: WATCH_BINDING });
    await chrome.debugger.sendCommand(debuggee, 'Page.enable');
    const res = (await chrome.debugger.sendCommand(
      debuggee,
      'Page.addScriptToEvaluateOnNewDocument',
      { source },
    )) as { identifier: string };
    s.watchScriptId = res.identifier;
    s.watched.clear();
    s.watching = true;
    await chrome.debugger.sendCommand(debuggee, 'Runtime.evaluate', { expression: source });
    return { ok: true };
  } catch (err) {
    console.error('[API Lens] watcher start failed', err);
    if (!s.watching && !shared) await chrome.debugger.detach(debuggee).catch(() => {});
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    await saveSession(s);
    scheduleBroadcast(s);
  }
}

/** "Unwatch": remove the watcher from the page; detach unless the recorder uses the tab. */
async function stopWatch(s: TabSession): Promise<void> {
  if (!s.watching) return;
  const debuggee = { tabId: s.tabId };
  s.watching = false;
  s.watched.clear();
  try {
    await chrome.debugger.sendCommand(debuggee, 'Runtime.evaluate', {
      expression: 'window.__apiLensWatch && window.__apiLensWatch.stop()',
    });
    if (s.watchScriptId) {
      await chrome.debugger.sendCommand(debuggee, 'Page.removeScriptToEvaluateOnNewDocument', {
        identifier: s.watchScriptId,
      });
    }
    await chrome.debugger.sendCommand(debuggee, 'Runtime.removeBinding', { name: WATCH_BINDING });
  } catch {
    // tab closed / already detached
  }
  s.watchScriptId = undefined;
  if (!s.recording) await chrome.debugger.detach(debuggee).catch(() => {});
  await saveSession(s);
  scheduleBroadcast(s);
}

function onWatchMessage(s: TabSession, payload: string): void {
  let msg: { changed?: Record<string, Omit<WatchItem, 'name'>>; removed?: string[]; reset?: boolean };
  try {
    msg = JSON.parse(payload);
  } catch {
    return;
  }
  if (msg.reset) s.watched.clear();
  for (const [name, data] of Object.entries(msg.changed ?? {})) s.watched.set(name, { ...data, name });
  for (const name of msg.removed ?? []) s.watched.delete(name);
  scheduleBroadcast(s);
}

async function stop(s: TabSession): Promise<void> {
  s.recording = false;
  await saveSession(s);
  // The watcher keeps running on its own — keep the debugger session if it is on.
  if (!s.watching) {
    try {
      await chrome.debugger.detach({ tabId: s.tabId });
    } catch {
      // already detached (tab closed or user cancelled the debugging bar)
    }
  }
  scheduleBroadcast(s);
}

/**
 * Title + URL of a tab. Uses chrome.debugger.getTargets(), so no extra
 * "tabs" permission is needed.
 */
async function describeTab(id: number): Promise<RecorderState['target']> {
  try {
    const t = (await chrome.debugger.getTargets()).find((x) => x.tabId === id);
    return t ? { title: t.title, url: t.url } : undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- separate window (pop-out)
//
// The panel can be opened in its own window (like DevTools "Undock") so it can live on a
// second monitor while the site keeps its full width. Every tab can have its own window; the
// position and size are remembered (one for all), so it reopens on the same monitor.

const POPOUT_BOUNDS_KEY = 'popoutBounds';
const DEFAULT_BOUNDS = { width: 520, height: 820 };
/** Each further window is moved by this much, so that it does not cover the previous one. */
const POPOUT_OFFSET = 32;

type Bounds = { left?: number; top?: number; width?: number; height?: number };

/** Opens (or focuses) the tab's separate window; false = it could not be opened. */
async function popOut(s: TabSession): Promise<boolean> {
  if (s.popoutId !== undefined) {
    try {
      await chrome.windows.update(s.popoutId, { focused: true });
      return true;
    } catch {
      // window was closed — create a new one
    }
  }
  const saved = (await chrome.storage.local.get(POPOUT_BOUNDS_KEY))[POPOUT_BOUNDS_KEY] as
    Bounds | undefined;
  const others = [...sessions.values()].filter((x) => x !== s && x.popoutId !== undefined).length;
  const bounds: Bounds = { ...DEFAULT_BOUNDS, ...saved };
  if (bounds.left !== undefined) bounds.left += others * POPOUT_OFFSET;
  if (bounds.top !== undefined) bounds.top += others * POPOUT_OFFSET;
  const create = (b: Bounds) =>
    chrome.windows.create({
      url: chrome.runtime.getURL(panelPath(s.tabId, 'window')),
      type: 'popup',
      focused: true,
      ...b,
    });
  try {
    // Saved position off the screen (monitor unplugged, shifted too far) → default position.
    const win = await create(bounds).catch(() => create(DEFAULT_BOUNDS));
    s.popoutId = win?.id;
    await saveSession(s);
    return win?.id !== undefined;
  } catch (err) {
    console.error('[API Lens] separate window failed', err);
    return false;
  }
}

const sessionOfWindow = (id: number | undefined) =>
  id === undefined ? undefined : [...sessions.values()].find((s) => s.popoutId === id);

chrome.windows.onBoundsChanged.addListener((win) => {
  void ready.then(async () => {
    if (!sessionOfWindow(win.id)) return;
    const bounds: Bounds = { left: win.left, top: win.top, width: win.width, height: win.height };
    await chrome.storage.local.set({ [POPOUT_BOUNDS_KEY]: bounds });
  });
});

chrome.windows.onRemoved.addListener((id) => {
  void ready.then(async () => {
    const s = sessionOfWindow(id);
    if (!s) return;
    s.popoutId = undefined;
    await saveSession(s);
  });
});

// ---------------------------------------------------------------- CDP events

type CdpParams = Record<string, any>;

function cdp<T = CdpParams>(s: TabSession, method: string, params: object): Promise<T> {
  return chrome.debugger.sendCommand({ tabId: s.tabId }, method, params) as Promise<T>;
}

async function loadPostData(s: TabSession, record: RequestRecord): Promise<void> {
  try {
    const res = await cdp<{ postData: string }>(s, 'Network.getRequestPostData', {
      requestId: requestIdOf(record),
    });
    record.postData = res.postData;
    persist(s, record);
    scheduleBroadcast(s);
  } catch {
    // body not available (e.g. streamed upload) — leave undefined
  }
}

async function loadResponseBody(s: TabSession, record: RequestRecord): Promise<void> {
  try {
    const res = await cdp<{ body: string; base64Encoded: boolean }>(s, 'Network.getResponseBody', {
      requestId: requestIdOf(record),
    });
    record.responseBase64 = res.base64Encoded;
    if (res.body.length > BODY_LIMIT) {
      record.responseBody = res.body.slice(0, BODY_LIMIT);
      record.responseTruncated = true;
    } else {
      record.responseBody = res.body;
    }
  } catch (err) {
    record.responseError = err instanceof Error ? err.message : String(err);
  }
  persist(s, record);
  scheduleBroadcast(s);
}

function elapsedMs(record: RequestRecord, timestamp: number): number {
  return Math.round((timestamp - record.startedAt) * 1000);
}

function onCdpEvent(source: chrome.debugger.Debuggee, method: string, params?: object): void {
  const s = source.tabId === undefined ? undefined : sessions.get(source.tabId);
  if (!s) return;
  // F-010 watcher events — independent of recording.
  if (s.watching) {
    if (method === 'Runtime.bindingCalled') {
      const b = params as CdpParams;
      if (b.name === WATCH_BINDING) onWatchMessage(s, b.payload);
      return;
    }
    if (method === 'Runtime.executionContextsCleared') {
      // Page navigated / reloaded — the new page sends its own values.
      if (s.watched.size > 0) {
        s.watched.clear();
        scheduleBroadcast(s);
      }
      return;
    }
  }
  if (!s.recording || !params) return;
  const p = params as CdpParams;
  const id = recordId(s.tabId, p.requestId);

  switch (method) {
    case 'Network.requestWillBeSent': {
      if (!RECORDED_TYPES.has(p.type)) return;
      const existing = s.records.get(id);
      if (existing) {
        // Redirect: same requestId, new URL.
        existing.url = p.request.url;
        existing.method = p.request.method;
        existing.requestHeaders = { ...p.request.headers, ...s.extraRequestHeaders.get(p.requestId) };
        persist(s, existing);
        break;
      }
      const record: RequestRecord = {
        id,
        rev: 0,
        seq: s.seq++,
        url: p.request.url,
        method: p.request.method,
        type: p.type,
        startedAt: p.timestamp,
        wallTime: p.wallTime,
        requestHeaders: { ...p.request.headers, ...s.extraRequestHeaders.get(p.requestId) },
        responseHeaders: {},
        postData: p.request.postData,
      };
      s.extraRequestHeaders.delete(p.requestId);
      s.records.set(record.id, record);
      persist(s, record);
      if (p.request.hasPostData && record.postData === undefined) void loadPostData(s, record);
      void saveSession(s); // keep seq in sync
      break;
    }
    case 'Network.requestWillBeSentExtraInfo': {
      // Full request headers as sent on the wire (incl. Cookie).
      const record = s.records.get(id);
      if (record) {
        record.requestHeaders = { ...record.requestHeaders, ...p.headers };
        persist(s, record);
      } else {
        s.extraRequestHeaders.set(p.requestId, p.headers);
      }
      return; // nothing visible changed in the list
    }
    case 'Network.responseReceived': {
      const record = s.records.get(id);
      if (!record) return;
      record.status = p.response.status;
      record.mimeType = p.response.mimeType;
      record.statusText = p.response.statusText;
      record.protocol = p.response.protocol;
      record.responseHeaders = {
        ...p.response.headers,
        ...record.responseHeaders,
        ...s.extraResponseHeaders.get(p.requestId),
      };
      s.extraResponseHeaders.delete(p.requestId);
      persist(s, record);
      break;
    }
    case 'Network.responseReceivedExtraInfo': {
      // Raw response headers (incl. Set-Cookie).
      const record = s.records.get(id);
      if (record) {
        record.responseHeaders = { ...record.responseHeaders, ...p.headers };
        persist(s, record);
      } else {
        s.extraResponseHeaders.set(p.requestId, p.headers);
      }
      return;
    }
    case 'Network.loadingFinished': {
      const record = s.records.get(id);
      if (!record) return;
      record.durationMs = elapsedMs(record, p.timestamp);
      persist(s, record);
      void loadResponseBody(s, record);
      break;
    }
    case 'Network.loadingFailed': {
      const record = s.records.get(id);
      if (!record) return;
      record.failed = p.corsErrorStatus
        ? 'CORS'
        : p.blockedReason
          ? `blocked:${p.blockedReason}`
          : p.canceled
            ? 'canceled'
            : p.errorText;
      record.durationMs = elapsedMs(record, p.timestamp);
      persist(s, record);
      break;
    }
    default:
      return;
  }
  scheduleBroadcast(s);
}

chrome.debugger.onEvent.addListener(onCdpEvent);

chrome.debugger.onDetach.addListener((source) => {
  const s = source.tabId === undefined ? undefined : sessions.get(source.tabId);
  if (!s || !holdsDebugger(s)) return;
  s.recording = false;
  s.watching = false;
  s.watchScriptId = undefined;
  s.watched.clear();
  void saveSession(s);
  scheduleBroadcast(s);
});

// ---------------------------------------------------------------- panel closed → clear (D15)

/**
 * Every open panel (side panel or separate window) holds a port with its tab id. When the tab's
 * last one closes — however it was closed, incl. Chrome's own "Close side panel" — that tab's
 * recording stops and its unsaved "Network" list is deleted. Saved APIs and other tabs stay.
 * Switching to another tab only hides the panel: its port stays. A short grace period keeps the
 * data when the panel only moves (⧉ pop out / ⇥ dock / reload).
 */
const CLOSE_GRACE_MS = 3000;

chrome.runtime.onConnect.addListener((port) => {
  const info = parsePanelPort(port.name);
  if (!info) return;
  void ready.then(() => {
    const s = sessionOf(info.tabId);
    // A fresh open — not a move (within the grace period) and not a reconnect after a service
    // worker restart: ⏹ of an earlier panel no longer counts.
    if (s.ports.size === 0 && s.closeTimer === undefined && info.fresh) s.userStopped = false;
    clearTimeout(s.closeTimer);
    s.closeTimer = undefined;
    s.ports.set(port, info.mode);
    void saveSession(s);
    void refreshPage(s); // also sends the state
  });
  // Also after `ready` — so always after the part above.
  port.onDisconnect.addListener(() => void ready.then(() => panelClosed(info.tabId, port)));
});

function panelClosed(tabId: number, port: chrome.runtime.Port): void {
  const s = sessions.get(tabId);
  if (!s || !s.ports.delete(port) || s.ports.size > 0) return;
  clearTimeout(s.closeTimer);
  s.closeTimer = setTimeout(() => {
    s.closeTimer = undefined;
    if (s.ports.size > 0) return;
    void closeAndClear(s).then(() => {
      if (s.ports.size === 0) return dropSession(s);
    });
  }, CLOSE_GRACE_MS);
}

// ---------------------------------------------------------------- messages from the panels

chrome.runtime.onMessage.addListener((msg: PanelRequest, _sender, sendResponse) => {
  const handle = async (): Promise<unknown> => {
    await ready;
    const s = sessionOf(msg.tabId); // the panel's own tab (F-012)
    switch (msg.type) {
      case 'GET_STATE':
        return snapshot(s);
      case 'GET_DETAIL':
        return s.records.get(msg.id) ?? (await db.get(msg.id)) ?? null;
      case 'START':
        await start(s);
        return snapshot(s);
      case 'AUTO_START': {
        // Not "records.size > 0": a list left over from a panel whose close was never handled
        // (service worker asleep, extension reloaded) blocked it before — only ⏹ by hand does.
        if (s.recording || s.userStopped) return snapshot(s);
        const url = (await describeTab(s.tabId))?.url ?? '';
        if (/^https?:\/\//.test(url)) await start(s);
        return snapshot(s);
      }
      case 'POP_OUT':
        return popOut(s);
      case 'STOP':
        s.userStopped = true;
        await stop(s);
        return snapshot(s);
      case 'CLEAR_RECORDING':
        await closeAndClear(s);
        return null;
      case 'RESET_LIST':
        await resetList(s);
        return null;
      case 'START_WATCH':
        return startWatch(s);
      case 'STOP_WATCH':
        await stopWatch(s);
        return null;

      // ---- F-011 Postman tab
      case 'POSTMAN_ADD': {
        const record =
          msg.from === 'record'
            ? (s.records.get(msg.id) ?? (await db.get(msg.id)))
            : (await getSaved(msg.id))?.request;
        if (!record) return { ok: false };
        const request = toPostmanRequest(record);
        const item: PostmanItem = {
          id: crypto.randomUUID(),
          tabId: s.tabId, // ungrouped: only this tab's panel shows it
          name: postmanName(request),
          original: request,
          edited: postmanToken ? applyToken(request, postmanToken) : structuredClone(request), // new = ungrouped
        };
        postman.set(item.id, item);
        scheduleBroadcast();
        return { ok: true };
      }
      case 'POSTMAN_GET':
        return postman.get(msg.id) ?? null;
      case 'POSTMAN_UPDATE': {
        const item = postman.get(msg.id);
        if (item) {
          item.edited = msg.request;
          markEdited(item, s);
          scheduleBroadcast();
        }
        return null;
      }
      case 'POSTMAN_RESET': {
        const item = postman.get(msg.id);
        if (!item) return null;
        const tok = effectiveToken(item);
        item.edited = tok ? applyToken(item.original, tok) : structuredClone(item.original);
        markEdited(item, s);
        scheduleBroadcast();
        return item;
      }
      case 'POSTMAN_KEEP': {
        const item = postman.get(msg.id);
        if (!item) return { ok: false };
        item.edited = msg.request;
        item.original = structuredClone(msg.request);
        markEdited(item, s);
        scheduleBroadcast();
        return { ok: true };
      }
      case 'POSTMAN_DELETE':
        postman.delete(msg.id);
        scheduleBroadcast();
        return null;
      case 'POSTMAN_TOKEN_FETCH': {
        const found = await findToken(s.tabId, holdsDebugger(s), [...s.records.values()], s.target?.url);
        if (!found.ok) return found satisfies PostmanTokenResult;
        postmanToken = found.token;
        await settingsDb.put(TOKEN_KEY, postmanToken);
        // R12: groups with their own token keep it — the group token wins
        let applied = 0;
        for (const item of postman.values()) {
          if (groupToken(item)) continue;
          item.edited = applyToken(item.edited, postmanToken);
          applied++;
        }
        scheduleBroadcast();
        return { ok: true, token: postmanToken, applied } satisfies PostmanTokenResult;
      }
      case 'POSTMAN_GROUP_SAVE': {
        const name = msg.name.trim();
        if (name === '') return { ok: false, error: 'empty' } satisfies PostmanGroupResult;
        const clash = [...postmanGroups.values()].some(
          (g) => g.id !== msg.id && g.name.toLowerCase() === name.toLowerCase(),
        );
        if (clash) return { ok: false, error: 'duplicate' } satisfies PostmanGroupResult;
        let group: PostmanGroup;
        if (msg.id) {
          const found = postmanGroups.get(msg.id);
          if (!found) return { ok: false, error: 'not_found' } satisfies PostmanGroupResult;
          found.name = name;
          group = found;
        } else {
          group = { id: crypto.randomUUID(), name };
          if (msg.kind === 'module') group.kind = 'module';
          postmanGroups.set(group.id, group);
        }
        // R15: a group goes into / out of a module (a module never goes into one)
        if (group.kind !== 'module' && msg.parentId !== undefined) {
          if (isModule(msg.parentId)) group.parentId = msg.parentId;
          else delete group.parentId;
          for (const item of postman.values()) if (item.groupId === group.id) retoken(item);
        }
        for (const id of msg.itemIds) {
          const item = postman.get(id);
          if (item && item.groupId === undefined) {
            item.groupId = group.id; // only ungrouped ones
            delete item.tabId; // now in every tab's panel
            retoken(item);
          }
        }
        await saveGroups();
        scheduleBroadcast();
        return { ok: true } satisfies PostmanGroupResult;
      }
      case 'POSTMAN_GROUP_DELETE': {
        // R15: a module goes with its groups; their items go too (2.5.27, confirmed in the panel)
        const ids = [msg.id, ...(isModule(msg.id) ? childGroups(msg.id).map((g) => g.id) : [])];
        for (const id of ids) {
          postmanGroups.delete(id);
          postmanRuns.delete(id);
          runStops.add(id); // a run of it stops after its current step
        }
        for (const [id, item] of postman) if (item.groupId && ids.includes(item.groupId)) postman.delete(id);
        await saveGroups();
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_GROUP_MOVE': {
        const moving = postmanGroups.get(msg.id);
        if (!moving || msg.id === msg.beforeId) return null;
        // R15: drag a group into a module / out of it
        if (moving.kind !== 'module' && msg.parentId !== undefined) {
          if (isModule(msg.parentId)) moving.parentId = msg.parentId;
          else delete moving.parentId;
          for (const item of postman.values()) if (item.groupId === moving.id) retoken(item);
        }
        const order = [...postmanGroups.values()].filter((g) => g.id !== msg.id);
        const at = msg.beforeId === null ? -1 : order.findIndex((g) => g.id === msg.beforeId);
        order.splice(at === -1 ? order.length : at, 0, moving);
        postmanGroups.clear();
        for (const g of order) postmanGroups.set(g.id, g);
        await saveGroups();
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_ITEM_GROUP': {
        const item = postman.get(msg.id);
        if (!item) return null;
        if (msg.groupId !== null && postmanGroups.has(msg.groupId)) {
          item.groupId = msg.groupId;
          delete item.tabId; // now in every tab's panel
        } else {
          delete item.groupId;
          item.tabId = s.tabId; // taken out here → stays in this tab's panel
        }
        if (msg.beforeId !== undefined) moveItem(item, msg.beforeId); // R13: order inside a group
        retoken(item);
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_GROUP_TOKEN': {
        const group = postmanGroups.get(msg.id);
        if (!group) return null;
        const value = msg.token?.value.trim() ?? '';
        if (msg.token && value !== '') group.token = { header: msg.token.header.trim() || 'Authorization', value };
        else delete group.token; // back to the global 🔑 token
        for (const item of postman.values()) if (inScope(item, group.id)) retoken(item);
        await saveGroups();
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_CASES': {
        const item = postman.get(msg.id);
        if (!item) return null;
        if (msg.cases.length) item.cases = msg.cases;
        else delete item.cases;
        if (msg.caseId && msg.cases.some((c) => c.id === msg.caseId)) item.caseId = msg.caseId;
        else delete item.caseId;
        markEdited(item, s);
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_CASE_SETS': {
        const item = postman.get(msg.id);
        if (!item) return null;
        const sets = msg.sets.map((x) => {
          const set = { ...x };
          if (!set.caseId || !set.cases.some((c) => c.id === set.caseId)) delete set.caseId;
          return set;
        });
        if (sets.length) item.caseSets = sets;
        else delete item.caseSets;
        markEdited(item, s);
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_SCRIPTS': {
        const item = postman.get(msg.id);
        if (!item) return null;
        if (msg.pre.trim()) item.preScript = msg.pre;
        else delete item.preScript;
        if (msg.post.trim()) item.postScript = msg.post;
        else delete item.postScript;
        markEdited(item, s);
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_GROUP_RUN': {
        const group = postmanGroups.get(msg.id);
        if (!group) return { ok: false, error: 'not_found' };
        if (group.kind === 'module') return { ok: false, error: 'not_found' }; // R15: modules have no ▶
        if (postmanRuns.get(msg.id)?.running) return { ok: false, error: 'running' };
        if (![...postman.values()].some((i) => i.groupId === msg.id)) return { ok: false, error: 'empty' };
        void runGroup(msg.id, s);
        return { ok: true };
      }
      case 'POSTMAN_GROUP_STOP':
        if (postmanRuns.get(msg.id)?.running) runStops.add(msg.id);
        return null;
      case 'POSTMAN_GROUP_EXPORT': {
        const group = postmanGroups.get(msg.id);
        if (!group) return null;
        const itemsOf = (id: string) => [...postman.values()].filter((i) => i.groupId === id);
        const children = group.kind === 'module' ? childGroups(group.id) : [];
        const tokenHeaders = [postmanToken?.header, ...[group, ...children].map((g) => g.token?.header)].filter(
          (h): h is string => !!h,
        );
        return exportGroup(
          group.name,
          itemsOf(group.id),
          tokenHeaders,
          chrome.runtime.getManifest().version,
          group.kind === 'module' ? children.map((g) => ({ name: g.name, items: itemsOf(g.id) })) : undefined,
        ) satisfies PostmanGroupFile;
      }
      case 'POSTMAN_GROUP_IMPORT': {
        const parsed = parseGroupFile(msg.data);
        if (!parsed) return { ok: false, error: 'invalid' } satisfies PostmanImportResult;
        const taken = () => [...postmanGroups.values()].map((g) => g.name);
        const add = (g: { name: string; items: typeof parsed.items }, extra: Partial<PostmanGroup>) => {
          const group: PostmanGroup = { id: crypto.randomUUID(), name: freeName(g.name, taken()), ...extra };
          postmanGroups.set(group.id, group);
          for (const f of g.items) {
            const item: PostmanItem = {
              id: crypto.randomUUID(),
              name: f.name,
              original: f.original,
              edited: f.edited,
              groupId: group.id,
            };
            if (f.preScript) item.preScript = f.preScript;
            if (f.postScript) item.postScript = f.postScript;
            if (f.cases) item.cases = f.cases;
            if (f.caseId) item.caseId = f.caseId;
            if (f.caseSets) item.caseSets = f.caseSets;
            retoken(item); // the importer's own 🔑 token
            postman.set(item.id, item);
          }
          return group;
        };
        // R15: a module file brings its groups along
        const top = add(parsed, parsed.groups ? { kind: 'module' } : {});
        for (const g of parsed.groups ?? []) add(g, { parentId: top.id });
        const count = parsed.items.length + (parsed.groups ?? []).reduce((n, g) => n + g.items.length, 0);
        await saveGroups();
        scheduleBroadcast();
        return { ok: true, name: top.name, count } satisfies PostmanImportResult;
      }
      case 'POSTMAN_VARS_CLEAR': {
        const group = postmanGroups.get(msg.id);
        if (!group) return null;
        delete group.vars;
        if (!postmanRuns.get(msg.id)?.running) postmanRuns.delete(msg.id);
        await saveGroups();
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_SEND': {
        const item = postman.get(msg.id);
        if (!item) return null;
        // R13: a grouped item uses (and updates) its group's variables
        const group = item.groupId ? postmanGroups.get(item.groupId) : undefined;
        const { response, vars } = await sendInTab(s.tabId, item, group?.vars ?? {}, holdsDebugger(s));
        if (postman.get(msg.id) === item) {
          item.last = response; // not deleted meanwhile
          markEdited(item, s);
        }
        if (group && postmanGroups.get(group.id) === group) {
          group.vars = vars;
          await saveGroups();
        }
        scheduleBroadcast();
        return response;
      }

      // ---- F-002 HAR export (masked, F-005)
      case 'EXPORT_HAR': {
        const list = [...s.records.values()].sort((a, b) => a.seq - b.seq);
        const har = buildHar(list, {
          creatorVersion: chrome.runtime.getManifest().version,
          page: s.target,
        });
        // File name host: the recorded tab, or the first request when the tab is unknown.
        const host = hostOf(s.target?.url ?? list[0]?.url ?? '') || 'api-lens';
        return { har, host };
      }

      // ---- F-003 saved APIs
      case 'SAVE_API': {
        const record = s.records.get(msg.requestId) ?? (await db.get(msg.requestId));
        if (!record) return { ok: false, error: 'not_found' };
        const result = await saveApi(record, msg.name, s.target);
        if (result.ok) notifySavedChanged();
        return result;
      }
      case 'LIST_SAVED':
        return listSaved();
      case 'GET_SAVED':
        return (await getSaved(msg.id)) ?? null;
      case 'RENAME_SAVED': {
        const result = await renameSaved(msg.id, msg.name);
        if (result.ok) notifySavedChanged();
        return result;
      }
      case 'DELETE_SAVED':
        await deleteSaved(msg.id);
        notifySavedChanged();
        return null;
      case 'DELETE_ALL_SAVED':
        await deleteAllSaved();
        notifySavedChanged();
        return null;
    }
  };
  // R11: any Postman change → write the grouped items to IndexedDB (debounced).
  const changesPostman = msg.type.startsWith('POSTMAN_') && msg.type !== 'POSTMAN_GET';
  handle()
    .then((res) => {
      if (changesPostman) schedulePersistGrouped();
      return res;
    })
    .then(sendResponse, (err) => {
      console.error('[API Lens] message failed', msg, err);
      sendResponse(null);
    });
  return true; // async response
});
