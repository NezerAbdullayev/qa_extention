/** HTTP headers as delivered by CDP: name → value (multi-values joined by "\n"). */
export type Headers = Record<string, string>;

/** One captured XHR / Fetch request, as shown in the side panel list (F-008). Light — no bodies. */
export interface RequestRow {
  /** `<tabId>:<CDP requestId>` (F-012). */
  id: string;
  /** Revision — increases on every change, so an open detail box knows to refetch. */
  rev: number;
  /** Capture order (stable sort key, survives service-worker restarts). */
  seq: number;
  url: string;
  method: string;
  /** CDP resource type: only 'XHR' | 'Fetch' are recorded (Session #2, Q11). */
  type: 'XHR' | 'Fetch';
  /** HTTP status; undefined while pending. */
  status?: number;
  /** Failure reason (net::ERR_*, CORS, canceled) when the request failed. */
  failed?: string;
  /** CDP monotonic timestamp (seconds) when the request started. */
  startedAt: number;
  /** Total duration in ms; undefined until loadingFinished / loadingFailed. */
  durationMs?: number;
}

/** Full request data shown in the expanded box (F-008) and stored in IndexedDB (F-001). */
export interface RequestRecord extends RequestRow {
  requestHeaders: Headers;
  responseHeaders: Headers;
  mimeType?: string;
  /** Raw request body (POST/PUT/PATCH…); undefined when the request has none. */
  postData?: string;
  /** Response body as text; undefined until loaded or when unavailable. */
  responseBody?: string;
  /** True when the body was binary and kept as base64. */
  responseBase64?: boolean;
  /** True when the body exceeded the size limit (NFR-03) and was cut. */
  responseTruncated?: boolean;
  /** Epoch seconds when the request started (HAR startedDateTime, F-002). */
  wallTime?: number;
  /** HTTP status text and protocol (`h2`, `http/1.1`) — for HAR. */
  statusText?: string;
  protocol?: string;
  /** Why the body could not be read (e.g. redirect, evicted from cache). */
  responseError?: string;
}

export interface RecorderState {
  recording: boolean;
  requests: RequestRow[];
  error?: string;
  /** The page the recording was started on. */
  target?: { title: string; url: string };
  /** F-012: the page open in the panel's tab now — window title, "State" tab on / off. */
  page?: { title: string; url: string };
  /** F-010: values of everything with a `data-watch` prop in the page, sorted by name. */
  watched: WatchItem[];
  /** F-010: the watcher is on (turned on / off only by the "State" tab's button). */
  watchActive: boolean;
  /** F-011: requests sent to the "Postman" tab (memory only). */
  postman: PostmanRow[];
  /** F-011 R10: token taken with 🔑 (kept in IndexedDB, never cleared automatically). */
  postmanToken: PostmanToken | null;
  /** F-011 R11: groups of the "Postman" tab, in creation order (kept in IndexedDB). */
  postmanGroups: PostmanGroup[];
  /** R13: ▶ runs of groups (memory only), by group id. */
  postmanRuns: Record<string, PostmanRun>;
}

/** R14: one API of a shared group file — no ids, tokens, vars or responses. */
export interface PostmanFileItem {
  name: string;
  original: PostmanRequest;
  edited: PostmanRequest;
  preScript?: string;
  postScript?: string;
  cases?: PostmanCase[];
  caseId?: string;
  caseSets?: PostmanCaseSet[];
}

/** R14 ⬇: a group as a file, to send to a colleague (⬆ Import). */
export interface PostmanGroupFile {
  format: 'api-lens-postman-group';
  version: 1;
  /** ISO time. */
  exportedAt: string;
  /** API Lens version that wrote it. */
  app: string;
  group: {
    name: string;
    items: PostmanFileItem[];
    /** R15: a module — its groups (with their APIs) come along. */
    kind?: 'module';
    groups?: { name: string; items: PostmanFileItem[] }[];
  };
}

export type PostmanImportResult = { ok: true; name: string; count: number } | { ok: false; error: 'invalid' };

/** R13: script variables — set by scripts, used as {{name}}. JSON values. */
export type PostmanVars = Record<string, unknown>;

/** R13: one step of a ▶ group run. */
export interface PostmanRunStep {
  id: string;
  name: string;
  state: 'pending' | 'running' | 'ok' | 'fail' | 'skipped';
  status?: number;
  ms?: number;
  error?: string;
}

