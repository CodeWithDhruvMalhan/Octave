/**
 * Question papers and test results, saved in this browser (IndexedDB).
 * Nothing is sent to the server.
 */
import type { Attempt, Paper, PaperPages } from "./types";

const DB_NAME = "studyforge-exam";
const DB_VERSION = 1;
const STORES = { papers: "id", pages: "paperId", attempts: "id" } as const;
type Store = keyof typeof STORES;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) return reject(new Error("This browser cannot store papers."));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Saved papers could not be opened. Private browsing may block it."));
    request.onblocked = () => reject(new Error("Close other Exam Studio tabs, then reload this one."));
  });
}

/** Runs one transaction. The result of the returned request, if any, is passed back. */
async function transact<T = unknown>(
  stores: Store[],
  mode: IDBTransactionMode,
  work: (store: (name: Store) => IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const request = work((name) => tx.objectStore(name));
      tx.oncomplete = () => resolve(request ? request.result : (undefined as T));
      tx.onerror = tx.onabort = () => reject(new Error("Saving failed. Your device may be out of storage space."));
    });
  } finally {
    db.close();
  }
}

const get = <T>(store: Store, id: string) => transact<T | undefined>([store], "readonly", (s) => s(store).get(id) as IDBRequest<T | undefined>);
const all = <T>(store: Store) => transact<T[]>([store], "readonly", (s) => s(store).getAll() as IDBRequest<T[]>);

export const getPaper = (id: string) => get<Paper>("papers", id);
export const getPages = (paperId: string) => get<PaperPages>("pages", paperId);
export const getAttempt = (id: string) => get<Attempt>("attempts", id);

export const listPapers = async () => (await all<Paper>("papers")).sort((a, b) => b.created - a.created);
export const listAttempts = async () => (await all<Attempt>("attempts")).sort((a, b) => b.startedAt - a.startedAt);

export async function savePaper(paper: Paper, pages?: PaperPages): Promise<Paper> {
  const next = { ...paper, updated: Date.now() };
  await transact(pages ? ["papers", "pages"] : ["papers"], "readwrite", (s) => {
    s("papers").put(next);
    if (pages) s("pages").put(pages);
  });
  return next;
}

export const savePages = async (pages: PaperPages) => void (await transact(["pages"], "readwrite", (s) => void s("pages").put(pages)));

// answers are saved on every tap, so writes are kept in order
let queue: Promise<unknown> = Promise.resolve();
export function saveAttempt(attempt: Attempt): Promise<void> {
  const write = queue.then(() => transact(["attempts"], "readwrite", (s) => void s("attempts").put(attempt)));
  queue = write.catch(() => undefined);
  return write.then(() => undefined);
}

export const deleteAttempt = async (id: string) => void (await transact(["attempts"], "readwrite", (s) => void s("attempts").delete(id)));

/** Tests that use only this paper, which would be empty without it. */
export const attemptsOnlyUsing = (attempts: Attempt[], paperId: string) => attempts.filter((a) => a.refs.every((r) => r.paperId === paperId));

export async function deletePaper(id: string): Promise<void> {
  const doomed = attemptsOnlyUsing(await listAttempts(), id);
  await transact(["papers", "pages", "attempts"], "readwrite", (s) => {
    s("papers").delete(id);
    s("pages").delete(id);
    for (const attempt of doomed) s("attempts").delete(attempt.id);
  });
}
