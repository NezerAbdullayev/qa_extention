import type { PostmanCase, PostmanItem } from './types';

/**
 * F-011 R16 / R17: the cases picked for an API — one from the first ("Case") list and one from
 * each extra case group (`caseSets`), in that order. Each group usually fills a different body
 * value, e.g. one for `applicationType`, one for `region`.
 */
export function selectedCases(item: Pick<PostmanItem, 'cases' | 'caseId' | 'caseSets'>): PostmanCase[] {
  const out: PostmanCase[] = [];
  const main = item.cases?.find((c) => c.id === item.caseId);
  if (main) out.push(main);
  for (const set of item.caseSets ?? []) {
    const c = set.cases.find((x) => x.id === set.caseId);
    if (c) out.push(c);
  }
  return out;
}

/** Values of all picked cases as `{{key}}` / `data.key`; a later group wins on the same key. */
export function caseData(item: Pick<PostmanItem, 'cases' | 'caseId' | 'caseSets'>): Record<string, string> {
  const data: Record<string, string> = {};
  for (const c of selectedCases(item))
    for (const [k, v] of c.values) if (k.trim() !== '') data[k.trim()] = v;
  return data;
}

/** "Qeydiyyat · Bakı" — the picked cases' names, for the list row and ▶ steps. */
export function caseLabel(item: Pick<PostmanItem, 'cases' | 'caseId' | 'caseSets'>): string | undefined {
  const names = selectedCases(item).map((c) => c.name);
  return names.length ? names.join(' · ') : undefined;
}
