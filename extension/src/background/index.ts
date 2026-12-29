/**
 * Background service worker — recorder (F-001).
 *
 * - Clicking the extension icon opens the side panel.
 * - START: attach chrome.debugger to the tab, enable the Network domain.
 * - Only XHR / Fetch requests are recorded (Session #2, Q11).
 * - Captured per request: URL, method, status, request/response headers, payload,
 *   response body (≤ 5 MB, NFR-03), duration, failure reason.
 * - Every record is written to IndexedDB immediately (service worker may sleep).
 * - The list is broadcast to the side panel live (Session #2, Q2); full detail is
 *   fetched on demand (GET_DETAIL) so broadcasts stay small.
 *
 * TODO (F-001): console errors / exceptions, redirect chain, masking (F-005).
 */
import { caseLabel } from '../shared/cases';
import { db, settingsDb } from './db';
import { buildHar } from '../shared/har';
import { deleteAllSaved, deleteSaved, getSaved, listSaved, renameSaved, saveApi } from './saved';
import type {
  BackgroundMessage,
  Headers,
  PanelMessage,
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
import { PANEL_PORT, toRow } from '../shared/types';
import { isLocalUrl } from '../shared/isLocalUrl';
import * as fill from './fill';
import { REC_BINDING, onRecChange, onRecMessage, recState, recTab, restoreRec, startRec, stopRec } from './fillRec';
import type { FillPage, FillRun, FillSet } from '../shared/types';

const CDP_VERSION = '1.3';
const RECORDED_TYPES = new Set(['XHR', 'Fetch']);
/** NFR-03: response body limit per request (characters). */
const BODY_LIMIT = 5 * 1024 * 1024;
const SESSION_KEY = 'recorder';

let recording = false;
let tabId: number | null = null;
/**
 * The user pressed ⏹ Stop — the panel must not start recording again by itself until it is
 * closed (a moved panel — ⧉ / ⇥ — reconnects and asks AUTO_START again).
 */
let userStopped = false;
let lastError: string | undefined;
let target: RecorderState['target'];
let seq = 0;
const records = new Map<string, RequestRecord>();
/** ExtraInfo events can arrive before the main event — keep their headers until then. */
const extraRequestHeaders = new Map<string, Headers>();
const extraResponseHeaders = new Map<string, Headers>();

// F-010 Watcher ("State" tab) — `data-watch` / `$watch` values of a local page, by name.
// Independent of the recorder: turned on / off ONLY by the button in its own tab. It shares
// the chrome.debugger session when recording the same tab, otherwise attaches its own.
const WATCH_BINDING = '__apiLensEmit';
const watched = new Map<string, WatchItem>();
/** Tab being watched; null = watcher off. */
let watchTabId: number | null = null;
/** Page.addScriptToEvaluateOnNewDocument id — removed when the watcher is turned off. */
let watchScriptId: string | undefined;

// F-011 "Postman" tab — memory only (R5): gone when the panel closes.
const postman = new Map<string, PostmanItem>();
/**
 * R11 groups (Map keeps creation order) — kept in IndexedDB (`settings`), never cleared
 * automatically. Only the groups: the items stay memory only, so after the panel closes
 * the groups are still there but empty.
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
    const grouped = [...postman.values()].filter(
      (i) => i.groupId !== undefined && postmanGroups.has(i.groupId),
    );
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
async function runGroup(groupId: string, tab: number): Promise<void> {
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
  const shared = holdsTab(tab);
  const res = await withDebugger(tab, shared, async (debuggee) => {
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

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error('[API Lens] setPanelBehavior failed', err));

// ---------------------------------------------------------------- state & persistence

function snapshot(): RecorderState {
  return {
    recording,
    tabId,
    error: lastError,
    target,
    requests: [...records.values()].map(toRow),
    watchActive: watchTabId !== null,
    fillRec: recState(),
    postmanToken,
    postman: [...postman.values()].map((i) => ({
      id: i.id,
      name: i.name,
      method: i.edited.method,
      url: i.edited.url,
      status: i.last?.status,
      failed: i.last?.error !== undefined || (i.last?.scriptError !== undefined && i.last.status === undefined),
      groupId: i.groupId,
      scripted: !!(i.preScript?.trim() || i.postScript?.trim()),
      caseName: caseLabel(i),
    })),
    postmanGroups: [...postmanGroups.values()],
    postmanRuns: Object.fromEntries(postmanRuns),
    watched: [...watched.values()].sort((x, y) => x.name.localeCompare(y.name)),
  };
}

let broadcastTimer: ReturnType<typeof setTimeout> | undefined;
/** Coalesce bursts of CDP events into one message (~20 fps). */
/** Tell every open panel (side panel + separate window) to reload the saved list. */
function notifySavedChanged(): void {
  const msg: BackgroundMessage = { type: 'SAVED_CHANGED' };
  chrome.runtime.sendMessage(msg).catch(() => {});
}

function scheduleBroadcast(): void {
  if (broadcastTimer !== undefined) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = undefined;
    const msg: BackgroundMessage = { type: 'STATE', state: snapshot() };
    chrome.runtime.sendMessage(msg).catch(() => {}); // side panel closed → no listener
  }, 50);
}

