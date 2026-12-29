import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../shared/i18n';
import type {
  FillField,
  FillKind,
  FillPage,
  FillRec,
  FillResult,
  FillRun,
  FillSet,
  PanelMessage,
  ToastKind,
} from '../shared/types';
import { activeTabId } from './activeTab';
import { download, fileStamp, safeFileName } from './download';
import { exportFillSets, freeSetName, isSecretField, parseFillFile, samePanel } from '../shared/fillFile';

/**
 * F-014 "Avto-doldurma" tab: pick form fields on the page (🎯) or take every filled one (⤓), keep them
 * as named sets of the site, fill them again with ▶. Works on the active browser tab.
 * A multi-step form: a picked button (e.g. «Növbəti») becomes a ⏭ step between the fields.
 * ⏺ (D11) writes everything done on the page down, over all its URLs; ⏹ keeps it as a new set.
 */
const send = <T,>(msg: PanelMessage) => chrome.runtime.sendMessage(msg) as Promise<T>;

const KIND_ICON: Record<FillKind, string> = {
  text: '✎',
  date: '📅',
  select: '▾',
  combo: '▾',
  checkbox: '☑',
  radio: '◉',
  click: '⏭',
};

const RESULT: Record<FillResult['status'], { icon: string; text: string; cls: string }> = {
  ok: { icon: '✓', text: 'fill_res_ok', cls: 'text-green-600 dark:text-green-400' },
  missing: { icon: '⚠', text: 'fill_res_missing', cls: 'text-amber-600' },
  disabled: { icon: '⊘', text: 'fill_res_disabled', cls: 'text-slate-400' },
  no_option: { icon: '⚠', text: 'fill_res_no_option', cls: 'text-amber-600' },
  no_nav: { icon: '✗', text: 'fill_res_no_nav', cls: 'text-red-600' },
  no_secret: { icon: '⚠', text: 'fill_res_no_secret', cls: 'text-amber-600' },
  error: { icon: '✗', text: 'fill_res_error', cls: 'text-red-600' },
};

const btn =
  'shrink-0 rounded border border-slate-300 px-2 py-1 text-slate-600 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white disabled:pointer-events-none disabled:opacity-40';
const iconBtn = 'shrink-0 rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30';

/** D14: «Ünvan › Bina» — a field inside a dropdown panel. */
const labelText = (f: FillField) => [f.open?.label, f.label].filter(Boolean).join(' › ');

const currentKey = (origin: string) => `fill.current.${origin}`;

/**
 * Same field? (picked again → its value is updated instead of adding it twice). Two labels that
 * differ are never the same field — the steps of a form often reuse the same place on the page.
 */
const sameField = (a: FillField, b: FillField) => {
  // a ⏭ step is never merged: «Növbəti» of step 2 is another step than «Növbəti» of step 1
  if (a.kind === 'click' || b.kind === 'click') return false;
  if (!samePanel(a, b)) return false;
  if (a.label !== '' && b.label !== '') return a.label === b.label && a.nth === b.nth;
  return !!a.css && a.css === b.css;
};

