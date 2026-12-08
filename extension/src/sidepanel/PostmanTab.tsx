import { useEffect, useRef, useState, type DragEvent } from 'react';
import { t } from '../shared/i18n';
import type {
  PanelMessage,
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
import { PostmanGroupDialog } from './PostmanGroupDialog';
import { GroupTokenDialog } from './GroupTokenDialog';
import { download, fileStamp, safeFileName } from './download';

const send = <T,>(msg: PanelMessage) => chrome.runtime.sendMessage(msg) as Promise<T>;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

/** R11 drag & drop payload types (lower case — dataTransfer.types is lower-cased). */
const GROUP_MIME = 'application/x-apilens-group';
const ITEM_MIME = 'application/x-apilens-item';
type DropTarget = { kind: 'before' | 'after' | 'into'; id: string } | { kind: 'ungroup' } | null;

/**
 * F-011 "Postman" tab: requests sent here with ✈ (from "Qeyd" / "Saxlanmışlar", always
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
  const [closedGroups, setClosedGroups] = useState<Set<string>>(new Set());
  /** Group dialog: null = closed, 'new' = create, otherwise the group being edited. */
  const [dialog, setDialog] = useState<'new' | PostmanGroup | null>(null);
  /** R12: group whose own token is being edited. */
  const [tokenGroup, setTokenGroup] = useState<PostmanGroup | null>(null);
  /** Drag & drop (R11): where the dragged group / item would land — for the highlight. */
  const [drop, setDrop] = useState<DropTarget>(null);
  /** Group whose ✕ was pressed — its header asks "silinsin? Bəli / Xeyr". */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  /** R13: group whose ▶ waits for "not a local site — continue?". */
  const [confirmRun, setConfirmRun] = useState<string | null>(null);
  const toggle = (set: typeof setOpen, id: string) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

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
      open={open.has(row.id)}
      onToggle={() => toggle(setOpen, row.id)}
      enabled={enabled}
      // remount the form when the token it shows changes (global 🔑, group token, group move)
      tokenKey={`${token?.at ?? 0}|${row.groupId ?? ''}|${groups.find((g) => g.id === row.groupId)?.token?.value ?? ''}`}
      onDragEnd={() => setDrop(null)}
    />
  );

  /** R13 ▶: run the group in the active tab — a non-local site asks first (`sure`). */
  const runGroup = async (g: PostmanGroup, sure = false) => {
    setConfirmRun(null);
    const tabId = await activeTabId();
    if (tabId === undefined) return onToast(t('postman_no_tab'), 'error');
    if (!sure && !(await send<boolean>({ type: 'IS_LOCAL_TAB', tabId }))) return setConfirmRun(g.id);
    const res = await send<{ ok: boolean; error?: string } | null>({ type: 'POSTMAN_GROUP_RUN', id: g.id, tabId });
    if (res && !res.ok) onToast(t(`postman_run_err_${res.error ?? 'not_found'}`), 'error');
    else setClosedGroups((prev) => new Set([...prev].filter((id) => id !== g.id))); // show the steps
  };

  /** R14 ⬇: the group as a .apilens.json file (tokens removed by the background). */
  const exportGroup = async (g: PostmanGroup) => {
    const file = await send<PostmanGroupFile | null>({ type: 'POSTMAN_GROUP_EXPORT', id: g.id });
    if (!file) return onToast(t('postman_export_fail'), 'error');
    download(`${safeFileName(g.name)}_${fileStamp()}.apilens.json`, JSON.stringify(file, null, 2));
    onToast(t('postman_export_ok', [g.name, String(file.group.items.length)]), 'success');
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

  /** Upper half of a group → in front of it, lower half → after it. */
  const half = (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  };
  const leave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
  };
  const onGroupDragOver = (e: DragEvent<HTMLElement>, g: PostmanGroup) => {
    const types = e.dataTransfer.types;
    if (types.includes(GROUP_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDrop({ kind: half(e), id: g.id });
    } else if (types.includes(ITEM_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDrop({ kind: 'into', id: g.id });
    }
  };
  const onGroupDrop = (e: DragEvent<HTMLElement>, g: PostmanGroup) => {
    e.preventDefault();
    setDrop(null);
    const groupId = e.dataTransfer.getData(GROUP_MIME);
    const itemId = e.dataTransfer.getData(ITEM_MIME);
    if (groupId) {
      const i = groups.findIndex((x) => x.id === g.id);
      const beforeId = half(e) === 'before' ? g.id : (groups[i + 1]?.id ?? null);
      if (groupId !== g.id) void send({ type: 'POSTMAN_GROUP_MOVE', id: groupId, beforeId });
    } else if (itemId) {
      void send({ type: 'POSTMAN_ITEM_GROUP', id: itemId, groupId: g.id });
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar: ＋ Yeni qrup on the left · status + Enable / Disable on the right */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setDialog('new')}
            className="rounded border border-slate-300 px-2 py-1 text-slate-600 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white"
          >
            ＋ {t('postman_group_new')}
          </button>
          <button
            onClick={() => importInput.current?.click()}
            title={t('postman_import_title')}
            className="rounded border border-slate-300 px-2 py-1 text-slate-600 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white"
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
            className={`rounded border px-3 py-1 font-medium text-white ${
              enabled
                ? 'border-gray-900 bg-gray-800 hover:bg-gray-700 dark:border-gray-700 dark:bg-gray-600 dark:hover:bg-gray-500'
                : 'border-[oklch(0.18_0.08_263.35)] bg-[oklch(0.27_0.11_263.35)] hover:bg-[oklch(0.4_0.17_263.22)]'
            }`}
          >
            {enabled ? t('postman_disable') : t('postman_enable')}
          </button>
        </div>
      </div>
      {token && <TokenInfo token={token} />}
      <PostmanHelp />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 && groups.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400">{t('postman_empty')}</p>
        ) : (
          <>
            {groups.map((g) => {
              const items = rows.filter((r) => r.groupId === g.id);
              const isOpen = !closedGroups.has(g.id);
              const here = drop && 'id' in drop && drop.id === g.id ? drop.kind : null;
              const run = runs[g.id];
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
                      e.dataTransfer.setData(GROUP_MIME, g.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => setDrop(null)}
                    onClick={() => toggle(setClosedGroups, g.id)}
                    title={t('postman_group_drag')}
                    className="flex cursor-pointer items-center gap-2 bg-slate-50 px-3 py-1.5 text-xs hover:bg-slate-100"
                  >
                    <span aria-hidden="true" className="cursor-grab text-slate-400 active:cursor-grabbing">
                      ⠿
                    </span>
                    <span className="text-slate-400">{isOpen ? '▾' : '▸'}</span>
                    <span aria-hidden="true">📁</span>
                    {confirmDelete === g.id ? (
                      // Delete asks first — the group goes with all its items (2.5.27)
                      <span
                        onClick={(e) => e.stopPropagation()}
                        className="flex min-w-0 flex-1 items-center justify-end gap-1"
                      >
                        <span className="min-w-0 truncate text-red-600 dark:text-red-400">
                          {t('postman_group_delete_confirm', [g.name, String(items.length)])}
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
                    ) : confirmRun === g.id ? (
                      // R13: ▶ on a non-local (deployed / prod) site asks first
                      <span
                        onClick={(e) => e.stopPropagation()}
                        className="flex min-w-0 flex-1 items-center justify-end gap-1"
                      >
                        <span className="min-w-0 truncate text-amber-700 dark:text-amber-400">
                          ⚠ {t('postman_run_prod_confirm')}
                        </span>
                        <button
                          onClick={() => void runGroup(g, true)}
                          className="shrink-0 rounded bg-amber-600 px-1.5 py-0.5 text-white hover:bg-amber-500"
                        >
                          {t('common_yes')}
                        </button>
                        <button
                          onClick={() => setConfirmRun(null)}
                          className="shrink-0 rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-200"
                        >
                          {t('common_no')}
                        </button>
                      </span>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 truncate font-semibold">{g.name}</span>
                        <span className="shrink-0 text-slate-500">{items.length}</span>
                        {run?.running ? (
                          <button
                            title={t('postman_run_stop')}
                            aria-label={t('postman_run_stop')}
                            onClick={(e) => {
                              e.stopPropagation();
                              void send({ type: 'POSTMAN_GROUP_STOP', id: g.id });
                            }}
                            className="shrink-0 rounded px-1.5 text-red-600 hover:bg-red-50"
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
                            className="shrink-0 rounded px-1.5 text-green-700 hover:bg-green-50 disabled:opacity-30 dark:text-green-400"
                          >
                            ▶
                          </button>
                        )}
                        <button
                          title={t('postman_export_title')}
                          aria-label={t('postman_export_title')}
                          disabled={items.length === 0}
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
                        <button
                          title={t('postman_group_edit')}
                          aria-label={t('postman_group_edit')}
                          onClick={(e) => {
                            e.stopPropagation();
                            setDialog(g);
                          }}
                          className="shrink-0 rounded px-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                        >
                          ＋
                        </button>
                        <button
                          title={t('postman_group_delete')}
                          aria-label={t('postman_group_delete')}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete(g.id);
                          }}
                          className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          ✕
                        </button>
                      </>
                    )}
                  </div>
                  {isOpen && (run || g.vars) && <RunPanel group={g} run={run} />}
                  {isOpen &&
                    (items.length === 0 ? (
                      <p className="px-3 py-2 pl-9 text-xs text-slate-400">{t('postman_group_empty')}</p>
                    ) : (
                      <ul className="divide-y divide-slate-100 pl-4">{items.map((r, i) => itemRow(r, i))}</ul>
                    ))}
                </section>
              );
            })}
            <div
              onDragOver={(e) => {
                if (groups.length === 0 || !e.dataTransfer.types.includes(ITEM_MIME)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDrop({ kind: 'ungroup' });
              }}
              onDragLeave={leave}
              onDrop={(e) => {
                e.preventDefault();
                setDrop(null);
                const itemId = e.dataTransfer.getData(ITEM_MIME);
                if (itemId) void send({ type: 'POSTMAN_ITEM_GROUP', id: itemId, groupId: null });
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

      {dialog && (
        <PostmanGroupDialog
          group={dialog === 'new' ? undefined : dialog}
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
      } ${open ? 'bg-slate-50/60' : ''}`}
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
        <span className="text-slate-400">{open ? '▾' : '▸'}</span>
        {props.index !== undefined && (
          <span className="w-5 shrink-0 text-right text-xs text-slate-400">{props.index + 1}.</span>
        )}
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{row.name}</span>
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
      {open && <PostmanEditor key={props.tokenKey} id={row.id} enabled={props.enabled} />}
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
  const scriptTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    send<PostmanItem | null>({ type: 'POSTMAN_GET', id }).then((item) => {
      if (!item) return;
      setReq(item.edited);
      setLast(item.last);
      setScripts({ pre: item.preScript ?? '', post: item.postScript ?? '' });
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
  const updateScripts = (next: { pre: string; post: string }) => {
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

  return (
    <div className="mx-3 mb-3 space-y-2 rounded border border-slate-200 p-2.5 text-xs">
      <div className="flex gap-1.5">
        <select
          value={req.method}
          onChange={(e) => update({ ...req, method: e.target.value })}
          className={`${input} w-24 shrink-0`}
        >
          {(METHODS.includes(req.method) ? METHODS : [req.method, ...METHODS]).map((m) => (
            <option key={m} value={m} className="bg-white text-slate-900">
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
      </div>

      <section className="space-y-1">
        <h3 className="font-semibold text-slate-600">{t('postman_headers')}</h3>
        {req.headers.map(([name, value], i) => (
          <div key={i} className="flex gap-1">
            <input
              value={name}
              onChange={(e) => setHeader(i, [e.target.value, value])}
              className={`${input} w-2/5 min-w-0`}
              spellCheck={false}
            />
            <input
              value={value}
              onChange={(e) => setHeader(i, [name, e.target.value])}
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

      <section className="space-y-1">
        <h3 className="font-semibold text-slate-600">{t('postman_body')}</h3>
        <textarea
          value={req.body}
          onChange={(e) => update({ ...req, body: e.target.value })}
          rows={6}
          spellCheck={false}
          className={`${input} block w-full resize-y`}
        />
        {invalidJson && (
          <p className="text-amber-700 dark:text-amber-400">{t('postman_invalid_json')}</p>
        )}
      </section>

      <ScriptSection scripts={scripts} onChange={updateScripts} inputClass={input} />

      <div className="flex items-center gap-2">
        <button
          onClick={onSend}
          disabled={sending || !enabled}
          title={enabled ? undefined : t('postman_send_disabled')}
          className="rounded border border-[oklch(0.18_0.08_263.35)] bg-[oklch(0.27_0.11_263.35)] px-3 py-1 font-medium text-white hover:bg-[oklch(0.4_0.17_263.22)] disabled:opacity-40"
        >
          {sending ? t('postman_sending') : t('postman_send')}
        </button>
        <button onClick={onReset} className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100">
          ↺ {t('postman_reset')}
        </button>
        {!enabled && <span className="text-slate-400">{t('postman_send_disabled')}</span>}
      </div>

      {last && <PostmanResult res={last} />}
    </div>
  );
}

/** R13: "🧩 Skript" — JavaScript run in the page before the request / after the response. */
function ScriptSection({
  scripts,
  onChange,
  inputClass,
}: {
  scripts: { pre: string; post: string };
  onChange: (next: { pre: string; post: string }) => void;
  inputClass: string;
}) {
  const has = scripts.pre.trim() !== '' || scripts.post.trim() !== '';
  const box = (key: 'pre' | 'post', label: string, hint: string, placeholder: string) => (
    <label className="block space-y-0.5">
      <span className="font-medium text-slate-600">{label}</span>
      <span className="block text-slate-400">{hint}</span>
      <textarea
        value={scripts[key]}
        onChange={(e) => onChange({ ...scripts, [key]: e.target.value })}
        rows={4}
        spellCheck={false}
        placeholder={placeholder}
        className={`${inputClass} block w-full resize-y`}
      />
    </label>
  );
  return (
    <details open={has} className="group space-y-1">
      <summary className="flex cursor-pointer select-none list-none items-center gap-1 font-semibold text-slate-600 [&::-webkit-details-marker]:hidden">
        <span className="inline-block w-3 text-[10px] transition-transform group-open:rotate-90">▸</span>
        🧩 {t('postman_script')}
        {has && <span className="font-normal text-slate-400">· {t('postman_script_on')}</span>}
      </summary>
      <ScriptHelp />
      {box('pre', t('postman_script_pre'), t('postman_script_pre_hint'), "vars.today = new Date().toISOString();\nreq.headers['X-Trace'] = crypto.randomUUID();")}
      {box('post', t('postman_script_post'), t('postman_script_post_hint'), "if (!res.ok) stop('Login alınmadı');\nvars.token = res.json.accessToken;\nlog('token', vars.token);")}
    </details>
  );
}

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

/** Collapsible reference of the script API, above the two script boxes. */
function ScriptHelp() {
  return (
    <div className="space-y-1 text-slate-500">
      <p>{t('postman_script_intro')}</p>
      <details className="group/help">
        <summary className="flex cursor-pointer select-none list-none items-center gap-1 text-blue-700 hover:underline dark:text-blue-400 [&::-webkit-details-marker]:hidden">
          <span className="inline-block w-3 text-[10px] transition-transform group-open/help:rotate-90">▸</span>
          {t('postman_script_api')}
        </summary>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded bg-slate-50 p-2">
          {SCRIPT_API.map(([name, key]) => (
            <div key={name} className="contents">
              <dt className="font-mono font-semibold text-slate-700">{name}</dt>
              <dd>{t(key)}</dd>
            </div>
          ))}
        </dl>
      </details>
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
function RunPanel({ group, run }: { group: PostmanGroup; run?: PostmanRun }) {
  const vars: PostmanVars = group.vars ?? {};
  const done = run && !run.running;
  return (
    <div className="mx-3 my-1.5 space-y-1.5 rounded border border-slate-200 p-2 text-xs">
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
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-600">vars</span>
        {Object.keys(vars).length > 0 && !run?.running && (
          <button
            onClick={() => void send({ type: 'POSTMAN_VARS_CLEAR', id: group.id })}
            className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100"
          >
            ↺ {t('postman_vars_clear')}
          </button>
        )}
      </div>
      {Object.keys(vars).length === 0 ? (
        <p className="text-slate-400">{t('postman_vars_empty')}</p>
      ) : (
        <div className="max-h-40 overflow-auto rounded bg-slate-50 p-1.5 font-mono">
          <JsonTree value={vars} />
        </div>
      )}
    </div>
  );
}

/** R13: what the scripts printed / where they failed, under the response. */
function ScriptOutput({ res }: { res: PostmanResponse }) {
  const err = res.scriptError;
  return (
    <>
      {err && (
        <div className="rounded border border-red-200 bg-red-50 p-2 text-red-700">
          <p className="font-semibold">
            {err.stop
              ? t('postman_script_stopped')
              : err.phase === 'pre'
                ? t('postman_script_err_pre')
                : t('postman_script_err_post')}
          </p>
          <pre className="whitespace-pre-wrap break-all font-mono">{err.message}</pre>
        </div>
      )}
      {res.logs && res.logs.length > 0 && (
        <div className="rounded border border-slate-200 p-1.5">
          <p className="font-semibold text-slate-600">{t('postman_script_logs')}</p>
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono text-slate-700">
            {res.logs.join('\n')}
          </pre>
        </div>
      )}
    </>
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
  if (res.error !== undefined) {
    return (
      <div className="space-y-1">
        <div className="rounded border border-red-200 bg-red-50 p-2 text-red-700">
          <p className="font-semibold">{t('postman_error')}</p>
          <p className="break-all font-mono">{res.error}</p>
          <p className="mt-1 text-red-600/80">{t('postman_error_hint')}</p>
        </div>
        <ScriptOutput res={res} />
      </div>
    );
  }
  // R13: the pre script failed / stopped — nothing was sent
  if (res.status === undefined) return <div className="space-y-1"><ScriptOutput res={res} /></div>;
  const body = res.body ?? '';
  const isError = (res.status ?? 0) >= 400;
  return (
    <div className="space-y-1">
      <p>
        <span className={`font-semibold ${isError ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
          {res.status} {res.statusText}
        </span>
        <span className="text-slate-500"> · {res.ms} ms</span>
      </p>
      {res.sentUrl && (
        <p className="truncate font-mono text-slate-400" title={res.sentUrl}>
          → {res.sentUrl}
        </p>
      )}
      <ScriptOutput res={res} />
      <ResizableBox className="rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs">
        {body === '' ? (
          <span className="text-slate-400">—</span>
        ) : isJson(body) ? (
          <JsonTree value={JSON.parse(body)} />
        ) : (
          <pre className="whitespace-pre-wrap break-all">{body}</pre>
        )}
      </ResizableBox>
    </div>
  );
}

const HELP_NOTES = [
  'postman_help_1',
  'postman_help_2',
  'postman_help_3',
  'postman_help_group',
  'postman_help_4',
  'postman_help_token',
  'postman_help_script',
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
      className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white disabled:opacity-40"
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

/** Kept token: header, short value, where from, expiry, ✕ forget. */
function TokenInfo({ token }: { token: PostmanToken }) {
  const short =
    token.value.length > 34 ? `${token.value.slice(0, 22)}…${token.value.slice(-8)}` : token.value;
  const expired = token.expiresAt !== undefined && token.expiresAt <= Date.now();
  return (
    <div
      className="flex items-center gap-2 border-b border-slate-200 px-3 py-1 text-xs text-slate-500"
      title={`${token.header}: ${token.value}\n${tokenSource(token)}\n${token.origin}`}
    >
      <span aria-hidden="true">🔑</span>
      <span className="min-w-0 flex-1 truncate font-mono">
        {token.header}: {short}
      </span>
      <span className="shrink-0">{tokenSource(token)}</span>
      {token.expiresAt !== undefined && (
        <span className={`shrink-0 ${expired ? 'font-semibold text-red-600 dark:text-red-400' : ''}`}>
          {expired ? t('postman_token_expired_short') : t('postman_token_until', timeFmt.format(token.expiresAt))}
        </span>
      )}
      <button
        title={t('postman_token_clear')}
        aria-label={t('postman_token_clear')}
        onClick={() => void send({ type: 'POSTMAN_TOKEN_CLEAR' })}
        className="shrink-0 rounded px-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
      >
        ✕
      </button>
    </div>
  );
}
