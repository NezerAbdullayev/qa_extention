/**
 * F-014 "Avto-doldurma" tab — pick form fields, keep them as sets per site, fill them again.
 * The page part is public/fill-inject.js, run with Runtime.evaluate (like Postman / Watch).
 */
import { settingsDb } from './db';
import { evaluate, withDebugger } from './postman';
import { fillStart } from '../shared/fillUrl';
import { resolveFillValue } from '../shared/fillValues';
import type { FillField, FillResult, FillSet } from '../shared/types';

const SETS_KEY = 'fillSets';

let source: Promise<string> | undefined;
function inject(call: string): Promise<string> {
  source ??= fetch(chrome.runtime.getURL('fill-inject.js')).then((r) => r.text());
  return source.then((src) => `${src}\n;window.__apiLensFill.${call}`);
}

/** The page part returns fields without our ids. */
type PageField = Omit<FillField, 'id'>;
const withIds = (list: PageField[] | undefined): FillField[] =>
  (list ?? []).map((f) => ({ ...f, id: crypto.randomUUID() }));

/** Site of a URL — sets are kept per origin (D5). */
export function originOf(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? '');
    return /^https?:$/.test(u.protocol) || u.protocol === 'file:' ? u.origin : null;
  } catch {
    return null;
  }
}

async function allSets(): Promise<FillSet[]> {
  return (await settingsDb.get<FillSet[]>(SETS_KEY).catch(() => undefined)) ?? [];
}

export async function listSets(origin: string): Promise<FillSet[]> {
  return (await allSets()).filter((s) => s.origin === origin);
}

export async function saveSet(set: FillSet): Promise<void> {
  const sets = await allSets();
  const i = sets.findIndex((s) => s.id === set.id);
  const next = { ...set, updated: Date.now() };
  if (i >= 0) sets[i] = next;
  else sets.push(next);
  await settingsDb.put(SETS_KEY, sets);
}

export async function deleteSet(id: string): Promise<void> {
  await settingsDb.put(SETS_KEY, (await allSets()).filter((s) => s.id !== id));
}

type Run<T> = { ok: true; value: T } | { ok: false; error: string; attach?: boolean };

/** While 🎯 is on, the debugger session stays open — "finish" needs it. */
let picking: chrome.debugger.Debuggee | null = null;

export async function pick(
  tabId: number,
  shared: boolean,
  texts: { bar: string; noLabel: string },
): Promise<Run<FillField[]>> {
  if (picking) await finishPick();
  const run = await withDebugger(tabId, shared, async (d) => {
    picking = d;
    try {
      return withIds(await evaluate<PageField[]>(d, await inject(`pick(${JSON.stringify(texts)})`)));
    } finally {
      if (picking === d) picking = null;
    }
  });
  return run;
}

export async function finishPick(): Promise<void> {
  const d = picking;
  if (!d) return;
  await evaluate(d, 'window.__apiLensFill && window.__apiLensFill.finish()').catch(() => {});
}

export function capture(tabId: number, shared: boolean): Promise<Run<FillField[]>> {
  return withDebugger(tabId, shared, async (d) =>
    withIds(await evaluate<PageField[]>(d, await inject('capture()'))),
  );
}

export async function fill(
  tabId: number,
  shared: boolean,
  fields: FillField[],
  startUrl?: string,
): Promise<Run<{ results: FillResult[]; ms: number }>> {
  // `nav`: the next field was recorded on another URL → this button has to open it (D11)
  const page = fields.map(({ id: _id, ...f }, i) => {
    const next = fields[i + 1]?.url;
    const nav = f.kind === 'click' && !!f.url && !!next && next !== f.url;
    // `keep`: a suggestion of this text field is clicked next → the field must stay focused (D12)
    const keep = f.kind === 'text' && !!f.url && !!fields[i + 1]?.tag;
    const search = f.search ? resolveFillValue(f.search) : undefined;
    return { ...f, value: resolveFillValue(f.value), search, nav, keep };
  });
  // Each click step runs on its own: if it loads a new page, the code of the old one is gone —
  // the fields before it are already reported and the rest runs in the new page.
  const parts: (typeof page)[] = [];
  for (const f of page) {
    const last = parts.at(-1);
    if (f.kind === 'click' || !last || last[0].kind === 'click') parts.push([f]);
    else last.push(f);
  }
  const t0 = Date.now();
  return withDebugger(tabId, shared, async (d) => {
    const results: FillResult[] = [];
    let afterStep = false;
    if (startUrl) {
      const at = await evaluate<{ origin: string; path: string }>(
        d,
        '({ origin: location.origin, path: location.pathname + location.search + location.hash })',
      );
      // D13: the step of the recording, but of the application that is open now
      const start = fillStart(startUrl, at.path);
      if (start === 'need_ids') throw new Error(start);
      if (start !== 'stay') {
        await chrome.debugger.sendCommand(d, 'Page.navigate', { url: at.origin + start.go });
        await pageLoaded(d);
      }
      afterStep = true; // the first field may still be appearing
    }
    for (const part of parts) {
      try {
        const res = await evaluate<FillResult[]>(d, await inject(`fill(${JSON.stringify(part)}, ${afterStep})`));
        results.push(...(res ?? []));
        if (res?.at(-1)?.status === 'no_nav') break; // the next page never came — nothing to fill
      } catch (err) {
        // the step loaded another page (context destroyed) → wait for it, go on there
        if (part[0].kind !== 'click' || !/context|navigat|destroyed/i.test(String(err))) throw err;
        results.push({ status: 'ok' });
        await pageLoaded(d);
      }
      afterStep = part[0].kind === 'click';
    }
    return { results, ms: Date.now() - t0 };
  });
}

/** After a step that loaded a new page: wait (≤ 10 s) until it is ready. */
async function pageLoaded(d: chrome.debugger.Debuggee): Promise<void> {
  const end = Date.now() + 10_000;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 300));
    const state = await evaluate<string>(d, 'document.readyState').catch(() => '');
    if (state === 'complete') return;
  }
}

export function locate(tabId: number, shared: boolean, field: FillField): Promise<Run<boolean>> {
  const { id: _id, ...f } = field;
  return withDebugger(tabId, shared, async (d) =>
    Boolean(await evaluate<boolean>(d, await inject(`locate(${JSON.stringify(f)})`))),
  );
}
