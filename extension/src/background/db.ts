/**
 * IndexedDB storage (F-001, F-003, NFR-02).
 *  - `requests`  — current recording; cleared on every Start (Session #2, Q12).
 *  - `savedApis` — not used since 2.23.0 (the "Saxlanmışlar" tab was removed); its data is kept.
 *  - `settings`  — small key → value data kept forever (F-011 R10: Postman token, R11: Postman groups).
 * The MV3 service worker can be suspended; everything is written here immediately.
 */
import type { RequestRecord } from '../shared/types';

const DB_NAME = 'api-lens';
const DB_VERSION = 3;
type StoreName = 'requests' | 'settings';

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('requests'))
        db.createObjectStore('requests', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('savedApis'))
        db.createObjectStore('savedApis', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings'); // out-of-line keys
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

/** Current recording. */
export const db = {
  put: (record: RequestRecord) =>
    run('requests', 'readwrite', (s) => s.put(record)).then(() => undefined),
  get: (id: string) => run<RequestRecord | undefined>('requests', 'readonly', (s) => s.get(id)),
  getAll: () =>
    run<RequestRecord[]>('requests', 'readonly', (s) => s.getAll()).then((all) =>
      all.sort((a, b) => a.seq - b.seq),
    ),
  clear: () => run('requests', 'readwrite', (s) => s.clear()).then(() => undefined),
};

/** Small key → value settings, kept forever (F-011 R10: Postman token, R11: Postman groups). */
export const settingsDb = {
  get: <T>(key: string) => run<T | undefined>('settings', 'readonly', (s) => s.get(key)),
  put: (key: string, value: unknown) =>
    run('settings', 'readwrite', (s) => s.put(value, key)).then(() => undefined),
  delete: (key: string) => run('settings', 'readwrite', (s) => s.delete(key)).then(() => undefined),
};
