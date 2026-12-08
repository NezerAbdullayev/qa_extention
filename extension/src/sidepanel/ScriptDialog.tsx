import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../shared/i18n';

export interface Scripts {
  pre: string;
  post: string;
}

type Tab = 'pre' | 'post';

const PLACEHOLDER: Record<Tab, string> = {
  pre: "vars.today = new Date().toISOString();\nreq.headers['X-Trace'] = crypto.randomUUID();",
  post: "if (!res.ok) stop('Login alınmadı');\nvars.token = res.json.accessToken;\nlog('token', vars.token);",
};

/** R13: what a script can use — name + what it is + example. */
const SCRIPT_API: [string, string][] = [
  ['vars', 'postman_script_api_vars'],
  ['{{ad}}', 'postman_script_api_sub'],
  ['req', 'postman_script_api_req'],
  ['res', 'postman_script_api_res'],
  ['log(...)', 'postman_script_api_log'],
  ["stop('…')", 'postman_script_api_stop'],
  ['await', 'postman_script_api_await'],
];

/**
 * F-011 R13 — 🧩 scripts of one API in a popup with two tabs: "Sorğudan əvvəl" and
 * "Cavabdan sonra". Edits stay in the dialog until "Yadda saxla" (Ctrl+S); "Ləğv et" / Esc /
 * click outside drop them.
 */
export function ScriptDialog(props: {
  /** API name — in the title. */
  name: string;
  scripts: Scripts;
  onSave: (next: Scripts) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Scripts>(props.scripts);
  // opens on the tab that has a script (post first — the usual one), else "Sorğudan əvvəl"
  const [tab, setTab] = useState<Tab>(props.scripts.post.trim() && !props.scripts.pre.trim() ? 'post' : 'pre');
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => area.current?.focus(), [tab]);

  const save = () => {
    props.onSave(draft);
    props.onClose();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') props.onClose();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  };

  /** Tab key in the editor inserts two spaces instead of leaving it. */
  const onAreaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.shiftKey) return;
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const next = `${value.slice(0, a)}  ${value.slice(b)}`;
    setDraft((d) => ({ ...d, [tab]: next }));
    requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
  };

  const tabButton = (key: Tab, label: string) => {
    const active = tab === key;
    const has = draft[key].trim() !== '';
    return (
      <button
        type="button"
        role="tab"
        aria-selected={active}
        onClick={() => setTab(key)}
        className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-xs font-medium ${
          active
            ? 'border-blue-600 text-blue-700 dark:text-blue-400'
            : 'border-transparent text-slate-500 hover:text-slate-800'
        }`}
      >
        {label}
        {has && <span className="h-1.5 w-1.5 rounded-full bg-green-500" title={t('postman_script_on')} />}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-3 pt-10"
      onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="script-dialog-title"
        className="flex max-h-[calc(100vh-4rem)] w-full max-w-2xl flex-col rounded-lg border border-slate-200 bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 px-4 pt-3">
          <h2 id="script-dialog-title" className="min-w-0 flex-1 truncate font-semibold">
            🧩 {t('postman_script')} · <span className="font-mono text-sm">{props.name}</span>
          </h2>
          <button
            type="button"
            onClick={props.onClose}
            aria-label={t('common_cancel')}
            className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
          >
            ✕
          </button>
        </div>
        <p className="px-4 pt-1 text-xs text-slate-500">{t('postman_script_intro')}</p>

        <div role="tablist" className="mt-2 flex border-b border-slate-200 px-4">
          {tabButton('pre', t('postman_script_pre'))}
          {tabButton('post', t('postman_script_post'))}
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3 text-xs">
          <p className="text-slate-500">
            {tab === 'pre' ? t('postman_script_pre_hint') : t('postman_script_post_hint')}
          </p>
          <textarea
            ref={area}
            value={draft[tab]}
            onChange={(e) => setDraft({ ...draft, [tab]: e.target.value })}
            onKeyDown={onAreaKeyDown}
            rows={14}
            spellCheck={false}
            placeholder={PLACEHOLDER[tab]}
            className="block w-full resize-y rounded border border-slate-300 bg-transparent px-2 py-1.5 font-mono text-xs leading-relaxed focus:border-blue-500 focus:outline-none"
          />
          <details className="group">
            <summary className="flex cursor-pointer select-none list-none items-center gap-1 text-blue-700 hover:underline dark:text-blue-400 [&::-webkit-details-marker]:hidden">
              <span className="inline-block w-3 text-[10px] transition-transform group-open:rotate-90">▸</span>
              {t('postman_script_api')}
            </summary>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded bg-slate-50 p-2 text-slate-500">
              {SCRIPT_API.map(([name, key]) => (
                <div key={name} className="contents">
                  <dt className="font-mono font-semibold text-slate-700">{name}</dt>
                  <dd>{t(key)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>

        <div className="flex items-center gap-2 border-t border-slate-200 px-4 py-2.5">
          <span className="flex-1 text-xs text-slate-400">{t('postman_script_save_hint')}</span>
          <button
            type="button"
            onClick={props.onClose}
            className="rounded px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
          >
            {t('common_cancel')}
          </button>
          <button
            type="button"
            onClick={save}
            className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            {t('postman_gtoken_save')}
          </button>
        </div>
      </div>
    </div>
  );
}