/** R13: a ▶ group run (sequential) — progress and result. */
export interface PostmanRun {
  running: boolean;
  steps: PostmanRunStep[];
  /** Why it stopped early (error / stop() / ■). */
  stopped?: string;
  at: number;
}

/** F-011 R11: a group in the "Postman" tab. Items point to it with `groupId`. */
export interface PostmanGroup {
  id: string;
  name: string;
  /** R12: own token — its items use it instead of the global 🔑 token. */
  token?: HeaderToken;
  /** R13: variables of the group's scripts (kept with the group). */
  vars?: PostmanVars;
  /** R15: 'module' = a container of groups and APIs (no ▶); none = a normal group. */
  kind?: 'module';
  /** R15: the module a group is in (groups only — a module is never inside one). */
  parentId?: string;
}

/** F-011 R11: create (no id) or edit a group — rename + move ungrouped items into it. */
export type PostmanGroupResult = { ok: true } | { ok: false; error: 'empty' | 'duplicate' | 'not_found' };

/** A token header to set on requests: `header: value`. */
export interface HeaderToken {
  header: string;
  value: string;
}

/** F-011 R10: token found by 🔑 — applied as `header: value` to every Postman request. */
export interface PostmanToken {
  /** Header name, e.g. "Authorization". */
  header: string;
  /** Full header value, e.g. "Bearer eyJ…". */
  value: string;
  source: 'request' | 'localStorage' | 'sessionStorage' | 'indexedDB' | 'cookie';
  /** Where exactly: header name, storage key path, cookie name… */
  key: string;
  /** Page the token was taken from. */
  origin: string;
  /** Epoch ms. */
  at: number;
  /** JWT `exp`, epoch ms. */
  expiresAt?: number;
}

export type PostmanTokenResult =
  | { ok: true; token: PostmanToken; applied: number }
  | { ok: false; error: 'not_found' | 'expired' | 'attach'; detail?: string };

/** F-011: an editable request in the "Postman" tab. Header values are single-line. */
export interface PostmanRequest {
  method: string;
  url: string;
  headers: [string, string][];
  body: string;
}

/** F-011: result of the last Send (fetch run inside the page). */
export interface PostmanResponse {
  status?: number;
  statusText?: string;
  headers?: Record<string, string>;
  body?: string;
  /** Network / CORS / script error — no HTTP response. */
  error?: string;
  /** R13: log(...) lines of the scripts. */
  logs?: string[];
  /** R13: the pre / post script failed or called stop(). */
  scriptError?: { phase: 'pre' | 'post'; message: string; stop?: boolean };
  /** R13: the URL actually sent ({{name}} replaced). */
  sentUrl?: string;
  ms: number;
  /** Epoch ms. */
  at: number;
}

/** F-011: one item of the "Postman" tab — memory only, gone on panel close (R5). */
export interface PostmanItem {
  id: string;
  name: string;
  /** As recorded, or as last kept with 💾 in the form (R18) — ↺ goes back to this (R3). */
  original: PostmanRequest;
  edited: PostmanRequest;
  last?: PostmanResponse;
  /** R11: group it belongs to; none = "Qrupsuz". */
  groupId?: string;
  /** F-012: ungrouped items only — the tab whose panel it was added in. */
  tabId?: number;
  /** R13: scripts run before the request / after the response. */
  preScript?: string;
  postScript?: string;
  /** R16: variants of this API — the selected one fills {{key}}. */
  cases?: PostmanCase[];
  /** R16: selected case (none = no case). */
  caseId?: string;
  /** R17: more case groups, each with its own dropdown (e.g. one per body value). */
  caseSets?: PostmanCaseSet[];
}

/** R17: a named list of cases with its own selection; the first list stays in `cases`. */
export interface PostmanCaseSet {
  id: string;
  name: string;
  cases: PostmanCase[];
  caseId?: string;
}

/** R16: one variant of an API — name + key → value (used as {{key}}, `data.key` in scripts). */
export interface PostmanCase {
  id: string;
  name: string;
  values: [string, string][];
}

