/**
 * F-011 R10 🔑 "Token" — find the auth token the app of the active tab uses, so every
 * Postman request can be sent with it.
 *
 * Looked up everywhere a web app keeps it:
 *  1. recorded requests — the header the app really sent (Authorization, X-Access-Token…)
 *  2. localStorage / sessionStorage — raw JWT, or a field named token / jwt / auth / access
 *     inside JSON (also nested, stringified JSON like redux-persist)
 *  3. IndexedDB (e.g. Firebase) — same rule, first 50 records of each store
 *  4. cookies, HttpOnly too (CDP Network.getCookies)
 * Refresh tokens and expired JWTs are never taken.
 */
import type { HeaderToken, PostmanRequest, PostmanToken, RequestRecord } from '../shared/types';
import { evaluate, withDebugger } from './postman';

/** Request headers that carry a token (lower case). */
const AUTH_HEADERS = ['authorization', 'x-access-token', 'x-auth-token', 'x-token', 'token'];
const JWT = /^[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*$/;
const NAME = /token|jwt|auth|access|bearer/i;
const OPAQUE = /^[A-Za-z0-9._~+/=-]{16,}$/;
/** A token that expires within this time is treated as expired. */
const EXP_MARGIN_MS = 10_000;
/** Most recent recorded requests checked. */
const RECORDS_LIMIT = 300;

interface Found {
  source: PostmanToken['source'];
  key: string;
  /** Token without scheme. */
  value: string;
  jwt: boolean;
}

/**
 * Runs in the page: scans storages, IndexedDB and document.cookie. Self-contained — no
 * outside variables; IndexedDB part is capped at 4 s so a blocked database cannot hang it.
 */
const PAGE_SCAN = `(async () => {
  const JWT = ${JWT};
  const NAME = ${NAME};
  const OPAQUE = ${OPAQUE};
  const out = [];
  const seen = new Set();
  const add = (source, key, value, jwt) => {
    if (out.length < 300 && !seen.has(value)) { seen.add(value); out.push({ source, key, value, jwt }); }
  };
  const visit = (v, source, path, depth) => {
    if (depth > 8 || out.length >= 300) return;
    if (typeof v === 'string') {
      const s = v.trim().replace(/^(bearer|jwt)\\s+/i, '');
      if (JWT.test(s)) return add(source, path, s, true);
      if ((s[0] === '{' || s[0] === '[') && s.length < 2e6) {
        try { return visit(JSON.parse(s), source, path, depth + 1); } catch (e) {}
      }
      const last = String(path).split('.').pop();
      if (NAME.test(last) && OPAQUE.test(s)) add(source, path, s, false);
      return;
    }
    if (v && typeof v === 'object') {
      for (const k of Object.keys(v).slice(0, 200)) visit(v[k], source, path ? path + '.' + k : k, depth + 1);
    }
  };
  for (const source of ['localStorage', 'sessionStorage']) {
    try {
      const st = window[source];
      for (let i = 0; i < st.length; i++) { const k = st.key(i); visit(st.getItem(k), source, k, 0); }
    } catch (e) {}
  }
  try {
    for (const c of document.cookie.split(';')) {
      const i = c.indexOf('=');
      if (i < 0) continue;
      let v = c.slice(i + 1).trim();
      try { v = decodeURIComponent(v); } catch (e) {}
      visit(v, 'cookie', c.slice(0, i).trim(), 0);
    }
  } catch (e) {}
  const scanIdb = async () => {
    if (!indexedDB.databases) return;
    for (const info of (await indexedDB.databases()).slice(0, 20)) {
      if (!info.name) continue;
      const db = await new Promise((res) => {
        try {
          const r = indexedDB.open(info.name);
          r.onsuccess = () => res(r.result);
          r.onerror = () => res(null);
          r.onblocked = () => res(null);
          r.onupgradeneeded = () => r.transaction.abort();
        } catch (e) { res(null); }
      });
      if (!db) continue;
      try {
        for (const store of Array.from(db.objectStoreNames).slice(0, 20)) {
          const rows = await new Promise((res) => {
            try {
              const r = db.transaction(store, 'readonly').objectStore(store).getAll(null, 50);
              r.onsuccess = () => res(r.result || []);
              r.onerror = () => res([]);
            } catch (e) { res([]); }
          });
          for (const row of rows) visit(row, 'indexedDB', info.name + '/' + store, 0);
        }
      } finally { db.close(); }
    }
  };
  try { await Promise.race([scanIdb(), new Promise((r) => setTimeout(r, 4000))]); } catch (e) {}
  return { origin: location.origin, found: out };
})()`;

/** JWT `exp` → epoch ms (undefined: not a JWT / no exp). */
function jwtExpiry(token: string): number | undefined {
  if (!JWT.test(token)) return undefined;
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4))) as {
      exp?: unknown;
    };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/** Token of a header value: "Bearer abc" → "abc". */
const stripScheme = (value: string) => value.trim().replace(/^(bearer|jwt|token)\s+/i, '');

interface Candidate {
  token: Omit<PostmanToken, 'origin' | 'at'>;
  score: number;
}

