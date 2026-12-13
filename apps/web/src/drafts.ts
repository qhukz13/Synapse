import { merge } from "node-diff3";
export type Draft = {
  id: string;
  file: string;
  base: { hash: string; text: string };
  text: string;
  at: number;
};
let connection: Promise<IDBDatabase> | undefined;
function open() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("synapse-source-drafts", 1);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore("drafts", { keyPath: "id" })
        .createIndex("file", "file");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}
export async function savedDrafts(file: string): Promise<Draft[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db
      .transaction("drafts")
      .objectStore("drafts")
      .index("file")
      .getAll(file);
    request.onsuccess = () =>
      resolve(request.result.sort((a, b) => b.at - a.at));
    request.onerror = () => reject(request.error);
  });
}
export async function storeDraft(draft: Draft) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("drafts", "readwrite");
    const store = tx.objectStore("drafts");
    if (draft.text === draft.base.text) store.delete(draft.id);
    else store.put(draft);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
export function mergeDraft(base: string, draft: string, disk: string) {
  const lines = (value: string) => value.split(/\r?\n/);
  const result = merge(lines(draft), lines(base), lines(disk));
  return result.conflict
    ? null
    : result.result.join(disk.includes("\r\n") ? "\r\n" : "\n");
}
