import { useEffect, useRef, useState, type DragEvent } from 'react';
import { t } from '../shared/i18n';
import type {
  PanelMessage,
  PostmanCase,
  PostmanCaseSet,
  PostmanItem,
  PostmanRequest,
  PostmanResponse,
  PostmanGroup,
  PostmanGroupFile,
  PostmanImportResult,
  PostmanRow,
  PostmanRun,
  PostmanRunStep,
  PostmanToken,
  PostmanTokenResult,
  PostmanVars,
  ToastKind,
} from '../shared/types';
import { activeTabId } from './activeTab';
import { JsonTree } from './JsonTree';
import { ResizableBox } from './ResizableBox';
import { useSplitLayout } from './useSplitLayout';
import { PostmanGroupDialog } from './PostmanGroupDialog';
import { GroupTokenDialog } from './GroupTokenDialog';
import { ScriptDialog, type Scripts } from './ScriptDialog';
import { CaseDialog } from './CaseDialog';
import { download, fileStamp, safeFileName } from './download';

const send = <T,>(msg: PanelMessage) => chrome.runtime.sendMessage(msg) as Promise<T>;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

/** R11 drag & drop payload types (lower case — dataTransfer.types is lower-cased). */
const GROUP_MIME = 'application/x-apilens-group';
const ITEM_MIME = 'application/x-apilens-item';
/** R15: a module is dragged — it only moves on the top level. */
const MODULE_MIME = 'application/x-apilens-module';
type DropTarget = { kind: 'before' | 'after' | 'into'; id: string } | { kind: 'ungroup' } | null;

/**
 * F-011 "Postman" tab: requests sent here with ✈ (from "Network" / "Saxlanmışlar", always
 * possible) — edit and send again from inside the page of the active tab. Its own Enable /
 * Disable button gates ONLY Send; the list lives in memory and is gone when the panel closes.
 * 🔑 Token (R10) finds the app's token, keeps it forever and applies it to every request.
 * 📁 Groups (R11): groups first, then "Qrupsuz" items.
 */
