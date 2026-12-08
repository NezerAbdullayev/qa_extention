/**
 * F-011 R14 — share a Postman group with a colleague as a file (⬇ Export / ⬆ Import).
 *
 * The file holds the group's name and its APIs in order (requests + 🧩 scripts). Tokens never
 * go into it: the colleague would otherwise send requests with the exporter's session. On
 * import the colleague's own 🔑 token is applied.
 */
import type {
  PostmanFileItem,
  PostmanGroupFile,
  PostmanItem,
  PostmanRequest,
} from '../shared/types';

const FORMAT = 'api-lens-postman-group';

/** Header names that carry credentials — removed on export. */
const SECRET_HEADER = /authorization|token|auth|api[-_]?key|session|csrf|xsrf|secret|password/i;

function stripTokens(req: PostmanRequest, tokenHeaders: Set<string>): PostmanRequest {
  return {
    ...req,
    headers: req.headers.filter(
      ([name]) => !SECRET_HEADER.test(name) && !tokenHeaders.has(name.trim().toLowerCase()),
    ),
  };
}

/**
 * The group as a file. `tokenHeaders`: header names of the 🔑 tokens in use (global + the
 * group's own) — removed even when their name does not look like a token.
 */
export function exportGroup(
  name: string,
  items: PostmanItem[],
  tokenHeaders: string[],
  app: string,
): PostmanGroupFile {
  const headers = new Set(tokenHeaders.map((h) => h.trim().toLowerCase()));
  return {
    format: FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    app,
    group: {
      name,
      items: items.map((i) => {
        const out: PostmanFileItem = {
          name: i.name,
          original: stripTokens(i.original, headers),
          edited: stripTokens(i.edited, headers),
        };
        if (i.preScript?.trim()) out.preScript = i.preScript;
        if (i.postScript?.trim()) out.postScript = i.postScript;
        return out;
      }),
    },
  };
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

/** Checks an imported file's JSON → the group's name and APIs, or null when it is not ours. */
export function parseGroupFile(data: unknown): { name: string; items: PostmanFileItem[] } | null {
  if (!isObj(data) || data.format !== FORMAT || data.version !== 1 || !isObj(data.group)) return null;
  const { name, items } = data.group;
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
    out.push(item);
  }
  return { name: name.trim(), items: out };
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
