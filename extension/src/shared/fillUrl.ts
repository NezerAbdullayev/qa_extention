/**
 * F-014 D13: where ▶ begins. A recorded URL holds the numbers of the application it was recorded
 * on (`?task-id=…&reg-number=…`, `/application/123/…`). The step comes from the recording, those
 * numbers always from the page that is open now — so ▶ never goes back to the old application.
 */
const STEP_KEY = /step|tab|page|stage|addim/i;
const ID_KEY = /(^|[-_.])(id|uuid|guid|no|number|nomre)$|[a-z](Id|No|Number|Uuid|Guid)$/;
const ID_VALUE = /\d{4,}|^[0-9a-f]{8}-[0-9a-f-]{27}$|^[0-9a-f]{16,}$/i;

const isIdSegment = (segments: string[], i: number) =>
  /^\d+$/.test(segments[i]) ? !STEP_KEY.test(segments[i - 1] ?? '') : ID_VALUE.test(segments[i]);

/** 'stay' — already there; 'need_ids' — the open page does not tell which application to use. */
export type FillStart = { go: string } | 'stay' | 'need_ids';

/** One "path?query". null = a number is missing on the open page. */
function merge(recorded: string, current: string): { url: string; same: boolean } | null {
  const [rPath, rQuery = ''] = recorded.split(/\?(.*)/s);
  const [cPath, cQuery = ''] = current.split(/\?(.*)/s);
  const r = rPath.split('/');
  const c = cPath.split('/');
  let prefix = true; // the paths are the same so far (numbers aside)
  for (let i = 0; i < r.length; i++) {
    const both = prefix && c[i] !== undefined;
    if (isIdSegment(r, i)) {
      if (r[i] === c[i]) continue;
      if (!both || !isIdSegment(c, i)) return null;
      r[i] = c[i];
    } else if (r[i] !== c[i]) prefix = false;
  }
  const rq = new URLSearchParams(rQuery);
  const cq = new URLSearchParams(cQuery);
  let same = r.join('/') === cPath;
  for (const [key, value] of [...rq]) {
    const now = cq.get(key);
    if (STEP_KEY.test(key)) {
      if (now !== value) same = false;
    } else if (now !== null) rq.set(key, now);
    else if (ID_KEY.test(key) || ID_VALUE.test(value)) return null;
    else same = false;
  }
  const query = rq.toString();
  return { url: r.join('/') + (query ? `?${query}` : ''), same };
}

/** Both are "path?query#hash". */
export function fillStart(recorded: string, current: string): FillStart {
  const [rMain, rHash = ''] = recorded.split(/#(.*)/s);
  const [cMain, cHash = ''] = current.split(/#(.*)/s);
  const main = merge(rMain, cMain);
  if (!main) return 'need_ids';
  // only a "#/route" is a page; other hashes are places on it
  if (!rHash.startsWith('/')) return main.same ? 'stay' : { go: main.url };
  const hash = merge(rHash, cHash);
  if (!hash) return 'need_ids';
  return main.same && hash.same ? 'stay' : { go: `${main.url}#${hash.url}` };
}
