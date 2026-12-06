import { revisionKey, type NativeStore, type ReaderState, type RevisionKey } from "../domain/adventure/contracts";

/** Serialize user-initiated writes across navigation/unmount; the store is the only durable authority. */
const queues = new WeakMap<NativeStore, Map<string, Promise<void>>>();
export function pendingWrites(store: NativeStore, key: RevisionKey): Promise<void> {
  return queues.get(store)?.get(revisionKey(key)) ?? Promise.resolve();
}
export function writeState(store: NativeStore, key: RevisionKey, operation: () => Promise<ReaderState>): Promise<ReaderState> {
  let map = queues.get(store);
  if (!map) { map = new Map(); queues.set(store, map); }
  const id = revisionKey(key);
  const result = pendingWrites(store, key).then(operation);
  const settled = result.then(() => undefined, () => undefined);
  map.set(id, settled);
  void settled.then(() => { if (map.get(id) === settled) map.delete(id); });
  return result;
}
