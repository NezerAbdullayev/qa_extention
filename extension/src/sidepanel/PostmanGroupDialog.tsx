import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../shared/i18n';
import type { PanelMessage, PostmanGroup, PostmanGroupResult, PostmanRow } from '../shared/types';

/**
 * F-011 R11 group dialog — create a group, or (with `group`) rename it and add more.
 * Name + checkboxes of the items that are in no group yet. Nothing checked → the group is
 * still created / saved. Empty or duplicate name → warning, the dialog stays open.
 */
export function PostmanGroupDialog(props: {
  group?: PostmanGroup;
  ungrouped: PostmanRow[];
  onClose: () => void;
  /** R15: create a module (ignored when editing — `group.kind` decides). */
  module?: boolean;
  /** R15: modules a group can be put in. */
  modules: PostmanGroup[];
  /** R15: module preselected for a new group (＋📁 in a module's header). */
  parentId?: string;
}) {
  const isModule = props.group ? props.group.kind === 'module' : !!props.module;
  const [name, setName] = useState(props.group?.name ?? '');
  const [parentId, setParentId] = useState(props.group?.parentId ?? props.parentId ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const togglePick = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allPicked = props.ungrouped.length > 0 && picked.size === props.ungrouped.length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const msg: PanelMessage = {
      type: 'POSTMAN_GROUP_SAVE',
      id: props.group?.id,
      name,
      // keep the list order
      itemIds: props.ungrouped.filter((r) => picked.has(r.id)).map((r) => r.id),
      ...(isModule ? { kind: 'module' as const } : { parentId: parentId || null }),
    };
    const res = (await chrome.runtime.sendMessage(msg)) as PostmanGroupResult;
    setBusy(false);
    if (res.ok) props.onClose();
    else
      setError(
        res.error === 'empty'
          ? t('postman_group_error_empty')
          : res.error === 'duplicate'
            ? t('postman_group_error_duplicate')
            : t('save_error_failed'),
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
        aria-labelledby="group-dialog-title"
        className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-lg border border-slate-200 bg-surface p-4 shadow-xl"
      >
        <h2 id="group-dialog-title" className="font-semibold">
          {isModule
            ? `📦 ${props.group ? t('postman_module_edit') : t('postman_module_new')}`
            : `📁 ${props.group ? t('postman_group_edit') : t('postman_group_new')}`}
        </h2>

        <label className="mt-3 block text-xs font-medium text-slate-600" htmlFor="group-dialog-name">
          {t('postman_group_name')}
        </label>
        <input
          id="group-dialog-name"
          ref={input}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          maxLength={80}
          placeholder={t('postman_group_name_placeholder')}
          className={`mt-1 w-full rounded border px-2 py-1.5 text-sm outline-none focus:ring-2 ${
            error ? 'border-red-400 focus:ring-red-200' : 'border-slate-300 focus:ring-blue-200'
          }`}
        />
        {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}

        {!isModule && props.modules.length > 0 && (
          <>
            <label className="mt-3 block text-xs font-medium text-slate-600" htmlFor="group-dialog-module">
              📦 {t('postman_module_pick')}
            </label>
            <select
              id="group-dialog-module"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-200"
            >
              <option value="" className="bg-white text-slate-900">
                {t('postman_module_none')}
              </option>
              {props.modules.map((m) => (
                <option key={m.id} value={m.id} className="bg-white text-slate-900">
                  {m.name}
                </option>
              ))}
            </select>
          </>
        )}

        <div className="mt-3 flex items-center justify-between text-xs font-medium text-slate-600">
          <span>{t('postman_group_pick')}</span>
          {props.ungrouped.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setPicked(allPicked ? new Set() : new Set(props.ungrouped.map((r) => r.id)))
              }
              className="rounded px-1.5 py-0.5 font-normal text-blue-600 hover:bg-slate-100 dark:text-blue-400"
            >
              {allPicked ? t('postman_group_pick_none') : t('postman_group_pick_all')}
            </button>
          )}
        </div>
        <div className="mt-1 min-h-0 flex-1 overflow-y-auto rounded border border-slate-200">
          {props.ungrouped.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-slate-400">
              {t('postman_group_pick_empty')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {props.ungrouped.map((r) => (
                <li key={r.id}>
                  <label
                    title={r.url}
                    className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={picked.has(r.id)}
                      onChange={() => togglePick(r.id)}
                      className="shrink-0"
                    />
                    <span className="min-w-0 flex-1 truncate font-mono">{r.name}</span>
                    <span className="w-14 shrink-0 text-slate-500">{r.method}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-400">{t('postman_group_hint')}</p>

        <div className="mt-4 flex justify-end gap-2">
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
            {t('postman_group_apply')}
            {picked.size > 0 && ` (${picked.size})`}
          </button>
        </div>
      </form>
    </div>
  );
}
