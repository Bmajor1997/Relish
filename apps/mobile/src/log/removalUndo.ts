import type { LogEntry, PortionLogStore } from "./portionLog";
// Account-store scoped; no entry text is put into navigation params.
const removed = new WeakMap<PortionLogStore, LogEntry>();
export function remember_removal(store: PortionLogStore, entry: LogEntry) {
  removed.set(store, entry);
}
export function take_removal(store: PortionLogStore) {
  const entry = removed.get(store);
  removed.delete(store);
  return entry;
}
