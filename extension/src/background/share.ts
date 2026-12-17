/**
 * F-011 R14 — share a Postman group with a colleague as a file (⬇ Export / ⬆ Import).
 *
 * The file holds the group's name and its APIs in order (requests + 🧩 scripts). Tokens and
 * passwords never go into it (headers are dropped, values in the URL / body / cases become
 * `***`): the colleague would otherwise send requests with the exporter's session. On import
 * the colleague's own 🔑 token is applied. Scripts are code — only JWTs are removed there.
 */
import type {
  PostmanCase,
  PostmanCaseSet,
  PostmanFileItem,
  PostmanGroupFile,
  PostmanItem,
  PostmanRequest,
} from '../shared/types';
import { redactBody, redactJwt, redactUrl, redactValue } from './redact';

const FORMAT = 'api-lens-postman-group';

/** Header names that carry credentials — removed on export. */
const SECRET_HEADER = /authorization|cookie|token|auth|api[-_]?key|session|csrf|xsrf|secret|password/i;

function stripTokens(req: PostmanRequest, tokenHeaders: Set<string>): PostmanRequest {
  return {
    ...req,
    url: redactUrl(req.url),
    headers: req.headers
      .filter(([name]) => !SECRET_HEADER.test(name) && !tokenHeaders.has(name.trim().toLowerCase()))
      .map(([name, value]) => [name, redactJwt(value)]),
    body: redactBody(req.body),
  };
}

const stripCases = (cases: PostmanCase[]): PostmanCase[] =>
  cases.map((c) => ({ ...c, values: c.values.map(([k, v]) => [k, redactValue(k, v)]) }));

/**
 * The group as a file. `tokenHeaders`: header names of the 🔑 tokens in use (global + the
 * group's own) — removed even when their name does not look like a token.
 */
export function exportGroup(
  name: string,
  items: PostmanItem[],
  tokenHeaders: string[],
  app: string,
  /** R15: a module's groups (with their APIs). */
  groups?: { name: string; items: PostmanItem[] }[],
): PostmanGroupFile {
  const headers = new Set(tokenHeaders.map((h) => h.trim().toLowerCase()));
  const toFile = (list: PostmanItem[]) =>
    list.map((i) => {
      const out: PostmanFileItem = {
        name: redactUrl(i.name), // has the query string: `login?token=…`
        original: stripTokens(i.original, headers),
        edited: stripTokens(i.edited, headers),
      };
      if (i.preScript?.trim()) out.preScript = redactJwt(i.preScript);
      if (i.postScript?.trim()) out.postScript = redactJwt(i.postScript);
      if (i.cases?.length) {
        out.cases = stripCases(i.cases);
        if (i.caseId) out.caseId = i.caseId;
      }
      if (i.caseSets?.length) out.caseSets = i.caseSets.map((s) => ({ ...s, cases: stripCases(s.cases) }));
      return out;
    });
  const group: PostmanGroupFile['group'] = { name, items: toFile(items) };
  if (groups) {
    group.kind = 'module';
    group.groups = groups.map((g) => ({ name: g.name, items: toFile(g.items) }));
  }
  return { format: FORMAT, version: 1, exportedAt: new Date().toISOString(), app, group };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): v is string => typeof v === 'string';

function toRequest(v: unknown): PostmanRequest | null {
  if (!isObj(v) || !str(v.method) || !str(v.url) || !Array.isArray(v.headers)) return null;
  const headers: [string, string][] = [];
  for (const h of v.headers) {
    if (!Array.isArray(h) || !str(h[0]) || !str(h[1])) return null;
    headers.push([h[0], h[1]]);
  }
  return { method: v.method, url: v.url, headers, body: str(v.body) ? v.body : '' };
}

export interface ParsedGroup {
  name: string;
  items: PostmanFileItem[];
  /** R15: set for a module file. */
  groups?: { name: string; items: PostmanFileItem[] }[];
}

/** Checks an imported file's JSON → the group (or module) with its APIs, or null when not ours. */
export function parseGroupFile(data: unknown): ParsedGroup | null {
  if (!isObj(data) || data.format !== FORMAT || data.version !== 1 || !isObj(data.group)) return null;
  const one = parseOne(data.group);
  if (!one) return null;
  if (data.group.kind !== 'module') return one;
  if (!Array.isArray(data.group.groups)) return null;
  const groups: { name: string; items: PostmanFileItem[] }[] = [];
  for (const g of data.group.groups) {
    const parsed = parseOne(g);
    if (!parsed) return null;
    groups.push(parsed);
  }
  return { ...one, groups };
}

function parseOne(g: unknown): { name: string; items: PostmanFileItem[] } | null {
  if (!isObj(g)) return null;
  const { name, items } = g;
  if (!str(name) || name.trim() === '' || !Array.isArray(items)) return null;
  const out: PostmanFileItem[] = [];
  for (const i of items) {
    if (!isObj(i) || !str(i.name)) return null;
    const original = toRequest(i.original);
    const edited = toRequest(i.edited) ?? original;
    if (!original || !edited) return null;
    const item: PostmanFileItem = { name: i.name, original, edited };
    if (str(i.preScript) && i.preScript.trim()) item.preScript = i.preScript;
    if (str(i.postScript) && i.postScript.trim()) item.postScript = i.postScript;
    const cases = toCases(i.cases);
    if (cases?.length) {
      item.cases = cases;
      if (str(i.caseId) && cases.some((c) => c.id === i.caseId)) item.caseId = i.caseId;
    }
    // R17: extra case groups — a broken one is dropped, not the file
    if (Array.isArray(i.caseSets)) {
      const sets: PostmanCaseSet[] = [];
      for (const s of i.caseSets) {
        if (!isObj(s) || !str(s.id) || !str(s.name)) continue;
        const list = toCases(s.cases) ?? [];
        const set: PostmanCaseSet = { id: s.id, name: s.name, cases: list };
        if (str(s.caseId) && list.some((c) => c.id === s.caseId)) set.caseId = s.caseId;
        sets.push(set);
      }
      if (sets.length) item.caseSets = sets;
    }
    out.push(item);
  }
  return { name: name.trim(), items: out };
}

/** R16: cases of an imported API — invalid ones are dropped, not the whole file. */
function toCases(v: unknown): PostmanCase[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: PostmanCase[] = [];
  for (const c of v) {
    if (!isObj(c) || !str(c.id) || !str(c.name) || !Array.isArray(c.values)) continue;
    const values = c.values.filter(
      (p): p is [string, string] => Array.isArray(p) && str(p[0]) && str(p[1]),
    );
    out.push({ id: c.id, name: c.name, values: values.map(([k, val]) => [k, val]) });
  }
  return out;
}

/** "Ad" → "Ad (2)", "Ad (3)" … until it is free (case-insensitive). */
export function freeName(name: string, taken: string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const next = `${name} (${n})`;
    if (!used.has(next.toLowerCase())) return next;
  }
}
