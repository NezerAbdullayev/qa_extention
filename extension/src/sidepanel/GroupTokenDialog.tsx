import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../shared/i18n';
import type { PanelMessage, PostmanGroup, PostmanToken } from '../shared/types';

/**
 * F-011 R12 — a group's own token. Two buttons: "Yadda saxla" (the group's requests use this
 * token) and "Tokeni sil" (back to the global 🔑 token). Saving an empty value = remove.
 */
export function GroupTokenDialog(props: {
  group: PostmanGroup;
  /** Global 🔑 token — shown as what is used when the group has none. */
  global: PostmanToken | null;
  onClose: () => void;
}) {
  const [header, setHeader] = useState(
    props.group.token?.header ?? props.global?.header ?? 'Authorization',
  );
  const [value, setValue] = useState(props.group.token?.value ?? '');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => input.current?.focus(), []);

  const save = async (token: { header: string; value: string } | null) => {
    if (busy) return;
    setBusy(true);
    const msg: PanelMessage = { type: 'POSTMAN_GROUP_TOKEN', id: props.group.id, token };
    await chrome.runtime.sendMessage(msg);
    setBusy(false);
    props.onClose();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(value.trim() === '' ? null : { header, value });
  };
  const field =
    'mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1.5 font-mono text-xs outline-none focus:ring-2 focus:ring-blue-200';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-16"
      onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}
      onKeyDown={(e) => e.key === 'Escape' && props.onClose()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-token-title"
        className="w-full max-w-sm rounded-lg border border-slate-200 bg-surface p-4 shadow-xl"
      >
        <h2 id="group-token-title" className="font-semibold">
          🔑 {t('postman_gtoken_title', props.group.name)}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">{t('postman_gtoken_rule')}</p>

        <label className="mt-3 block text-xs font-medium text-slate-600" htmlFor="gtoken-header">
          {t('postman_gtoken_header')}
        </label>
        <input
          id="gtoken-header"
          value={header}
          onChange={(e) => setHeader(e.target.value)}
          spellCheck={false}
          className={field}
        />

        <label className="mt-3 block text-xs font-medium text-slate-600" htmlFor="gtoken-value">
          {t('postman_gtoken_value')}
        </label>
        <textarea
          id="gtoken-value"
          ref={input}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={4}
          spellCheck={false}
          placeholder="Bearer eyJhbGciOi…"
          className={`${field} resize-y break-all`}
        />
        <p className="mt-1 text-xs text-slate-400">
          {props.global
            ? t('postman_gtoken_global', `${props.global.header}: ${props.global.value.slice(0, 24)}…`)
            : t('postman_gtoken_no_global')}
        </p>

        <div className="mt-4 flex items-center gap-2">
          {props.group.token && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(null)}
              className="rounded px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400"
            >
              {t('postman_gtoken_remove')}
            </button>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={props.onClose}
            className="rounded px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
          >
            {t('common_cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {t('postman_gtoken_save')}
          </button>
        </div>
      </form>
    </div>
  );
}
