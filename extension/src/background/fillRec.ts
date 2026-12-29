/**
 * F-014 D11 ⏺ — writes down what the user does on a tab (fields, choices, buttons) and keeps it
 * as a set when it ends. The page part is `record()` in public/fill-inject.js: it is put into
 * every page the tab loads, so a form whose steps have their own URLs is one recording.
 */
import { evaluate } from './postman';
import { originOf, saveSet } from './fill';
import { samePanel } from '../shared/fillFile';
import type { FillField, FillRec, FillSet } from '../shared/types';

export const REC_BINDING = '__apiLensFillEmit';
const SESSION_KEY = 'fillRec';

/** `multi`: one choice of a multi-select — never replaces the choice before it. */
type PageField = Omit<FillField, 'id'> & { multi?: boolean };

interface Rec {
  tabId: number;
  origin: string;
  startUrl: string;
  name: string;
  fields: FillField[];
  scriptId?: string;
}

let rec: Rec | null = null;
let changed: () => void = () => {};
/** The background passes its broadcast here (no import cycle). */
export function onRecChange(fn: () => void): void {
  changed = fn;
}

export const recTab = (): number | null => rec?.tabId ?? null;
export const recState = (): FillRec | null => rec && { tabId: rec.tabId, fields: rec.fields };

function persist(): Promise<void> {
  return chrome.storage.session.set({ [SESSION_KEY]: rec });
}

const same = (a: FillField, b: PageField) =>
  a.kind === b.kind &&
  a.url === b.url &&
  samePanel(a, b) &&
  (a.label !== '' && b.label !== '' ? a.label === b.label && a.nth === b.nth : !!a.css && a.css === b.css);

function add(list: PageField[]): void {
  if (!rec || list.length === 0) return;
  for (const { multi, ...f } of list) {
    // typed again before the next button → the value is updated, not added twice
    let i = -1;
    if (f.kind !== 'click' && !multi) {
      for (let k = rec.fields.length - 1; k >= 0 && rec.fields[k].kind !== 'click'; k--) {
        if (same(rec.fields[k], f)) {
          i = k;
          break;
        }
      }
    }
    if (i >= 0) rec.fields[i] = { ...f, id: rec.fields[i].id };
    else rec.fields.push({ ...f, id: crypto.randomUUID() });
  }
  void persist();
  changed();
}

export function onRecMessage(payload: string): void {
  try {
    add([JSON.parse(payload) as PageField]);
  } catch {
    // not ours
  }
}

async function script(): Promise<string> {
  const src = await (await fetch(chrome.runtime.getURL('fill-inject.js'))).text();
  // iframes are out of scope (D-notes)
  return `if (window === window.top) {\n${src}\n;window.__apiLensFill.record();\n}`;
}

/** `d` is attached already. Throws when the page cannot be recorded. */
export async function startRec(tabId: number, pageUrl: string, name: string): Promise<void> {
  const origin = originOf(pageUrl);
  if (!origin) throw new Error('unsupported page');
  const d = { tabId };
  const source = await script();
  await chrome.debugger.sendCommand(d, 'Runtime.enable');
  await chrome.debugger.sendCommand(d, 'Runtime.addBinding', { name: REC_BINDING });
  await chrome.debugger.sendCommand(d, 'Page.enable');
  const res = (await chrome.debugger.sendCommand(d, 'Page.addScriptToEvaluateOnNewDocument', { source })) as {
    identifier: string;
  };
  const u = new URL(pageUrl);
  rec = { tabId, origin, startUrl: u.pathname + u.search + u.hash, name, fields: [], scriptId: res.identifier };
  try {
    await evaluate(d, source);
  } catch (err) {
    await cleanPage(d, res.identifier);
    rec = null;
    throw err;
  }
  await persist();
  changed();
}

async function cleanPage(d: chrome.debugger.Debuggee, scriptId?: string): Promise<void> {
  if (scriptId)
    await chrome.debugger
      .sendCommand(d, 'Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId })
      .catch(() => {});
  await chrome.debugger.sendCommand(d, 'Runtime.removeBinding', { name: REC_BINDING }).catch(() => {});
}

/**
 * Ends the recording and keeps it as a set (null = nothing was done). `attached` = false: the
 * debugger session is gone (tab closed, "Cancel" on the bar) — what came so far is kept.
 */
export async function stopRec(attached = true): Promise<FillSet | null> {
  if (!rec) return null;
  const d = { tabId: rec.tabId };
  if (attached) {
    // the value still being typed has not been sent yet
    const rest = await evaluate<PageField[]>(d, 'window.__apiLensFill ? window.__apiLensFill.stopRecord() : []').catch(
      () => [],
    );
    add(rest ?? []);
    await cleanPage(d, rec?.scriptId);
  }
  const done = rec;
  if (!done) return null; // ended twice at once
  rec = null;
  await chrome.storage.session.remove(SESSION_KEY);
  let set: FillSet | null = null;
  if (done.fields.length > 0) {
    set = {
      id: crypto.randomUUID(),
      name: done.name,
      origin: done.origin,
      startUrl: done.startUrl,
      fields: done.fields,
      updated: Date.now(),
    };
    await saveSet(set);
  }
  changed();
  return set;
}

/** After a service-worker restart: go on if the tab is still attached, else keep what there is. */
export async function restoreRec(): Promise<void> {
  const saved = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] as Rec | undefined;
  if (!saved) return;
  rec = saved;
  try {
    await chrome.debugger.sendCommand({ tabId: saved.tabId }, 'Runtime.enable');
  } catch {
    await stopRec(false);
  }
}