/** F-011: light list row of the "Postman" tab. */
export interface PostmanRow {
  id: string;
  name: string;
  method: string;
  url: string;
  status?: number;
  failed?: boolean;
  groupId?: string;
  /** R13: has a pre or post script. */
  scripted?: boolean;
  /** R16: name of the selected case. */
  caseName?: string;
  /** F-012: changes made in other tabs' panels — an open form reloads when it grows. */
  otherEdits: number;
}

/** F-010 State Watcher: one `data-watch` item of the page. */
export interface WatchItem {
  /** `data-watch` value (" #2", " #3" … appended when repeated). */
  name: string;
  /** 'watch' = registered from code with window.$watch('name', value). */
  kind: 'value' | 'form' | 'field' | 'element' | 'component' | 'component+form' | 'watch' | 'error';
  /** Component name (component kinds). */
  component?: string;
  value: unknown;
  /** `folder/File.tsx:12` when React provides it (dev builds). */
  source?: string;
  /** Epoch ms of the last change. */
  ts: number;
}

/** A request saved with 💾 (F-003). Stored in IndexedDB → `savedApis`; never auto-deleted. */
export interface SavedApi {
  /** Own unique id (UUID) — independent of the CDP requestId. */
  id: string;
  /** Unique (case-insensitive) user name, or a random 6-digit number. */
  name: string;
  /** Epoch ms. */
  savedAt: number;
  /** Page the request was recorded on. */
  source?: { title: string; url: string };
  /** Full copy of the captured request at save time. */
  request: RequestRecord;
}

/** Light list item for the "Saxlanmışlar" tab. */
export interface SavedApiSummary {
  id: string;
  name: string;
  savedAt: number;
  url: string;
  method: string;
  status?: number;
  failed?: string;
}

export function toSummary(s: SavedApi): SavedApiSummary {
  const { url, method, status, failed } = s.request;
  return { id: s.id, name: s.name, savedAt: s.savedAt, url, method, status, failed };
}

export type SaveResult =
  { ok: true; saved: SavedApiSummary } | { ok: false; error: 'duplicate' | 'not_found' };