export function PostmanTab({
  enabled,
  rows,
  token,
  groups,
  runs,
  onToast,
}: {
  enabled: boolean;
  rows: PostmanRow[];
  token: PostmanToken | null;
  groups: PostmanGroup[];
  runs: Record<string, PostmanRun>;
  onToast: (text: string, kind?: ToastKind) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  /** Run panels closed with ✕: group id → the run (its `at`) that was closed. A new ▶ run shows it again. */
  const [closedRuns, setClosedRuns] = useState<Record<string, number>>({});
  // A run that ended with every step ✓ closes by itself after 2 s; a failed / stopped one stays.
  // Keyed by "group:at" so frequent state broadcasts do not restart the timer.
  const doneKey = Object.entries(runs)
    .filter(([id, r]) => !r.running && !r.stopped && r.steps.every((st) => st.state === 'ok') && closedRuns[id] !== r.at)
    .map(([id, r]) => `${id}:${r.at}`)
    .join('|');
  useEffect(() => {
    if (!doneKey) return;
    const timer = setTimeout(() => {
      const next = Object.fromEntries(doneKey.split('|').map((k) => [k.slice(0, k.lastIndexOf(':')), Number(k.slice(k.lastIndexOf(':') + 1))]));
      setClosedRuns((prev) => ({ ...prev, ...next }));
    }, 2000);
    return () => clearTimeout(timer);
  }, [doneKey]);
  // Wide separate window → DevTools-like split view, same as the "Network" tab (D6):
  // a clicked API opens on the right instead of under its row.
  const { split, leftWidth, startResize } = useSplitLayout();
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeRow = split ? rows.find((r) => r.id === activeId) : undefined;
  /** Opened groups / modules — all start closed (2.6.3). */
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const openGroup = (id: string) => setOpenGroups((prev) => new Set(prev).add(id));
  /** Group / module dialog: null = closed, a group = edit it, otherwise create (R15: module / in a module). */
  const [dialog, setDialog] = useState<PostmanGroup | { module?: boolean; parentId?: string } | null>(null);
  /** R12: group whose own token is being edited. */
  const [tokenGroup, setTokenGroup] = useState<PostmanGroup | null>(null);
  /** Drag & drop (R11): where the dragged group / item would land — for the highlight. */
  const [drop, setDrop] = useState<DropTarget>(null);
  /** Group whose ✕ was pressed — its header asks "silinsin? Bəli / Xeyr". */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const toggle = (set: typeof setOpen, id: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** R12 / R15: token value the item gets from its group, or from the group's module. */
  const groupTokenOf = (groupId?: string) => {
    const g = groups.find((x) => x.id === groupId);
    return g?.token?.value ?? groups.find((x) => x.id === g?.parentId)?.token?.value;
  };
  // remount the form when the token it shows changes (global 🔑, group token, group move)
  const tokenKeyOf = (row: PostmanRow) => `${token?.at ?? 0}|${row.groupId ?? ''}|${groupTokenOf(row.groupId) ?? ''}`;
  const ungrouped = rows.filter((r) => r.groupId === undefined || !groups.some((g) => g.id === r.groupId));
  const itemRow = (row: PostmanRow, index?: number) => (
    <PostmanItemRow
      key={row.id}
      row={row}
      index={index}
      drop={drop && 'id' in drop && drop.id === row.id ? drop.kind : null}
      onItemDragOver={(e) => {
        // R13: order inside a group — upper half = in front of this item, lower = after it
        if (row.groupId === undefined || !e.dataTransfer.types.includes(ITEM_MIME)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        setDrop({ kind: half(e), id: row.id });
      }}
      onItemDrop={(e) => {
        const itemId = e.dataTransfer.getData(ITEM_MIME);
        if (row.groupId === undefined || !itemId) return;
        e.preventDefault();
        e.stopPropagation();
        setDrop(null);
        const list = rows.filter((r) => r.groupId === row.groupId);
        const i = list.findIndex((r) => r.id === row.id);
        const beforeId = half(e) === 'before' ? row.id : (list[i + 1]?.id ?? null);
        if (itemId !== row.id) void send({ type: 'POSTMAN_ITEM_GROUP', id: itemId, groupId: row.groupId, beforeId });
      }}
      open={split ? row.id === activeId : open.has(row.id)}
      inline={!split}
      onToggle={() => (split ? setActiveId(row.id === activeId ? null : row.id) : toggle(setOpen, row.id))}
      enabled={enabled}
      tokenKey={tokenKeyOf(row)}
      onDragEnd={() => setDrop(null)}
    />
  );

  /** R13 ▶: run the group in the active tab. */
  const runGroup = async (g: PostmanGroup) => {
    const tabId = await activeTabId();
    if (tabId === undefined) return onToast(t('postman_no_tab'), 'error');
    const res = await send<{ ok: boolean; error?: string } | null>({ type: 'POSTMAN_GROUP_RUN', id: g.id, tabId });
    if (res && !res.ok) onToast(t(`postman_run_err_${res.error ?? 'not_found'}`), 'error');
    else openGroup(g.id); // show the steps
  };

  /** R14 ⬇: the group as a .apilens.json file (tokens removed by the background). */
  const exportGroup = async (g: PostmanGroup) => {
    const file = await send<PostmanGroupFile | null>({ type: 'POSTMAN_GROUP_EXPORT', id: g.id });
    if (!file) return onToast(t('postman_export_fail'), 'error');
    download(`${safeFileName(g.name)}_${fileStamp()}.apilens.json`, JSON.stringify(file, null, 2));
    const count = file.group.items.length + (file.group.groups ?? []).reduce((n, x) => n + x.items.length, 0);
    onToast(t('postman_export_ok', [g.name, String(count)]), 'success');
  };

  /** R14 ⬆: a colleague's file → a new group with its APIs and scripts. */
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return onToast(t('postman_import_invalid'), 'error');
    }
    const res = await send<PostmanImportResult | null>({ type: 'POSTMAN_GROUP_IMPORT', data });
    if (res?.ok) onToast(t('postman_import_ok', [res.name, String(res.count)]), 'success');
    else onToast(t('postman_import_invalid'), 'error');
  };
  const importInput = useRef<HTMLInputElement>(null);

  /** Upper half → in front of it, lower half → after it. */
  const half = (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  };
  /** R15: a group dragged over a module — top quarter before, bottom quarter after, else into. */
  const third = (e: DragEvent<HTMLElement>): 'before' | 'after' | 'into' => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - r.top;
    const edge = Math.min(14, r.height / 4);
    return y < edge ? 'before' : y > r.height - edge ? 'after' : 'into';
  };
  const leave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
  };
  const modules = groups.filter((g) => g.kind === 'module');
  /** R15: the module a group is in (only if that module still exists). */
  const parentOf = (g: PostmanGroup) => (g.parentId && modules.some((m) => m.id === g.parentId) ? g.parentId : null);
  /** Groups / modules on the same level as `g` (top level or inside the same module). */
  const siblings = (g: PostmanGroup) => groups.filter((x) => parentOf(x) === parentOf(g));
  const dropZone = (e: DragEvent<HTMLElement>, g: PostmanGroup) => {
    const types = e.dataTransfer.types;
    if (types.includes(MODULE_MIME)) return parentOf(g) === null ? half(e) : null; // modules: top level only
    if (types.includes(GROUP_MIME)) return g.kind === 'module' ? third(e) : half(e);
    if (types.includes(ITEM_MIME)) return 'into';
    return null;
  };
  const onGroupDragOver = (e: DragEvent<HTMLElement>, g: PostmanGroup) => {
    const kind = dropZone(e, g);
    if (!kind) return; // e.g. a module over a group inside a module → its module handles it
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    setDrop({ kind, id: g.id });
  };
  const onGroupDrop = (e: DragEvent<HTMLElement>, g: PostmanGroup) => {
    const kind = dropZone(e, g);
    if (!kind) return;
    e.preventDefault();
    e.stopPropagation();
    setDrop(null);
    const groupId = e.dataTransfer.getData(MODULE_MIME) || e.dataTransfer.getData(GROUP_MIME);
    const itemId = e.dataTransfer.getData(ITEM_MIME);
    if (groupId) {
      if (groupId === g.id) return;
      if (kind === 'into') {
        void send({ type: 'POSTMAN_GROUP_MOVE', id: groupId, beforeId: null, parentId: g.id });
        openGroup(g.id);
        return;
      }
      const level = siblings(g);
      const i = level.findIndex((x) => x.id === g.id);
      const beforeId = kind === 'before' ? g.id : (level[i + 1]?.id ?? null);
      void send({ type: 'POSTMAN_GROUP_MOVE', id: groupId, beforeId, parentId: parentOf(g) });
    } else if (itemId) {
      void send({ type: 'POSTMAN_ITEM_GROUP', id: itemId, groupId: g.id });
    }
  };

  /** One group or module (a module renders its groups inside). */
  const renderGroup = (g: PostmanGroup) => {
    const isModule = g.kind === 'module';
    const items = rows.filter((r) => r.groupId === g.id);
    const children = isModule ? groups.filter((c) => parentOf(c) === g.id) : [];
    const total = items.length + children.reduce((n, c) => n + rows.filter((r) => r.groupId === c.id).length, 0);
    const isOpen = openGroups.has(g.id);
    const here = drop && 'id' in drop && drop.id === g.id ? drop.kind : null;
    const run = isModule ? undefined : runs[g.id];
    const iconBtn = 'shrink-0 rounded px-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800';
    return (
      <section
        key={g.id}
        onDragOver={(e) => onGroupDragOver(e, g)}
        onDragLeave={leave}
        onDrop={(e) => onGroupDrop(e, g)}
        className={`border-y-2 border-t-transparent border-b-slate-200 ${
          here === 'before'
            ? 'border-t-blue-500'
            : here === 'after'
              ? 'border-b-blue-500'
              : here === 'into'
                ? 'bg-blue-50/60 outline outline-2 -outline-offset-2 outline-blue-400 dark:bg-blue-500/10'
                : ''
        }`}
      >
        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation(); // a group inside a module: not its module
            e.dataTransfer.setData(isModule ? MODULE_MIME : GROUP_MIME, g.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => setDrop(null)}
          onClick={() => toggle(setOpenGroups, g.id)}
          title={isModule ? t('postman_module_drag') : t('postman_group_drag')}
          className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs ${
            isModule ? 'bg-slate-100 hover:bg-slate-200/70' : 'bg-slate-50 hover:bg-slate-100'
          }`}
        >
          <span aria-hidden="true" className="cursor-grab text-slate-400 active:cursor-grabbing">
            ⠿
          </span>
          <span className={`inline-block text-slate-400 transition-transform duration-300 ${isOpen ? 'rotate-90' : ''}`}>
            ▸
          </span>
          <span aria-hidden="true">{isModule ? '📦' : '📁'}</span>
          {confirmDelete === g.id ? (
            // Delete asks first — goes with all its items (2.5.27), a module with its groups (R15)
            <span onClick={(e) => e.stopPropagation()} className="flex min-w-0 flex-1 items-center justify-end gap-1">
              <span className="min-w-0 truncate text-red-600 dark:text-red-400">
                {isModule
                  ? t('postman_module_delete_confirm', [g.name, String(children.length), String(total)])
                  : t('postman_group_delete_confirm', [g.name, String(items.length)])}
              </span>
              <button
                onClick={() => {
                  setConfirmDelete(null);
                  void send({ type: 'POSTMAN_GROUP_DELETE', id: g.id });
                }}
                className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-white hover:bg-red-500"
              >
                {t('common_yes')}
              </button>
              <button
                onClick={() => setConfirmDelete(null)}
                className="shrink-0 rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-200"
              >
                {t('common_no')}
              </button>
            </span>
          ) : (
            <>
              <span className={`min-w-0 flex-1 truncate ${isModule ? 'font-bold uppercase tracking-wide' : 'font-semibold'}`}>{g.name}</span>
              {!isModule &&
                (run?.running ? (
                  <button
                    title={t('postman_run_stop')}
                    aria-label={t('postman_run_stop')}
                    onClick={(e) => {
                      e.stopPropagation();
                      void send({ type: 'POSTMAN_GROUP_STOP', id: g.id });
                    }}
                    className="mr-4 shrink-0 rounded px-1.5 text-red-600 hover:bg-red-50"
                  >
                    ■
                  </button>
                ) : (
                  <button
                    title={enabled ? t('postman_run') : t('postman_send_disabled')}
                    aria-label={t('postman_run')}
                    disabled={!enabled || items.length === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      void runGroup(g);
                    }}
                    className="mr-4 shrink-0 rounded px-1.5 text-green-700 hover:bg-green-50 disabled:opacity-30 dark:text-green-400"
                  >
                    ▶
                  </button>
                ))}
              {/* the other actions hide behind "…": hover (or keyboard focus) opens them, 0.3 s */}
              <span
                onClick={(e) => e.stopPropagation()}
                className="group/actions flex shrink-0 items-center"
              >
                <span
                  aria-hidden="true"
                  title={t('postman_actions')}
                  className="max-w-6 overflow-hidden px-1 text-slate-400 transition-all duration-300 group-focus-within/actions:max-w-0 group-focus-within/actions:px-0 group-focus-within/actions:opacity-0 group-hover/actions:max-w-0 group-hover/actions:px-0 group-hover/actions:opacity-0"
                >
                  …
                </span>
                <span className="flex max-w-0 items-center overflow-hidden whitespace-nowrap opacity-0 transition-all duration-300 group-focus-within/actions:max-w-48 group-focus-within/actions:opacity-100 group-hover/actions:max-w-48 group-hover/actions:opacity-100">
                  <button
                    title={t('postman_export_title')}
                    aria-label={t('postman_export_title')}
                    disabled={total === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      void exportGroup(g);
                    }}
                    className="shrink-0 rounded px-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-30"
                  >
                    ⬇
                  </button>
                  <button
                    title={
                      g.token
                        ? t('postman_gtoken_has', `${g.token.header}: ${g.token.value.slice(0, 24)}…`)
                        : t('postman_gtoken_none')
                    }
                    aria-label={t('postman_gtoken_button')}
                    onClick={(e) => {
                      e.stopPropagation();
                      setTokenGroup(g);
                    }}
                    className={`shrink-0 rounded px-1 hover:bg-slate-200 ${g.token ? '' : 'opacity-40 grayscale hover:opacity-100'}`}
                  >
                    🔑
                  </button>
                  {isModule && (
                    <button
                      title={t('postman_module_add_group')}
                      aria-label={t('postman_module_add_group')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDialog({ parentId: g.id });
                      }}
                      className={iconBtn}
                    >
                      ＋📁
                    </button>
                  )}
                  <button
                    title={isModule ? t('postman_module_edit') : t('postman_group_edit')}
                    aria-label={isModule ? t('postman_module_edit') : t('postman_group_edit')}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDialog(g);
                    }}
                    className={iconBtn}
                  >
                    ＋
                  </button>
                  <button
                    title={isModule ? t('postman_module_delete') : t('postman_group_delete')}
                    aria-label={isModule ? t('postman_module_delete') : t('postman_group_delete')}
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDelete(g.id);
                    }}
                    className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ✕
                  </button>
                    </span>
              </span>
            </>
          )}
        </div>
        {/* open / close slides in 0.3 s (grid rows 0fr ⇄ 1fr); closed = inert, no focus */}
        <div
          inert={!isOpen}
          className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
        >
          <div className="min-h-0 overflow-hidden">
          {/* the body: height follows the content; drag the bottom edge to make it taller /
              shorter (kept per group), double-click → auto again */}
          <ResizableBox defaultMax={null} storageKey={`apilens.groupHeight.${g.id}`}>
            {(run || g.vars) && closedRuns[g.id] !== (run?.at ?? 0) && (
              <RunPanel
                group={g}
                run={run}
                onClose={() => setClosedRuns((prev) => ({ ...prev, [g.id]: run?.at ?? 0 }))}
              />
            )}
            {isModule && children.length > 0 && (
              <div className="border-l-2 border-slate-200 pl-3">{children.map(renderGroup)}</div>
            )}
            {items.length === 0 ? (
              children.length === 0 && (
                <p className="px-3 py-2 pl-9 text-xs text-slate-400">
                  {isModule ? t('postman_module_empty') : t('postman_group_empty')}
                </p>
              )
            ) : (
              <ul className="divide-y divide-slate-100 pl-4">
                {/* only a group's APIs are numbered — it is the ▶ order; a module has no ▶ */}
                {items.map((r, i) => itemRow(r, isModule ? undefined : i))}
              </ul>
            )}
          </ResizableBox>
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar: ＋ Yeni qrup on the left · status + Enable / Disable on the right */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 text-xs max-[500px]:text-[10px]">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setDialog({ module: true })}
            title={t('postman_module_new_title')}
            className="rounded border border-slate-300 px-2 py-1 text-slate-600 max-[500px]:px-1.5 max-[500px]:py-0.5 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white"
          >
            ＋ {t('postman_module_new')}
          </button>
          <button
            onClick={() => setDialog({})}
            className="rounded border border-slate-300 px-2 py-1 text-slate-600 max-[500px]:px-1.5 max-[500px]:py-0.5 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white"
          >
            ＋ {t('postman_group_new')}
          </button>
          <button
            onClick={() => importInput.current?.click()}
            title={t('postman_import_title')}
            className="rounded border border-slate-300 px-2 py-1 text-slate-600 max-[500px]:px-1.5 max-[500px]:py-0.5 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white"
          >
            ⬆ {t('postman_import')}
          </button>
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              void importFile(e.target.files?.[0]);
              e.target.value = ''; // the same file can be chosen again
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          {enabled && (
            <span className="flex items-center gap-1.5 text-slate-500">
              <span className="h-2 w-2 rounded-full bg-green-500" />
              {t('postman_status_on')}
            </span>
          )}
          <button
            onClick={() => send({ type: enabled ? 'POSTMAN_DISABLE' : 'POSTMAN_ENABLE' })}
            className={`rounded border px-3 py-1 font-medium text-white max-[500px]:px-2 max-[500px]:py-0.5 ${
              enabled
                ? 'border-gray-900 bg-gray-800 hover:bg-gray-700 dark:border-gray-700 dark:bg-gray-600 dark:hover:bg-gray-500'
                : 'border-[oklch(0.18_0.08_263.35)] bg-[oklch(0.27_0.11_263.35)] hover:bg-[oklch(0.4_0.17_263.22)]'
            }`}
          >
            {enabled ? t('postman_disable') : t('postman_enable')}
          </button>
        </div>
      </div>
      <PostmanHelp />

      <div className="flex min-h-0 flex-1">
      <div
        className="min-w-0 overflow-y-auto"
        style={activeRow ? { width: leftWidth, flexShrink: 0 } : { flex: 1 }}
      >
        {rows.length === 0 && groups.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400">{t('postman_empty')}</p>
        ) : (
          <>
            {groups.filter((g) => parentOf(g) === null).map(renderGroup)}
            <div
              onDragOver={(e) => {
                const types = e.dataTransfer.types;
                if (groups.length === 0 || !(types.includes(ITEM_MIME) || types.includes(GROUP_MIME))) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDrop({ kind: 'ungroup' });
              }}
              onDragLeave={leave}
              onDrop={(e) => {
                e.preventDefault();
                setDrop(null);
                const itemId = e.dataTransfer.getData(ITEM_MIME);
                const groupId = e.dataTransfer.getData(GROUP_MIME);
                if (itemId) void send({ type: 'POSTMAN_ITEM_GROUP', id: itemId, groupId: null });
                else if (groupId) void send({ type: 'POSTMAN_GROUP_MOVE', id: groupId, beforeId: null, parentId: null });
              }}
              className={
                drop?.kind === 'ungroup'
                  ? 'bg-blue-50/60 outline outline-2 -outline-offset-2 outline-blue-400 dark:bg-blue-500/10'
                  : ''
              }
            >
              {groups.length > 0 && (
                <h3 className="bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-500">
                  {t('postman_group_none')} · {ungrouped.length}
                </h3>
              )}
              <ul className="divide-y divide-slate-100">{ungrouped.map((r) => itemRow(r))}</ul>
            </div>
          </>
        )}
      </div>
      {activeRow && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={startResize}
            className="w-1 shrink-0 cursor-col-resize bg-slate-200 hover:bg-blue-400"
          />
          <section className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate text-xs">
                <span className="font-semibold">{activeRow.method}</span>
                <span className="ml-2 font-mono text-slate-600">{activeRow.name}</span>
                {groups.find((g) => g.id === activeRow.groupId) && (
                  <span className="ml-2 text-slate-400">· {groups.find((g) => g.id === activeRow.groupId)?.name}</span>
                )}
              </span>
              <button
                title={t('detail_close')}
                aria-label={t('detail_close')}
                onClick={() => setActiveId(null)}
                className="flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-800"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pt-3">
              <PostmanEditor key={`${activeRow.id}|${tokenKeyOf(activeRow)}`} id={activeRow.id} enabled={enabled} />
            </div>
          </section>
        </>
      )}
      </div>

      {dialog && (
        <PostmanGroupDialog
          group={'id' in dialog ? dialog : undefined}
          module={'id' in dialog ? undefined : dialog.module}
          parentId={'id' in dialog ? undefined : dialog.parentId}
          modules={groups.filter((g) => g.kind === 'module')}
          ungrouped={ungrouped}
          onClose={() => setDialog(null)}
        />
      )}
      {tokenGroup && (
        <GroupTokenDialog group={tokenGroup} global={token} onClose={() => setTokenGroup(null)} />
      )}
    </div>
  );
}

/** One request row + its edit form when open. The row (not the form) can be dragged. */
function PostmanItemRow(props: {
  row: PostmanRow;
  open: boolean;
  /** false in the split view: the form is shown in the right pane, not under the row. */
  inline: boolean;
  onToggle: () => void;
  enabled: boolean;
  /** Changes when the token of this item changes — remounts the form to show it. */
  tokenKey: string;
  onDragEnd: () => void;
  /** R13: place in its group (▶ order) — shown as "1.", none for ungrouped. */
  index?: number;
  /** R13: an item dragged over this row lands before / after it. */
  drop: 'before' | 'after' | 'into' | null;
  onItemDragOver: (e: DragEvent<HTMLElement>) => void;
  onItemDrop: (e: DragEvent<HTMLElement>) => void;
}) {
  const { row, open } = props;
  return (
    <li
      onDragOver={props.onItemDragOver}
      onDrop={props.onItemDrop}
      className={`${
        props.drop === 'before' ? '!border-t-2 !border-t-blue-500' : props.drop === 'after' ? '!border-b-2 !border-b-blue-500' : ''
      } ${open ? (props.inline ? 'bg-slate-50/60' : 'bg-blue-50 dark:bg-blue-500/15') : ''}`}
    >
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(ITEM_MIME, row.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={props.onDragEnd}
        onClick={props.onToggle}
        title={row.url}
        className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-slate-50"
      >
        <span
          aria-hidden="true"
          title={t('postman_item_drag')}
          className="cursor-grab text-slate-300 active:cursor-grabbing"
        >
          ⠿
        </span>
        <span className="text-slate-400">{props.inline ? (open ? '▾' : '▸') : '›'}</span>
        {props.index !== undefined && (
          <span className="w-5 shrink-0 text-right text-xs text-slate-400">{props.index + 1}.</span>
        )}
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{row.name}</span>
        {row.caseName && (
          <span
            title={t('postman_case_selected')}
            className="max-w-[8rem] shrink-0 truncate rounded bg-blue-100 px-1.5 text-[10px] text-blue-700"
          >
            {row.caseName}
          </span>
        )}
        {row.scripted && (
          <span title={t('postman_script_has')} aria-label={t('postman_script_has')} className="shrink-0 text-xs">
            🧩
          </span>
        )}
        <span className="w-14 shrink-0 text-xs text-slate-500">{row.method}</span>
        <StatusText status={row.status} failed={row.failed} />
        <button
          title={t('postman_delete')}
          aria-label={t('postman_delete')}
          onClick={(e) => {
            e.stopPropagation();
            void send({ type: 'POSTMAN_DELETE', id: row.id });
          }}
          className="shrink-0 rounded px-1 hover:bg-slate-200"
        >
          🗑
        </button>
      </div>
      {open && props.inline && <PostmanEditor key={props.tokenKey} id={row.id} enabled={props.enabled} />}
    </li>
  );
}


function StatusText({ status, failed }: { status?: number; failed?: boolean }) {
  const isError = failed || (status ?? 0) >= 400;
  return (
    <span
      className={`w-10 shrink-0 text-xs ${isError ? 'font-semibold text-red-600 dark:text-red-400' : 'text-slate-700'}`}
    >
      {failed ? t('list_failed') : (status ?? '—')}
    </span>
  );
}

/**
 * Edit form + Send + last response of one item. Edits are kept (R3), saved as you type.
 * Editing always works; Send only while the tab is enabled (R6).
 */
function PostmanEditor({ id, enabled }: { id: string; enabled: boolean }) {
  const [req, setReq] = useState<PostmanRequest | null>(null);
  const [last, setLast] = useState<PostmanResponse | undefined>();
  const [sending, setSending] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** R13: pre / post scripts — saved as you type, like the form. */
  const [scripts, setScripts] = useState({ pre: '', post: '' });
  /** R13: the 🧩 popup (two tabs) is open. */
  const [scriptOpen, setScriptOpen] = useState(false);
  /** R16: this API's cases + the selected one; the ⚙ popup. */
  const [cases, setCases] = useState<PostmanCase[]>([]);
  const [caseId, setCaseId] = useState<string | null>(null);
  /** R17: extra case groups (each its own dropdown). */
  const [sets, setSets] = useState<PostmanCaseSet[]>([]);
  /** Open case popup: 'main' = the first list, otherwise an extra group's id. */
  const [caseOpen, setCaseOpen] = useState<string | null>(null);
  const [name, setName] = useState('');
  /** Request tab: Body | Headers | Case-lər | Skript — the last one used opens next time too. */
  const [tab, setTab] = useState<EditorTab>(() => readEditorTab());
  const chooseTab = (next: EditorTab) => {
    setTab(next);
    localStorage.setItem(EDITOR_TAB_KEY, next);
  };
  const scriptTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    send<PostmanItem | null>({ type: 'POSTMAN_GET', id }).then((item) => {
      if (!item) return;
      setReq(item.edited);
      setLast(item.last);
      setScripts({ pre: item.preScript ?? '', post: item.postScript ?? '' });
      setName(item.name);
      setCases(item.cases ?? []);
      setCaseId(item.caseId ?? null);
      setSets(item.caseSets ?? []);
    });
    return () => {
      clearTimeout(saveTimer.current);
      clearTimeout(scriptTimer.current);
    };
  }, [id]);

  if (!req) return null;

  const update = (next: PostmanRequest) => {
    setReq(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(
      () => void send({ type: 'POSTMAN_UPDATE', id, request: next }),
      300,
    );
  };
  const saveCases = (next: PostmanCase[], selected: string | null) => {
    const id2 = selected && next.some((c) => c.id === selected) ? selected : null;
    setCases(next);
    setCaseId(id2);
    void send({ type: 'POSTMAN_CASES', id, cases: next, caseId: id2 });
  };
  const saveSets = (next: PostmanCaseSet[]) => {
    setSets(next);
    void send({ type: 'POSTMAN_CASE_SETS', id, sets: next });
  };
  const patchSet = (setId: string, patch: Partial<PostmanCaseSet>) =>
    saveSets(sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)));
  /** ＋ Case qrupu: a new empty group, its popup opens at once. */
  const addSet = () => {
    const set: PostmanCaseSet = { id: crypto.randomUUID(), name: `${t('postman_case')} ${sets.length + (cases.length ? 2 : 1)}`, cases: [] };
    saveSets([...sets, set]);
    setCaseOpen(set.id);
  };
  const openSet = sets.find((s) => s.id === caseOpen);
  const saveScripts = (next: Scripts) => {
    clearTimeout(scriptTimer.current);
    setScripts(next);
    void send({ type: 'POSTMAN_SCRIPTS', id, ...next });
  };
  /** Typing in the Skript tab: saved 300 ms after the last key, like the form. */
  const typeScripts = (next: Scripts) => {
    setScripts(next);
    clearTimeout(scriptTimer.current);
    scriptTimer.current = setTimeout(() => void send({ type: 'POSTMAN_SCRIPTS', id, ...next }), 300);
  };
  const setHeader = (i: number, pair: [string, string]) =>
    update({ ...req, headers: req.headers.map((h, j) => (j === i ? pair : h)) });

  const onSend = async () => {
    clearTimeout(saveTimer.current);
    clearTimeout(scriptTimer.current);
    setSending(true);
    try {
      await send({ type: 'POSTMAN_UPDATE', id, request: req });
      await send({ type: 'POSTMAN_SCRIPTS', id, ...scripts });
      const tabId = await activeTabId();
      if (tabId === undefined) {
        setLast({ error: t('postman_no_tab'), ms: 0, at: Date.now() });
        return;
      }
      const res = await send<PostmanResponse | null>({ type: 'POSTMAN_SEND', id, tabId });
      if (res) setLast(res); // null = disabled meanwhile / deleted
    } finally {
      setSending(false);
    }
  };

  const onReset = async () => {
    clearTimeout(saveTimer.current);
    const item = await send<PostmanItem | null>({ type: 'POSTMAN_RESET', id });
    if (item) setReq(item.edited);
  };

  const trimmed = req.body.trim();
  const looksJson = trimmed.startsWith('{') || trimmed.startsWith('[');
  const invalidJson = looksJson && !isJson(trimmed);
  const input =
    'rounded border border-slate-300 bg-transparent px-2 py-1 font-mono text-xs focus:border-blue-500 focus:outline-none';

  /** Case lists that have cases — their pickers sit under the URL (always visible). */
  const pickers = [
    ...(cases.length ? [{ key: 'main', label: t('postman_case'), cases, caseId, pick: (c: string | null) => saveCases(cases, c) }] : []),
    ...sets
      .filter((x) => x.cases.length > 0)
      .map((x) => ({
        key: x.id,
        label: x.name,
        cases: x.cases,
        caseId: x.caseId ?? null,
        pick: (c: string | null) => patchSet(x.id, { caseId: c ?? undefined }),
      })),
  ];
  const caseLists = (cases.length ? 1 : 0) + sets.length;
  const hasScript = scripts.pre.trim() !== '' || scripts.post.trim() !== '';

  return (
    <div className="mx-3 mb-3 space-y-2 rounded border border-slate-200 p-2.5 text-xs">
      {/* 1. request line — method · URL · Send · ↺ (always on top) */}
      <div className="flex gap-1.5">
        <select
          value={req.method}
          onChange={(e) => update({ ...req, method: e.target.value })}
          className={`${input} w-24 shrink-0`}
        >
          {(METHODS.includes(req.method) ? METHODS : [req.method, ...METHODS]).map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <input
          value={req.url}
          onChange={(e) => update({ ...req, url: e.target.value })}
          className={`${input} min-w-0 flex-1`}
          spellCheck={false}
        />
        <button
          onClick={onSend}
          disabled={sending || !enabled}
          title={enabled ? undefined : t('postman_send_disabled')}
          className="shrink-0 rounded border border-[oklch(0.18_0.08_263.35)] bg-[oklch(0.27_0.11_263.35)] px-3 py-1 font-medium text-white hover:bg-[oklch(0.4_0.17_263.22)] disabled:opacity-40"
        >
          {sending ? t('postman_sending') : t('postman_send')}
        </button>
        <button
          onClick={onReset}
          title={t('postman_reset')}
          aria-label={t('postman_reset')}
          className="shrink-0 rounded px-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          ↺
        </button>
      </div>
      {!enabled && <p className="text-slate-400">{t('postman_send_disabled')}</p>}

      {/* 2. picked cases — small dropdowns, always visible (they change what is sent) */}
      {pickers.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {pickers.map((p) => {
            const cur = p.cases.find((c) => c.id === p.caseId);
            return (
              <label key={p.key} className="flex min-w-0 max-w-full items-center gap-1">
                <span className="max-w-[10rem] shrink-0 truncate text-slate-500" title={p.label}>
                  🗂 {p.label}
                </span>
                <select
                  value={p.caseId ?? ''}
                  onChange={(e) => p.pick(e.target.value || null)}
                  title={cur ? cur.values.map(([k, v]) => `{{${k}}} = ${v}`).join('\n') : undefined}
                  className={`w-48 min-w-0 max-w-[400px] truncate rounded border px-1.5 py-0.5 text-xs focus:border-blue-500 focus:outline-none ${
                    cur ? 'border-blue-300 bg-blue-50 text-blue-800 dark:bg-blue-500/10 dark:text-blue-300' : 'border-slate-300 bg-transparent'
                  }`}
                >
                  <option value="">{t('postman_case_off')}</option>
                  {p.cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}

      {/* 3. tabs — only the chosen part is shown */}
      <div role="tablist" className="flex gap-0.5 border-b border-slate-200">
        <EditorTabButton id="body" tab={tab} onChoose={chooseTab} label={t('postman_body')} warn={invalidJson} />
        <EditorTabButton id="headers" tab={tab} onChoose={chooseTab} label={t('postman_headers')} count={req.headers.length} />
        <EditorTabButton id="cases" tab={tab} onChoose={chooseTab} label={t('postman_tab_cases')} count={caseLists} />
        <EditorTabButton id="script" tab={tab} onChoose={chooseTab} label={`🧩 ${t('postman_script')}`} dot={hasScript} />
      </div>

      {tab === 'body' && (
        <section className="space-y-1">
          <textarea
            value={req.body}
            onChange={(e) => update({ ...req, body: e.target.value })}
            rows={8}
            spellCheck={false}
            placeholder={t('postman_body_empty')}
            className={`${input} block w-full resize-y`}
          />
          {invalidJson && <p className="text-amber-700 dark:text-amber-400">{t('postman_invalid_json')}</p>}
        </section>
      )}

      {tab === 'headers' && (
        <section className="space-y-1">
          {req.headers.map(([hName, value], i) => (
            <div key={i} className="flex gap-1">
              <input
                value={hName}
                onChange={(e) => setHeader(i, [e.target.value, value])}
                className={`${input} w-2/5 min-w-0`}
                spellCheck={false}
              />
              <input
                value={value}
                onChange={(e) => setHeader(i, [hName, e.target.value])}
                className={`${input} min-w-0 flex-1`}
                spellCheck={false}
              />
              <button
                title={t('postman_remove_header')}
                aria-label={t('postman_remove_header')}
                onClick={() => update({ ...req, headers: req.headers.filter((_, j) => j !== i) })}
                className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
              >
                ✕
              </button>
            </div>
          ))}
          <button
            onClick={() => update({ ...req, headers: [...req.headers, ['', '']] })}
            className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
          >
            + {t('postman_add_header')}
          </button>
        </section>
      )}

      {tab === 'cases' && (
        <section className="space-y-1.5">
          {caseLists === 0 && <p className="text-slate-400">{t('postman_cases_empty')}</p>}
          {/* the first list only when it has cases (old data); new lists = ＋ Case qrupu */}
          {cases.length > 0 && (
            <CaseRow
              label={t('postman_case')}
              cases={cases}
              caseId={caseId}
              onSelect={(c) => saveCases(cases, c)}
              onOpen={() => setCaseOpen('main')}
              onDelete={(cid) => saveCases(cases.filter((c) => c.id !== cid), null)}
            />
          )}
          {/* R17: extra case groups — one dropdown each; their values are added together */}
          {sets.map((x) => (
            <CaseRow
              key={x.id}
              label={x.name}
              cases={x.cases}
              caseId={x.caseId ?? null}
              onSelect={(c) => patchSet(x.id, { caseId: c ?? undefined })}
              onOpen={() => setCaseOpen(x.id)}
              onDelete={(cid) => patchSet(x.id, { cases: x.cases.filter((c) => c.id !== cid), caseId: undefined })}
            />
          ))}
          <button
            type="button"
            onClick={addSet}
            title={t('postman_case_set_new_title')}
            className="rounded px-1.5 py-0.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10"
          >
            ＋ {t('postman_case_set_new')}
          </button>
        </section>
      )}

      {tab === 'script' && (
        <ScriptTab scripts={scripts} onChange={typeScripts} onExpand={() => setScriptOpen(true)} />
      )}

      {caseOpen === 'main' && (
        <CaseDialog
          name={name}
          cases={cases}
          currentId={caseId ?? undefined}
          onSave={saveCases}
          onClose={() => setCaseOpen(null)}
        />
      )}
      {openSet && (
        <CaseDialog
          key={openSet.id}
          name={name}
          setName={openSet.name}
          cases={openSet.cases}
          currentId={openSet.caseId}
          onSave={(next, selected, setName) =>
            patchSet(openSet.id, {
              cases: next,
              caseId: selected && next.some((c) => c.id === selected) ? selected : undefined,
              name: setName ?? openSet.name,
            })
          }
          onDeleteSet={() => saveSets(sets.filter((x) => x.id !== openSet.id))}
          onClose={() => setCaseOpen(null)}
        />
      )}
      {scriptOpen && (
        <ScriptDialog name={name} scripts={scripts} onSave={saveScripts} onClose={() => setScriptOpen(false)} />
      )}

      {/* 4. response */}
      {last && <PostmanResult res={last} />}
    </div>
  );
}

type EditorTab = 'body' | 'headers' | 'cases' | 'script';
const EDITOR_TAB_KEY = 'apilens.postmanTab';
function readEditorTab(): EditorTab {
  const v = localStorage.getItem(EDITOR_TAB_KEY);
  return v === 'headers' || v === 'cases' || v === 'script' ? v : 'body';
}

/** One tab of the request / response: label + count, a green dot (has a script) or ⚠. */
function EditorTabButton<T extends string>(props: {
  id: T;
  tab: T;
  onChoose: (id: T) => void;
  label: string;
  count?: number;
  dot?: boolean;
  warn?: boolean;
  danger?: boolean;
}) {
  const active = props.id === props.tab;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={() => props.onChoose(props.id)}
      className={`-mb-px flex items-center gap-1 border-b-2 px-2.5 py-1 ${
        active
          ? 'border-blue-600 font-semibold text-blue-700 dark:text-blue-400'
          : 'border-transparent text-slate-500 hover:text-slate-800'
      } ${props.danger ? '!text-red-600 dark:!text-red-400' : ''}`}
    >
      {props.label}
      {props.count !== undefined && props.count > 0 && (
        <span className="rounded-full bg-slate-200 px-1.5 text-[10px] text-slate-600">{props.count}</span>
      )}
      {props.dot && <span className="h-1.5 w-1.5 rounded-full bg-green-500" />}
      {props.warn && <span className="text-amber-600">⚠</span>}
    </button>
  );
}

/** Skript tab: "Sorğudan əvvəl | Cavabdan sonra" editor in place; ⤢ opens the big popup. */
function ScriptTab(props: { scripts: Scripts; onChange: (next: Scripts) => void; onExpand: () => void }) {
  const [part, setPart] = useState<'pre' | 'post'>(() =>
    props.scripts.post.trim() && !props.scripts.pre.trim() ? 'post' : 'pre',
  );
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.shiftKey) return; // Tab → two spaces
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart: a, selectionEnd: b, value } = el;
    props.onChange({ ...props.scripts, [part]: `${value.slice(0, a)}  ${value.slice(b)}` });
    requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
  };
  const partButton = (key: 'pre' | 'post', label: string) => (
    <button
      type="button"
      onClick={() => setPart(key)}
      className={`flex items-center gap-1 rounded px-2 py-0.5 ${
        part === key ? 'bg-slate-200 font-medium text-slate-800' : 'text-slate-500 hover:bg-slate-100'
      }`}
    >
      {label}
      {props.scripts[key].trim() !== '' && <span className="h-1.5 w-1.5 rounded-full bg-green-500" />}
    </button>
  );
  return (
    <section className="space-y-1">
      <div className="flex items-center gap-1">
        {partButton('pre', t('postman_script_pre'))}
        {partButton('post', t('postman_script_post'))}
        <span className="flex-1" />
        <button
          type="button"
          onClick={props.onExpand}
          title={t('postman_script_open')}
          className="rounded px-2 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          ⤢ {t('postman_script_expand')}
        </button>
      </div>
      <textarea
        value={props.scripts[part]}
        onChange={(e) => props.onChange({ ...props.scripts, [part]: e.target.value })}
        onKeyDown={onKeyDown}
        rows={8}
        spellCheck={false}
        placeholder={part === 'pre' ? 'req.url += "?x=1";' : 'vars.id = res.json.id;'}
        className="block w-full resize-y rounded border border-slate-300 bg-transparent px-2 py-1 font-mono text-xs focus:border-blue-500 focus:outline-none"
      />
      <p className="text-slate-400">{part === 'pre' ? t('postman_script_pre_hint') : t('postman_script_post_hint')}</p>
    </section>
  );
}

/** R16: "🗂 Case: [▾] ⚙" — pick the variant this API is sent with; ⚙ edits the cases. */
function CaseRow(props: {
  /** "Case" for the first list, the group's name for an extra one (R17). */
  label: string;
  cases: PostmanCase[];
  caseId: string | null;
  onSelect: (id: string | null) => void;
  onOpen: () => void;
  /** 🗑 next to the dropdown: delete the selected case (asks once more). */
  onDelete: (id: string) => void;
}) {
  const current = props.cases.find((c) => c.id === props.caseId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <div className="space-y-1">
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="max-w-[40%] shrink-0 truncate font-semibold text-slate-600" title={props.label}>🗂 {props.label}</span>
      {props.cases.length > 0 && (
        // long case names: the select takes the free width and cuts its text, never wider
        <select
          value={props.caseId ?? ''}
          onChange={(e) => {
            setConfirmDelete(false); // the question was about the previous case
            props.onSelect(e.target.value || null);
          }}
          title={current?.name}
          className="w-0 min-w-0 max-w-[400px] flex-1 truncate rounded border border-slate-300 bg-transparent px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
        >
          <option value="">{t('postman_case_off')}</option>
          {props.cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      {current &&
        (confirmDelete ? (
          <span className="flex shrink-0 items-center gap-1">
            <span className="text-red-600 dark:text-red-400">{t('postman_case_delete_confirm')}</span>
            <button
              type="button"
              onClick={() => {
                props.onDelete(current.id);
                setConfirmDelete(false);
              }}
              className="rounded bg-red-600 px-1.5 py-0.5 text-white hover:bg-red-500"
            >
              {t('common_yes')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-200"
            >
              {t('common_no')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            title={t('postman_case_delete_title')}
            aria-label={t('postman_case_delete_title')}
            className="shrink-0 rounded px-1.5 py-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
          >
            🗑
          </button>
        ))}
      <button
        type="button"
        onClick={props.onOpen}
        title={t('postman_case_edit')}
        className="shrink-0 whitespace-nowrap rounded border border-slate-300 px-2 py-1 text-slate-600 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white"
      >
        ⚙ {props.cases.length ? t('postman_case_edit_short') : t('postman_case_add_first')}
      </button>
    </div>
      {current && current.values.length > 0 && (
        <p
          className="truncate font-mono text-slate-400"
          title={current.values.map(([k, v]) => `{{${k}}} = ${v}`).join('\n')}
        >
          {current.values.map(([k, v]) => `${k}=${v}`).join(' · ')}
        </p>
      )}
    </div>
  );
}

const STEP_ICON: Record<PostmanRunStep['state'], string> = {
  pending: '·',
  running: '⏳',
  ok: '✓',
  fail: '✗',
  skipped: '–',
};

/** R13: steps of the group's last ▶ run + the group's variables. */
function RunPanel({ group, run, onClose }: { group: PostmanGroup; run?: PostmanRun; onClose: () => void }) {
  const vars: PostmanVars = group.vars ?? {};
  const done = run && !run.running;
  return (
    <div className="mx-3 my-1.5 space-y-1.5 rounded border border-slate-200 p-2 text-xs">
      {/* ✕ hides the whole panel (result + vars) once the run is over; the vars are kept */}
      {!run?.running && (
        <button
          title={t('detail_close')}
          aria-label={t('detail_close')}
          onClick={onClose}
          className="float-right -mr-1 -mt-1 flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
        >
          ✕
        </button>
      )}
      {run && (
        <>
          <p className="font-semibold text-slate-600">
            {run.running
              ? t('postman_run_running')
              : run.stopped
                ? t('postman_run_stopped')
                : t('postman_run_done')}
          </p>
          <ol className="space-y-0.5">
            {run.steps.map((s, i) => (
              <li key={s.id} className="flex items-center gap-2">
                <span
                  className={`w-4 shrink-0 text-center ${
                    s.state === 'ok'
                      ? 'text-green-700 dark:text-green-400'
                      : s.state === 'fail'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-400'
                  }`}
                >
                  {STEP_ICON[s.state]}
                </span>
                <span className="w-5 shrink-0 text-right text-slate-400">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate font-mono">{s.name}</span>
                {s.status !== undefined && <span className="shrink-0 text-slate-600">{s.status}</span>}
                {s.ms !== undefined && <span className="w-14 shrink-0 text-right text-slate-400">{s.ms} ms</span>}
              </li>
            ))}
          </ol>
          {done && run.stopped && (
            <p className="break-all text-red-600 dark:text-red-400">{run.stopped}</p>
          )}
        </>
      )}
      {/* vars start closed (2.7.1) — the summary shows how many there are */}
      <details className="group/vars">
        <summary className="flex cursor-pointer select-none list-none items-center gap-1 [&::-webkit-details-marker]:hidden">
          <span className="inline-block w-3 text-[10px] text-slate-400 transition-transform duration-300 group-open/vars:rotate-90">
            ▸
          </span>
          <span className="font-semibold text-slate-600">vars</span>
          <span className="text-slate-400">· {Object.keys(vars).length}</span>
          <span className="flex-1" />
          {Object.keys(vars).length > 0 && !run?.running && (
            <button
              onClick={(e) => {
                e.preventDefault(); // not open / close
                void send({ type: 'POSTMAN_VARS_CLEAR', id: group.id });
              }}
              className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100"
            >
              ↺ {t('postman_vars_clear')}
            </button>
          )}
        </summary>
        {Object.keys(vars).length === 0 ? (
          <p className="mt-1 text-slate-400">{t('postman_vars_empty')}</p>
        ) : (
          <div className="mt-1 max-h-40 overflow-auto rounded bg-slate-50 p-1.5 font-mono">
            <JsonTree value={vars} />
          </div>
        )}
      </details>
    </div>
  );
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function PostmanResult({ res }: { res: PostmanResponse }) {
  const [tab, setTab] = useState<'body' | 'headers' | 'log'>('body');
  const err = res.scriptError;
  const logs = res.logs ?? [];
  const errorBox = err && (
    <div className="rounded border border-red-200 bg-red-50 p-2 text-red-700">
      <p className="font-semibold">
        {err.stop ? t('postman_script_stopped') : err.phase === 'pre' ? t('postman_script_err_pre') : t('postman_script_err_post')}
      </p>
      <pre className="whitespace-pre-wrap break-all font-mono">{err.message}</pre>
    </div>
  );
  const logBox =
    logs.length > 0 ? (
      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all rounded border border-slate-200 p-1.5 font-mono text-slate-700">
        {logs.join('\n')}
      </pre>
    ) : (
      <p className="text-slate-400">{t('postman_res_log_empty')}</p>
    );
  if (res.error !== undefined) {
    return (
      <div className="space-y-1 border-t border-slate-200 pt-2">
        <div className="rounded border border-red-200 bg-red-50 p-2 text-red-700">
          <p className="font-semibold">{t('postman_error')}</p>
          <p className="break-all font-mono">{res.error}</p>
          <p className="mt-1 text-red-600/80">{t('postman_error_hint')}</p>
        </div>
        {errorBox}
        {logs.length > 0 && logBox}
      </div>
    );
  }
  // R13: the pre script failed / stopped — nothing was sent
  if (res.status === undefined)
    return (
      <div className="space-y-1 border-t border-slate-200 pt-2">
        {errorBox}
        {logs.length > 0 && logBox}
      </div>
    );
  const body = res.body ?? '';
  const isError = (res.status ?? 0) >= 400;
  const headers = Object.entries(res.headers ?? {});
  return (
    <div className="space-y-1.5 border-t border-slate-200 pt-2">
      <p className="flex min-w-0 items-baseline gap-2">
        <span className={`shrink-0 font-semibold ${isError ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
          {isError ? '✗' : '✓'} {res.status} {res.statusText}
        </span>
        <span className="shrink-0 text-slate-500">{res.ms} ms</span>
        {res.sentUrl && (
          <span className="min-w-0 truncate font-mono text-slate-400" title={res.sentUrl}>
            → {res.sentUrl}
          </span>
        )}
      </p>
      {errorBox}
      <div role="tablist" className="flex gap-0.5 border-b border-slate-200">
        <EditorTabButton id="body" tab={tab} onChoose={setTab} label={t('postman_body')} />
        <EditorTabButton id="headers" tab={tab} onChoose={setTab} label={t('postman_headers')} count={headers.length} />
        <EditorTabButton id="log" tab={tab} onChoose={setTab} label={t('postman_res_log')} count={logs.length} danger={!!err} />
      </div>
      {tab === 'body' && (
        <ResizableBox className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs">
          {body === '' ? (
            <span className="text-slate-400">—</span>
          ) : isJson(body) ? (
            <JsonTree value={JSON.parse(body)} />
          ) : (
            <pre className="whitespace-pre-wrap break-all">{body}</pre>
          )}
        </ResizableBox>
      )}
      {tab === 'headers' &&
        (headers.length === 0 ? (
          <p className="text-slate-400">—</p>
        ) : (
          <table className="w-full table-fixed font-mono">
            <tbody>
              {headers.map(([k, v]) => (
                <tr key={k} className="border-b border-slate-100 align-top">
                  <td className="w-2/5 truncate py-0.5 pr-2 text-slate-500" title={k}>{k}</td>
                  <td className="break-all py-0.5">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      {tab === 'log' && logBox}
    </div>
  );
}

const HELP_NOTES = [
  'postman_help_1',
  'postman_help_2',
  'postman_help_3',
  'postman_help_group',
  'postman_help_module',
  'postman_help_4',
  'postman_help_token',
  'postman_help_script',
  'postman_help_case',
  'postman_help_share',
  'postman_help_5',
];

/** Collapsible usage guide under the toolbar (same as the State tab's). */
function PostmanHelp() {
  return (
    <details className="group border-b border-slate-200 text-xs">
      <summary className="flex cursor-pointer select-none list-none items-center gap-1 px-3 py-1.5 text-slate-500 hover:text-slate-800 [&::-webkit-details-marker]:hidden">
        <span className="inline-block w-3 text-[10px] transition-transform group-open:rotate-90">
          ▸
        </span>
        {t('watch_help_title')}
      </summary>
      <ol className="list-decimal space-y-1 px-3 pb-3 pl-7 text-slate-500">
        {HELP_NOTES.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ol>
    </details>
  );
}

const TOKEN_ERRORS: Record<Extract<PostmanTokenResult, { ok: false }>['error'], string> = {
  not_found: 'postman_token_not_found',
  expired: 'postman_token_expired',
  no_tab: 'postman_no_tab',
  attach: 'postman_token_attach',
};

/** R10 🔑: find the token of the active tab → keep it and apply it to every request. */
export function TokenButton({ onToast }: { onToast: (text: string, kind?: ToastKind) => void }) {
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    setBusy(true);
    try {
      const tabId = await activeTabId();
      const res: PostmanTokenResult =
        tabId === undefined
          ? { ok: false, error: 'no_tab' }
          : await send<PostmanTokenResult>({ type: 'POSTMAN_TOKEN_FETCH', tabId });
      if (res.ok) {
        onToast(
          t('postman_token_ok', [tokenSource(res.token), String(res.applied)]),
          'success',
        );
      } else {
        onToast(t(TOKEN_ERRORS[res.error]), 'error');
      }
    } catch (err) {
      onToast(`${t('postman_token_fail')}: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      onClick={onClick}
      disabled={busy}
      title={t('postman_token_title')}
      className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 max-[500px]:px-1.5 max-[500px]:text-[10px] max-[410px]:w-[6.25rem] max-[410px]:whitespace-normal max-[410px]:py-0.5 max-[410px]:text-left max-[410px]:leading-tight transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white disabled:opacity-40"
    >
      <span aria-hidden="true">🔑</span>
      {busy ? t('postman_token_busy') : t('postman_token')}
    </button>
  );
}

/** "localStorage · auth.accessToken" */
function tokenSource(token: PostmanToken): string {
  return token.source === 'request' ? `${t('postman_token_src_request')} · ${token.key}` : `${token.source} · ${token.key}`;
}

const timeFmt = new Intl.DateTimeFormat('az', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** Kept token, next to the 🔑 button: where from + expiry, ✕ forget (the value is in the tooltip). */
export function TokenInfo({ token }: { token: PostmanToken }) {
  const expired = token.expiresAt !== undefined && token.expiresAt <= Date.now();
  return (
    <div
      className="flex min-w-0 items-center gap-0.5 text-[10px] leading-tight text-slate-500"
      title={`${token.header}: ${token.value}\n${tokenSource(token)}\n${token.origin}`}
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate">
          {token.source === 'request' ? t('postman_token_src_request') : token.source}
        </span>
        {token.expiresAt !== undefined && (
          <span className={`truncate ${expired ? 'font-semibold text-red-600 dark:text-red-400' : ''}`}>
            {expired ? t('postman_token_expired_short') : t('postman_token_until', timeFmt.format(token.expiresAt))}
          </span>
        )}
      </span>
      <button
        title={t('postman_token_clear')}
        aria-label={t('postman_token_clear')}
        onClick={() => void send({ type: 'POSTMAN_TOKEN_CLEAR' })}
        className="shrink-0 rounded px-1 text-slate-400 max-[410px]:px-0.5 hover:bg-slate-200 hover:text-slate-800"
      >
        ✕
      </button>
    </div>
  );
}
