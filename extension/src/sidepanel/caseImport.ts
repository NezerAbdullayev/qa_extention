import type { PostmanCase } from '../shared/types';

/** R16 📋: how the elements of a pasted JSON array become cases. */
export interface ArrayImportOptions {
  /** Field of an object element that gives the case name (e.g. "name"). */
  nameField: string;
  /** Field of an object element that gives the value (e.g. "id"). */
  valueField: string;
  /** The key the value is stored under — used as {{key}}. */
  key: string;
}

export type ArrayImportResult =
  | { ok: true; cases: PostmanCase[]; skipped: number }
  | { ok: false; error: 'json' | 'not_array' | 'empty' | 'key' };

const text = (v: unknown): string | undefined =>
  typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined;

/**
 * JSON array → cases, one per element: objects give name = `nameField`, value = `valueField`;
 * plain strings / numbers are both. Elements without a usable value are skipped, and so are
 * names already in `existing` (case-insensitive) or repeated in the array.
 */
export function casesFromArray(
  input: string,
  opts: ArrayImportOptions,
  existing: string[],
  newId: () => string = () => crypto.randomUUID(),
): ArrayImportResult {
  const key = opts.key.trim();
  if (key === '') return { ok: false, error: 'key' };
  let data: unknown;
  try {
    data = JSON.parse(input);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (!Array.isArray(data)) return { ok: false, error: 'not_array' };

  const taken = new Set(existing.map((n) => n.trim().toLowerCase()));
  const cases: PostmanCase[] = [];
  let skipped = 0;
  for (const el of data) {
    let value: string | undefined;
    let name: string | undefined;
    if (typeof el === 'object' && el !== null && !Array.isArray(el)) {
      const obj = el as Record<string, unknown>;
      value = text(obj[opts.valueField.trim()]);
      name = text(obj[opts.nameField.trim()]) ?? value;
    } else {
      value = text(el);
      name = value;
    }
    const clean = name?.trim();
    if (value === undefined || !clean || taken.has(clean.toLowerCase())) {
      skipped++;
      continue;
    }
    taken.add(clean.toLowerCase());
    cases.push({ id: newId(), name: clean, values: [[key, value]] });
  }
  if (cases.length === 0 && skipped === 0) return { ok: false, error: 'empty' };
  return { ok: true, cases, skipped };
}