function persist(record: RequestRecord): void {
  record.rev++;
  db.put(record).catch((err) => console.error('[API Lens] IndexedDB put failed', err));
}

function saveSession(): Promise<void> {
  return chrome.storage.session.set({ [SESSION_KEY]: { recording, tabId, seq, watchTabId, userStopped } });
}

/** Restore after a service-worker restart: list from IndexedDB, recording flag from session storage. */
const ready: Promise<void> = (async () => {
  try {
    for (const r of await db.getAll()) records.set(r.id, r);
    postmanToken = (await settingsDb.get<PostmanToken>(TOKEN_KEY).catch(() => undefined)) ?? null;
    const groups = await settingsDb.get<PostmanGroup[]>(GROUPS_KEY).catch(() => undefined);
    for (const g of groups ?? []) postmanGroups.set(g.id, g);
    const items = await settingsDb.get<PostmanItem[]>(GROUP_ITEMS_KEY).catch(() => undefined);
    for (const i of items ?? []) if (i.groupId && postmanGroups.has(i.groupId)) postman.set(i.id, i);
    const saved = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] as
      | { recording: boolean; tabId: number | null; seq: number; watchTabId?: number | null; userStopped?: boolean }
      | undefined;
    userStopped = saved?.userStopped ?? false;
    seq = Math.max(saved?.seq ?? 0, ...[...records.values()].map((r) => r.seq + 1), 0);
    if (saved?.watchTabId != null) {
      try {
        // Still attached → the watcher keeps running in the page; just reconnect to it.
        await chrome.debugger.sendCommand({ tabId: saved.watchTabId }, 'Runtime.enable');
        watchTabId = saved.watchTabId;
      } catch {
        watchTabId = null;
      }
    }
    if (saved?.recording && saved.tabId !== null) {
      try {
        // Succeeds only if our debugger session is still attached to the tab.
        await chrome.debugger.sendCommand({ tabId: saved.tabId }, 'Network.enable');
        recording = true;
        tabId = saved.tabId;
        target = await describeTab(saved.tabId);
      } catch {
        recording = false;
        tabId = null;
        await saveSession();
      }
    }
    await restoreRec();
  } catch (err) {
    console.error('[API Lens] restore failed', err);
  }
})();

// ---------------------------------------------------------------- start / stop

/** Forgets the current (unsaved) recording: memory + IndexedDB `requests`. Saved APIs stay. */
async function clearRecords(): Promise<void> {
  records.clear();
  extraRequestHeaders.clear();
  extraResponseHeaders.clear();
  seq = 0;
  lastError = undefined;
  target = undefined;
  await db.clear();
}

/** "Təmizlə": empty the "Network" list like DevTools 🚫 — recording (if on) keeps going. */
async function resetList(): Promise<void> {
  records.clear();
  extraRequestHeaders.clear();
  extraResponseHeaders.clear();
  seq = 0;
  lastError = undefined;
  await db.clear();
  await saveSession();
  scheduleBroadcast();
}

