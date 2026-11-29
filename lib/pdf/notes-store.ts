import type { StudyPageSelection } from "./processing";

// Keeps the notes project in this browser (IndexedDB) so refresh / back / forward never lose work.
// Nothing here is ever sent to a server.
const DB_NAME = "studyforge-notes";
const DB_VERSION = 1;

export type StoredFile = { id: string; file: File; pageCount: number };
export type StoredSettings = {
  slidesPerSheet: number;
  paper: string;
  orientation: string;
  notesArea: boolean;
  paperStyle: string;
  preset: string;
  filename: string;
};
export type StoredMeta = {
  sourceOrder: string[];
  selected: StudyPageSelection[];
  settings: StoredSettings;
  savedAt: number;
};
export type StoredProject = { files: StoredFile[]; meta: StoredMeta };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function write(stores: string[], run: (transaction: IDBTransaction) => void): Promise<boolean> {
  try {
    const db = await openDb();
    try {
      const transaction = db.transaction(stores, "readwrite");
      run(transaction);
      await finished(transaction);
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

export async function loadProject(): Promise<StoredProject | null> {
  try {
    const db = await openDb();
    try {
      const transaction = db.transaction(["files", "meta"], "readonly");
      const [meta, files] = (await Promise.all([
        result(transaction.objectStore("meta").get("state")),
        result(transaction.objectStore("files").getAll()),
      ])) as [StoredMeta | undefined, StoredFile[]];
      if (!meta) return null;
      const byId = new Map(files.map((row) => [row.id, row]));
      const ordered = meta.sourceOrder
        .map((id) => byId.get(id))
        .filter((row): row is StoredFile => Boolean(row));
      return ordered.length ? { files: ordered, meta } : null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export const saveFiles = (rows: StoredFile[]) =>
  write(["files"], (t) => { for (const row of rows) t.objectStore("files").put(row, row.id); });

export const deleteFile = (id: string) =>
  write(["files"], (t) => { t.objectStore("files").delete(id); });

export const saveMeta = (meta: StoredMeta) =>
  write(["meta"], (t) => { t.objectStore("meta").put(meta, "state"); });

export const clearProject = () =>
  write(["files", "meta"], (t) => { t.objectStore("files").clear(); t.objectStore("meta").clear(); });