/** Messages: panel → background. Sent with the panel's tab id — see PanelRequest. */
export type PanelMessage =
  | { type: 'GET_STATE' }
  | { type: 'GET_DETAIL'; id: string }
  | { type: 'START' }
  /**
   * Panel opened → start recording by default, but only if nothing is going on (not
   * recording, empty list — so a pop out / dock or a stopped recording is left alone) and
   * the tab is a web page (http / https).
   */
  | { type: 'AUTO_START' }
  | { type: 'STOP' }
  /** Open the panel in a separate window (or focus it if already open). */
  | { type: 'POP_OUT' }
  /** ✕: stop recording and delete the unsaved "Network" list (saved APIs stay). */
  | { type: 'CLEAR_RECORDING' }
  /** 🚫 Təmizlə: empty the "Network" list only; recording state and saved APIs untouched. */
  | { type: 'RESET_LIST' }
  // ---- F-010 watcher ("State" tab) — only its own button turns it on / off
  | { type: 'START_WATCH' }
  | { type: 'STOP_WATCH' }
  // ---- F-011 Postman tab — only its own button enables / disables it
  /** ✈ in "Network" (request id) or "Saxlanmışlar" (saved API id). */
  | { type: 'POSTMAN_ADD'; from: 'record' | 'saved'; id: string }
  | { type: 'POSTMAN_GET'; id: string }
  | { type: 'POSTMAN_UPDATE'; id: string; request: PostmanRequest }
  | { type: 'POSTMAN_RESET'; id: string }
  /** R18 💾: the form as it is now becomes what ↺ goes back to. */
  | { type: 'POSTMAN_KEEP'; id: string; request: PostmanRequest }
  | { type: 'POSTMAN_DELETE'; id: string }
  /** Send from inside the page of this tab (fetch with the page's cookies, R1). */
  | { type: 'POSTMAN_SEND'; id: string }
  /** R10 🔑: find the token of this tab, keep it and apply it to every Postman request. */
  | { type: 'POSTMAN_TOKEN_FETCH' }
  /** R11: create a group (no `id`) or rename one; `itemIds` (ungrouped items) move into it. */
  | {
      type: 'POSTMAN_GROUP_SAVE';
      id?: string;
      name: string;
      itemIds: string[];
      /** R15: create a module (new only). */
      kind?: 'module';
      /** R15: groups — the module to be in (null = none, undefined = keep). */
      parentId?: string | null;
    }
  /** R11: delete a group together with its items (the panel asks first). */
  | { type: 'POSTMAN_GROUP_DELETE'; id: string }
  /** R11 drag: move a group in front of `beforeId` (null = to the end). */
  | { type: 'POSTMAN_GROUP_MOVE'; id: string; beforeId: string | null; parentId?: string | null }
  /** R11 drag: put an item into a group (null = "Qrupsuz"). */
  | { type: 'POSTMAN_ITEM_GROUP'; id: string; groupId: string | null; beforeId?: string | null }
  /** R12: set (or with null remove) a group's own token. */
  | { type: 'POSTMAN_GROUP_TOKEN'; id: string; token: HeaderToken | null }
  /** R16: save an item's cases and the selected one. */
  | { type: 'POSTMAN_CASES'; id: string; cases: PostmanCase[]; caseId: string | null }
  /** R17: save an item's extra case groups (the whole list). */
  | { type: 'POSTMAN_CASE_SETS'; id: string; sets: PostmanCaseSet[] }
  /** R13: save an item's scripts. */
  | { type: 'POSTMAN_SCRIPTS'; id: string; pre: string; post: string }
  /** R13 ▶: send the group's items in order, in this tab. */
  | { type: 'POSTMAN_GROUP_RUN'; id: string }
  /** R13 ■: stop the group's run after the current step. */
  | { type: 'POSTMAN_GROUP_STOP'; id: string }
  /** R14 ⬇: the group as a file (tokens removed). */
  | { type: 'POSTMAN_GROUP_EXPORT'; id: string }
  /** R14 ⬆: create a group from a file's parsed JSON. */
  | { type: 'POSTMAN_GROUP_IMPORT'; data: unknown }
  /** R13: forget the group's variables (and its last run). */
  | { type: 'POSTMAN_VARS_CLEAR'; id: string }
  /** F-002: HAR of the last recording. */
  | { type: 'EXPORT_HAR' }
  // ---- F-003 saved APIs
  | { type: 'SAVE_API'; requestId: string; name: string }
  | { type: 'LIST_SAVED' }
  | { type: 'GET_SAVED'; id: string }
  | { type: 'RENAME_SAVED'; id: string; name: string }
  | { type: 'DELETE_SAVED'; id: string }
  | { type: 'DELETE_ALL_SAVED' };

/** F-012: what is really sent — the message + the tab the panel belongs to. */
export type PanelRequest = PanelMessage & { tabId: number };

/** 'side' = Chrome's side panel, 'window' = separate window (⧉). */
export type PanelMode = 'side' | 'window';

/** The panel page of a tab. */
export function panelPath(tabId: number, mode: PanelMode): string {
  return `sidepanel.html?tab=${tabId}&mode=${mode}`;
}

/** Port the panel keeps open while it exists; disconnect = panel closed (D15). */
const PANEL_PORT = 'api-lens-panel';

/** `fresh`: first connection of this page (false = reconnect after a service worker restart). */
export function panelPortName(tabId: number, mode: PanelMode, fresh: boolean): string {
  return [PANEL_PORT, tabId, mode, fresh ? 'fresh' : 'again'].join('|');
}

export function parsePanelPort(
  name: string,
): { tabId: number; mode: PanelMode; fresh: boolean } | null {
  const [prefix, tab, mode, state] = name.split('|');
  const tabId = Number(tab);
  if (prefix !== PANEL_PORT || !Number.isInteger(tabId)) return null;
  return { tabId, mode: mode === 'window' ? 'window' : 'side', fresh: state === 'fresh' };
}

/** Messages: background → panels (broadcast; STATE is for the panel of `tabId` only) */
export type BackgroundMessage =
  | { type: 'STATE'; tabId: number; state: RecorderState }
  | { type: 'SAVED_CHANGED' };

export function toRow(r: RequestRecord): RequestRow {
  const { id, rev, seq, url, method, type, status, failed, startedAt, durationMs } = r;
  return { id, rev, seq, url, method, type, status, failed, startedAt, durationMs };
}

/** Panel toast colour: none = neutral (grey), success = green, error = red. */
export type ToastKind = 'success' | 'error';