/** ✕ in the panel header: stop recording and delete the unsaved "Network" list (D15). */
async function closeAndClear(): Promise<void> {
  await stopFillRec(); // what was done so far is kept as a set
  if (recording) await stop();
  await stopWatch(); // nobody can see or turn it off once the panel is gone
  userStopped = false; // next open records again
  // F-011 R5: the ungrouped Postman items are gone with the panel;
  // R11: groups and the items in them stay (IndexedDB)
  for (const [id, item] of postman) if (!item.groupId || !postmanGroups.has(item.groupId)) postman.delete(id);
  await clearRecords();
  await saveSession();
  scheduleBroadcast();
}

async function start(targetTab: number): Promise<void> {
  if (recording) await stop();

  // New Start clears the previous (unsaved) list — Session #2, Q12.
  await clearRecords();
  userStopped = false;

  try {
    // The watcher / ⏺ may already hold the debugger session of this tab.
    if (!holdsTab(targetTab)) await chrome.debugger.attach({ tabId: targetTab }, CDP_VERSION);
    await chrome.debugger.sendCommand({ tabId: targetTab }, 'Network.enable', {
      maxPostDataSize: BODY_LIMIT,
    });
    recording = true;
    tabId = targetTab;
    target = await describeTab(targetTab);
  } catch (err) {
    recording = false;
    tabId = null;
    lastError = err instanceof Error ? err.message : String(err);
  }
  await saveSession();
  scheduleBroadcast();
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------- F-010 State Watcher

/** Does this tab hold a local page (tab visible, watcher allowed)? */
async function isLocalTab(id: number): Promise<boolean> {
  return isLocalUrl((await describeTab(id))?.url);
}

/**
 * "Watch": binding + watcher script (public/watch-inject.js) — on every future
 * page load (before the app's code) and right now in the already open page.
 */
async function startWatch(id: number): Promise<{ ok: boolean; error?: string }> {
  if (watchTabId !== null) return { ok: true };
  if (!(await isLocalTab(id))) return { ok: false, error: 'not_local' };
  const debuggee = { tabId: id };
  const shared = holdsTab(id);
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
    watchScriptId = res.identifier;
    watched.clear();
    watchTabId = id;
    await chrome.debugger.sendCommand(debuggee, 'Runtime.evaluate', { expression: source });
    return { ok: true };
  } catch (err) {
    console.error('[API Lens] watcher start failed', err);
    if (watchTabId === null && !shared) await chrome.debugger.detach(debuggee).catch(() => {});
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    await saveSession();
    scheduleBroadcast();
  }
}

/** "Unwatch": remove the watcher from the page; detach unless the recorder uses the tab. */
async function stopWatch(): Promise<void> {
  if (watchTabId === null) return;
  const id = watchTabId;
  const debuggee = { tabId: id };
  watchTabId = null;
  watched.clear();
  try {
    await chrome.debugger.sendCommand(debuggee, 'Runtime.evaluate', {
      expression: 'window.__apiLensWatch && window.__apiLensWatch.stop()',
    });
    if (watchScriptId) {
      await chrome.debugger.sendCommand(debuggee, 'Page.removeScriptToEvaluateOnNewDocument', {
        identifier: watchScriptId,
      });
    }
    await chrome.debugger.sendCommand(debuggee, 'Runtime.removeBinding', { name: WATCH_BINDING });
  } catch {
    // tab closed / already detached
  }
  watchScriptId = undefined;
  if (!holdsTab(id)) await chrome.debugger.detach(debuggee).catch(() => {});
  await saveSession();
  scheduleBroadcast();
}

function onWatchMessage(payload: string): void {
  let msg: { changed?: Record<string, Omit<WatchItem, 'name'>>; removed?: string[]; reset?: boolean };
  try {
    msg = JSON.parse(payload);
  } catch {
    return;
  }
  if (msg.reset) watched.clear();
  for (const [name, data] of Object.entries(msg.changed ?? {})) watched.set(name, { ...data, name });
  for (const name of msg.removed ?? []) watched.delete(name);
  scheduleBroadcast();
}

async function stop(): Promise<void> {
  const attached = tabId;
  recording = false;
  tabId = null;
  await saveSession();
  // The watcher keeps running on its own — keep the session if it uses this tab.
  if (attached !== null && !holdsTab(attached)) {
    try {
      await chrome.debugger.detach({ tabId: attached });
    } catch {
      // already detached (tab closed or user cancelled the debugging bar)
    }
  }
  scheduleBroadcast();
}

