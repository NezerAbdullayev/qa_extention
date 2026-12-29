/** HTTP headers as delivered by CDP: name → value (multi-values joined by "\n"). */
export type Headers = Record<string, string>;

/** One captured XHR / Fetch request, as shown in the side panel list (F-008). Light — no bodies. */
export interface RequestRow {
  /** CDP requestId */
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
  tabId: number | null;
  requests: RequestRow[];
  error?: string;
  /** The tab being recorded — shown in the panel (important in separate-window mode). */
  target?: { title: string; url: string };
  /** F-010: values of everything with a `data-watch` prop in the page, sorted by name. */
  watched: WatchItem[];
  /** F-010: the watcher is on (turned on / off only by the "State" tab's button). */
  watchActive: boolean;
  /** F-014 D11: ⏺ is on (null = off). */
  fillRec: FillRec | null;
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
  | { ok: false; error: 'not_found' | 'expired' | 'no_tab' | 'attach'; detail?: string };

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

/** F-014 "Avto-doldurma": how a field is filled. */
/** 'click' = a step: press this button (e.g. «Növbəti»), then wait until the page settles. */
export type FillKind = 'text' | 'date' | 'select' | 'combo' | 'checkbox' | 'radio' | 'click';

/** F-014 D3: one form field of a set — found again by label (+ position), name, id, placeholder, CSS path. */
export interface FillField {
  id: string;
  label: string;
  /** Position among the fields with the same label. */
  nth: number;
  name?: string;
  elId?: string;
  placeholder?: string;
  css?: string;
  kind: FillKind;
  /** checkbox / radio: 'true' | 'false'; click: ''; may contain generators (D6). */
  value: string;
  /** A password field — shown masked, left out of ⬇ Export, never written down by ⏺. */
  secret?: boolean;
  /** D11 ⏺: path of the page it was done on — steps with their own URLs are told apart. */
  url?: string;
  /** D12: combo — typed into its search box before `value` is chosen; may contain generators. */
  search?: string;
  /** D11 ⏺: a clicked element that is not a button / link (card, row …) — its tag name. */
  tag?: string;
  /** D14: the field is inside a dropdown panel — what has to be clicked to open it. */
  open?: { label: string; nth: number; css?: string };
}

/** F-014 D5: named list of fields of one site. */
export interface FillSet {
  id: string;
  name: string;
  origin: string;
  fields: FillField[];
  updated: number;
  /** D11 ⏺: path the recording began on — ▶ goes there first. */
  startUrl?: string;
  /** D15: the folder it is in; changed only by FILL_MOVE. */
  folderId?: string;
}

/** F-014 D15: a folder of sets, of one site. */
export interface FillFolder {
  id: string;
  name: string;
  origin: string;
}

export type FillFolderResult = { ok: true; id: string } | { ok: false; error: 'empty' | 'duplicate' | 'not_found' };

/** F-014 D11 ⏺: a recording going on (what has been done so far). */
export interface FillRec {
  tabId: number;
  fields: FillField[];
}

/** F-014 D7: what happened to one field. */
export interface FillResult {
  /** no_nav: the button did not open the next page (▶ stops there); no_secret: password not written. */
  status: 'ok' | 'missing' | 'disabled' | 'no_option' | 'no_nav' | 'no_secret' | 'error';
  detail?: string;
  /** no_option: the options the list showed (first 8) — empty = the list stayed empty. */
  seen?: string[];
}

/** F-014: what the "Avto-doldurma" tab knows about the active tab. */
export interface FillPage {
  origin: string | null;
  title?: string;
  sets: FillSet[];
  folders: FillFolder[];
}

/** F-014: answer of a page action — error 'attach' = could not attach to the tab. */
export type FillRun<T> = { ok: true; value: T } | { ok: false; error: string; attach?: boolean };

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

/** Messages: side panel → background */
export type PanelMessage =
  | { type: 'GET_STATE' }
  | { type: 'GET_DETAIL'; id: string }
  | { type: 'START'; tabId: number }
  /**
   * Panel opened → start recording by default, but only if nothing is going on (not
   * recording, empty list — so a pop out / dock or a stopped recording is left alone) and
   * the tab is a web page (http / https).
   */
  | { type: 'AUTO_START'; tabId: number }
  | { type: 'STOP' }
  /** Open the panel in a separate window (or focus it if already open). */
  | { type: 'POP_OUT' }
  /** ✕: stop recording and delete the unsaved "Network" list (saved APIs stay). */
  | { type: 'CLEAR_RECORDING' }
  /** 🚫 Təmizlə: empty the "Network" list only; recording state and saved APIs untouched. */
  | { type: 'RESET_LIST' }
  // ---- F-010 watcher ("State" tab) — only its own button turns it on / off
  | { type: 'START_WATCH'; tabId: number }
  | { type: 'STOP_WATCH' }
  /** Is this tab a local page (localhost …)? Decides whether the "State" tab is shown. */
  | { type: 'IS_LOCAL_TAB'; tabId: number }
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
  | { type: 'POSTMAN_SEND'; id: string; tabId: number }
  // ---- F-014 "Avto-doldurma"
  | { type: 'FILL_LIST'; tabId: number }
  | { type: 'FILL_SAVE'; set: FillSet }
  | { type: 'FILL_DELETE'; id: string }
  /** D15: to a folder (null = none), in front of `beforeId` (null = last). */
  | { type: 'FILL_MOVE'; id: string; folderId: string | null; beforeId: string | null }
  /** D15: create (no `id`) or rename; `setIds` move into it. */
  | { type: 'FILL_FOLDER_SAVE'; id?: string; origin: string; name: string; setIds: string[] }
  /** D15: with every set in it (the panel asks first). */
  | { type: 'FILL_FOLDER_DELETE'; id: string }
  | { type: 'FILL_FOLDER_MOVE'; id: string; beforeId: string | null }
  | { type: 'FILL_PICK'; tabId: number; texts: { bar: string; noLabel: string } }
  | { type: 'FILL_PICK_DONE' }
  | { type: 'FILL_CAPTURE'; tabId: number }
  | { type: 'FILL_RUN'; tabId: number; fields: FillField[]; startUrl?: string }
  /** D11 ⏺ / ⏹ — the stopped recording is kept as a set by the background. */
  | { type: 'FILL_REC_START'; tabId: number; name: string }
  | { type: 'FILL_REC_STOP' }
  | { type: 'FILL_LOCATE'; tabId: number; field: FillField }
  /** R10 🔑: find the token of this tab, keep it and apply it to every Postman request. */
  | { type: 'POSTMAN_TOKEN_FETCH'; tabId: number }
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
  | { type: 'POSTMAN_GROUP_RUN'; id: string; tabId: number }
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

/** Port the panel keeps open while it is visible; disconnect = panel closed (D15). */
export const PANEL_PORT = 'api-lens-panel';

/** Messages: background → side panel (broadcast) */
export type BackgroundMessage = { type: 'STATE'; state: RecorderState } | { type: 'SAVED_CHANGED' };

export function toRow(r: RequestRecord): RequestRow {
  const { id, rev, seq, url, method, type, status, failed, startedAt, durationMs } = r;
  return { id, rev, seq, url, method, type, status, failed, startedAt, durationMs };
}

/** Panel toast colour: none = neutral (grey), success = green, error = red. */
export type ToastKind = 'success' | 'error';
