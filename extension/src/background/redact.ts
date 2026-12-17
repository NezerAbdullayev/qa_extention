/**
 * F-011 R14 — removes passwords and tokens from the text parts of an exported group (URL, body,
 * case values). Works on the text itself instead of JSON.parse → stringify: a body with
 * `{{name}}` without quotes is not valid JSON, and the formatting / big numbers stay as they are.
 * `{{name}}` values are kept — they are not secrets and the request needs them.
 */
import { MASK } from '../shared/mask';

const SECRET_KEY =
  /password|passwd|passphrase|(?:^|[a-z_-])pwd|secret(?!ar)|token$|jwt$|api[-_]?key$|access[-_]?key$|private[-_]?key$|authorization$|credentials?$|session[-_]?id$/i;
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;

export const isSecretKey = (key: string): boolean => SECRET_KEY.test(key.trim());

/** Any JWT in the text, whatever the field is called. */
export const redactJwt = (text: string): string => text.replace(JWT, MASK);

/** Nothing to hide: empty, or only `{{name}}` (also "Bearer {{name}}"). */
const isHarmless = (value: string) =>
  value.replace(/\{\{[^{}]*\}\}/g, '').replace(/^\s*(bearer|basic|jwt|token)\b/i, '').trim() === '';

/** Value of a field called `key`. */
export function redactValue(key: string, value: string): string {
  return isSecretKey(key) && !isHarmless(value) ? MASK : redactJwt(value);
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return s;
  }
}

/** `a=1&token=x` → `a=1&token=***`. */
function redactPairs(text: string): string {
  return text.replace(/([^=&#?]+)=([^&#]*)/g, (all, key: string, value: string) =>
    isSecretKey(decode(key)) && !isHarmless(decode(value)) ? `${key}=${MASK}` : all,
  );
}

/** Query string, #fragment and `user:password@` of a URL (also of a name like `login?token=x`). */
export function redactUrl(url: string): string {
  const at = url.search(/[?#]/);
  const base = at === -1 ? url : url.slice(0, at);
  const rest = at === -1 ? '' : url.slice(at);
  return redactJwt(
    base.replace(/^([a-z][a-z\d+.-]*:\/\/[^/:@]*):[^/@]*@/i, `$1:${MASK}@`) + redactPairs(rest),
  );
}

const JSON_PART = /\{\{[^{}]*\}\}|"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g;

/** JSON text: the value of a secret key is masked; an object / array there — every value in it. */
function redactJson(text: string): string {
  let depth = 0;
  /** Depth of the secret object / array we are in; null = not in one. */
  let secretDepth: number | null = null;
  let lastString = '';
  /** Key whose value comes next. */
  let key: string | null = null;
  return text.replace(JSON_PART, (part: string, offset: number) => {
    if (part === '{' || part === '[') {
      depth++;
      if (secretDepth === null && key !== null && isSecretKey(key)) secretDepth = depth;
      key = null;
      return part;
    }
    if (part === '}' || part === ']') {
      if (secretDepth === depth) secretDepth = null;
      depth--;
      key = null;
      return part;
    }
    if (part === ':') {
      key = lastString;
      return part;
    }
    if (part === ',') {
      key = null;
      return part;
    }
    const quoted = part.startsWith('"');
    let value = part;
    if (quoted) {
      try {
        value = JSON.parse(part) as string;
      } catch {
        value = part.slice(1, -1);
      }
      // a string followed by ":" is a key, not a value
      if (key === null && /^\s*:/.test(text.slice(offset + part.length, offset + part.length + 50))) {
        lastString = value;
        return part;
      }
    }
    const secret = secretDepth !== null || (key !== null && isSecretKey(key));
    if (secret) return isHarmless(value) || /^(null|true|false)$/.test(part) ? part : `"${MASK}"`;
    if (!quoted) return part;
    // JSON inside a string
    const next = /^\s*[{[]/.test(value) ? redactJson(value) : redactJwt(value);
    return next === value ? part : JSON.stringify(next);
  });
}

/** multipart/form-data: the part called `password` etc. */
function redactMultipart(text: string): string {
  return text.replace(
    /(name="([^"]*)"[^\r\n]*(?:\r?\n[^\r\n]+)*\r?\n\r?\n)([\s\S]*?)(?=\r?\n--)/g,
    (_all, head: string, key: string, value: string) => head + redactValue(key, value),
  );
}

/** Request body: JSON (also with `{{name}}`), multipart or form; other text — only JWTs. */
export function redactBody(body: string): string {
  if (/^\s*[{[]/.test(body)) return redactJwt(redactJson(body));
  if (/^--\S+\r?\n/.test(body)) return redactJwt(redactMultipart(body));
  if (/^[^=&\s]+=/.test(body)) return redactJwt(redactPairs(body));
  return redactJwt(body);
}
