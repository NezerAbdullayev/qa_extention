/**
 * F-011 "Postman" tab — send an edited request again.
 *
 * The request is sent from INSIDE the page of the active tab (R1): CDP `Runtime.evaluate`
 * runs a `fetch` there, like typing it into the DevTools console. So the page's cookies /
 * session go along, the Origin is the app's own (CORS behaves as for the app itself), no
 * extra permission is needed and the request also shows up in "Qeyd" while recording.
 */
import { requestName } from '../shared/requestName';
import type { PostmanItem, PostmanRequest, PostmanResponse, PostmanVars, RequestRecord } from '../shared/types';

/** Same limit as recorded response bodies (NFR-03). */
const BODY_LIMIT = 5 * 1024 * 1024;

/** Headers the browser sets itself / does not allow fetch() to set — hidden in the form. */
const FORBIDDEN = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'via',
]);

function allowedHeader(name: string): boolean {
  const n = name.toLowerCase();
  return !n.startsWith(':') && !n.startsWith('sec-') && !n.startsWith('proxy-') && !FORBIDDEN.has(n);
}

/** Recorded / saved request → editable form values. */
export function toPostmanRequest(r: RequestRecord): PostmanRequest {
  return {
    method: r.method,
    url: r.url,
    // CDP joins repeated headers with "\n" — fetch needs a single line.
    headers: Object.entries(r.requestHeaders)
      .filter(([name]) => allowedHeader(name))
      .map(([name, value]) => [name, value.replace(/\n/g, ', ')]),
    body: r.postData ?? '',
  };
}

export function postmanName(r: PostmanRequest): string {
  return requestName(r.url);
}

/**
 * The code that runs in the page (R1, R13): pre script → `{{name}}` → fetch → post script.
 * Request data and variables travel as JSON, never spliced into code. The scripts ARE code —
 * the user's own, run like DevTools console input (page CSP does not apply), so they are
 * spliced in, each inside its own async function (`await` works, `return` ends it).
 */
function stepExpression(item: PostmanItem, vars: PostmanVars): string {
  const pre = item.preScript?.trim() ?? '';
  const post = item.postScript?.trim() ?? '';
  // R16: the selected case's values — {{key}} (before vars) and `data` in the scripts
  const kase = item.cases?.find((c) => c.id === item.caseId);
  const data = Object.fromEntries((kase?.values ?? []).filter(([k]) => k.trim() !== '').map(([k, v]) => [k.trim(), v]));
  const args = { req: item.edited, vars, data, limit: BODY_LIMIT, hasPost: post !== '' };
  return `(async (a) => {
  const logs = [];
  const fmt = (v) => { if (typeof v === 'string') return v; try { return JSON.stringify(v); } catch { return String(v); } };
  const log = (...x) => { logs.push(x.map(fmt).join(' ')); };
  const STOP = {};
  let stopMsg = 'stop()';
  const stop = (m) => { if (m !== undefined) stopMsg = String(m); throw STOP; };
  const vars = a.vars;
  const data = a.data;
  const req = { method: a.req.method, url: a.req.url, headers: Object.fromEntries(a.req.headers), body: a.req.body };
  const out = (o) => { let v = {}; try { v = JSON.parse(JSON.stringify(vars)); } catch {} return { ...o, vars: v, logs }; };
  const scriptError = (phase, e) => ({ phase, stop: e === STOP, message: e === STOP ? stopMsg : String((e && e.stack) || e) });
  try {
    await (async (vars, req, log, stop, data) => {
${pre}
    })(vars, req, log, stop, data);
  } catch (e) {
    return out({ scriptError: scriptError('pre', e), ms: 0 });
  }
  const pick = (k) => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : k.split('.').reduce((o, p) => (o == null ? undefined : o[p]), vars));
  const sub = (s) => String(s).replace(/\\{\\{\\s*([\\w$.-]+)\\s*\\}\\}/g, (m, k) => {
    const v = pick(k);
    return v === undefined ? m : typeof v === 'string' ? v : JSON.stringify(v);
  });
  const method = String(req.method || 'GET').toUpperCase();
  const url = sub(req.url);
  const headers = Object.entries(req.headers || {})
    .filter(([k]) => String(k).trim() !== '')
    .map(([k, v]) => [sub(k), sub(v)]);
  const raw = req.body == null ? '' : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  const body = method === 'GET' || method === 'HEAD' || raw === '' ? undefined : sub(raw);
  const t0 = performance.now();
  let r;
  try {
    const res = await fetch(url, { method, headers, body, credentials: 'include' });
    let text = await res.text();
    if (text.length > a.limit) text = text.slice(0, a.limit);
    const h = {};
    res.headers.forEach((v, k) => { h[k] = v; });
    r = { status: res.status, statusText: res.statusText, headers: h, body: text, ms: Math.round(performance.now() - t0), sentUrl: url };
  } catch (e) {
    return out({ error: String((e && e.message) || e), ms: Math.round(performance.now() - t0), sentUrl: url });
  }
  if (a.hasPost) {
    let json;
    try { json = JSON.parse(r.body); } catch {}
    const res = { status: r.status, statusText: r.statusText, headers: r.headers, body: r.body, json, ms: r.ms, ok: r.status >= 200 && r.status < 300 };
    try {
      await (async (vars, req, res, log, stop, data) => {
${post}
      })(vars, req, res, log, stop, data);
    } catch (e) {
      return out({ ...r, scriptError: scriptError('post', e) });
    }
  }
  return out(r);
})(${JSON.stringify(args)})`;
}