/**
 * Title + URL of the recorded tab. Uses chrome.debugger.getTargets(), so no extra
 * "tabs" permission is needed.
 */
/** The recorder, the watcher or ⏺ holds this tab's debugger session → reuse it. */
function holdsTab(id: number): boolean {
  return (recording && tabId === id) || watchTabId === id || recTab() === id;
}

// ---------------------------------------------------------------- F-014 D11 ⏺ recording of steps

onRecChange(scheduleBroadcast);

async function startFillRec(id: number, name: string): Promise<FillRun<null>> {
  if (recTab() !== null) return { ok: true, value: null };
  const debuggee = { tabId: id };
  const shared = holdsTab(id);
  try {
    if (!shared) await chrome.debugger.attach(debuggee, CDP_VERSION);
  } catch (err) {
    return { ok: false, error: String(err), attach: true };
  }
  try {
    await startRec(id, (await describeTab(id))?.url ?? '', name);
    return { ok: true, value: null };
  } catch (err) {
    if (!holdsTab(id)) await chrome.debugger.detach(debuggee).catch(() => {});
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function stopFillRec(): Promise<FillSet | null> {
  const id = recTab();
  if (id === null) return null;
  const set = await stopRec();
  if (!holdsTab(id)) await chrome.debugger.detach({ tabId: id }).catch(() => {});
  return set;
}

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
// second monitor while the site keeps its full width. The window's position and size are
// remembered, so it reopens on the same monitor.

const POPOUT_ID_KEY = 'popoutWindowId';
const POPOUT_BOUNDS_KEY = 'popoutBounds';
const DEFAULT_BOUNDS = { width: 520, height: 820 };

type Bounds = { left?: number; top?: number; width?: number; height?: number };

async function popoutWindowId(): Promise<number | undefined> {
  return (await chrome.storage.session.get(POPOUT_ID_KEY))[POPOUT_ID_KEY] as number | undefined;
}

async function popOut(): Promise<void> {
  const existing = await popoutWindowId();
  if (existing !== undefined) {
    try {
      await chrome.windows.update(existing, { focused: true });
      return;
    } catch {
      // window was closed — create a new one
    }
  }
  const saved = (await chrome.storage.local.get(POPOUT_BOUNDS_KEY))[POPOUT_BOUNDS_KEY] as
    Bounds | undefined;
  const win = await chrome.windows.create({
    url: chrome.runtime.getURL('sidepanel.html?mode=window'),
    type: 'popup',
    focused: true,
    ...DEFAULT_BOUNDS,
    ...saved,
  });
  await chrome.storage.session.set({ [POPOUT_ID_KEY]: win?.id });
}

chrome.windows.onBoundsChanged.addListener(async (win) => {
  if (win.id === undefined || win.id !== (await popoutWindowId())) return;
  const bounds: Bounds = { left: win.left, top: win.top, width: win.width, height: win.height };
  await chrome.storage.local.set({ [POPOUT_BOUNDS_KEY]: bounds });
});

chrome.windows.onRemoved.addListener(async (id) => {
  if (id === (await popoutWindowId())) await chrome.storage.session.remove(POPOUT_ID_KEY);
});

// ---------------------------------------------------------------- CDP events

type CdpParams = Record<string, any>;

function cdp<T = CdpParams>(method: string, params: object): Promise<T> {
  return chrome.debugger.sendCommand({ tabId: tabId! }, method, params) as Promise<T>;
}

async function loadPostData(record: RequestRecord): Promise<void> {
  try {
    const res = await cdp<{ postData: string }>('Network.getRequestPostData', {
      requestId: record.id,
    });
    record.postData = res.postData;
    persist(record);
    scheduleBroadcast();
  } catch {
    // body not available (e.g. streamed upload) — leave undefined
  }
}

async function loadResponseBody(record: RequestRecord): Promise<void> {
  try {
    const res = await cdp<{ body: string; base64Encoded: boolean }>('Network.getResponseBody', {
      requestId: record.id,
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
  persist(record);
  scheduleBroadcast();
}

function elapsedMs(record: RequestRecord, timestamp: number): number {
  return Math.round((timestamp - record.startedAt) * 1000);
}

function onCdpEvent(source: chrome.debugger.Debuggee, method: string, params?: object): void {
  // F-014 D11 ⏺ — `ready`: the event itself may have woken the service worker up.
  if (method === 'Runtime.bindingCalled' && (params as CdpParams).name === REC_BINDING) {
    void ready.then(() => {
      if (source.tabId === recTab()) onRecMessage((params as CdpParams).payload);
    });
    return;
  }
  // F-010 watcher events — independent of recording.
  if (watchTabId !== null && source.tabId === watchTabId) {
    if (method === 'Runtime.bindingCalled') {
      const b = params as CdpParams;
      if (b.name === WATCH_BINDING) onWatchMessage(b.payload);
      return;
    }
    if (method === 'Runtime.executionContextsCleared') {
      // Page navigated / reloaded — the new page sends its own values.
      if (watched.size > 0) {
        watched.clear();
        scheduleBroadcast();
      }
      return;
    }
  }
  if (!recording || source.tabId !== tabId || !params) return;
  const p = params as CdpParams;

  switch (method) {
    case 'Network.requestWillBeSent': {
      if (!RECORDED_TYPES.has(p.type)) return;
      const existing = records.get(p.requestId);
      if (existing) {
        // Redirect: same requestId, new URL.
        existing.url = p.request.url;
        existing.method = p.request.method;
        existing.requestHeaders = { ...p.request.headers, ...extraRequestHeaders.get(p.requestId) };
        persist(existing);
        break;
      }
      const record: RequestRecord = {
        id: p.requestId,
        rev: 0,
        seq: seq++,
        url: p.request.url,
        method: p.request.method,
        type: p.type,
        startedAt: p.timestamp,
        wallTime: p.wallTime,
        requestHeaders: { ...p.request.headers, ...extraRequestHeaders.get(p.requestId) },
        responseHeaders: {},
        postData: p.request.postData,
      };
      extraRequestHeaders.delete(p.requestId);
      records.set(record.id, record);
      persist(record);
      if (p.request.hasPostData && record.postData === undefined) void loadPostData(record);
      void saveSession(); // keep seq in sync
      break;
    }
    case 'Network.requestWillBeSentExtraInfo': {
      // Full request headers as sent on the wire (incl. Cookie).
      const record = records.get(p.requestId);
      if (record) {
        record.requestHeaders = { ...record.requestHeaders, ...p.headers };
        persist(record);
      } else {
        extraRequestHeaders.set(p.requestId, p.headers);
      }
      return; // nothing visible changed in the list
    }
    case 'Network.responseReceived': {
      const record = records.get(p.requestId);
      if (!record) return;
      record.status = p.response.status;
      record.mimeType = p.response.mimeType;
      record.statusText = p.response.statusText;
      record.protocol = p.response.protocol;
      record.responseHeaders = {
        ...p.response.headers,
        ...record.responseHeaders,
        ...extraResponseHeaders.get(p.requestId),
      };
      extraResponseHeaders.delete(p.requestId);
      persist(record);
      break;
    }
    case 'Network.responseReceivedExtraInfo': {
      // Raw response headers (incl. Set-Cookie).
      const record = records.get(p.requestId);
      if (record) {
        record.responseHeaders = { ...record.responseHeaders, ...p.headers };
        persist(record);
      } else {
        extraResponseHeaders.set(p.requestId, p.headers);
      }
      return;
    }
    case 'Network.loadingFinished': {
      const record = records.get(p.requestId);
      if (!record) return;
      record.durationMs = elapsedMs(record, p.timestamp);
      persist(record);
      void loadResponseBody(record);
      break;
    }
    case 'Network.loadingFailed': {
      const record = records.get(p.requestId);
      if (!record) return;
      record.failed = p.corsErrorStatus
        ? 'CORS'
        : p.blockedReason
          ? `blocked:${p.blockedReason}`
          : p.canceled
            ? 'canceled'
            : p.errorText;
      record.durationMs = elapsedMs(record, p.timestamp);
      persist(record);
      break;
    }
    default:
      return;
  }
  scheduleBroadcast();
}

chrome.debugger.onEvent.addListener(onCdpEvent);

chrome.debugger.onDetach.addListener((source) => {
  void ready.then(() => {
    if (source.tabId !== undefined && source.tabId === recTab()) void stopRec(false);
  });
  if (source.tabId === watchTabId) {
    watchTabId = null;
    watchScriptId = undefined;
    watched.clear();
    void saveSession();
    scheduleBroadcast();
  }
  if (source.tabId === tabId) {
    recording = false;
    tabId = null;
    void saveSession();
    scheduleBroadcast();
  }
});

// ---------------------------------------------------------------- messages from the side panel

// ---------------------------------------------------------------- panel closed → clear (D15)

/**
 * Every open panel (side panel or separate window) holds a port. When the last one closes —
 * however it was closed, incl. Chrome's own "Close side panel" — the recording stops and the
 * unsaved "Network" list is deleted. Saved APIs stay. A short grace period keeps the data when
 * the panel only moves (⧉ pop out / ⇥ dock / reload): the new panel connects within it.
 */
const CLOSE_GRACE_MS = 3000;
let openPanels = 0;
let clearTimer: ReturnType<typeof setTimeout> | undefined;

let closePending = false;

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PANEL_PORT) return;
  // A fresh open (not a move within the grace period): ⏹ of an earlier panel no longer counts,
  // even if that panel's close was never handled (service worker restarted meanwhile).
  if (openPanels === 0 && !closePending) {
    userStopped = false;
    void saveSession();
  }
  openPanels++;
  clearTimeout(clearTimer);
  closePending = false;
  port.onDisconnect.addListener(() => {
    openPanels = Math.max(0, openPanels - 1);
    if (openPanels > 0) return;
    clearTimeout(clearTimer);
    closePending = true;
    clearTimer = setTimeout(() => {
      closePending = false;
      if (openPanels === 0) void ready.then(closeAndClear);
    }, CLOSE_GRACE_MS);
  });
});

chrome.runtime.onMessage.addListener((msg: PanelMessage, _sender, sendResponse) => {
  const handle = async (): Promise<unknown> => {
    await ready;
    switch (msg.type) {
      case 'GET_STATE':
        return snapshot();
      case 'GET_DETAIL':
        return records.get(msg.id) ?? (await db.get(msg.id)) ?? null;
      case 'START':
        await start(msg.tabId);
        return snapshot();
      case 'AUTO_START': {
        // Not "records.size > 0": a list left over from a panel whose close was never handled
        // (service worker asleep, extension reloaded) blocked it before — only ⏹ by hand does.
        if (recording || userStopped) return snapshot();
        const url = (await describeTab(msg.tabId))?.url ?? '';
        if (/^https?:\/\//.test(url)) await start(msg.tabId);
        return snapshot();
      }
      case 'POP_OUT':
        await popOut();
        return null;
      case 'STOP':
        userStopped = true;
        await stop();
        return snapshot();
      case 'CLEAR_RECORDING':
        await closeAndClear();
        return null;
      case 'RESET_LIST':
        await resetList();
        return null;
      case 'START_WATCH':
        return startWatch(msg.tabId);
      case 'STOP_WATCH':
        await stopWatch();
        return null;
      case 'IS_LOCAL_TAB':
        return isLocalTab(msg.tabId);

      // ---- F-011 Postman tab
      case 'POSTMAN_ADD': {
        const record =
          msg.from === 'record'
            ? (records.get(msg.id) ?? (await db.get(msg.id)))
            : (await getSaved(msg.id))?.request;
        if (!record) return { ok: false };
        const request = toPostmanRequest(record);
        const item: PostmanItem = {
          id: crypto.randomUUID(),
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
          scheduleBroadcast();
        }
        return null;
      }
      case 'POSTMAN_RESET': {
        const item = postman.get(msg.id);
        if (!item) return null;
        const tok = effectiveToken(item);
        item.edited = tok ? applyToken(item.original, tok) : structuredClone(item.original);
        scheduleBroadcast();
        return item;
      }
      case 'POSTMAN_KEEP': {
        const item = postman.get(msg.id);
        if (!item) return { ok: false };
        item.edited = msg.request;
        item.original = structuredClone(msg.request);
        scheduleBroadcast();
        return { ok: true };
      }
      case 'POSTMAN_DELETE':
        postman.delete(msg.id);
        scheduleBroadcast();
        return null;
      case 'POSTMAN_TOKEN_FETCH': {
        const shared = holdsTab(msg.tabId);
        const found = await findToken(msg.tabId, shared, [...records.values()], target?.url);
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
        if (msg.groupId !== null && postmanGroups.has(msg.groupId)) item.groupId = msg.groupId;
        else delete item.groupId;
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
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_CASE_SETS': {
        const item = postman.get(msg.id);
        if (!item) return null;
        const sets = msg.sets.map((s) => {
          const set = { ...s };
          if (!set.caseId || !set.cases.some((c) => c.id === set.caseId)) delete set.caseId;
          return set;
        });
        if (sets.length) item.caseSets = sets;
        else delete item.caseSets;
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
        scheduleBroadcast();
        return null;
      }
      case 'POSTMAN_GROUP_RUN': {
        const group = postmanGroups.get(msg.id);
        if (!group) return { ok: false, error: 'not_found' };
        if (group.kind === 'module') return { ok: false, error: 'not_found' }; // R15: modules have no ▶
        if (postmanRuns.get(msg.id)?.running) return { ok: false, error: 'running' };
        if (![...postman.values()].some((i) => i.groupId === msg.id)) return { ok: false, error: 'empty' };
        void runGroup(msg.id, msg.tabId);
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
        // Reuse the recorder's / watcher's debugger session of this tab, if any.
        const shared = holdsTab(msg.tabId);
        // R13: a grouped item uses (and updates) its group's variables
        const group = item.groupId ? postmanGroups.get(item.groupId) : undefined;
        const { response, vars } = await sendInTab(msg.tabId, item, group?.vars ?? {}, shared);
        if (postman.get(msg.id) === item) item.last = response; // not deleted meanwhile
        if (group && postmanGroups.get(group.id) === group) {
          group.vars = vars;
          await saveGroups();
        }
        scheduleBroadcast();
        return response;
      }

      // ---- F-014 "Avto-doldurma" (the recorder's / watcher's debugger session is reused, if any)
      case 'FILL_LIST': {
        const page = await describeTab(msg.tabId);
        const origin = fill.originOf(page?.url);
        return { origin, title: page?.title, ...(origin ? await fill.listSets(origin) : { sets: [], folders: [] }) } satisfies FillPage;
      }
      case 'FILL_SAVE':
        await fill.saveSet(msg.set);
        return null;
      case 'FILL_DELETE':
        await fill.deleteSet(msg.id);
        return null;
      case 'FILL_MOVE':
        await fill.moveSet(msg.id, msg.folderId, msg.beforeId);
        return null;
      case 'FILL_FOLDER_SAVE':
        return fill.saveFolder(msg);
      case 'FILL_FOLDER_DELETE':
        await fill.deleteFolder(msg.id);
        return null;
      case 'FILL_FOLDER_MOVE':
        await fill.moveFolder(msg.id, msg.beforeId);
        return null;
      case 'FILL_PICK':
        return fill.pick(msg.tabId, holdsTab(msg.tabId), msg.texts);
      case 'FILL_PICK_DONE':
        await fill.finishPick();
        return null;
      case 'FILL_CAPTURE':
        return fill.capture(msg.tabId, holdsTab(msg.tabId));
      case 'FILL_RUN':
        return fill.fill(msg.tabId, holdsTab(msg.tabId), msg.fields, msg.startUrl);
      case 'FILL_REC_START':
        return startFillRec(msg.tabId, msg.name);
      case 'FILL_REC_STOP':
        return stopFillRec();
      case 'FILL_LOCATE':
        return fill.locate(msg.tabId, holdsTab(msg.tabId), msg.field);

      // ---- F-002 HAR export (masked, F-005)
      case 'EXPORT_HAR': {
        const list = [...records.values()].sort((a, b) => a.seq - b.seq);
        const har = buildHar(list, {
          creatorVersion: chrome.runtime.getManifest().version,
          page: target,
        });
        // File name host: the recorded tab, or the first request when the tab is unknown.
        const host = hostOf(target?.url ?? list[0]?.url ?? '') || 'api-lens';
        return { har, host };
      }

      // ---- F-003 saved APIs
      case 'SAVE_API': {
        const record = records.get(msg.requestId) ?? (await db.get(msg.requestId));
        if (!record) return { ok: false, error: 'not_found' };
        const result = await saveApi(record, msg.name, target);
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