function fromRecords(records: RequestRecord[], sameSite: boolean): Candidate[] {
  const out: Candidate[] = [];
  const newest = [...records].sort((a, b) => b.startedAt - a.startedAt).slice(0, RECORDS_LIMIT);
  newest.forEach((r, i) => {
    for (const [name, value] of Object.entries(r.requestHeaders)) {
      if (!AUTH_HEADERS.includes(name.toLowerCase()) || value.trim() === '') continue;
      const header = name.toLowerCase() === 'authorization' ? 'Authorization' : name;
      out.push({
        token: {
          header,
          value: value.split('\n')[0].trim(),
          source: 'request',
          key: header,
          expiresAt: jwtExpiry(stripScheme(value.split('\n')[0])),
        },
        // What the app really sends wins; the newest first. From another site: last resort.
        score: (sameSite ? 1000 : -1000) - i,
      });
    }
  });
  return out;
}

function fromStorage(found: Found[], headerName: string): Candidate[] {
  return found.map((f) => {
    let score = 0;
    if (/access/i.test(f.key)) score += 50;
    if (f.jwt) score += 20;
    if (f.source !== 'cookie') score += 5;
    if (/id_?token/i.test(f.key)) score -= 30; // OIDC id token — not meant for APIs
    return {
      token: {
        header: headerName,
        value: headerName === 'Authorization' ? `Bearer ${f.value}` : f.value,
        source: f.source,
        key: f.key,
        expiresAt: f.jwt ? jwtExpiry(f.value) : undefined,
      },
      score,
    };
  });
}

/** HttpOnly cookies are not visible to the page — read them through CDP. */
async function cdpCookies(debuggee: chrome.debugger.Debuggee): Promise<Found[]> {
  try {
    const { cookies } = (await chrome.debugger.sendCommand(debuggee, 'Network.getCookies')) as {
      cookies: { name: string; value: string }[];
    };
    const out: Found[] = [];
    for (const c of cookies) {
      let value = c.value;
      try {
        value = decodeURIComponent(value);
      } catch {
        // keep as is
      }
      value = stripScheme(value);
      if (JWT.test(value)) out.push({ source: 'cookie', key: c.name, value, jwt: true });
      else if (NAME.test(c.name) && OPAQUE.test(value))
        out.push({ source: 'cookie', key: c.name, value, jwt: false });
    }
    return out;
  } catch {
    return [];
  }
}

export type FindTokenResult =
  | { ok: true; token: PostmanToken }
  | { ok: false; error: 'not_found' | 'expired' | 'attach'; detail?: string };

/**
 * Finds the best token for the active tab. `recordedUrl` = page of the last recording
 * (its requests win only if it is the same site); `shared`: see withDebugger.
 */
export async function findToken(
  tabId: number,
  shared: boolean,
  records: RequestRecord[],
  recordedUrl: string | undefined,
): Promise<FindTokenResult> {
  const scan = await withDebugger(tabId, shared, async (debuggee) => {
    const page = await evaluate<{ origin: string; found: Found[] }>(debuggee, PAGE_SCAN);
    return { origin: page.origin, found: [...page.found, ...(await cdpCookies(debuggee))] };
  });
  if (!scan.ok && scan.attach) return { ok: false, error: 'attach', detail: scan.error };
  const origin = scan.ok ? scan.value.origin : '';
  const found = scan.ok ? scan.value.found : [];

  let sameSite = false;
  try {
    sameSite = recordedUrl !== undefined && new URL(recordedUrl).origin === origin;
  } catch {
    // no / bad URL
  }
  const fromReq = fromRecords(records, sameSite);
  // Storage tokens go in the header the app itself uses (if seen), else Authorization.
  const headerName = fromReq.find((c) => c.score > 0)?.token.header ?? 'Authorization';
  const all = [...fromReq, ...fromStorage(found, headerName)].filter(
    (c) => !/refresh/i.test(c.token.key),
  );
  if (all.length === 0) return { ok: false, error: 'not_found', detail: scan.ok ? undefined : scan.error };

  const now = Date.now();
  const valid = all.filter((c) => c.token.expiresAt === undefined || c.token.expiresAt > now + EXP_MARGIN_MS);
  if (valid.length === 0) return { ok: false, error: 'expired' };

  valid.sort(
    (a, b) => b.score - a.score || (b.token.expiresAt ?? 0) - (a.token.expiresAt ?? 0),
  );
  return { ok: true, token: { ...valid[0].token, origin, at: now } };
}

/** Sets the token header on a request: replaces it (any case) or adds it. */
export function applyToken(req: PostmanRequest, token: HeaderToken): PostmanRequest {
  const name = token.header.toLowerCase();
  let done = false;
  const headers: [string, string][] = [];
  for (const [n, v] of req.headers) {
    if (n.toLowerCase() !== name) headers.push([n, v]);
    else if (!done) {
      headers.push([n, token.value]);
      done = true;
    }
  }
  if (!done) headers.push([token.header, token.value]);
  return { ...req, headers };
}