/** R13: one step's result — the response and the variables after its scripts. */
export interface StepResult {
  response: PostmanResponse;
  vars: PostmanVars;
}

/** R13: did this step fail (→ a ▶ run stops)? 4xx / 5xx counts only without a post script. */
export function stepFailed(item: PostmanItem, res: PostmanResponse): boolean {
  if (res.error !== undefined || res.scriptError) return true;
  return !item.postScript?.trim() && (res.status ?? 0) >= 400;
}

/** Runs one item (scripts + fetch) on an attached debuggee. */
export async function runStep(
  debuggee: chrome.debugger.Debuggee,
  item: PostmanItem,
  vars: PostmanVars,
): Promise<StepResult> {
  const at = Date.now();
  try {
    const value = await evaluate<(Partial<Omit<PostmanResponse, 'at'>> & { vars?: PostmanVars }) | undefined>(
      debuggee,
      stepExpression(item, vars),
    );
    const { vars: next, ...rest } = value ?? {};
    return { response: { ms: 0, ...rest, at }, vars: next ?? vars };
  } catch (err) {
    // e.g. a SyntaxError in a script — the whole expression did not run
    return { response: { error: errText(err), ms: 0, at }, vars };
  }
}

/** Runs one item in the tab (`shared`: see withDebugger). */
export async function sendInTab(
  tabId: number,
  item: PostmanItem,
  vars: PostmanVars,
  shared: boolean,
): Promise<StepResult> {
  const run = await withDebugger(tabId, shared, (debuggee) => runStep(debuggee, item, vars));
  if (!run.ok) return { response: { error: run.error, ms: 0, at: Date.now() }, vars };
  return run.value;
}

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Runs `fn` with a debugger session of the tab. `shared` = the recorder / watcher already
 * holds it; otherwise attach just for `fn` and detach right after.
 */
export async function withDebugger<T>(
  tabId: number,
  shared: boolean,
  fn: (debuggee: chrome.debugger.Debuggee) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: string; attach?: boolean }> {
  const debuggee = { tabId };
  try {
    if (!shared) await chrome.debugger.attach(debuggee, '1.3');
  } catch (err) {
    return { ok: false, error: errText(err), attach: true };
  }
  try {
    return { ok: true, value: await fn(debuggee) };
  } catch (err) {
    return { ok: false, error: errText(err) };
  } finally {
    if (!shared) await chrome.debugger.detach(debuggee).catch(() => {});
  }
}

/** `Runtime.evaluate` (awaits promises) → its JSON value; a page exception is thrown. */
export async function evaluate<T>(debuggee: chrome.debugger.Debuggee, expression: string): Promise<T> {
  const res = (await chrome.debugger.sendCommand(debuggee, 'Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })) as {
    result?: { value?: T };
    exceptionDetails?: { text: string; exception?: { description?: string } };
  };
  if (res.exceptionDetails) {
    const d = res.exceptionDetails;
    throw new Error(d.exception?.description ?? d.text);
  }
  return res.result?.value as T;
}
