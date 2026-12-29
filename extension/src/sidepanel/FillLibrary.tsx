import { useState, type DragEvent, type ReactNode } from 'react';
import { t } from '../shared/i18n';
import type { FillFolder, FillSet, PanelMessage } from '../shared/types';
import { FillFolderDialog } from './FillFolderDialog';

export interface FillSummary {
  ok: number;
  total: number;
  ms: number;
}

const SET_MIME = 'application/x-apilens-fillset';
const FOLDER_MIME = 'application/x-apilens-fillfolder';
const OPEN_KEY = 'fill.openFolders';
/** From this many sets on the search box is worth its place. */
const SEARCH_FROM = 6;

const send = (msg: PanelMessage) => chrome.runtime.sendMessage(msg) as Promise<unknown>;

type Drop = { kind: 'before' | 'after' | 'into'; id: string } | { kind: 'loose' } | null;

function readOpen(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/** F-014 D15: the sets of the site in folders. A click opens a set, ▶ fills it, dragging moves it. */
export function FillLibrary(props: {
  origin: string;
  sets: FillSet[];
  folders: FillFolder[];
  busy: boolean;
  summaries: Record<string, FillSummary>;
  onOpen: (set: FillSet) => void;
  onRun: (set: FillSet) => void;
  onNew: (folderId: string) => void;
  onCopy: (set: FillSet) => void;
  onExport: (sets: FillSet[], name: string, folder?: string) => void;
  onDelete: (set: FillSet) => void;
  /** Read the list again after a change made here. */
  onChanged: () => Promise<void>;
  /** 📁 Qovluq in the toolbar was pressed. */
  creating: boolean;
  onCreated: () => void;
}) {
  const { sets, folders, busy } = props;
  const [open, setOpen] = useState(readOpen);
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState<FillFolder | null>(null);
  const [drop, setDrop] = useState<Drop>(null);

  const inFolder = (id: string) => sets.filter((s) => s.folderId === id);
  const loose = sets.filter((s) => !folders.some((f) => f.id === s.folderId));
  const siblings = (s: FillSet) => (loose.includes(s) ? loose : inFolder(s.folderId!));

  const q = query.trim().toLocaleLowerCase();
  const hit = (s: FillSet) => s.name.toLocaleLowerCase().includes(q);

  const setFolderOpen = (id: string, on: boolean) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      localStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
      return next;
    });
  const change = async (msg: PanelMessage) => {
    await send(msg).catch(() => null);
    await props.onChanged();
  };

  /** What a drag over `el` would do: sets go before / after a set or into a folder, folders before / after a folder. */
  const zone = (e: DragEvent<HTMLElement>, id: string, isFolder: boolean): Drop => {
    const r = e.currentTarget.getBoundingClientRect();
    const half = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
    if (e.dataTransfer.types.includes(SET_MIME)) return { kind: isFolder ? 'into' : half, id };
    return isFolder && e.dataTransfer.types.includes(FOLDER_MIME) ? { kind: half, id } : null;
  };
  const allow = (e: DragEvent<HTMLElement>, next: Drop) => {
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (JSON.stringify(next) !== JSON.stringify(drop)) setDrop(next);
  };
  const place = (list: { id: string }[], target: string, kind: string) =>
    kind === 'before' ? target : (list[list.findIndex((x) => x.id === target) + 1]?.id ?? null);

  const dropOnSet = (e: DragEvent<HTMLElement>, s: FillSet) => {
    const at = zone(e, s.id, false);
    const id = e.dataTransfer.getData(SET_MIME);
    if (!at || !id) return;
    e.preventDefault();
    e.stopPropagation();
    setDrop(null);
    if (id === s.id) return;
    const list = siblings(s).filter((x) => x.id !== id);
    void change({ type: 'FILL_MOVE', id, folderId: loose.includes(s) ? null : s.folderId!, beforeId: place(list, s.id, at.kind) });
  };
  const dropOnFolder = (e: DragEvent<HTMLElement>, f: FillFolder) => {
    const at = zone(e, f.id, true);
    if (!at) return;
    e.preventDefault();
    e.stopPropagation();
    setDrop(null);
    const set = e.dataTransfer.getData(SET_MIME);
    if (set) {
      setFolderOpen(f.id, true);
      return void change({ type: 'FILL_MOVE', id: set, folderId: f.id, beforeId: null });
    }
    const id = e.dataTransfer.getData(FOLDER_MIME);
    if (!id || id === f.id) return;
    void change({ type: 'FILL_FOLDER_MOVE', id, beforeId: place(folders.filter((x) => x.id !== id), f.id, at.kind) });
  };

  const line = (id: string) =>
    !drop || drop.kind === 'loose' || drop.id !== id
      ? ''
      : drop.kind === 'before'
        ? 'shadow-[inset_0_2px_0_#2563eb]'
        : drop.kind === 'after'
          ? 'shadow-[inset_0_-2px_0_#2563eb]'
          : 'ring-2 ring-blue-500';

  const setRow = (s: FillSet) => {
    if (confirm === s.id)
      return (
        <li key={s.id}>
          <Confirm
            text={t('fill_set_delete_confirm', s.name)}
            onYes={() => {
              setConfirm(null);
              props.onDelete(s);
            }}
            onNo={() => setConfirm(null)}
          />
        </li>
      );
    const pages = new Set(s.fields.map((f) => f.url).filter(Boolean)).size;
    const last = props.summaries[s.id];
    return (
      <li
        key={s.id}
        draggable={!busy}
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData(SET_MIME, s.id);
        }}
        onDragEnd={() => setDrop(null)}
        onDragOver={(e) => allow(e, zone(e, s.id, false))}
        onDrop={(e) => dropOnSet(e, s)}
        className={`group/set flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 ${line(s.id)}`}
      >
        <button
          onClick={() => props.onRun(s)}
          disabled={busy || s.fields.length === 0}
          title={t('fill_run_set', s.name)}
          aria-label={t('fill_run_set', s.name)}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-blue-300 pl-0.5 text-[9px] text-blue-600 transition-colors hover:border-blue-600 hover:bg-blue-600 hover:text-white disabled:pointer-events-none disabled:opacity-30 dark:text-blue-400"
        >
          ▶
        </button>
        <button onClick={() => props.onOpen(s)} title={t('fill_open')} className="min-w-0 flex-1 text-left">
          <span className="block truncate font-medium text-slate-800">{s.name}</span>
          <span className="block truncate text-[11px] text-slate-400">
            {pages > 1
              ? t('fill_meta_pages', [String(s.fields.length), String(pages)])
              : t('fill_meta', String(s.fields.length))}
          </span>
        </button>
        <span className="hidden shrink-0 items-center group-focus-within/set:flex group-hover/set:flex">
          <Act label={t('fill_set_copy')} disabled={busy} onClick={() => props.onCopy(s)}>
            ⧉
          </Act>
          <Act label={t('fill_export')} disabled={busy || s.fields.length === 0} onClick={() => props.onExport([s], s.name)}>
            ⬇
          </Act>
          <Act label={t('fill_set_delete')} disabled={busy} onClick={() => setConfirm(s.id)}>
            🗑
          </Act>
        </span>
        {last && <Badge sum={last} />}
      </li>
    );
  };

  const folderCard = (f: FillFolder) => {
    const all = inFolder(f.id);
    const shown = q && !f.name.toLocaleLowerCase().includes(q) ? all.filter(hit) : all;
    if (q && shown.length === 0 && !f.name.toLocaleLowerCase().includes(q)) return null;
    const isOpen = open.has(f.id) || q !== '';
    return (
      <section key={f.id} className={`overflow-hidden rounded-lg border border-slate-200 ${line(f.id)}`}>
        {confirm === f.id ? (
          <Confirm
            text={t('fill_folder_delete_confirm', [f.name, String(all.length)])}
            onYes={() => {
              setConfirm(null);
              void change({ type: 'FILL_FOLDER_DELETE', id: f.id });
            }}
            onNo={() => setConfirm(null)}
          />
        ) : (
          <header
            draggable={!busy}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData(FOLDER_MIME, f.id);
            }}
            onDragEnd={() => setDrop(null)}
            onDragOver={(e) => allow(e, zone(e, f.id, true))}
            onDrop={(e) => dropOnFolder(e, f)}
            className="group/folder flex items-center gap-1 bg-slate-50 pr-1 hover:bg-slate-100"
          >
            <button
              onClick={() => setFolderOpen(f.id, !open.has(f.id))}
              aria-expanded={isOpen}
              className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-2 text-left"
            >
              <span className={`w-3 shrink-0 text-[10px] text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''}`}>▸</span>
              <span className="shrink-0">{isOpen ? '📂' : '📁'}</span>
              <span className="truncate font-semibold text-slate-700">{f.name}</span>
              <span className="shrink-0 rounded-full bg-slate-200 px-1.5 text-[10px] text-slate-600">{all.length}</span>
            </button>
            <span className="flex shrink-0 items-center opacity-0 transition-opacity group-focus-within/folder:opacity-100 group-hover/folder:opacity-100">
              <Act label={t('fill_folder_add')} disabled={busy} onClick={() => props.onNew(f.id)}>
                ＋
              </Act>
              <Act label={t('fill_folder_edit')} disabled={busy} onClick={() => setEditing(f)}>
                ✎
              </Act>
              <Act label={t('fill_folder_export')} disabled={busy || all.length === 0} onClick={() => props.onExport(all, f.name, f.name)}>
                ⬇
              </Act>
              <Act label={t('fill_folder_delete')} disabled={busy} onClick={() => setConfirm(f.id)}>
                🗑
              </Act>
            </span>
          </header>
        )}
        {isOpen &&
          (shown.length ? (
            <ul className="divide-y divide-slate-100 border-t border-slate-200">{shown.map(setRow)}</ul>
          ) : (
            <p className="border-t border-slate-200 px-3 py-3 text-center text-slate-400">{t('fill_folder_empty')}</p>
          ))}
      </section>
    );
  };

  const looseShown = q ? loose.filter(hit) : loose;
  const cards = folders.map(folderCard).filter(Boolean);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {sets.length >= SEARCH_FROM && (
        <div className="px-3 pt-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('fill_find')}
            aria-label={t('fill_find')}
            className="w-full rounded-md border border-slate-300 bg-transparent px-2 py-1 outline-none focus:border-blue-500"
          />
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
        {sets.length === 0 && folders.length === 0 && (
          <div className="px-3 py-8 text-center">
            <p className="font-medium text-slate-600">{t('fill_library_empty')}</p>
            <p className="mt-1 text-slate-400">{t('fill_library_empty_hint')}</p>
          </div>
        )}
        {cards}
        {(looseShown.length > 0 || (folders.length > 0 && !q)) && (
          <section
            onDragOver={(e) => e.dataTransfer.types.includes(SET_MIME) && allow(e, { kind: 'loose' })}
            onDrop={(e) => {
              const id = e.dataTransfer.getData(SET_MIME);
              setDrop(null);
              if (!id) return;
              e.preventDefault();
              void change({ type: 'FILL_MOVE', id, folderId: null, beforeId: null });
            }}
            className={`rounded-lg ${drop?.kind === 'loose' ? 'ring-2 ring-blue-500' : ''}`}
          >
            {folders.length > 0 && (
              <h3 className="px-2 py-1 text-[11px] font-medium text-slate-400">
                {t('fill_folder_none')} · {looseShown.length}
              </h3>
            )}
            {looseShown.length > 0 && (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                {looseShown.map(setRow)}
              </ul>
            )}
          </section>
        )}
        {q && cards.length === 0 && looseShown.length === 0 && (
          <p className="py-6 text-center text-slate-400">{t('fill_find_none')}</p>
        )}
      </div>
      {(props.creating || editing) && (
        <FillFolderDialog
          folder={editing ?? undefined}
          origin={props.origin}
          loose={loose}
          onSaved={(id) => {
            setFolderOpen(id, true);
            setEditing(null);
            props.onCreated();
            void props.onChanged();
          }}
          onClose={() => {
            setEditing(null);
            props.onCreated();
          }}
        />
      )}
    </div>
  );
}

function Act(props: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-30"
    >
      {props.children}
    </button>
  );
}

/** Result of the last ▶ (until the panel is closed). */
function Badge({ sum }: { sum: FillSummary }) {
  const good = sum.ok === sum.total;
  return (
    <span
      title={t('fill_summary', [String(sum.ok), String(sum.total), (sum.ms / 1000).toFixed(1)])}
      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
        good ? 'bg-green-500/15 text-green-700 dark:text-green-400' : 'bg-amber-500/15 text-amber-700'
      }`}
    >
      {good ? '✓' : '⚠'} {sum.ok}/{sum.total}
    </span>
  );
}

export function Confirm(props: { text: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="flex items-center gap-1.5 bg-red-50 px-2 py-2">
      <span className="min-w-0 flex-1">{props.text}</span>
      <button className="shrink-0 rounded bg-red-600 px-2 py-0.5 text-white hover:bg-red-700" onClick={props.onYes}>
        {t('common_yes')}
      </button>
      <button autoFocus className="shrink-0 rounded border border-slate-300 px-2 py-0.5" onClick={props.onNo}>
        {t('common_no')}
      </button>
    </div>
  );
}
