/**
 * F-014 D10: "Avto-doldurma" sets as a file (⬇ Export / ⬆ Import) — to give a colleague the same test data.
 * Passwords and other secrets are left empty in the file (like the Postman export, 2.12.2).
 */
import type { FillField, FillKind, FillSet } from './types';

export const FILL_FILE_FORMAT = 'api-lens-fill';
const FILE_VERSION = 1;

const KINDS: FillKind[] = ['text', 'date', 'select', 'combo', 'checkbox', 'radio', 'click'];
/** Labels whose value must not leave the browser. */
const SECRET_LABEL = /parol|şifr|password|passwd|secret|token|pin\b|cvv|cvc/i;

type FileField = Omit<FillField, 'id'>;
interface FileSet {
  name: string;
  /** Where it was made — informative only; an import goes to the site that is open now. */
  origin: string;
  startUrl?: string;
  /** D15: name of the folder it was in. */
  folder?: string;
  fields: FileField[];
}
interface FillFile {
  format: typeof FILL_FILE_FORMAT;
  version: number;
  exported: string;
  sets: FileSet[];
}

export const isSecretField = (f: Pick<FillField, 'secret' | 'label'>) => !!f.secret || SECRET_LABEL.test(f.label);

/** D14: both are in the same dropdown panel, or both in none. */
export const samePanel = (a: Pick<FillField, 'open'>, b: Pick<FillField, 'open'>) =>
  a.open?.label === b.open?.label && a.open?.nth === b.open?.nth;

export function exportFillSets(sets: FillSet[], folder?: string): string {
  const file: FillFile = {
    format: FILL_FILE_FORMAT,
    version: FILE_VERSION,
    exported: new Date().toISOString(),
    sets: sets.map((s) => ({
      name: s.name,
      origin: s.origin,
      ...(s.startUrl ? { startUrl: s.startUrl } : {}),
      ...(folder ? { folder } : {}),
      fields: s.fields.map(({ id: _id, ...f }) => (isSecretField(f) ? { ...f, value: '', ...(f.search ? { search: '' } : {}) } : f)),
    })),
  };
  return JSON.stringify(file, null, 2);
}

interface ImportedSet {
  name: string;
  startUrl?: string;
  folder?: string;
  fields: FillField[];
}

export type FillImport =
  | { ok: true; sets: ImportedSet[] }
  | { ok: false; error: 'json' | 'format' | 'empty' };

const str = (v: unknown): v is string => typeof v === 'string';
/** A path of the open site only — a file must not send ▶ to another site ("//host"). */
const isPath = (v: unknown): v is string => str(v) && /^\/(?![/\\])/.test(v);

function readOpen(v: unknown): FillField['open'] {
  const o = v as Partial<NonNullable<FillField['open']>> | null | undefined;
  if (!o || !str(o.label)) return undefined;
  const nth = Number.isInteger(o.nth) && (o.nth as number) >= 0 ? (o.nth as number) : 0;
  return { label: o.label.slice(0, 200), nth, ...(str(o.css) ? { css: o.css } : {}) };
}

/** Reads a file; bad fields are dropped (not the whole file), new ids are given. */
export function parseFillFile(text: string): FillImport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'json' };
  }
  const file = data as Partial<FillFile> | null;
  if (!file || file.format !== FILL_FILE_FORMAT || !Array.isArray(file.sets)) return { ok: false, error: 'format' };
  const sets: ImportedSet[] = [];
  for (const raw of file.sets as unknown[]) {
    const s = raw as Partial<FileSet> | null;
    if (!s || !Array.isArray(s.fields)) continue;
    const fields: FillField[] = [];
    for (const rf of s.fields as unknown[]) {
      const f = rf as Partial<FileField> | null;
      if (!f || !str(f.label) || !str(f.value) || !KINDS.includes(f.kind as FillKind)) continue;
      const open = readOpen(f.open);
      fields.push({
        id: crypto.randomUUID(),
        label: f.label.slice(0, 200),
        nth: Number.isInteger(f.nth) && (f.nth as number) >= 0 ? (f.nth as number) : 0,
        kind: f.kind as FillKind,
        value: f.value,
        ...(str(f.name) ? { name: f.name } : {}),
        ...(str(f.elId) ? { elId: f.elId } : {}),
        ...(str(f.placeholder) ? { placeholder: f.placeholder } : {}),
        ...(str(f.css) ? { css: f.css } : {}),
        ...(f.secret === true ? { secret: true } : {}),
        ...(str(f.search) ? { search: f.search } : {}),
        ...(isPath(f.url) ? { url: f.url } : {}),
        ...(str(f.tag) && /^[a-z][a-z0-9-]*$/i.test(f.tag) ? { tag: f.tag } : {}),
        ...(open ? { open } : {}),
      });
    }
    sets.push({ name: str(s.name) && s.name.trim() ? s.name.trim().slice(0, 100) : 'Import', ...(isPath(s.startUrl) ? { startUrl: s.startUrl } : {}), ...(str(s.folder) && s.folder.trim() ? { folder: s.folder.trim().slice(0, 80) } : {}), fields });
  }
  return sets.length ? { ok: true, sets } : { ok: false, error: 'empty' };
}

/** "Ad" → "Ad (2)" while the name is taken. */
export function freeSetName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} (${n})`)) return `${name} (${n})`;
}