export function FillTab(props: { rec: FillRec | null; onToast: (text: string, kind?: ToastKind) => void }) {
  const { rec, onToast } = props;
  const [page, setPage] = useState<FillPage | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [mode, setMode] = useState<'pick' | 'capture' | 'run' | 'rec' | null>(null);
  const [results, setResults] = useState<Record<string, FillResult>>({});
  const [summary, setSummary] = useState<{ ok: number; total: number; ms: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** ⠿ drag: the row being dragged and the row under it. */
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  /** Also in a ref: dragover / drop may come before React has re-rendered with `drag`. */
  const dragRef = useRef<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const busy = mode !== null || rec !== null;

  const reload = useCallback(async () => {
    const tabId = await activeTabId().catch(() => undefined);
    if (tabId === undefined) return setPage({ origin: null, sets: [] });
    const next = await send<FillPage | null>({ type: 'FILL_LIST', tabId }).catch(() => null);
    setPage(next ?? { origin: null, sets: [] });
    if (next?.origin) {
      const remembered = localStorage.getItem(currentKey(next.origin));
      const ids = next.sets.map((s) => s.id);
      setCurrentId(remembered && ids.includes(remembered) ? remembered : (ids[0] ?? null));
    } else setCurrentId(null);
  }, []);

  // another tab / page → its sets
  useEffect(() => {
    void reload();
    const onUpdated = (_id: number, info: { status?: string }) => {
      if (info.status === 'complete') void reload();
    };
    const onEvent = () => void reload();
    chrome.tabs.onActivated.addListener(onEvent);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.windows.onFocusChanged.addListener(onEvent);
    return () => {
      chrome.tabs.onActivated.removeListener(onEvent);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.windows.onFocusChanged.removeListener(onEvent);
    };
  }, [reload]);

  // ⏺ ended (also by itself: tab closed, debugging cancelled) → its set is in the list
  const recOn = rec !== null;
  const wasOn = useRef(recOn);
  useEffect(() => {
    if (wasOn.current && !recOn) void reload();
    wasOn.current = recOn;
  }, [recOn, reload]);

  const sets = page?.sets ?? [];
  const current = sets.find((s) => s.id === currentId) ?? null;

  const choose = (id: string | null) => {
    setCurrentId(id);
    setResults({});
    setSummary(null);
    setConfirmDelete(false);
    if (page?.origin) {
      if (id) localStorage.setItem(currentKey(page.origin), id);
      else localStorage.removeItem(currentKey(page.origin));
    }
  };

  /** Change a set in the list; written to IndexedDB shortly after (typing stays smooth). */
  const update = (set: FillSet, now = false) => {
    setPage((p) => p && { ...p, sets: p.sets.some((s) => s.id === set.id) ? p.sets.map((s) => (s.id === set.id ? set : s)) : [...p.sets, set] });
    const timers = saveTimers.current;
    clearTimeout(timers.get(set.id));
    const save = () => {
      timers.delete(set.id);
      void send({ type: 'FILL_SAVE', set });
    };
    if (now) save();
    else timers.set(set.id, setTimeout(save, 400));
  };

  const newSet = (fields: FillField[] = [], name?: string): FillSet | null => {
    if (!page?.origin) return null;
    const used = new Set(sets.map((s) => s.name));
    let n = sets.length + 1;
    while (used.has(t('fill_set_default', String(n)))) n++;
    return { id: crypto.randomUUID(), name: name ?? t('fill_set_default', String(n)), origin: page.origin, fields, updated: Date.now() };
  };

  const failed = (res: FillRun<unknown> | null) => {
    if (res?.ok) return false;
    setError(!res ? t('fill_error_failed') : res.attach ? t('fill_error_attach') : res.error.includes('need_ids') ? t('fill_error_ids') : res.error);
    return true;
  };

  /** D11 ⏺ */
  const startRec = async () => {
    const tabId = await activeTabId().catch(() => undefined);
    if (tabId === undefined) return;
    setError(null);
    setResults({});
    setSummary(null);
    setMode('rec');
    const p = (n: number) => String(n).padStart(2, '0');
    const d = new Date();
    const name = t('fill_rec_name', `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`);
    try {
      failed(await send<FillRun<null> | null>({ type: 'FILL_REC_START', tabId, name }).catch(() => null));
    } finally {
      setMode(null);
    }
  };

  /** D11 ⏹: the background has saved the set — choose it. */
  const stopRec = async () => {
    setMode('rec');
    try {
      const set = await send<FillSet | null>({ type: 'FILL_REC_STOP' }).catch(() => null);
      if (!set) return onToast(t('fill_rec_empty'), 'error');
      localStorage.setItem(currentKey(set.origin), set.id);
      await reload();
      onToast(t('fill_rec_saved', [String(set.fields.length), set.name]), 'success');
    } finally {
      setMode(null);
    }
  };

  const pick = async () => {
    const tabId = await activeTabId().catch(() => undefined);
    const base = current ?? newSet();
    if (tabId === undefined || !base) return;
    if (!current) {
      update(base, true);
      choose(base.id);
    }
    setError(null);
    setMode('pick');
    try {
      const res = await send<FillRun<FillField[]> | null>({
        type: 'FILL_PICK',
        tabId,
        texts: { bar: t('fill_page_bar'), noLabel: t('fill_no_label') },
      }).catch(() => null);
      if (failed(res) || !res?.ok) return;
      const fields = [...base.fields];
      for (const f of res.value) {
        const i = fields.findIndex((x) => sameField(x, f));
        if (i >= 0) fields[i] = { ...f, id: fields[i].id };
        else fields.push(f);
      }
      update({ ...base, fields }, true);
    } finally {
      setMode(null);
    }
  };

  const capture = async () => {
    const tabId = await activeTabId().catch(() => undefined);
    if (tabId === undefined) return;
    setError(null);
    setMode('capture');
    try {
      const res = await send<FillRun<FillField[]> | null>({ type: 'FILL_CAPTURE', tabId }).catch(() => null);
      if (failed(res) || !res?.ok) return;
      if (res.value.length === 0) return onToast(t('fill_capture_empty'), 'error');
      if (current) {
        // the set already chosen grows — the next step of a multi-step form goes after the last one
        const fields = [...current.fields];
        let added = 0;
        for (const f of res.value) {
          const i = fields.findIndex((x) => sameField(x, f));
          if (i >= 0) fields[i] = { ...f, id: fields[i].id };
          else (fields.push(f), added++);
        }
        update({ ...current, fields }, true);
        return onToast(t('fill_captured_into', [String(res.value.length), String(added), current.name]));
      }
      const set = newSet(res.value);
      if (!set) return;
      update(set, true);
      choose(set.id);
      onToast(t('fill_captured', String(res.value.length)));
    } finally {
      setMode(null);
    }
  };

  const run = async () => {
    const tabId = await activeTabId().catch(() => undefined);
    if (tabId === undefined || !current?.fields.length) return;
    setError(null);
    setResults({});
    setSummary(null);
    setMode('run');
    try {
      const res = await send<FillRun<{ results: FillResult[]; ms: number }> | null>({
        type: 'FILL_RUN',
        tabId,
        fields: current.fields,
        startUrl: current.startUrl,
      }).catch(() => null);
      if (failed(res) || !res?.ok) return;
      const map: Record<string, FillResult> = {};
      current.fields.forEach((f, i) => {
        const r = res.value.results[i];
        if (r) map[f.id] = r;
      });
      setResults(map);
      setSummary({
        ok: res.value.results.filter((r) => r.status === 'ok').length,
        total: current.fields.length,
        ms: res.value.ms,
      });
    } finally {
      setMode(null);
    }
  };

  const locate = async (field: FillField) => {
    const tabId = await activeTabId().catch(() => undefined);
    if (tabId === undefined || busy) return;
    const res = await send<FillRun<boolean> | null>({ type: 'FILL_LOCATE', tabId, field }).catch(() => null);
    if (res?.ok && !res.value) onToast(t('fill_not_found_page'), 'error');
    else failed(res);
  };

  const setField = (set: FillSet, id: string, patch: Partial<FillField>, now = false) =>
    update({ ...set, fields: set.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }, now);

  /** Field `from` goes to the place of `to` — the order fields are filled in (↑ and ⠿ drag). */
  const move = (set: FillSet, from: number, to: number) => {
    if (from === to || to < 0 || to >= set.fields.length) return;
    const fields = [...set.fields];
    const [f] = fields.splice(from, 1);
    fields.splice(to, 0, f);
    update({ ...set, fields }, true);
  };

  /** D10 ⬇: the chosen set as a file — passwords / secrets left empty. */
  const exportSet = (set: FillSet) => {
    download(`${safeFileName(set.name)}_${fileStamp()}.apilens-fill.json`, exportFillSets([set]));
    const hidden = set.fields.filter((f) => isSecretField(f) && f.value !== '').length;
    onToast(hidden ? t('fill_exported_secret', String(hidden)) : t('fill_exported'));
  };

  /** D10 ⬆: sets from a file go to the site that is open now (a colleague's host may differ). */
  const importFile = async (file: File) => {
    const parsed = parseFillFile(await file.text());
    if (!parsed.ok) return onToast(t(`fill_import_${parsed.error}`), 'error');
    if (!page?.origin) return;
    const taken = new Set(sets.map((x) => x.name));
    let first: string | null = null;
    for (const x of parsed.sets) {
      const name = freeSetName(x.name, taken);
      taken.add(name);
      const set: FillSet = { id: crypto.randomUUID(), name, origin: page.origin, startUrl: x.startUrl, fields: x.fields, updated: Date.now() };
      update(set, true);
      first ??= set.id;
    }
    choose(first);
    onToast(t('fill_imported', String(parsed.sets.length)));
  };

  if (!page) return null;
  if (!page.origin) {
    return <p className="px-3 py-6 text-center text-xs text-slate-400">{t('fill_unsupported')}</p>;
  }

  return (
    <div className="flex h-full flex-col text-xs">
      {/* toolbar: pick / take all · run */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 px-3 py-1.5">
        {rec ? (
          <button
            onClick={stopRec}
            disabled={mode !== null}
            className="shrink-0 rounded border border-red-700 bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-40"
          >
            {t('fill_rec_stop')}
          </button>
        ) : (
          <button onClick={startRec} disabled={busy} title={t('fill_rec_title')} className={btn}>
            {t('fill_rec')}
          </button>
        )}
        {mode === 'pick' ? (
          <button
            onClick={() => void send({ type: 'FILL_PICK_DONE' })}
            className="shrink-0 rounded border border-blue-700 bg-blue-600 px-2 py-1 font-medium text-white hover:bg-blue-700"
          >
            {t('fill_pick_done')}
          </button>
        ) : (
          <button onClick={pick} disabled={busy} title={t('fill_pick_title')} className={btn}>
            {t('fill_pick')}
          </button>
        )}
        <button onClick={capture} disabled={busy} title={t('fill_capture_title')} className={btn}>
          {t('fill_capture')}
        </button>
        <span className="min-w-0 flex-1 truncate text-right text-slate-400" title={page.origin}>
          {new URL(page.origin).host}
        </span>
        <button
          onClick={run}
          disabled={busy || !current?.fields.length}
          className="shrink-0 rounded border border-[oklch(0.18_0.08_263.35)] bg-[oklch(0.27_0.11_263.35)] px-3 py-1 font-medium text-white hover:bg-[oklch(0.4_0.17_263.22)] disabled:opacity-40"
        >
          {mode === 'run' ? t('fill_running') : t('fill_run')}
        </button>
      </div>
      {mode === 'pick' && (
        <p className="border-b border-blue-200 bg-blue-50 px-3 py-1.5 text-blue-800">{t('fill_picking')}</p>
      )}
      {rec && (
        <p className="border-b border-red-200 bg-red-50 px-3 py-1.5 text-red-700 dark:text-red-200">
          <span className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-red-500" />
          {t('fill_recording', String(rec.fields.length))}
        </p>
      )}
      <FillHelp />
      {error && <p className="border-b border-red-200 bg-red-50 px-3 py-1.5 text-red-700">{error}</p>}

      {/* sets of this site */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 px-3 py-1.5">
        {confirmDelete && current ? (
          <>
            <span className="min-w-0 flex-1 truncate">{t('fill_set_delete_confirm', current.name)}</span>
            <button
              className="rounded border border-red-300 px-2 py-0.5 text-red-700 hover:bg-red-600 hover:text-white"
              onClick={() => {
                void send({ type: 'FILL_DELETE', id: current.id });
                const rest = sets.filter((s) => s.id !== current.id);
                setPage({ ...page, sets: rest });
                choose(rest[0]?.id ?? null);
              }}
            >
              {t('common_yes')}
            </button>
            <button className="rounded border border-slate-300 px-2 py-0.5" onClick={() => setConfirmDelete(false)}>
              {t('common_no')}
            </button>
          </>
        ) : (
          <>
            <span className="shrink-0 text-slate-500">{t('fill_set')}</span>
            {sets.length > 0 ? (
              <select
                value={currentId ?? ''}
                onChange={(e) => choose(e.target.value || null)}
                disabled={busy}
                className="min-w-0 max-w-[40%] rounded border border-slate-300 bg-transparent px-1 py-0.5"
              >
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.fields.length})
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-slate-400">{t('fill_no_sets')}</span>
            )}
            {current && (
              <input
                value={current.name}
                onChange={(e) => update({ ...current, name: e.target.value })}
                onBlur={(e) => !e.target.value.trim() && update({ ...current, name: t('fill_set_default', '1') }, true)}
                aria-label={t('fill_set_name')}
                title={t('fill_set_name')}
                className="min-w-0 flex-1 rounded border border-transparent px-1 py-0.5 hover:border-slate-300 focus:border-blue-500 focus:outline-none"
              />
            )}
            <span className="ml-auto flex shrink-0 gap-0.5">
              <button
                className={iconBtn}
                disabled={busy}
                title={t('fill_set_new')}
                aria-label={t('fill_set_new')}
                onClick={() => {
                  const set = newSet();
                  if (!set) return;
                  update(set, true);
                  choose(set.id);
                }}
              >
                ＋
              </button>
              <button
                className={iconBtn}
                disabled={busy}
                title={t('fill_import')}
                aria-label={t('fill_import')}
                onClick={() => fileInput.current?.click()}
              >
                ⬆
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = ''; // the same file can be picked again
                  if (file) void importFile(file);
                }}
              />
              {current && (
                <>
                  <button
                    className={iconBtn}
                    disabled={busy || current.fields.length === 0}
                    title={t('fill_export')}
                    aria-label={t('fill_export')}
                    onClick={() => exportSet(current)}
                  >
                    ⬇
                  </button>
                  <button
                    className={iconBtn}
                    disabled={busy}
                    title={t('fill_set_copy')}
                    aria-label={t('fill_set_copy')}
                    onClick={() => {
                      const copy = newSet(
                        current.fields.map((f) => ({ ...f, id: crypto.randomUUID() })),
                        t('fill_set_copy_name', current.name),
                      );
                      if (!copy) return;
                      copy.startUrl = current.startUrl;
                      update(copy, true);
                      choose(copy.id);
                    }}
                  >
                    ⧉
                  </button>
                  <button
                    className={iconBtn}
                    disabled={busy}
                    title={t('fill_set_delete')}
                    aria-label={t('fill_set_delete')}
                    onClick={() => setConfirmDelete(true)}
                  >
                    🗑
                  </button>
                </>
              )}
            </span>
          </>
        )}
      </div>

      {summary && (
        <p
          className={`border-b border-slate-200 px-3 py-1.5 font-medium ${
            summary.ok === summary.total ? 'text-green-700 dark:text-green-400' : 'text-amber-700'
          }`}
        >
          {summary.ok === summary.total ? '✓ ' : '⚠ '}
          {t('fill_summary', [String(summary.ok), String(summary.total), (summary.ms / 1000).toFixed(1)])}
        </p>
      )}

      {/* fields */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rec ? (
          <RecSteps fields={rec.fields} />
        ) : !current || current.fields.length === 0 ? (
          <p className="px-3 py-6 text-center text-slate-400">{t('fill_empty')}</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {current.fields.map((f, i) => {
              const r = results[f.id];
              const shown = r && RESULT[r.status];
              const newPage = !!f.url && f.url !== current.fields[i - 1]?.url;
              return (
                <li
                  key={f.id}
                  // only the ⠿ handle starts a drag (so text in the inputs can still be selected)
                  onDragOver={(e) => {
                    if (dragRef.current === null) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (over !== i) setOver(i);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragRef.current !== null) move(current, dragRef.current, i);
                    dragRef.current = null;
                    setDrag(null);
                    setOver(null);
                  }}
                  className={`flex flex-wrap items-center gap-1.5 px-3 py-1 ${drag === i ? 'opacity-40' : ''} ${
                    over === i && drag !== null && drag !== i
                      ? drag < i
                        ? 'shadow-[inset_0_-2px_0_#2563eb]'
                        : 'shadow-[inset_0_2px_0_#2563eb]'
                      : ''
                  }`}
                >
                  {newPage && <PageLine url={f.url!} />}
                  <span
                    draggable={!busy}
                    onDragStart={(e) => {
                      dragRef.current = i;
                      setDrag(i);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', f.label);
                      const row = e.currentTarget.parentElement;
                      if (row) e.dataTransfer.setDragImage(row, 12, 12);
                    }}
                    onDragEnd={() => {
                      dragRef.current = null;
                      setDrag(null);
                      setOver(null);
                    }}
                    title={t('fill_drag')}
                    aria-hidden
                    className={`shrink-0 select-none text-slate-300 ${busy ? '' : 'cursor-grab hover:text-slate-600 active:cursor-grabbing'}`}
                  >
                    ⠿
                  </span>
                  <span className="w-5 shrink-0 text-right text-slate-400">{i + 1}</span>
                  <span className="w-4 shrink-0 text-center text-slate-400" title={t(`fill_kind_${f.kind}`)}>
                    {KIND_ICON[f.kind]}
                  </span>
                  <button
                    onClick={() => void locate(f)}
                    title={`${labelText(f) || t('fill_no_label')} — ${t('fill_locate')}`}
                    className="w-[38%] shrink-0 truncate text-left hover:text-blue-700 hover:underline"
                  >
                    {labelText(f) || <span className="text-slate-400">{t('fill_no_label')}</span>}
                  </button>
                  {f.kind === 'click' ? (
                    <span className="min-w-0 flex-1 truncate text-slate-400" title={t('fill_click_hint')}>
                      {t('fill_click_hint')}
                    </span>
                  ) : f.kind === 'checkbox' || f.kind === 'radio' ? (
                    <span className="flex-1">
                      <input
                        type="checkbox"
                        checked={f.value === 'true'}
                        onChange={(e) => setField(current, f.id, { value: String(e.target.checked) }, true)}
                        aria-label={f.label}
                      />
                    </span>
                  ) : f.value.includes('\n') ? (
                    // multi-line value (textarea) — an <input> would drop the line breaks
                    <textarea
                      value={f.value}
                      rows={Math.min(f.value.split('\n').length, 4)}
                      onChange={(e) => setField(current, f.id, { value: e.target.value })}
                      aria-label={f.label}
                      spellCheck={false}
                      className="min-w-0 flex-1 resize-y rounded border border-slate-300 bg-transparent px-1.5 py-0.5 font-mono focus:border-blue-500 focus:outline-none"
                    />
                  ) : (
                    <>
                    {f.kind === 'combo' && (f.search !== undefined || r?.status === 'no_option') && (
                      // D12: typed into the list's search box first
                      <input
                        value={f.search ?? ''}
                        onChange={(e) => setField(current, f.id, { search: e.target.value })}
                        placeholder={t('fill_search')}
                        title={t('fill_search_title')}
                        aria-label={`${f.label} — ${t('fill_search')}`}
                        spellCheck={false}
                        className="w-0 min-w-0 flex-1 rounded border border-blue-300 bg-transparent px-1.5 py-0.5 font-mono focus:border-blue-500 focus:outline-none"
                      />
                    )}
                    <input
                      type={f.secret ? 'password' : 'text'}
                      value={f.value}
                      placeholder={f.search ? t('fill_search_first') : undefined}
                      onChange={(e) => setField(current, f.id, { value: e.target.value })}
                      aria-label={f.label}
                      spellCheck={false}
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-1.5 py-0.5 font-mono focus:border-blue-500 focus:outline-none"
                    />
                    </>
                  )}
                  <span className={`w-4 shrink-0 text-center ${shown?.cls ?? ''}`} title={shown ? `${t(shown.text)}${r?.detail ? ` — ${r.detail}` : ''}` : ''}>
                    {shown?.icon ?? ''}
                  </span>
                  <button
                    className={iconBtn}
                    disabled={i === 0 || busy}
                    onClick={() => move(current, i, i - 1)}
                    title={t('fill_up')}
                    aria-label={t('fill_up')}
                  >
                    ↑
                  </button>
                  <button
                    className={iconBtn}
                    disabled={busy}
                    onClick={() => update({ ...current, fields: current.fields.filter((x) => x.id !== f.id) }, true)}
                    title={t('fill_remove')}
                    aria-label={t('fill_remove')}
                  >
                    ✕
                  </button>
                  {(r?.status === 'no_nav' || r?.status === 'no_secret') && (
                    <p className="basis-full pl-12 text-[11px] text-amber-700 dark:text-amber-400">{t(RESULT[r.status].text)}</p>
                  )}
                  {r?.status === 'no_option' && (
                    // what the list showed — tells "loaded nothing" from "the value is spelt differently"
                    <p className="basis-full pl-12 text-[11px] text-amber-700 dark:text-amber-400">
                      {r.seen?.length ? t('fill_seen', r.seen.join(' · ')) : t('fill_seen_none')}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

const HELP_GENERATORS: [string, string][] = [
  ['{{random.number:4}}', 'fill_gen_number'],
  ['{{random.voen}}', 'fill_gen_voen'],
  ['{{random.text:6}}', 'fill_gen_text'],
  ['{{random.pick:Bakı|Gəncə}}', 'fill_gen_pick'],
  ['{{today}}  {{today:+3}}', 'fill_gen_today'],
];

/** D11: the rows below were done on this URL. */
function PageLine({ url }: { url: string }) {
  // the end of the path tells the step; the query is mostly numbers of the application (D13)
  const parts = url.replace(/\?[^#]*/, '').split('/').filter(Boolean);
  const short = parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : `/${parts.join('/')}`;
  return (
    <p className="basis-full truncate pt-0.5 font-mono text-[11px] text-blue-700 dark:text-blue-400" title={url}>
      📄 {short}
    </p>
  );
}

/** D11: what ⏺ has written down so far — read only, the newest one in view. */
function RecSteps({ fields }: { fields: FillField[] }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // braces: newer Chrome returns a Promise here, which React would take for a cleanup function
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [fields.length]);
  if (fields.length === 0) return <p className="px-3 py-6 text-center text-slate-400">{t('fill_rec_wait')}</p>;
  return (
    <ol className="divide-y divide-slate-100">
      {fields.map((f, i) => (
        <li key={f.id} className="flex flex-wrap items-center gap-1.5 px-3 py-1">
          {f.url && f.url !== fields[i - 1]?.url && <PageLine url={f.url} />}
          <span className="w-5 shrink-0 text-right text-slate-400">{i + 1}</span>
          <span className="w-4 shrink-0 text-center text-slate-400" title={t(`fill_kind_${f.kind}`)}>
            {KIND_ICON[f.kind]}
          </span>
          <span className="w-[38%] shrink-0 truncate">{labelText(f) || t('fill_no_label')}</span>
          <span className="min-w-0 flex-1 truncate font-mono text-slate-500">
            {f.secret ? t('fill_rec_secret') : f.kind === 'click' ? '' : f.search ? `🔍 ${f.search} → ${f.value}` : f.value}
          </span>
        </li>
      ))}
      <li ref={end} />
    </ol>
  );
}

/** Collapsible usage guide under the toolbar — closed by default (like State / Postman). */
function FillHelp() {
  return (
    <details className="group border-b border-slate-200">
      <summary className="flex cursor-pointer select-none list-none items-center gap-1 px-3 py-1.5 text-slate-500 hover:text-slate-800 [&::-webkit-details-marker]:hidden">
        <span className="inline-block w-3 text-[10px] transition-transform group-open:rotate-90">▸</span>
        {t('fill_help_title')}
      </summary>
      <div className="space-y-2 px-3 pb-3 text-slate-600">
        <ol className="list-decimal space-y-1 pl-4">
          {['fill_help_8', 'fill_help_1', 'fill_help_2', 'fill_help_6', 'fill_help_3', 'fill_help_4', 'fill_help_5', 'fill_help_7'].map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ol>
        <p className="font-medium">{t('fill_help_gen')}</p>
        <ul className="space-y-1">
          {HELP_GENERATORS.map(([code, text]) => (
            <li key={code} className="flex flex-wrap items-baseline gap-1.5">
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px]">{code}</code>
              <span>{t(text)}</span>
            </li>
          ))}
        </ul>
        <p className="text-slate-500">{t('fill_help_note')}</p>
      </div>
    </details>
  );
}
