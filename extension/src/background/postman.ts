/**
 * F-011 "Postman" tab — send an edited request again.
 *
 * The request is sent from INSIDE the page of the active tab (R1): CDP `Runtime.evaluate`
 * runs a `fetch` there, like typing it into the DevTools console. So the page's cookies /
 * session go along, the Origin is the app's own (CORS behaves as for the app itself), no
 * extra permission is needed and the request also shows up in "Qeyd" while recording.
 */
import { requestName } from '../shared/requestName';
import type { PostmanRequest, PostmanResponse, RequestRecord } from '../shared/types';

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

/** The code that runs in the page. Arguments travel as JSON, never spliced into code. */
function fetchExpression(req: PostmanRequest): string {
  const method = req.method.toUpperCase();
  const args = {
    url: req.url,
    method,
    headers: req.headers.filter(([name]) => name.trim() !== ''),
    body: method === 'GET' || method === 'HEAD' || req.body === '' ? undefined : req.body,
    limit: BODY_LIMIT,
  };
  return `(async (a) => {
  const t0 = performance.now();
  try {
    const res = await fetch(a.url, { method: a.method, headers: a.headers, body: a.body, credentials: 'include' });
    let body = await res.text();
    if (body.length > a.limit) body = body.slice(0, a.limit);
    const headers = {};
    res.headers.forEach((v, k) => { headers[k] = v; });
    return { status: res.status, statusText: res.statusText, headers, body, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { error: String((e && e.message) || e), ms: Math.round(performance.now() - t0) };
  }
})(${JSON.stringify(args)})`;
}

/** Runs the request in the tab (`shared`: see withDebugger). */
export async function sendInTab(
  tabId: number,
  req: PostmanRequest,
  shared: boolean,
): Promise<PostmanResponse> {
  const at = Date.now();
  const run = await withDebugger(tabId, shared, (debuggee) =>
    evaluate<Partial<Omit<PostmanResponse, 'at'>> | undefined>(debuggee, fetchExpression(req)),
  );
  if (!run.ok) return { error: run.error, ms: 0, at };
  return { ms: 0, ...run.value, at };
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
