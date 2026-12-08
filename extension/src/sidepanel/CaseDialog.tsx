import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../shared/i18n';
import type { PostmanCase } from '../shared/types';
import { casesFromArray } from './caseImport';

/**
 * F-011 R16 — the cases (variants) of one API in a popup: a list of cases on top, the chosen
 * one's name and key → value rows below. ＋ new, ⧉ copy (similar cases differ in a few values),
 * ✕ delete. Changes stay in the dialog until "Yadda saxla" (Ctrl+S).
 */
export function CaseDialog(props: {
  /** API name — in the title. */
  name: string;
  cases: PostmanCase[];
  /** Case to show first (the selected one). */
  currentId?: string;
  /** R17: name of an extra case group — editable in the title; undefined = the first list. */
  setName?: string;
  /** R17: delete this extra case group (asks once more). */
  onDeleteSet?: () => void;
  /** `selectId`: the case shown when saved — becomes the selected one. */
  onSave: (cases: PostmanCase[], selectId: string | null, setName?: string) => void;
  onClose: () => void;
}) {
  const [setName, setSetName] = useState(props.setName ?? '');
  const [confirmDeleteSet, setConfirmDeleteSet] = useState(false);
  const [cases, setCases] = useState<PostmanCase[]>(() => structuredClone(props.cases));
  const [currentId, setCurrentId] = useState<string | undefined>(props.currentId ?? props.cases[0]?.id);
  const nameInput = useRef<HTMLInputElement>(null);
  const current = cases.find((c) => c.id === currentId);
  /** Filter of the case list (many cases, e.g. 47 from an array). */
  const [filter, setFilter] = useState('');
  const shown = filter.trim()
    ? cases.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase()))
    : cases;
  /** 📋 "Array-dan əlavə et" panel: pasted JSON + which fields give name / value + the key. */
  const [arrayOpen, setArrayOpen] = useState(false);
  const [arrayText, setArrayText] = useState('');
  const [nameField, setNameField] = useState('name');
  const [valueField, setValueField] = useState('id');
  const [arrayKey, setArrayKey] = useState(() => props.cases.find((c) => c.id === props.currentId)?.values[0]?.[0] ?? props.cases[0]?.values[0]?.[0] ?? 'value');
  const preview =
    arrayText.trim() === ''
      ? null
      : casesFromArray(arrayText, { nameField, valueField, key: arrayKey }, cases.map((c) => c.name));
  const addFromArray = () => {
    if (!preview?.ok || preview.cases.length === 0) return;
    setCases((list) => [...list, ...preview.cases]);
    setCurrentId(preview.cases[0].id);
    setArrayText('');
    setArrayOpen(false);
  };

  useEffect(() => nameInput.current?.focus(), [currentId]);

  const update = (next: PostmanCase) => setCases((list) => list.map((c) => (c.id === next.id ? next : c)));
  const add = (from?: PostmanCase) => {
    const c: PostmanCase = from
      ? { id: crypto.randomUUID(), name: `${from.name} (${t('postman_case_copy_suffix')})`, values: structuredClone(from.values) }
      : { id: crypto.randomUUID(), name: `${t('postman_case_default')} ${cases.length + 1}`, values: current ? current.values.map(([k]) => [k, '']) : [['', '']] };
    setCases((list) => [...list, c]);
    setCurrentId(c.id);
  };
  const remove = (id: string) => {
    const i = cases.findIndex((c) => c.id === id);
    const rest = cases.filter((c) => c.id !== id);
    setCases(rest);
    setCurrentId(rest[Math.min(i, rest.length - 1)]?.id);
  };
  const setRow = (i: number, pair: [string, string]) =>
    current && update({ ...current, values: current.values.map((p, j) => (j === i ? pair : p)) });

  const save = () => {
    // empty names get a default, empty rows are dropped
    const clean = cases.map((c, i) => ({
      ...c,
      name: c.name.trim() || `${t('postman_case_default')} ${i + 1}`,
      values: c.values.filter(([k]) => k.trim() !== ''),
    }));
    props.onSave(clean, currentId ?? null, props.setName === undefined ? undefined : setName.trim() || props.setName);
    props.onClose();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') props.onClose();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  };

  const input =
    'rounded border border-slate-300 bg-transparent px-2 py-1 font-mono text-xs focus:border-blue-500 focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-3 pt-10"
      onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="case-dialog-title"
        className="flex max-h-[calc(100vh-4rem)] w-full max-w-2xl flex-col rounded-lg border border-slate-200 bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 px-4 pt-3">
          <h2 id="case-dialog-title" className="min-w-0 flex-1 truncate font-semibold">
            🗂 {t('postman_case_title')} · <span className="font-mono text-sm">{props.name}</span>
          </h2>
          {props.onDeleteSet &&
            (confirmDeleteSet ? (
              <span className="flex shrink-0 items-center gap-1 text-xs">
                <span className="text-red-600 dark:text-red-400">{t('postman_case_set_delete_confirm')}</span>
                <button
                  type="button"
                  onClick={() => {
                    props.onDeleteSet?.();
                    props.onClose();
                  }}
                  className="rounded bg-red-600 px-1.5 py-0.5 text-white hover:bg-red-500"
                >
                  {t('common_yes')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSet(false)}
                  className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-200"
                >
                  {t('common_no')}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteSet(true)}
                className="shrink-0 rounded px-2 py-0.5 text-xs text-red-600 hover:bg-red-50 dark:text-red-400"
              >
                🗑 {t('postman_case_set_delete')}
              </button>
            ))}
          <button
            type="button"
            onClick={props.onClose}
            aria-label={t('common_cancel')}
            className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
          >
            ✕
          </button>
        </div>
        {props.setName !== undefined && (
          <label className="flex items-center gap-1.5 px-4 pt-2 text-xs">
            <span className="shrink-0 font-medium text-slate-600">{t('postman_case_set_name')}</span>
            <input
              value={setName}
              onChange={(e) => setSetName(e.target.value)}
              maxLength={40}
              className={`${input} min-w-0 flex-1 font-sans`}
            />
          </label>
        )}
        <p className="px-4 pt-1 text-xs text-slate-500">{t('postman_case_intro')}</p>

        {/* toolbar: ＋ new, 📋 from array, search; then the case list in its own scroll box
            (many cases no longer push the dialog off the screen) */}
        <div className="mt-2 flex flex-wrap items-center gap-1 px-4">
          {cases.length > 6 && (
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={`🔍 ${t('postman_case_search')}`}
              className={`${input} min-w-0 flex-1 basis-32 font-sans`}
            />
          )}
          <button
            type="button"
            onClick={() => add()}
            className="rounded px-2 py-1 text-xs text-blue-700 hover:bg-slate-100 dark:text-blue-400"
          >
            ＋ {t('postman_case_new')}
          </button>
          <button
            type="button"
            onClick={() => setArrayOpen((o) => !o)}
            className={`rounded px-2 py-1 text-xs hover:bg-slate-100 ${arrayOpen ? 'font-semibold text-blue-700 dark:text-blue-400' : 'text-blue-700 dark:text-blue-400'}`}
          >
            📋 {t('postman_case_from_array')}
          </button>
        </div>
        {cases.length > 0 && (
          <ul className="mx-4 mt-1.5 max-h-36 shrink-0 overflow-y-auto rounded border border-slate-200 text-xs">
            {shown.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setCurrentId(c.id)}
                  title={c.name}
                  className={`flex w-full min-w-0 items-center gap-2 px-2 py-1 text-left ${
                    c.id === currentId ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{c.name || '—'}</span>
                  <span
                    className={`max-w-[45%] shrink-0 truncate font-mono text-[10px] ${c.id === currentId ? 'text-blue-100' : 'text-slate-400'}`}
                  >
                    {c.values.map(([, v]) => v).join(' · ')}
                  </span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="px-2 py-1.5 text-slate-400">{t('postman_case_search_none')}</li>}
          </ul>
        )}
        <div className="mt-2 border-b border-slate-200" />

        {arrayOpen && (
          // 📋 JSON array → one case per element (name ← nameField, value ← valueField)
          <div className="space-y-1.5 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            <p className="text-slate-500">{t('postman_case_array_hint')}</p>
            <textarea
              value={arrayText}
              onChange={(e) => setArrayText(e.target.value)}
              rows={5}
              spellCheck={false}
              placeholder={'[{ "id": "SUSPENSION_FACILITY", "name": "Obyektin Fəaliyyətinin Dayandırılması" }, …]'}
              className={`${input} block w-full resize-y`}
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <label className="flex items-center gap-1">
                <span className="text-slate-600">{t('postman_case_array_name')}</span>
                <input value={nameField} onChange={(e) => setNameField(e.target.value)} className={`${input} w-20`} />
              </label>
              <label className="flex items-center gap-1">
                <span className="text-slate-600">{t('postman_case_array_value')}</span>
                <input value={valueField} onChange={(e) => setValueField(e.target.value)} className={`${input} w-20`} />
              </label>
              <label className="flex items-center gap-1">
                <span className="text-slate-600">{t('postman_case_array_key')}</span>
                <input value={arrayKey} onChange={(e) => setArrayKey(e.target.value)} className={`${input} w-32`} />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`flex-1 ${preview && !preview.ok ? 'text-red-600 dark:text-red-400' : 'text-slate-500'}`}
              >
                {preview === null
                  ? ''
                  : preview.ok
                    ? t('postman_case_array_count', [String(preview.cases.length), String(preview.skipped)])
                    : t(`postman_case_array_err_${preview.error}`)}
              </span>
              <button
                type="button"
                disabled={!preview?.ok || preview.cases.length === 0}
                onClick={addFromArray}
                className="rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                {t('postman_case_array_add')}
              </button>
            </div>
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3 text-xs">
          {!current ? (
            <p className="py-6 text-center text-slate-400">{t('postman_case_none_yet')}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="shrink-0 font-medium text-slate-600" htmlFor="case-name">
                  {t('postman_case_name')}
                </label>
                <input
                  id="case-name"
                  ref={nameInput}
                  value={current.name}
                  onChange={(e) => update({ ...current, name: e.target.value })}
                  maxLength={60}
                  className={`${input} min-w-0 flex-1 basis-40 font-sans`}
                />
                <button
                  type="button"
                  onClick={() => add(current)}
                  title={t('postman_case_copy')}
                  className="shrink-0 rounded px-2 py-1 text-slate-600 hover:bg-slate-100"
                >
                  ⧉ {t('postman_case_copy')}
                </button>
                <button
                  type="button"
                  onClick={() => remove(current.id)}
                  className="shrink-0 rounded px-2 py-1 text-red-600 hover:bg-red-50 dark:text-red-400"
                >
                  ✕ {t('postman_case_delete')}
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex gap-1 text-slate-500">
                  <span className="w-2/5">{t('postman_case_key')}</span>
                  <span className="flex-1">{t('postman_case_value')}</span>
                </div>
                {current.values.map(([k, v], i) => (
                  <div key={i} className="flex gap-1">
                    <input
                      value={k}
                      onChange={(e) => setRow(i, [e.target.value, v])}
                      placeholder="applicationType"
                      spellCheck={false}
                      className={`${input} w-2/5 min-w-0`}
                    />
                    <input
                      value={v}
                      onChange={(e) => setRow(i, [k, e.target.value])}
                      placeholder="REGISTRATION"
                      spellCheck={false}
                      className={`${input} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      aria-label={t('postman_remove_header')}
                      onClick={() => update({ ...current, values: current.values.filter((_, j) => j !== i) })}
                      className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => update({ ...current, values: [...current.values, ['', '']] })}
                  className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
                >
                  + {t('postman_case_add_value')}
                </button>
              </div>
              <p className="text-slate-400">{t('postman_case_use_hint')}</p>
            </>
          )}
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
