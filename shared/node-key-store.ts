import type { ExpirableStore } from "@icp-sdk/core/agent";

// Subnet node keys change rarely. When a query signature does not verify, the agent deletes the cached
// keys and fetches them again, so a long TTL does not break verification after a key change.
export const NODE_KEY_TTL_MS = 24 * 60 * 60 * 1000;

type StoreRecord<V> = { key: string; value: V; time: number };

// An IndexedDB store that keeps the keys across page loads. A failed IndexedDB call acts as a cache miss,
// so the agent fetches the keys from the network.
export function createNodeKeyStore<V>(idb = globalThis.indexedDB): ExpirableStore<V> | undefined {
  if (!idb) return undefined;
  let db: Promise<IDBDatabase> | undefined;
  const run = async <T>(write: boolean, fn: (store: IDBObjectStore) => IDBRequest): Promise<T | undefined> => {
    try {
      db ??= new Promise((resolve, reject) => {
        const open = idb.open("cea-subnet-node-keys", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("keys", { keyPath: "key" });
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const tx = (await db).transaction("keys", write ? "readwrite" : "readonly");
      const request = fn(tx.objectStore("keys"));
      return await new Promise<T>((resolve, reject) => {
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } catch {
      db = undefined;
      return undefined;
    }
  };
  const remove = async (key: string) => void (await run(true, (s) => s.delete(key)));
  return {
    expirationTime: NODE_KEY_TTL_MS,
    async get(key) {
      const record = await run<StoreRecord<V>>(false, (s) => s.get(key));
      if (record && Date.now() - record.time <= NODE_KEY_TTL_MS) return record.value;
      if (record) await remove(key);
      return undefined;
    },
    async set(key, value) {
      await run(true, (s) => s.put({ key, value, time: Date.now() }));
    },
    delete: remove,
  };
}
