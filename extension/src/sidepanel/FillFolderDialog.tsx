import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../shared/i18n';
import type { FillFolder, FillFolderResult, FillSet, PanelMessage } from '../shared/types';

/** F-014 D15: create a folder, or (with `folder`) rename it and put more sets in — like Postman groups. */
export function FillFolderDialog(props: {
  folder?: FillFolder;
  origin: string;
  /** Sets that are in no folder. */
  loose: FillSet[];
  onSaved: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(props.folder?.name ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allPicked = props.loose.length > 0 && picked.size === props.loose.length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const msg: PanelMessage = { type: 'FILL_FOLDER_SAVE', id: props.folder?.id, origin: props.origin, name, setIds: [...picked] };
    const res = (await chrome.runtime.sendMessage(msg).catch(() => null)) as FillFolderResult | null;
    setBusy(false);
    if (res?.ok) return props.onSaved(res.id);
    setError(
      res?.error === 'empty' || res?.error === 'duplicate' ? t(`fill_folder_error_${res.error}`) : t('save_error_failed'),
    );
  };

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
        aria-labelledby="fill-folder-title"
        className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-lg border border-slate-200 bg-surface p-4 shadow-xl"
      >
        <h2 id="fill-folder-title" className="text-sm font-semibold">
          📁 {props.folder ? t('fill_folder_edit') : t('fill_folder_new')}
        </h2>
        <label className="mt-3 block font-medium text-slate-600" htmlFor="fill-folder-name">
          {t('fill_folder_name')}
        </label>
        <input
          id="fill-folder-name"
          ref={input}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          maxLength={80}
          placeholder={t('fill_folder_name_placeholder')}
          className={`mt-1 w-full rounded border bg-transparent px-2 py-1.5 text-sm outline-none focus:ring-2 ${
            error ? 'border-red-400 focus:ring-red-200' : 'border-slate-300 focus:ring-blue-200'
          }`}
        />
        {error && <p className="mt-1 text-red-600 dark:text-red-400">{error}</p>}

        <div className="mt-3 flex items-center justify-between font-medium text-slate-600">
          <span>{t('fill_folder_pick')}</span>
          {props.loose.length > 0 && (
            <button
              type="button"
              onClick={() => setPicked(allPicked ? new Set() : new Set(props.loose.map((s) => s.id)))}
              className="rounded px-1.5 py-0.5 font-normal text-blue-600 hover:bg-slate-100 dark:text-blue-400"
            >
              {allPicked ? t('postman_group_pick_none') : t('postman_group_pick_all')}
            </button>
          )}
        </div>
        <div className="mt-1 min-h-0 flex-1 overflow-y-auto rounded border border-slate-200">
          {props.loose.length === 0 ? (
            <p className="px-2 py-3 text-center text-slate-400">{t('fill_folder_pick_empty')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {props.loose.map((s) => (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 hover:bg-slate-50">
                    <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="shrink-0 text-slate-400">{t('fill_meta', String(s.fields.length))}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        {!props.folder && <p className="mt-1 text-slate-400">{t('fill_folder_hint')}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={props.onClose} className="rounded px-3 py-1.5 text-slate-600 hover:bg-slate-100">
            {t('common_cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {t('postman_group_apply')}
            {picked.size > 0 && ` (${picked.size})`}
          </button>
        </div>
      </form>
    </div>
  );
}
