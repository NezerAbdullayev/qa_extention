/**
 * F-014 D6: generators inside an "Avto-doldurma" value — worked out again on every fill.
 *   {{random.number:4}}  {{random.voen}}  {{random.text:6}}  {{random.pick:a|b}}
 *   {{today}}  {{today:+3}}  {{today:-1}}
 * Unknown {{…}} stays as written.
 */
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

function digits(n: number): string {
  let s = String(1 + Math.floor(Math.random() * 9)); // no leading 0
  while (s.length < n) s += Math.floor(Math.random() * 10);
  return s.slice(0, n);
}

function date(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

const clamp = (s: string | undefined, def: number) => Math.min(Math.max(Number(s) || def, 1), 64);

export function resolveFillValue(value: string): string {
  return value.replace(/\{\{\s*([\w.]+)(?::([^}]*))?\s*\}\}/g, (all, name: string, arg?: string) => {
    switch (name) {
      case 'random.number':
        return digits(clamp(arg, 4));
      case 'random.voen':
        return digits(10);
      case 'random.text': {
        let s = '';
        for (let i = clamp(arg, 6); i > 0; i--) s += LETTERS[Math.floor(Math.random() * LETTERS.length)];
        return s;
      }
      case 'random.pick': {
        const list = (arg ?? '').split('|').map((x) => x.trim()).filter(Boolean);
        return list.length ? list[Math.floor(Math.random() * list.length)] : all;
      }
      case 'today':
        return date(Number((arg ?? '0').replace(/\s/g, '')) || 0);
      default:
        return all;
    }
  });
}
