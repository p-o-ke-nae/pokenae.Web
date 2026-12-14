import type { Post, TagDefinition } from "./types";

export type PostDraft = {
  version: number;
  savedAt: string;
  post: Post;
  tagDefinitions: TagDefinition[];
  skipInfo: boolean;
  images?: Array<{ file: File; path: string }>;
};

const DB = "pokenae.post-editor";
const STORE = "drafts";
const DAY = 24 * 60 * 60 * 1000;

function openDrafts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Draft storage is blocked"));
  });
}

async function withDraft<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDrafts();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = operation(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Draft storage interrupted"));
    });
  } finally {
    db.close();
  }
}

export function isRestorablePostDraft(value: unknown, now = Date.now()): value is PostDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<PostDraft>;
  const saved = Date.parse(draft.savedAt ?? "");
  return (draft.version === 3 || draft.version === 4) && Number.isFinite(saved) &&
    now - saved <= 30 * DAY && typeof draft.post?.body === "string" &&
    typeof draft.post.title === "string" && Array.isArray(draft.tagDefinitions) &&
    (draft.images === undefined || (
      Array.isArray(draft.images) && draft.images.every((image) =>
        typeof image?.path === "string" && typeof File !== "undefined" && image.file instanceof File)
    ));
}

export async function readPostDraft(key: string): Promise<PostDraft | null> {
  let stored: unknown;
  try {
    stored = await withDraft("readonly", (store) => store.get(key));
  } catch {
    // Older text-only drafts may still be available even if IndexedDB is blocked.
  }
  const legacy = !stored ? localStorage.getItem(key) : null;
  if (legacy) {
    try { stored = JSON.parse(legacy) as unknown; } catch { return null; }
  }
  return isRestorablePostDraft(stored) ? stored : null;
}

export async function writePostDraft(key: string, draft: PostDraft): Promise<void> {
  await withDraft("readwrite", (store) => store.put(draft, key));
  try { localStorage.removeItem(key); } catch { /* legacy cleanup is optional */ }
}

export async function deletePostDraft(key: string): Promise<void> {
  try { localStorage.removeItem(key); } catch { /* legacy cleanup is optional */ }
  await withDraft("readwrite", (store) => store.delete(key));
}
